/* Resonance lab engine. The chemistry is in resonance.c3l (rules, constraints, ranking);
   this file is the generic rewrite search: match → guard → push electrons → validate → rank.
   Supports both `standard` (textbook canonical structures) and `exhaustive` search modes. */
import type { RuleDecl, PatternBond, AtomSpec } from '../lang/c3l';
import { Mol, ChemError, toSmiles, molFormula, elementOf, valenceElectrons, hybridization, ringBondFlags, aromaticRings } from './chem';
import { lang, resolve } from './runtime';

export type ResonanceMode = 'standard' | 'exhaustive';

export interface Contributor {
  id: number; mol: Mol; smiles: string; score: number; weight: 'major' | 'significant' | 'minor';
  criteria: { label: string; value: number; weighted: number }[]; reasons: string[]; via: string | null; note: string; from: number | null; isInput: boolean;
}
export interface ResonanceResult {
  input: string; name?: string; formula: string; netCharge: number; contributors: Contributor[]; limit: string | null; explored: number;
  hybrid: { bondOrders: number[]; charges: number[] }; message: string; note?: string; mode: ResonanceMode;
  relatedIsomers?: string[];
}

const rawStateKey = (m: Mol) => m.bonds.map(b => b.order).join('') + '|' + m.atoms.map(a => a.charge).join(',');

/** Find terminal equivalent oxygen pairs on -NO2 / -SO2- groups so symmetric O=N+-O- flips don't double ring counts in standard mode. */
function findNitroPairs(m: Mol): [number, number, number, number][] {
  const pairs: [number, number, number, number][] = [];
  for (let i = 0; i < m.atoms.length; i++) {
    const a = m.atoms[i];
    if (a.el !== 'N' && a.el !== 'S') continue;
    const termO = m.adj[i].filter(e => m.atoms[e.to].el === 'O' && m.atoms[e.to].h === 0 && m.adj[e.to].length === 1);
    if (termO.length === 2) {
      pairs.push([termO[0].to, termO[0].bond, termO[1].to, termO[1].bond]);
    }
  }
  return pairs;
}

function makeStandardStateKey(m: Mol, nitroPairs: [number, number, number, number][]): string {
  if (!nitroPairs.length) return rawStateKey(m);
  const bOrd = m.bonds.map(b => b.order);
  const aChg = m.atoms.map(a => a.charge);
  for (const [o1, b1, o2, b2] of nitroPairs) {
    // Canonicalize the symmetric oxygen pair (higher bond order first)
    if (bOrd[b1] < bOrd[b2] || (bOrd[b1] === bOrd[b2] && aChg[o1] < aChg[o2])) {
      [bOrd[b1], bOrd[b2]] = [bOrd[b2], bOrd[b1]];
      [aChg[o1], aChg[o2]] = [aChg[o2], aChg[o1]];
    }
  }
  return bOrd.join('') + '|' + aChg.join(',');
}

export const bondOK = (t: PatternBond['type'], o: number) =>
  t === '!~' ? o === 0 : t === '~' ? o >= 1 : t === ':' ? o >= 2 : t === '-' ? o === 1 : t === '=' ? o === 2 : o === 3;

export function checkAtomSpec(mol: Mol, idx: number, spec: AtomSpec | undefined, ringFlags?: boolean[], aroSet?: Set<number>): boolean {
  if (!spec) return true;
  const a = mol.atoms[idx];
  if (spec.elements && spec.elements.length) {
    const pos = spec.elements.filter(e => !e.startsWith('!'));
    const neg = spec.elements.filter(e => e.startsWith('!')).map(e => e.slice(1));
    if (pos.length && !pos.includes(a.el)) return false;
    if (neg.includes(a.el)) return false;
  }
  if (spec.charge !== undefined && a.charge !== spec.charge) return false;
  if (spec.hyb !== undefined && hybridization(mol, idx) !== spec.hyb) return false;
  if (spec.minLp !== undefined && mol.lonePairs(idx) < spec.minLp) return false;
  if (spec.minH !== undefined && a.h < spec.minH) return false;
  if (spec.exactH !== undefined && a.h !== spec.exactH) return false;
  if (spec.degree !== undefined && mol.degree(idx) !== spec.degree) return false;
  if (spec.inRing !== undefined) {
    const rf = ringFlags || ringBondFlags(mol);
    const inR = mol.adj[idx].some(e => rf[e.bond]);
    if (inR !== spec.inRing) return false;
  }
  if (spec.aromatic !== undefined) {
    const as = aroSet || new Set(aromaticRings(mol).flat());
    if (as.has(idx) !== spec.aromatic) return false;
  }
  return true;
}

