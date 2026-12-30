/* ─────────────────────────────────────────────────────────────────────────────
   C3L v2.0 Reaction, Prototropic Tautomerism & Frontier-Orbital Reactivity Engine.
   Executes declarative `reaction` rules (σ + π bond formation/cleavage, unimolecular
   & bimolecular A + B), enumerates tautomers with `rank tautomer`, and computes
   site-selective Fukui reactivity profiles.
   ───────────────────────────────────────────────────────────────────────────── */
import type { ReactionDecl } from '../lang/c3l';
import {
  Mol, ChemError, canonKey, toSmiles, molFormula, elementOf, valenceElectrons,
  aromaticRings, ringBondFlags, en,
} from './chem';
import { checkAtomSpec, bondOK } from './resonance';
import { solveHuckel, type HuckelResult } from './huckel';
import { lang, resolve, namesFor } from './runtime';
import { iupacName } from './naming';

/* ═══ 1. Prototropic Tautomerism Engine ═══════════════════════════════════ */
export interface TautomerEntry {
  id: number;
  mol: Mol;
  smiles: string;
  name: string | null;
  score: number;
  relativeKcal: number;
  fractionPct: number;
  dominance: 'predominant' | 'minor' | 'trace';
  via: string;
  isInput: boolean;
  aromaticRings: number;
}

export interface TautomerResult {
  input: string;
  resolvedName?: string;
  formula: string;
  netCharge: number;
  tautomers: TautomerEntry[];
  explored: number;
  summary: string;
}

/** Perform 1,3- and 1,5-prototropic shifts: H–X–(A=B)_k–Y=Z  ⇄  X=(A–B)_k=Y–Z–H */
function prototropicNeighbors(mol: Mol): { mol: Mol; via: string }[] {
  const out: { mol: Mol; via: string }[] = [];
  const n = mol.atoms.length;
  const DONOR_ACC = new Set(['C', 'N', 'O', 'S', 'P']);

  // 1,3-prototropic shift: x (with h >= 1) — y = z
  for (let x = 0; x < n; x++) {
    const ax = mol.atoms[x];
    if (ax.h < 1 || !DONOR_ACC.has(ax.el)) continue;
    for (const e1 of mol.adj[x]) {
      const b1 = mol.bonds[e1.bond];
      if (b1.order !== 1) continue;
      const y = e1.to;
      for (const e2 of mol.adj[y]) {
        if (e2.to === x) continue;
        const b2 = mol.bonds[e2.bond];
        if (b2.order < 2) continue;
        const z = e2.to, az = mol.atoms[z];
        if (!DONOR_ACC.has(az.el)) continue;
        // Avoid forming cumulated allene =C= unless heteroatom (ketene/isocyanate ok, simple C=C=C from alkyne rare)
        if (mol.atoms[y].el === 'C' && b2.order === 2 && mol.piCount(x) >= 1 && ax.el === 'C' && az.el === 'C') continue;
        const nxt = mol.clone();
        nxt.atoms[x].h -= 1;
        nxt.atoms[z].h += 1;
        nxt.bonds[e1.bond].order += 1;
        nxt.bonds[e2.bond].order -= 1;
        nxt.touch();
        if (validClosedShellLewis(nxt)) {
          const tag = `${ax.el}–${mol.atoms[y].el}=${az.el} ⇄ ${ax.el}=${mol.atoms[y].el}–${az.el}H (1,3-shift)`;
          out.push({ mol: nxt, via: tag });
        }
        // 1,5-vinylogous prototropic shift: x (with h >= 1) — y = w — u = z
        if (b2.order === 2) {
          for (const e3 of mol.adj[z]) {
            if (e3.to === y || mol.bonds[e3.bond].order !== 1) continue;
            const u = e3.to;
            for (const e4 of mol.adj[u]) {
              if (e4.to === z || e4.to === x || e4.to === y) continue;
              const b4 = mol.bonds[e4.bond];
              if (b4.order < 2 || !DONOR_ACC.has(mol.atoms[e4.to].el)) continue;
              const w = e4.to;
              const nxt5 = mol.clone();
              nxt5.atoms[x].h -= 1;
              nxt5.atoms[w].h += 1;
              nxt5.bonds[e1.bond].order += 1;
              nxt5.bonds[e2.bond].order -= 1;
              nxt5.bonds[e3.bond].order += 1;
              nxt5.bonds[e4.bond].order -= 1;
              nxt5.touch();
              if (validClosedShellLewis(nxt5)) {
                out.push({ mol: nxt5, via: `1,5-conjugated prototropic shift (${ax.el}H → ${mol.atoms[w].el}H)` });
              }
            }
          }
        }
      }
    }
  }
  return out;
}

function validClosedShellLewis(mol: Mol): boolean {
  const ring = ringBondFlags(mol);
  const rings = aromaticRings(mol);
  void rings;
  for (let i = 0; i < mol.atoms.length; i++) {
    const a = mol.atoms[i], el = elementOf(a.el);
    const nb = mol.nonbonding(i);
    const cap = a.el === 'H' ? 2 : el.period <= 2 ? 8 : 12;
    if (nb < 0 || mol.shell(i) > cap) return false;
    // Reject small-ring trans/bridgehead/cumulene impossibilities (allene in ring <= 7 or alkyne in ring <= 7)
    const ringDbls = mol.adj[i].filter(e => ring[e.bond] && mol.bonds[e.bond].order === 2).length;
    if (ringDbls >= 2) return false;
    if (mol.adj[i].some(e => ring[e.bond] && mol.bonds[e.bond].order === 3)) return false;
  }
  return true;
}

function scoreTautomer(mol: Mol): number {
  const criteria = lang.ranks.get('tautomer') || [];
  if (criteria.length > 0) {
    return criteria.reduce((s, c) => s + (Number(lang.evalNode(c.expr, { m: mol })) || 0) * c.weight, 0);
  }
  // Fallback physical-organic thermodynamic model (in ~kcal/mol stability units):
  let sc = aromaticRings(mol).length * 26;
  for (const b of mol.bonds) {
    const ea = mol.atoms[b.a].el, eb = mol.atoms[b.b].el;
    if (b.order === 2) {
      if ((ea === 'C' && eb === 'O') || (ea === 'O' && eb === 'C')) sc += 14.5; // C=O much stronger than C=C
      else if ((ea === 'C' && eb === 'N') || (ea === 'N' && eb === 'C')) sc += 5.5;
      else if (ea === 'C' && eb === 'C') sc += 2.0;
    }
  }
  for (const a of mol.atoms) {
    if (a.el === 'O' && a.h > 0) sc += 2.0;
    if (a.el === 'N' && a.h > 0) sc += 3.2; // lactam N-H + C=O beats lactim O-H + C=N unless aromatic
  }
  return sc;
}