export function matchesPattern(mol: Mol, rule: RuleDecl): number[][] {
  const vars = rule.pattern.vars, specs = rule.pattern.specs;
  const out: number[][] = [], asg = new Array<number>(vars.length).fill(-1), used = new Set<number>();
  const cons = rule.pattern.bonds.map(b => ({ a: vars.indexOf(b.a), b: vars.indexOf(b.b), type: b.type }));
  const rf = specs ? ringBondFlags(mol) : undefined;
  const as = specs ? new Set(aromaticRings(mol).flat()) : undefined;
  const ok = (k: number) => {
    if (specs && !checkAtomSpec(mol, asg[k], specs[vars[k]], rf, as)) return false;
    return cons.every(c => {
      if (Math.max(c.a, c.b) !== k) return true;
      const bi = mol.bondBetween(asg[c.a], asg[c.b]);
      return c.type === '!~' ? bi < 0 : bi >= 0 && bondOK(c.type, mol.bonds[bi].order);
    });
  };
  const go = (k: number) => {
    if (k === vars.length) { out.push([...asg]); return; }
    const link = cons.find(c => c.type !== '!~' && ((c.a === k && c.b < k) || (c.b === k && c.a < k)));
    const cand = link ? mol.adj[asg[link.a === k ? link.b : link.a]].map(e => e.to) : mol.atoms.map((_, i) => i);
    for (const x of cand) { if (used.has(x)) continue; asg[k] = x; if (ok(k)) { used.add(x); go(k + 1); used.delete(x); } asg[k] = -1; }
  };
  go(0);
  return out;
}
const matches = matchesPattern;

/** apply a rule's curved arrows; returns null when the result is not a valid Lewis structure */
function push(mol: Mol, rule: RuleDecl, asg: number[]): Mol | null {
  const vars = rule.pattern.vars, at = (v: string) => asg[vars.indexOf(v)];
  const order = mol.bonds.map(b => b.order), charge = mol.atoms.map(a => a.charge);
  for (const ar of rule.arrows) {
    const e = ar.electrons;
    for (const [end, sgn] of [[ar.from, 1], [ar.to, -1]] as const) {
      const xs = end.atoms.map(at);
      if (end.kind === 'lp' || end.kind === 'radical') charge[xs[0]] += sgn * e;
      else if (end.kind === 'pi' || end.kind === 'bond') { const bi = mol.bondBetween(xs[0], xs[1]); if (bi < 0) return null; order[bi] -= (sgn * e) / 2; charge[xs[0]] += (sgn * e) / 2; charge[xs[1]] += (sgn * e) / 2; }
      else throw new ChemError(`rule "${rule.name}": unknown arrow end "${end.kind}" (use lp, radical, pi or bond)`, 'c3l');
    }
  }
  if (order.some(o => !Number.isInteger(o) || o < 1 || o > 3) || charge.some(c => !Number.isInteger(c))) return null;
  const out = mol.clone();
  out.bonds.forEach((b, i) => { b.order = order[i]; }); out.atoms.forEach((a, i) => { a.charge = charge[i]; }); out.touch();
  for (let i = 0; i < out.atoms.length; i++) {
    const nb = out.nonbonding(i), el = elementOf(out.atoms[i].el), capacity = out.atoms[i].el === 'H' ? 2 : el.period <= 2 ? 8 : 12;
    if (nb < 0 || nb > valenceElectrons(out.atoms[i].el) + 3 || out.shell(i) > capacity) return null;
  }
  return out;
}

const isIncompleteAtom = (m: Mol, i: number) => {
  const target = m.atoms[i].el === 'H' ? 2 : 8;
  return m.shell(i) < target;
};
const incompleteCount = (m: Mol) => m.atoms.reduce((c, _, i) => c + (isIncompleteAtom(m, i) ? 1 : 0), 0);