export function enumerateTautomers(start: Mol, input = '', resolvedName?: string): TautomerResult {
  if (start.components().length !== 1) {
    throw new ChemError('Tautomer enumeration requires a single connected molecule or ion.', 'disconnected');
  }
  const startKey = canonKey(start);
  const seen = new Map<string, { mol: Mol; via: string; isInput: boolean }>([
    [startKey, { mol: start.clone(), via: 'input tautomer', isInput: true }],
  ]);
  const queue: Mol[] = [start.clone()];
  let explored = 0;

  while (queue.length > 0 && seen.size < 32 && explored < 600) {
    const cur = queue.shift()!;
    for (const nb of prototropicNeighbors(cur)) {
      explored++;
      const k = canonKey(nb.mol);
      if (!seen.has(k)) {
        seen.set(k, { mol: nb.mol, via: nb.via, isInput: false });
        queue.push(nb.mol);
      }
    }
  }

  const raw = [...seen.values()].map(item => ({
    ...item,
    score: scoreTautomer(item.mol),
  })).sort((a, b) => b.score - a.score);

  const maxScore = raw[0].score;
  // Boltzmann weights at 298.15 K (RT = 0.592 kcal/mol; 1 score unit ≈ 1 kcal/mol)
  const RT = 0.592;
  const boltz = raw.map(r => Math.exp((r.score - maxScore) / RT));
  const Zpart = boltz.reduce((a, b) => a + b, 0) || 1;

  const tautomers: TautomerEntry[] = raw.map((r, idx) => {
    const rel = Math.round((maxScore - r.score) * 100) / 100;
    const pct = Math.round((boltz[idx] / Zpart) * 10000) / 100;
    const curated = namesFor(r.mol)[0]?.name || null;
    const sysName = iupacName(r.mol);
    return {
      id: idx,
      mol: r.mol,
      smiles: toSmiles(r.mol),
      name: curated || sysName,
      score: Math.round(r.score * 100) / 100,
      relativeKcal: rel,
      fractionPct: pct,
      dominance: pct >= 20 ? 'predominant' : pct >= 0.5 ? 'minor' : 'trace',
      via: r.via,
      isInput: r.isInput,
      aromaticRings: aromaticRings(r.mol).length,
    };
  });

  const summary = tautomers.length === 1
    ? 'No prototropic tautomers exist for this structure (no mobile H adjacent to an unsaturated centre).'
    : `${tautomers.length} prototropic tautomers · predominant form: ${tautomers[0].name || tautomers[0].smiles} (${tautomers[0].fractionPct}% at 298 K)`;

  return {
    input,
    resolvedName,
    formula: molFormula(start),
    netCharge: start.netCharge(),
    tautomers,
    explored,
    summary,
  };
}

export function tautomerLab(input: string): TautomerResult {
  const r = resolve(input);
  if (!r.ok || !r.mol) throw new ChemError(r.error || `Could not read "${input}".`, 'input');
  return enumerateTautomers(r.mol, input, r.name || r.entry?.name);
}

/* ═══ 2. C3L v2.0 Mechanistic Reaction Engine (σ + π Rewriting) ═══════════ */
export interface ReactionOutcome {
  id: number;
  ruleName: string;
  reactionClass: string;
  reversible: boolean;
  stereo?: string;
  barrier?: number;
  note: string;
  productMol: Mol;
  productFragments: { mol: Mol; smiles: string; formula: string; name: string | null }[];
  combinedSmiles: string;
  atomBalanced: boolean;
  chargeBalanced: boolean;
}

export interface ReactionLabResult {
  reactants: { input: string; smiles: string; formula: string; name?: string; mol: Mol }[];
  outcomes: ReactionOutcome[];
  fmo: FmoSummary;
  message: string;
}

export interface FmoSummary {
  homo: number | null;
  lumo: number | null;
  gap: number | null;
  delocEnergy: number;
  topNucleophilicAtom: { index: number; el: string; fukui: number } | null;
  topElectrophilicAtom: { index: number; el: string; fukui: number } | null;
  topRadicalAtom: { index: number; el: string; fukui: number } | null;
  huckel: HuckelResult;
}

export function fmoAnalysis(mol: Mol): FmoSummary {
  const hmo = solveHuckel(mol);
  const pickTop = (map: Record<number, number>, filterFn?: (i: number) => boolean) => {
    let bestI = -1, bestV = -1;
    for (const [k, v] of Object.entries(map)) {
      const idx = +k;
      if (filterFn && !filterFn(idx)) continue;
      if (v > bestV) { bestV = v; bestI = idx; }
    }
    if (bestI >= 0 && bestV > 0) return { index: bestI, el: mol.atoms[bestI].el, fukui: bestV };
    return null;
  };
  // Note: in FMO terminology:
  // - HOMO density (f⁻) governs reactivity where THIS molecule acts as a nucleophile (attacked by an electrophile)
  // - LUMO density (f⁺) governs reactivity where THIS molecule acts as an electrophile (attacked by a nucleophile)
  let topNu = pickTop(hmo.fukuiElectrophilic);
  let topEl = pickTop(hmo.fukuiNucleophilic);
  const topRad = pickTop(hmo.fukuiRadical);

  // Sigma-inductive fallback when molecule has no π system (e.g. bromomethane CH3Br or hydroxide OH⁻)
  if (!topNu) {
    let bestI = -1, bestScore = -999;
    mol.atoms.forEach((a, i) => {
      if (mol.lonePairs(i) > 0) {
        const sc = -a.charge * 3 + mol.lonePairs(i) - en(a.el) * 0.2;
        if (sc > bestScore) { bestScore = sc; bestI = i; }
      }
    });
    if (bestI >= 0) topNu = { index: bestI, el: mol.atoms[bestI].el, fukui: 1 };
  }
  if (!topEl) {
    let bestI = -1, bestScore = -999;
    mol.atoms.forEach((a, i) => {
      if (a.el === 'C') {
        const pol = mol.adj[i].reduce((s, e) => s + Math.max(0, en(mol.atoms[e.to].el) - 2.55), 0) + a.charge * 2;
        if (pol > bestScore && pol > 0.1) { bestScore = pol; bestI = i; }
      }
    });
    if (bestI >= 0) topEl = { index: bestI, el: mol.atoms[bestI].el, fukui: Math.round(Math.min(1, bestScore) * 100) / 100 };
  }

  return {
    homo: hmo.homo,
    lumo: hmo.lumo,
    gap: hmo.homoLumoGap,
    delocEnergy: hmo.delocalizationEnergy,
    topNucleophilicAtom: topNu,
    topElectrophilicAtom: topEl,
    topRadicalAtom: topRad,
    huckel: hmo,
  };
}

function combineMols(mols: Mol[]): { combined: Mol; compOf: number[] } {
  const combined = new Mol();
  const compOf: number[] = [];
  mols.forEach((m, ci) => {
    const offset = combined.atoms.length;
    m.atoms.forEach(a => {
      combined.addAtom(a.el, a.charge, a.h, a.isotope, a.chiral, a.map);
      compOf.push(ci);
    });
    m.bonds.forEach(b => combined.addBond(b.a + offset, b.b + offset, b.order, b.dir, b.dative));
  });
  return { combined, compOf };
}

/** Expand reactive implicit H atoms into explicit H nodes when a reaction pattern binds `[H]` */
function expandExplicitReactiveH(mol: Mol, compOf: number[]): { mol: Mol; compOf: number[] } {
  const out = mol.clone();
  const cOut = [...compOf];
  const origLen = mol.atoms.length;
  for (let i = 0; i < origLen; i++) {
    const a = out.atoms[i];
    if (a.h > 0 && (a.el !== 'C' || out.adj[i].some(e => out.piCount(e.to) > 0 || out.atoms[e.to].charge > 0 || ['Cl', 'Br', 'I', 'O', 'N'].includes(out.atoms[e.to].el) || out.adj[e.to].some(e2 => ['Cl', 'Br', 'I'].includes(out.atoms[e2.to].el))))) {
      // Materialize 1 reactive H atom so Brønsted / E2 / α-deprotonation rules can match `h[H]` cleanly
      a.h -= 1;
      const hid = out.addAtom('H', 0, 0);
      out.addBond(i, hid, 1);
      cOut.push(compOf[i]);
    }
  }
  out.touch();
  return { mol: out, compOf: cOut };
}