const AMBIGUOUS_AROMATICS: Record<string, string[]> = {
  nitrophenol: ['o-nitrophenol', 'm-nitrophenol', 'p-nitrophenol'],
  nitrophenoxide: ['o-nitrophenoxide', 'm-nitrophenoxide', 'p-nitrophenoxide'],
  nitroaniline: ['o-nitroaniline', 'm-nitroaniline', 'p-nitroaniline'],
  'nitrobenzoic acid': ['o-nitrobenzoic acid', 'm-nitrobenzoic acid', 'p-nitrobenzoic acid'],
  chloronitrobenzene: ['o-chloronitrobenzene', 'm-chloronitrobenzene', 'p-chloronitrobenzene'],
  dinitrobenzene: ['o-dinitrobenzene', 'm-dinitrobenzene', 'p-dinitrobenzene'],
  nitrotoluene: ['o-nitrotoluene', 'm-nitrotoluene', 'p-nitrotoluene'],
  chlorophenol: ['o-chlorophenol', 'm-chlorophenol', 'p-chlorophenol'],
  cresol: ['o-cresol', 'm-cresol', 'p-cresol'],
  xylene: ['o-xylene', 'm-xylene', 'p-xylene'],
  toluidine: ['o-toluidine', 'm-toluidine', 'p-toluidine'],
  anisidine: ['o-anisidine', 'm-anisidine', 'p-anisidine'],
  dihydroxybenzene: ['catechol', 'resorcinol', 'hydroquinone'],
};