/** Fold neutral 1-bonded H nodes back into implicit `.h` counts and split connected components */
function foldHydrogensAndSplit(mol: Mol): { cleanMol: Mol; fragments: Mol[] } {
  const n = mol.atoms.length;
  const keepBonds = mol.bonds.filter(b => b.order >= 1);
  const tmp = new Mol();
  mol.atoms.forEach(a => tmp.addAtom(a.el, a.charge, a.h, a.isotope));
  keepBonds.forEach(b => tmp.addBond(b.a, b.b, b.order));
  tmp.touch();

  const fold = tmp.atoms.map((a, i) => a.el === 'H' && a.charge === 0 && !a.isotope && tmp.degree(i) === 1 && tmp.atoms[tmp.adj[i][0].to].el !== 'H');
  const map = new Array<number>(n).fill(-1);
  const cleanMol = new Mol();
  tmp.atoms.forEach((a, i) => { if (!fold[i]) map[i] = cleanMol.addAtom(a.el, a.charge, a.h, a.isotope); });
  tmp.bonds.forEach(b => {
    if (fold[b.a] && !fold[b.b]) cleanMol.atoms[map[b.b]].h += 1;
    else if (fold[b.b] && !fold[b.a]) cleanMol.atoms[map[b.a]].h += 1;
    else if (!fold[b.a] && !fold[b.b]) cleanMol.addBond(map[b.a], map[b.b], b.order);
  });
  cleanMol.touch();

  const fragments = cleanMol.components().map(comp => {
    const sub = new Mol();
    const smap = new Map<number, number>();
    comp.forEach(idx => {
      const a = cleanMol.atoms[idx];
      smap.set(idx, sub.addAtom(a.el, a.charge, a.h, a.isotope));
    });
    cleanMol.bonds.forEach(b => {
      if (smap.has(b.a) && smap.has(b.b)) sub.addBond(smap.get(b.a)!, smap.get(b.b)!, b.order);
    });
    sub.touch();
    return sub;
  });
  return { cleanMol, fragments };
}

function applyReactionArrows(mol: Mol, rx: ReactionDecl, asg: number[]): Mol | null {
  const vars = rx.pattern.vars, at = (v: string) => asg[vars.indexOf(v)];
  const charge = mol.atoms.map(a => a.charge);
  // Dynamic bond table so new sigma bonds (order 0 -> 1) can be formed and existing bonds (order 1 -> 0) cleaved!
  const bondMap = new Map<string, number>();
  const keyOf = (u: number, v: number) => (u < v ? `${u}-${v}` : `${v}-${u}`);
  for (const b of mol.bonds) bondMap.set(keyOf(b.a, b.b), b.order);

  for (const ar of rx.arrows) {
    const e = ar.electrons;
    for (const [end, sgn] of [[ar.from, 1], [ar.to, -1]] as const) {
      const xs = end.atoms.map(at);
      if (end.kind === 'lp' || end.kind === 'radical') {
        charge[xs[0]] += sgn * e;
      } else if (end.kind === 'pi' || end.kind === 'bond' || end.kind === 'sigma') {
        if (xs[0] === xs[1]) return null;
        const bk = keyOf(xs[0], xs[1]);
        const curOrder = bondMap.get(bk) ?? 0;
        if (sgn > 0 && curOrder < 1) return null;
        if (end.kind === 'pi' && sgn > 0 && curOrder < 2) return null;
        bondMap.set(bk, curOrder - (sgn * e) / 2);
        charge[xs[0]] += (sgn * e) / 2;
        charge[xs[1]] += (sgn * e) / 2;
      } else {
        return null;
      }
    }
  }

  for (const o of bondMap.values()) {
    if (!Number.isInteger(o) || o < 0 || o > 3) return null;
  }
  if (charge.some(c => !Number.isInteger(c) || Math.abs(c) > 2)) return null;

  const raw = new Mol();
  mol.atoms.forEach((a, i) => raw.addAtom(a.el, charge[i], a.h, a.isotope));
  for (const [bk, o] of bondMap.entries()) {
    if (o >= 1) {
      const [u, v] = bk.split('-').map(Number);
      raw.addBond(u, v, o);
    }
  }
  raw.touch();

  // Verify Lewis octet / hypervalence physical soundness on every atom
  for (let i = 0; i < raw.atoms.length; i++) {
    const a = raw.atoms[i], el = elementOf(a.el), nb = raw.nonbonding(i);
    const cap = a.el === 'H' ? 2 : el.period <= 2 ? 8 : 12;
    if (nb < 0 || nb > valenceElectrons(a.el) + 3 || raw.shell(i) > cap) return null;
  }
  return raw;
}

function matchReaction(mol: Mol, compOf: number[], rx: ReactionDecl): number[][] {
  const vars = rx.pattern.vars, specs = rx.pattern.specs;
  const out: number[][] = [], asg = new Array<number>(vars.length).fill(-1), used = new Set<number>();
  const cons = rx.pattern.bonds.map(b => ({ a: vars.indexOf(b.a), b: vars.indexOf(b.b), type: b.type }));
  const rf = ringBondFlags(mol);
  const as = new Set(aromaticRings(mol).flat());

  // Component separation constraint: if pattern has `A . B` and input has 2 reactants, assign component 0 & component 1 distinctly
  const comps = rx.pattern.components;
  const nInputComps = new Set(compOf).size;

  const ok = (k: number) => {
    if (!checkAtomSpec(mol, asg[k], specs?.[vars[k]], rf, as)) return false;
    if (comps && comps.length > 1 && nInputComps > 1) {
      const myCompIdx = comps.findIndex(c => c.includes(vars[k]));
      for (let j = 0; j < k; j++) {
        const jCompIdx = comps.findIndex(c => c.includes(vars[j]));
        if (myCompIdx === jCompIdx && compOf[asg[k]] !== compOf[asg[j]]) return false;
        if (myCompIdx !== jCompIdx && compOf[asg[k]] === compOf[asg[j]]) return false;
      }
    }
    return cons.every(c => {
      if (Math.max(c.a, c.b) !== k) return true;
      const bi = mol.bondBetween(asg[c.a], asg[c.b]);
      return c.type === '!~' ? bi < 0 : bi >= 0 && bondOK(c.type, mol.bonds[bi].order);
    });
  };

  const go = (k: number) => {
    if (out.length >= 48) return;
    if (k === vars.length) { out.push([...asg]); return; }
    const link = cons.find(c => c.type !== '!~' && ((c.a === k && c.b < k) || (c.b === k && c.a < k)));
    const cand = link ? mol.adj[asg[link.a === k ? link.b : link.a]].map(e => e.to) : mol.atoms.map((_, i) => i);
    for (const x of cand) {
      if (used.has(x)) continue;
      asg[k] = x;
      if (ok(k)) { used.add(x); go(k + 1); used.delete(x); }
      asg[k] = -1;
    }
  };
  go(0);
  return out;
}