export function resonanceOf(start: Mol, input = '', name?: string, mode: ResonanceMode = 'standard'): ResonanceResult {
  if (start.components().length !== 1) throw new ChemError('Resonance is drawn for one connected species; this input contains separate fragments (for example a salt). Enter the ion or molecule on its own.', 'disconnected');
  for (const a of start.atoms) { const g = elementOf(a.el).group; if (g > 2 && g < 13) throw new ChemError(`Resonance structures are not generated for transition-metal species (${a.el}).`, 'unsupported'); }
  if (start.atoms.some((_, i) => start.nonbonding(i) < 0)) throw new ChemError('This structure has more bonds than valence electrons on one atom, so it is not a valid Lewis structure.', 'valence');

  const rules = lang.rules.filter(r => r.set === 'resonance');
  const maxOut = lang.setting('resonance', 'max_contributors', 40), maxStates = lang.setting('resonance', 'max_states', 8000);
  const extra = lang.setting('resonance', 'max_extra_charged_atoms', 2), absCap = Math.max(lang.setting('resonance', 'max_abs_charge', 1), ...start.atoms.map(a => Math.abs(a.charge)));
  const charged = (m: Mol) => m.atoms.filter(a => a.charge !== 0).length;
  const constraints = lang.kind('constraint').filter(c => c.set === 'resonance' && typeof c.reject === 'function' && !c.reject(start));
  const net = start.netCharge();

  // Structural context for standard canonical filtering
  const aroRings = aromaticRings(start);
  const aroAtomSet = new Set(aroRings.flat());
  const hasAromatic = aroAtomSet.size > 0;
  const nitroPairs = hasAromatic && mode === 'standard' ? findNitroPairs(start) : [];
  const keyOf = (m: Mol) => mode === 'standard' ? makeStandardStateKey(m, nitroPairs) : rawStateKey(m);

  // Detect +M exocyclic lone-pair donors attached directly to an aromatic ring (e.g., -OH, -NH2, -O-, -OR, -Cl)
  const plusMDonors = new Set<number>();
  if (hasAromatic) {
    for (let i = 0; i < start.atoms.length; i++) {
      const a = start.atoms[i];
      const hasPiOut = start.adj[i].some(e => start.bonds[e.bond].order >= 2);
      if (aroAtomSet.has(i)) {
        // Endocyclic +M heteroatom donor (pyrrole N, furan O, thiophene S)
        if (!hasPiOut && start.radicals(i) === 0 && start.lonePairs(i) > 0 && a.charge <= 0 && ['O', 'N', 'S'].includes(a.el)) {
          plusMDonors.add(i);
        }
        continue;
      }
      const touchesRing = start.adj[i].some(e => aroAtomSet.has(e.to));
      if (touchesRing && !hasPiOut && start.radicals(i) === 0 && start.lonePairs(i) > 0 && a.charge <= 0 && ['O', 'N', 'S', 'F', 'Cl', 'Br', 'I'].includes(a.el)) {
        plusMDonors.add(i);
      }
    }
  }

  const seen = new Map<string, number>([[keyOf(start), 0]]);
  const found: { mol: Mol; via: string | null; note: string; from: number | null }[] = [{ mol: start.clone(), via: null, note: '', from: null }];
  let limit: string | null = null, explored = 0;
  const startInc = incompleteCount(start);
  const startCharged = charged(start);

  search: for (let qi = 0; qi < found.length; qi++) {
    const cur = found[qi].mol;
    for (const rule of rules) {
      for (const asg of matches(cur, rule)) {
        if (++explored > maxStates) { limit = `The search examined ${maxStates} electron shifts and was stopped; further contributors may exist.`; break search; }
        if (rule.where) { const env: Record<string, unknown> = {}; rule.pattern.vars.forEach((v, k) => { env[v] = { mol: cur, i: asg[k] }; }); if (!lang.evalNode(rule.where, env)) continue; }
        const nxt = push(cur, rule, asg);
        if (!nxt) continue;
        const key = keyOf(nxt);
        if (seen.has(key)) continue;
        if (nxt.atoms.some(a => Math.abs(a.charge) > absCap) || charged(nxt) > startCharged + extra || constraints.some(c => c.reject(nxt))) continue;
        if (nxt.netCharge() !== net) throw new ChemError(`rule "${rule.name}" changed the net charge — rules must only move electrons`, 'c3l');

        // Standard mode guards: eliminate non-canonical sextet / simultaneous double-delocalization noise
        if (mode === 'standard') {
          const nxtInc = incompleteCount(nxt);
          // Never create an incomplete-octet nitrogen/oxygen cation (e.g., [O-][N+2][O-]) when start had full octets
          if (startInc === 0 && nxt.atoms.some((a, i) => a.el !== 'C' && isIncompleteAtom(nxt, i))) continue;
          if (hasAromatic) {
            if (plusMDonors.size > 0) {
              // When a +M donor (-OH, -NH2, -O-, -Cl) is on the ring, canonical structures keep full octets and never put C+ on the ring
              if (nxtInc > startInc) continue;
              if (nxt.atoms.some((a, i) => aroAtomSet.has(i) && a.el === 'C' && a.charge > 0)) continue;
              // Allow at most 1 ring C- or 1 cross-conjugated acceptor charge shift beyond start (no simultaneous dual-site ring disruption)
              const ringNegC = nxt.atoms.filter((a, i) => aroAtomSet.has(i) && a.el === 'C' && a.charge < 0).length;
              if (ringNegC > 1) continue;
            } else if (startInc === 0 && net === 0 && start.atoms.every((a, i) => !aroAtomSet.has(i) || (a.charge === 0 && start.radicals(i) === 0))) {
              // Pure -M substituted neutral arene (nitrobenzene, benzaldehyde, benzonitrile, benzoic acid):
              // allow Kekulé (0 incomplete) + single ring C+ delocalized into the -M acceptor (1 incomplete, on ring C only)
              if (nxtInc > 1) continue;
              if (nxtInc === 1 && !nxt.atoms.some((a, i) => aroAtomSet.has(i) && a.el === 'C' && isIncompleteAtom(nxt, i))) continue;
              // Never create ring C- in a pure -M arene
              if (nxt.atoms.some((a, i) => aroAtomSet.has(i) && a.el === 'C' && a.charge < 0)) continue;
            }
          }
        }

        if (found.length >= maxOut) { limit = `More than ${maxOut} contributors exist; the first ${maxOut} found are shown and the list is not complete.`; break search; }
        seen.set(key, found.length); found.push({ mol: nxt, via: rule.name, note: rule.note, from: qi });
      }
    }
  }

  const minCharged = Math.min(...found.map(f => charged(f.mol)));
  let kept = found.map((f, i) => ({ f, i })).filter(x => x.i === 0 || charged(x.f.mol) <= minCharged + extra);

  // In standard mode for non-aromatic complete-octet species (e.g., acetate, carbonate, nitrate, amides, ozone):
  // if multiple complete-octet contributors exist, drop open-carbonyl C+ sextet contributors.
  if (mode === 'standard' && !hasAromatic && startInc === 0 && net !== 0) {
    const fullOctet = kept.filter(x => incompleteCount(x.f.mol) === 0);
    if (fullOctet.length >= 2) kept = fullOctet;
  }

  // In standard mode for +M aromatic compounds, deduplicate ring Kekulé bond-flip variants that share the exact same
  // charge distribution on a non-Kekulé (charge-separated) form (e.g., phenol/aniline/phenoxide have 3 ring C- forms, not 6)
  if (mode === 'standard' && hasAromatic && plusMDonors.size > 0) {
    const seenChargePattern = new Set<string>();
    kept = kept.filter(x => {
      const chgSig = x.f.mol.atoms.map(a => a.charge).join(',');
      const isKekule = charged(x.f.mol) <= startCharged && x.f.mol.atoms.every((a, idx) => !plusMDonors.has(idx) || a.charge === start.atoms[idx].charge);
      if (isKekule) return true;
      if (seenChargePattern.has(chgSig)) return false;
      seenChargePattern.add(chgSig);
      return true;
    });
  }

  const criteria = lang.ranks.get('resonance') || [];
  const scored = kept.map(({ f, i }) => {
    const cr = criteria.map(c => { const value = Number(lang.evalNode(c.expr, { m: f.mol })) || 0; return { label: c.label, value, weighted: value * c.weight }; });
    return { f, i, cr, score: cr.reduce((s, c) => s + c.weighted, 0) };
  }).sort((a, b) => b.score - a.score || a.i - b.i);

  const best = scored[0];
  const idOf = new Map(scored.map((s, k) => [s.i, k]));
  const contributors: Contributor[] = scored.map((s, k) => {
    const d = best.score - s.score;
    const reasons = s.cr.map((c, j) => ({ c, diff: c.weighted - best.cr[j].weighted })).filter(x => x.diff < -0.5).map(x => `${x.c.label}: worse than the best contributor`);
    return { id: k, mol: s.f.mol, smiles: toSmiles(s.f.mol), score: Math.round(s.score * 10) / 10, weight: d <= 5 ? 'major' : d <= 70 ? 'significant' : 'minor', criteria: s.cr, reasons: reasons.length ? reasons : ['best on every criterion (or tied with the best)'], via: s.f.via, note: s.f.note, from: s.f.from === null ? null : idOf.get(s.f.from) ?? null, isInput: s.i === 0 };
  });

  const majors = contributors.filter(c => c.weight === 'major');
  const hybrid = { bondOrders: start.bonds.map((_, b) => majors.reduce((t, c) => t + c.mol.bonds[b].order, 0) / majors.length), charges: start.atoms.map((_, a) => majors.reduce((t, c) => t + c.mol.atoms[a].charge, 0) / majors.length) };
  const message = contributors.length === 1
    ? 'No other valid contributor: there is no lone pair, radical or empty orbital next to a π bond to delocalise.'
    : `${contributors.length} contributors · ${majors.length} major`;
  const normIn = input.trim().toLowerCase();
  const relatedIsomers = AMBIGUOUS_AROMATICS[normIn];
  return { input, name, formula: molFormula(start), netCharge: net, contributors, limit, explored, hybrid, message, mode, relatedIsomers };
}

export function resonanceLab(input: string, mode: ResonanceMode = 'standard'): ResonanceResult {
  const norm = input.trim().toLowerCase();
  const resolvedInput = AMBIGUOUS_AROMATICS[norm] ? AMBIGUOUS_AROMATICS[norm][0] : input;
  const r = resolve(resolvedInput);
  if (!r.ok || !r.mol) throw new ChemError(r.error || `Could not read "${input}".`, 'input');
  const out = resonanceOf(r.mol, input, r.name || (r.entry ? r.entry.name : undefined), mode);
  return {
    ...out,
    note: AMBIGUOUS_AROMATICS[norm]
      ? `"${input.trim()}" has positional isomers — showing ${AMBIGUOUS_AROMATICS[norm][0]}. Switch isomers below.`
      : r.note,
  };
}