export function reactionLab(inputA: string, inputB = ''): ReactionLabResult {
  const rA = resolve(inputA);
  if (!rA.ok || !rA.mol) throw new ChemError(rA.error || `Could not read substrate "${inputA}".`, 'input');

  const reactants: ReactionLabResult['reactants'] = [
    { input: inputA, smiles: toSmiles(rA.mol), formula: molFormula(rA.mol), name: rA.name || rA.entry?.name, mol: rA.mol },
  ];
  if (inputB.trim()) {
    const rB = resolve(inputB);
    if (!rB.ok || !rB.mol) throw new ChemError(rB.error || `Could not read reagent "${inputB}".`, 'input');
    reactants.push({ input: inputB, smiles: toSmiles(rB.mol), formula: molFormula(rB.mol), name: rB.name || rB.entry?.name, mol: rB.mol });
  } else if (rA.mol.components().length > 1) {
    // Disconnected SMILES like `C=CC=C.C=C` or `[OH-].CBr` passed in first box!
    const parts = foldHydrogensAndSplit(rA.mol).fragments;
    reactants.splice(0, 1, ...parts.map((m, idx) => ({
      input: `Component ${idx + 1}`,
      smiles: toSmiles(m),
      formula: molFormula(m),
      name: namesFor(m)[0]?.name || iupacName(m) || undefined,
      mol: m,
    })));
  }

  const base = combineMols(reactants.map(r => r.mol));
  const initFormula = molFormula(base.combined, false);
  const initCharge = base.combined.netCharge();
  const initKey = canonKey(base.combined);

  // Prepare both implicit-H and reactive-explicit-H representations
  const expanded = expandExplicitReactiveH(base.combined, base.compOf);
  const outcomes: ReactionOutcome[] = [];
  const seenProd = new Set<string>([initKey]);

  for (const rx of lang.reactions) {
    const needsExplicitH = rx.pattern.specs ? Object.values(rx.pattern.specs).some(sp => sp.elements?.includes('H')) : false;
    const target = needsExplicitH ? expanded.mol : base.combined;
    const cMap = needsExplicitH ? expanded.compOf : base.compOf;

    // Skip bimolecular rules when only 1 reactant is given (unless intramolecular)
    if (rx.pattern.components && rx.pattern.components.length > 1 && reactants.length < 2) continue;
    if ((!rx.pattern.components || rx.pattern.components.length === 1) && reactants.length > 1) continue;

    for (const asg of matchReaction(target, cMap, rx)) {
      if (rx.where) {
        const env: Record<string, unknown> = { m: target };
        rx.pattern.vars.forEach((v, k) => { env[v] = { mol: target, i: asg[k] }; });
        if (!lang.evalNode(rx.where, env)) continue;
      }
      const rawProd = applyReactionArrows(target, rx, asg);
      if (!rawProd) continue;
      const { cleanMol, fragments } = foldHydrogensAndSplit(rawProd);
      const pKey = canonKey(cleanMol);
      if (seenProd.has(pKey)) continue;
      seenProd.add(pKey);

      const atomBalanced = molFormula(cleanMol, false) === initFormula;
      const chargeBalanced = cleanMol.netCharge() === initCharge;
      if (!atomBalanced || !chargeBalanced) continue;

      constOutcomesPush(outcomes, rx, cleanMol, fragments, atomBalanced, chargeBalanced);
    }
  }

  const fmo = fmoAnalysis(reactants[0].mol);
  const message = outcomes.length > 0
    ? `${outcomes.length} elementary mechanistic pathway${outcomes.length === 1 ? '' : 's'} matched with 100% mass & charge conservation`
    : reactants.length === 1
      ? 'No unimolecular C3L reaction matched this single species; add a nucleophile, base, acid, or dienophile in Reagent B (or inspect its tautomers & FMO reactivity below).'
      : 'No single-step elementary C3L reaction matched this reactant pair under standard valence & orbital constraints.';

  return { reactants, outcomes, fmo, message };
}

function constOutcomesPush(
  arr: ReactionOutcome[],
  rx: ReactionDecl,
  cleanMol: Mol,
  fragments: Mol[],
  atomBalanced: boolean,
  chargeBalanced: boolean,
) {
  arr.push({
    id: arr.length,
    ruleName: rx.name,
    reactionClass: rx.reactionClass || rx.set,
    reversible: rx.reversible,
    stereo: rx.stereo,
    barrier: rx.barrier,
    note: rx.note,
    productMol: cleanMol,
    productFragments: fragments.map(f => ({
      mol: f,
      smiles: toSmiles(f),
      formula: molFormula(f),
      name: namesFor(f)[0]?.name || iupacName(f),
    })),
    combinedSmiles: fragments.map(f => toSmiles(f)).join('.'),
    atomBalanced,
    chargeBalanced,
  });
}
