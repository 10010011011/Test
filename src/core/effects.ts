/* Electron-effects lab engine: compare 2–8 species inside one context declared in effects.c3l
   (carbocations / acids / bases / substituted arenes). Unrelated or unsupported sets are rejected with a reason. */
import { Mol, ChemError, canonKey, toSmiles, molFormula, parseSmiles, findRings, aromaticRings, hybridization, en } from './chem';
import { lang, resolve, namesFor } from './runtime';
import { resonanceOf } from './resonance';

export type EffectKind = 'resonance' | 'inductive' | 'hyperconjugation' | 'hybridization' | 'branching' | 'steric' | 'other';
export interface EffectNote { effect: EffectKind; text: string; value?: number; direction: 'raises' | 'lowers' | 'neutral' }
export interface SpeciesReport { input: string; label: string; smiles: string; formula: string; value: number; valueText: string; reference?: string; effects: EffectNote[]; mol: Mol; note?: string }
export interface EffectsResult { context: { id: string; title: string; scale: string; direction: string }; ranking: SpeciesReport[]; summary: string; alternatives: string[]; caution: string }
interface Ctx { name: string; order: number; analyzer: string; title: string; scale: string; direction: string }

/** all keys of a species: its own canonical key plus those of its resonance contributors */
function keysOf(mol: Mol): string[] {
  const keys = [canonKey(mol)];
  try { for (const c of resonanceOf(mol).contributors.slice(0, 24)) { const k = canonKey(c.mol); if (!keys.includes(k)) keys.push(k); } } catch { /* not a single Lewis structure */ }
  return keys;
}
type Row = Record<string, any>;
const indexes = new Map<string, Map<string, Row>>();
function index(table: string, column: string): Map<string, Row> {
  const id = table + '.' + column; let ix = indexes.get(id);
  if (!ix) { ix = new Map(); for (const row of (lang.tables.get(table) || []) as Row[]) { const k = canonKey(parseSmiles(row[column])); if (!ix.has(k)) ix.set(k, row); } indexes.set(id, ix); }
  return ix;
}
const find = (table: string, column: string, keys: string[]): Row | null => { const ix = index(table, column); for (const k of keys) { const r = ix.get(k); if (r) return r; } return null; };
const model = (feature: string): Row => ((lang.tables.get('cation_model') || []) as Row[]).find(r => r.feature === feature) || { value: 0, effect: 'other', text: feature };
const dist = (mol: Mol, from: number) => { const d = new Map<number, number>([[from, 0]]), q = [from]; for (let k = 0; k < q.length; k++) for (const e of mol.adj[q[k]]) if (!d.has(e.to)) { d.set(e.to, d.get(q[k])! + 1); q.push(e.to); } return d; };
const fmt = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v * 10) / 10);

/** Classify a substituent attached at `sub` to benzene ring atom `ringAtom` with Hammett σ_p, σ_m, σ_p+, σ_p- */
interface SubSig { name: string; sigmaP: number; sigmaM: number; sigmaPlus: number; sigmaMinus: number; effect: EffectKind }
function classifyRingSubstituent(mol: Mol, sub: number, ringAtom: number): SubSig | null {
  const a = mol.atoms[sub];
  const others = mol.adj[sub].filter(e => e.to !== ringAtom);
  if (a.el === 'N') {
    const hasNitroO = others.filter(e => mol.atoms[e.to].el === 'O').length >= 2;
    if (a.charge === 1 && hasNitroO) return { name: '−NO₂', sigmaP: 0.78, sigmaM: 0.71, sigmaPlus: 0.79, sigmaMinus: 1.27, effect: 'resonance' };
    if (a.charge === 0 && !others.some(e => mol.bonds[e.bond].order >= 2)) return { name: a.h >= 2 ? '−NH₂' : '−NR₂', sigmaP: -0.66, sigmaM: -0.16, sigmaPlus: -1.30, sigmaMinus: -0.66, effect: 'resonance' };
  }
  if (a.el === 'O' && a.charge === 0) {
    return a.h === 1
      ? { name: '−OH', sigmaP: -0.37, sigmaM: 0.12, sigmaPlus: -0.92, sigmaMinus: -0.37, effect: 'resonance' }
      : { name: '−OR', sigmaP: -0.27, sigmaM: 0.12, sigmaPlus: -0.78, sigmaMinus: -0.26, effect: 'resonance' };
  }
  if (a.el === 'F') return { name: '−F', sigmaP: 0.06, sigmaM: 0.34, sigmaPlus: -0.07, sigmaMinus: 0.06, effect: 'inductive' };
  if (a.el === 'Cl') return { name: '−Cl', sigmaP: 0.23, sigmaM: 0.37, sigmaPlus: 0.11, sigmaMinus: 0.23, effect: 'inductive' };
  if (a.el === 'Br') return { name: '−Br', sigmaP: 0.23, sigmaM: 0.39, sigmaPlus: 0.15, sigmaMinus: 0.25, effect: 'inductive' };
  if (a.el === 'I') return { name: '−I', sigmaP: 0.18, sigmaM: 0.35, sigmaPlus: 0.14, sigmaMinus: 0.27, effect: 'inductive' };
  if (a.el === 'C') {
    if (others.some(e => mol.bonds[e.bond].order === 3 && mol.atoms[e.to].el === 'N')) return { name: '−CN', sigmaP: 0.66, sigmaM: 0.56, sigmaPlus: 0.66, sigmaMinus: 1.00, effect: 'resonance' };
    if (others.filter(e => mol.atoms[e.to].el === 'F').length === 3) return { name: '−CF₃', sigmaP: 0.54, sigmaM: 0.43, sigmaPlus: 0.61, sigmaMinus: 0.65, effect: 'inductive' };
    if (others.some(e => mol.bonds[e.bond].order === 2 && mol.atoms[e.to].el === 'O')) {
      const hasOH = others.some(e => mol.bonds[e.bond].order === 1 && mol.atoms[e.to].el === 'O' && mol.atoms[e.to].h === 1);
      return hasOH
        ? { name: '−COOH', sigmaP: 0.45, sigmaM: 0.37, sigmaPlus: 0.42, sigmaMinus: 0.77, effect: 'resonance' }
        : { name: '−COR', sigmaP: 0.50, sigmaM: 0.38, sigmaPlus: 0.50, sigmaMinus: 0.84, effect: 'resonance' };
    }
    if (!others.some(e => mol.bonds[e.bond].order >= 2)) return { name: a.h === 3 ? '−CH₃' : '−R', sigmaP: -0.17, sigmaM: -0.07, sigmaPlus: -0.31, sigmaMinus: -0.17, effect: 'hyperconjugation' };
  }
  return null;
}

/** Check if a non-carbon formal charge is part of a neutral internal dipole (e.g. -N+(=O)[O-] or -S+([O-])) */
function isInternalDipoleAtom(mol: Mol, i: number): boolean {
  const a = mol.atoms[i];
  if (a.charge === 1 && (a.el === 'N' || a.el === 'S')) return mol.adj[i].some(e => mol.atoms[e.to].el === 'O' && mol.atoms[e.to].charge === -1);
  if (a.charge === -1 && a.el === 'O') return mol.adj[i].some(e => (mol.atoms[e.to].el === 'N' || mol.atoms[e.to].el === 'S') && mol.atoms[e.to].charge === 1);
  return false;
}

/* ── carbocations ── */
function cationForm(mol: Mol): { mol: Mol; c: number } | null {
  if (mol.netCharge() !== 1) return null;
  const pick = (m: Mol) => {
    const cs = m.atoms.map((a, i) => (a.el === 'C' && a.charge === 1 && m.shell(i) <= 6 ? i : -1)).filter(i => i >= 0);
    if (cs.length !== 1) return -1;
    const c = cs[0];
    const otherChargedOk = m.atoms.every((a, i) => i === c || a.charge === 0 || isInternalDipoleAtom(m, i));
    return otherChargedOk ? c : -1;
  };
  let c = pick(mol); if (c >= 0) return { mol, c };
  try { for (const k of resonanceOf(mol).contributors) { c = pick(k.mol); if (c >= 0) return { mol: k.mol, c }; } } catch { /* fall through */ }
  return null;
}
function analyzeCation(input: string, label: string, form: { mol: Mol; c: number }, keys: string[]): SpeciesReport {
  const { mol, c } = form, effects: EffectNote[] = [], rings = findRings(mol), arom = aromaticRings(mol, rings), sat = (lang.globals.get('cation_saturation') as number[]) || [1, 0.6, 0.45];
  const add = (feature: string, scale = 1, extra = '') => { const m = model(feature), v = m.value * scale; effects.push({ effect: m.effect, text: m.text + extra, value: Math.round(v * 10) / 10, direction: v > 0 ? 'raises' : v < 0 ? 'lowers' : 'neutral' }); return v; };
  const subs: { feature: string; value: number }[] = [];
  let nH = 0, nCC = 0, carbons = 0, aryls = 0, spCentre = false;
  const attachedArylRings: { ring: number[]; ipso: number }[] = [];
  for (const e of mol.adj[c]) {
    const x = e.to, a = mol.atoms[x], o = mol.bonds[e.bond].order;
    if (a.el === 'C') carbons++;
    if (o >= 2) { spCentre = true; subs.push({ feature: 'alkyl', value: model('alkyl').value }); continue; }
    if (a.el !== 'C') { if (mol.lonePairs(x) > 0 && model('donor_' + a.el).value) subs.push({ feature: 'donor_' + a.el, value: model('donor_' + a.el).value }); continue; }
    const others = mol.adj[x].filter(y => y.to !== c);
    const ar = arom.find(r => r.includes(x) && !r.includes(c));
    if (ar) { subs.push({ feature: 'aryl', value: model('aryl').value }); aryls++; attachedArylRings.push({ ring: ar, ipso: x }); }
    else if (others.some(y => mol.bonds[y.bond].order === 2 && mol.atoms[y.to].el === 'C')) subs.push({ feature: 'vinyl', value: model('vinyl').value });
    else if (others.some(y => mol.bonds[y.bond].order === 3 && mol.atoms[y.to].el === 'C')) subs.push({ feature: 'alkynyl', value: model('alkynyl').value });
    else if (others.some(y => mol.bonds[y.bond].order >= 2 && mol.atoms[y.to].el !== 'C') || (a.charge === 0 && others.some(y => mol.atoms[y.to].charge > 0 && mol.atoms[y.to].el === 'N'))) { subs.push({ feature: 'alkyl', value: model('alkyl').value }); effects.push({ effect: 'inductive', text: model('acceptor').text, value: model('acceptor').value, direction: 'lowers' }); }
    else if (rings.some(r => r.length === 3 && r.includes(x) && !r.includes(c))) subs.push({ feature: 'cyclopropyl', value: model('cyclopropyl').value });
    else { subs.push({ feature: 'alkyl', value: model('alkyl').value }); nH += a.h; nCC += others.filter(y => mol.atoms[y.to].el === 'C').length; }
  }
  subs.sort((p, q) => q.value - p.value);
  let score = effects.reduce((s, x) => s + (x.value || 0), 0);
  subs.forEach((s, k) => { score += add(s.feature, sat[Math.min(k, sat.length - 1)], k ? ` (×${sat[Math.min(k, sat.length - 1)]}: each further group helps less)` : ''); });

  // Substituent electronic effects on attached benzene rings (benzylic carbocations: σ+ at o/p, σm at m)
  for (const { ring, ipso } of attachedArylRings) {
    if (ring.length !== 6) continue;
    const idx = ring.indexOf(ipso);
    for (let step = 1; step <= 5; step++) {
      const ra = ring[(idx + step) % 6];
      const pos = step === 3 ? 'para' : (step === 2 || step === 4) ? 'meta' : 'ortho';
      for (const re of mol.adj[ra]) {
        if (ring.includes(re.to)) continue;
        const sig = classifyRingSubstituent(mol, re.to, ra);
        if (!sig) continue;
        const sVal = pos === 'meta' ? sig.sigmaM : sig.sigmaPlus;
        const delta = Math.round(-16 * sVal * 10) / 10;
        if (Math.abs(delta) >= 0.5) {
          score += delta;
          effects.push({
            effect: pos === 'meta' ? 'inductive' : sig.effect,
            text: `${pos}-${sig.name} on the phenyl ring (${delta > 0 ? 'donates electron density to stabilise' : 'withdraws electron density and destabilises'} the benzylic cation)`,
            value: delta,
            direction: delta > 0 ? 'raises' : 'lowers',
          });
        }
      }
    }
  }

  const ring = rings.find(r => r.includes(c));
  if (ring && ring.every(i => i === c || mol.piCount(i) > 0 || (mol.lonePairs(i) > 0 && mol.atoms[i].el !== 'C'))) {
    let e = 0; ring.forEach((i, k) => { const j = ring[(k + 1) % ring.length]; if (mol.bonds[mol.bondBetween(i, j)].order === 2) e += 2; }); ring.forEach(i => { if (i !== c && mol.piCount(i) === 0) e += 2; });
    if (!spCentre) { if (e % 4 === 2) score += add('aromatic', 1, ` — ${e} π electrons in a ${ring.length}-membered ring`); else if (e > 0) score += add('antiaromatic', 1, ` — ${e} π electrons in a ${ring.length}-membered ring`); }
  }
  if (spCentre) score += add(ring && arom.some(r => r.includes(c)) ? 'aryl_centre' : 'sp_centre');
  else effects.push({ effect: 'hybridization', text: 'cationic carbon is sp² with an empty p orbital (the usual, most favourable arrangement)', direction: 'neutral' });
  const d = dist(mol, c); let pull = 0; const pulled: string[] = [];
  d.forEach((k, i) => { if (k === 2 && en(mol.atoms[i].el) > 2.9) { pull += (en(mol.atoms[i].el) - 2.55) * model('pull_per_en').value; pulled.push(mol.atoms[i].el); } });
  if (pull) { effects.push({ effect: 'inductive', text: `${model('pull_per_en').text}: ${pulled.join(', ')}`, value: Math.round(pull * 10) / 10, direction: 'lowers' }); score += pull; }
  if (rings.filter(r => r.includes(c)).length >= 2 && mol.adj[c].every(e => rings.some(r => r.includes(e.to) && r.includes(c)))) score += add('bridgehead', rings.some(r => r.includes(c) && r.length <= 5) ? 1 : 0.3);
  if (aryls >= 3) score += add('crowding');
  if (nH + nCC > 0) effects.push({ effect: 'hyperconjugation', text: `${nH} α C–H and ${nCC} α C–C bond${nCC === 1 ? '' : 's'} can overlap with the empty p orbital`, direction: 'raises' });
  effects.push({ effect: 'branching', text: `${['methyl-type (no carbon substituent)', 'primary (1°)', 'secondary (2°)', 'tertiary (3°)'][Math.min(carbons, 3)]} cationic carbon`, direction: carbons ? 'raises' : 'neutral' });
  const ref = find('hydride_affinity', 'cation', keys);
  return { input, label, smiles: toSmiles(mol), formula: molFormula(mol), value: Math.round(score * 10) / 10, valueText: `score ${fmt(score)}`, reference: ref ? `gas-phase hydride-ion affinity ≈ ${ref.hia} kcal/mol (lower = more stable)` : undefined, effects, mol };
}

/** Hammett pKa fallback for substituted benzoic acids and substituted phenols not in the tabulated table */
function estimateSubstitutedAcid(mol: Mol): { pKa: number; reference: string; effects: EffectNote[] } | null {
  if (mol.netCharge() !== 0) return null;
  const rings = aromaticRings(mol).filter(r => r.length === 6 && r.every(i => mol.atoms[i].el === 'C'));
  if (rings.length !== 1) return null;
  const ring = rings[0];
  let kind: 'benzoic' | 'phenol' | null = null;
  let ipso = -1;
  for (const ra of ring) {
    for (const e of mol.adj[ra]) {
      if (ring.includes(e.to)) continue;
      const a = mol.atoms[e.to];
      if (a.el === 'C') {
        const others = mol.adj[e.to].filter(x => x.to !== ra);
        const hasCO = others.some(x => mol.bonds[x.bond].order === 2 && mol.atoms[x.to].el === 'O');
        const hasOH = others.some(x => mol.bonds[x.bond].order === 1 && mol.atoms[x.to].el === 'O' && mol.atoms[x.to].h === 1);
        if (hasCO && hasOH) { kind = 'benzoic'; ipso = ra; break; }
      }
    }
    if (kind === 'benzoic') break;
  }
  if (!kind) {
    for (const ra of ring) {
      for (const e of mol.adj[ra]) {
        if (ring.includes(e.to)) continue;
        const a = mol.atoms[e.to];
        if (a.el === 'O' && a.charge === 0 && a.h === 1 && mol.adj[e.to].length === 1) { kind = 'phenol'; ipso = ra; break; }
      }
      if (kind === 'phenol') break;
    }
  }
  if (!kind || ipso < 0) return null;

  const idx = ring.indexOf(ipso);
  const effects: EffectNote[] = [];
  let sigmaSum = 0;
  let subCount = 0;
  for (let step = 1; step <= 5; step++) {
    const ra = ring[(idx + step) % 6];
    const pos = step === 3 ? 'para' : (step === 2 || step === 4) ? 'meta' : 'ortho';
    for (const e of mol.adj[ra]) {
      if (ring.includes(e.to)) continue;
      const sig = classifyRingSubstituent(mol, e.to, ra);
      if (!sig) return null;
      subCount++;
      let sVal = pos === 'meta' ? sig.sigmaM : (kind === 'phenol' ? sig.sigmaMinus : sig.sigmaP);
      if (pos === 'ortho' && kind === 'benzoic') sVal += 0.35; // ortho effect on benzoic acids
      if (pos === 'ortho' && kind === 'phenol' && sig.name === '−NO₂') sVal -= 0.04; // intramolecular H-bond in o-nitrophenol
      sigmaSum += sVal;
      effects.push({
        effect: pos === 'meta' ? 'inductive' : sig.effect,
        text: `${pos}-${sig.name} (${sVal > 0 ? 'electron-withdrawing, stabilises conjugate base' : 'electron-donating, destabilises conjugate base'})`,
        direction: sVal > 0 ? 'raises' : 'lowers',
      });
    }
  }
  if (subCount === 0) return null;
  const pKa0 = kind === 'benzoic' ? 4.20 : 9.99;
  const rho = kind === 'benzoic' ? 1.00 : 2.23;
  const pKa = Math.round((pKa0 - rho * sigmaSum) * 100) / 100;
  return { pKa, reference: `Hammett σ estimate (${kind === 'benzoic' ? 'substituted benzoic acid' : 'substituted phenol'})`, effects };
}

/* ── acids and bases (one pKa table read in both directions) ── */
function protonationSite(base: Mol, acidKey: string): number {
  for (let i = 0; i < base.atoms.length; i++) { const t = base.clone(); t.atoms[i].h += 1; t.atoms[i].charge += 1; if (canonKey(t) === acidKey) return i; }
  return -1;
}
function acidBaseEffects(row: Row, asBase: boolean): EffectNote[] {
  const out: EffectNote[] = [], acid = parseSmiles(row.acid), base = parseSmiles(row.base), site = protonationSite(base, canonKey(acid));
  if (site < 0) return out;
  const el = base.atoms[site].el, anionic = base.atoms[site].charge < 0, word = asBase ? 'basicity' : 'acidity';
  let shared: string[] = [], lpDeloc = false, acidDeloc: string[] = [];
  try {
    const rb = resonanceOf(base).contributors.filter(c => c.weight !== 'minor');
    if (anionic) { const s = new Set<number>(); rb.forEach(c => c.mol.atoms.forEach((a, i) => { if (a.charge < 0 && base.atoms[i].charge >= 0) s.add(i); })); shared = [...s].map(i => base.atoms[i].el); }
    else lpDeloc = resonanceOf(base).contributors.some(c => c.mol.atoms[site].charge > base.atoms[site].charge && c.criteria[0].value === 0);
    if (!anionic) { const ra = resonanceOf(acid).contributors.filter(c => c.weight !== 'minor'); const s = new Set<number>(); ra.forEach(c => c.mol.atoms.forEach((a, i) => { if (a.charge > 0 && acid.atoms[i].charge <= 0) s.add(i); })); acidDeloc = [...s].map(i => acid.atoms[i].el); }
  } catch { /* no resonance analysis */ }
  if (shared.length) out.push({ effect: 'resonance', text: `negative charge of the conjugate base is delocalised onto ${shared.length} more atom${shared.length > 1 ? 's' : ''} (${shared.join(', ')})`, direction: asBase ? 'lowers' : 'raises' });
  else if (anionic) out.push({ effect: 'resonance', text: `none: the negative charge stays on ${el}`, direction: 'neutral' });
  if (lpDeloc) out.push({ effect: 'resonance', text: `the ${el} lone pair is delocalised into the neighbouring π system, so it is less available for a proton`, direction: asBase ? 'lowers' : 'raises' });
  if (acidDeloc.length) out.push({ effect: 'resonance', text: `the positive charge of the protonated form is shared with ${acidDeloc.join(', ')}`, direction: asBase ? 'raises' : 'lowers' });
  if (!anionic && !lpDeloc && !acidDeloc.length) out.push({ effect: 'resonance', text: 'none: the lone pair is localised', direction: 'neutral' });
  const d = dist(base, site), pulls: string[] = [];
  d.forEach((k, i) => { if (i !== site && k >= 2 && k <= 3 && ['F', 'Cl', 'Br', 'I'].includes(base.atoms[i].el)) pulls.push(`${base.atoms[i].el} (${k} bonds away)`); if (i !== site && k >= 1 && k <= 3 && base.atoms[i].charge > 0) pulls.push(`${base.atoms[i].el}⁺ (${k} bond${k > 1 ? 's' : ''} away)`); });
  if (pulls.length) out.push({ effect: 'inductive', text: `−I from ${pulls.join(', ')} withdraws electron density`, direction: asBase ? 'lowers' : 'raises' });
  const alkyl = base.adj[site].filter(e => base.atoms[e.to].el === 'C' && base.piCount(e.to) === 0);
  const alpha = alkyl.length === 1 && el !== 'N' ? base.adj[alkyl[0].to].filter(e => e.to !== site && base.atoms[e.to].el === 'C').length : 0;
  if (el === 'N' && alkyl.length) out.push({ effect: 'inductive', text: `+I from ${alkyl.length} alkyl group${alkyl.length > 1 ? 's' : ''} on nitrogen pushes electron density toward the lone pair`, direction: asBase ? 'raises' : 'lowers' });
  if (el === 'O' && anionic && alkyl.length && !shared.length) out.push({ effect: 'inductive', text: `+I from the alkyl group (α-carbon bears ${alpha} more carbon${alpha === 1 ? '' : 's'}) intensifies the charge on oxygen`, direction: asBase ? 'raises' : 'lowers' });
  if (!pulls.length && !alkyl.length) out.push({ effect: 'inductive', text: 'no significant inductive substituent nearby', direction: 'neutral' });
  const hyb = hybridization(base, site);
  if (el === 'C' || el === 'N') out.push({ effect: 'hybridization', text: `the lone pair sits on an ${hyb} ${el === 'C' ? 'carbon' : 'nitrogen'} (${hyb === 'sp' ? '50' : hyb === 'sp2' ? '33' : '25'}% s character${hyb === 'sp3' ? '' : ': held closer to the nucleus'})`, direction: hyb === 'sp3' ? 'neutral' : asBase ? 'lowers' : 'raises' });
  else out.push({ effect: 'other', text: `charge-bearing atom is ${el} (electronegativity ${en(el)}${['S', 'Cl', 'Br', 'I'].includes(el) ? '; large atom spreads the charge' : ''})`, direction: 'neutral' });
  if (el === 'N' && alkyl.length === 3) out.push({ effect: 'steric', text: 'three alkyl groups crowd the nitrogen: the protonated form is poorly solvated', direction: asBase ? 'lowers' : 'raises' });
  if (el === 'O' && anionic && alpha >= 2) { out.push({ effect: 'branching', text: `${alpha === 3 ? 'tertiary' : 'secondary'} alkoxide: branching at the α-carbon`, direction: asBase ? 'raises' : 'lowers' }); out.push({ effect: 'steric', text: 'bulky alkyl groups hinder solvation of the alkoxide', direction: asBase ? 'raises' : 'lowers' }); }
  void word;
  return out;
}

function eligibility(ctx: Ctx, input: string, label: string, mol: Mol, keys: string[]): SpeciesReport | string {
  const base = { input, label, smiles: toSmiles(mol), formula: molFormula(mol), mol };
  if (ctx.analyzer === 'carbocation') { const f = cationForm(mol); return f ? analyzeCation(input, label, f, keys) : 'not a carbocation (no carbon with a positive charge and an empty orbital)'; }
  if (ctx.analyzer === 'acid') {
    const r = find('acid_base', 'acid', keys);
    if (r) return { ...base, value: r.pKa, valueText: `pKa ≈ ${r.pKa}`, reference: `tabulated as ${r.name}`, effects: acidBaseEffects(r, false) };
    const est = estimateSubstitutedAcid(mol);
    if (est) return { ...base, value: est.pKa, valueText: `pKa ≈ ${est.pKa}`, reference: est.reference, effects: est.effects };
    return 'no tabulated aqueous pKa';
  }
  if (ctx.analyzer === 'base') { const r = find('acid_base', 'base', keys); return r ? { ...base, value: r.pKa, valueText: `pKaH ≈ ${r.pKa}`, reference: `conjugate acid: ${r.name}`, effects: acidBaseEffects(r, true) } : 'no tabulated pKaH (conjugate-acid pKa)'; }
  if (ctx.analyzer === 'arene') {
    const r = find('arene_substituents', 'arene', [keys[0]]);
    if (!r) return 'not a monosubstituted benzene with a tabulated σ+ constant';
    const effects: EffectNote[] = [{ effect: 'resonance', text: r.resonance, direction: /^\+M/.test(r.resonance) ? 'raises' : /^−M/.test(r.resonance) ? 'lowers' : 'neutral' }, { effect: 'inductive', text: r.inductive, direction: /^\+I/.test(r.inductive) ? 'raises' : /^−I/.test(r.inductive) ? 'lowers' : 'neutral' }];
    for (const part of String(r.other || '').split(';').map(s => s.trim()).filter(Boolean)) { const m = /^(hyperconjugation|hybridization|steric|branching):\s*(.*)$/.exec(part); if (m) effects.push({ effect: m[1] as EffectKind, text: m[2], direction: m[1] === 'hyperconjugation' ? 'raises' : m[1] === 'hybridization' ? 'lowers' : 'neutral' }); }
    effects.push({ effect: 'other', text: `directs incoming electrophiles ${r.directing}`, direction: 'neutral' });
    return { ...base, value: r.sigma, valueText: `σp⁺ = ${r.sigma > 0 ? '+' : ''}${r.sigma.toFixed(2)}`, reference: `substituent ${r.group}`, effects };
  }
  return 'unknown analyzer';
}

export function effectsContexts(): { id: string; title: string }[] { return (lang.kind('context') as Ctx[]).sort((a, b) => a.order - b.order).map(c => ({ id: c.name, title: c.title })); }

export function effectsLab(inputs: string[], contextId = 'auto'): EffectsResult {
  const items = inputs.map(s => (s || '').trim()).filter(Boolean);
  if (items.length < 2) throw new ChemError('Enter at least two species to compare.', 'count');
  if (items.length > 8) throw new ChemError(`A comparison takes 2 to 8 species; ${items.length} were entered.`, 'count');
  const species = items.map(input => {
    const r = resolve(input);
    if (!r.ok || !r.mol) throw new ChemError(`Could not read "${input}": ${r.error || 'unknown input'}`, 'unresolved');
    if (r.mol.components().length !== 1) throw new ChemError(`"${input}" is several separate species; enter single molecules or ions.`, 'unsupported');
    const curated = namesFor(r.mol);
    return { input, mol: r.mol, keys: keysOf(r.mol), label: r.entry ? r.entry.name : curated.length ? curated[0].name : r.name || input, note: r.note };
  });
  for (let i = 0; i < species.length; i++) for (let j = i + 1; j < species.length; j++) if (species[i].keys[0] === species[j].keys[0]) throw new ChemError(`"${species[i].input}" and "${species[j].input}" are the same species; a comparison needs different ones.`, 'duplicate');
  const contexts = (lang.kind('context') as Ctx[]).sort((a, b) => a.order - b.order);
  const table = contexts.map(ctx => ({ ctx, res: species.map(s => eligibility(ctx, s.input, s.label, s.mol, s.keys)) }));
  const fits = table.filter(t => t.res.every(r => typeof r !== 'string'));
  let chosen = contextId === 'auto' ? fits[0] : table.find(t => t.ctx.name === contextId);
  if (contextId !== 'auto' && !chosen) throw new ChemError(`Unknown comparison context "${contextId}".`, 'context');
  if (contextId === 'auto' && chosen && chosen.ctx.analyzer === 'acid' && fits.length > 1 && chosen.res.every(r => (r as SpeciesReport).value >= 35)) chosen = fits.find(t => t.ctx.analyzer !== 'acid')!;
  if (!chosen || !chosen.res.every(r => typeof r !== 'string')) {
    const member = species.map((s, i) => ({ s, in: table.filter(t => typeof t.res[i] !== 'string').map(t => t.ctx.name) }));
    const orphan = member.filter(m => !m.in.length);
    if (chosen) { const bad = species.map((s, i) => ({ s, r: chosen!.res[i] })).filter(x => typeof x.r === 'string'); throw new ChemError(`These cannot all be compared as ${chosen.ctx.name}: ${bad.map(b => `${b.s.label} — ${b.r}`).join('; ')}.`, 'unsupported'); }
    if (orphan.length) throw new ChemError(`No supported comparison covers ${orphan.map(o => o.s.label).join(', ')}: ${orphan.length > 1 ? 'they are' : 'it is'} not a carbocation, has no tabulated pKa / pKaH and is not a monosubstituted benzene with a known σ+ constant.`, 'unsupported');
    throw new ChemError(`These species do not share a comparison context — ${member.map(m => `${m.s.label}: ${m.in.join(' / ')}`).join('; ')}. Compare like with like (for example only carbocations, or only acids).`, 'unrelated');
  }
  const kind = chosen.ctx.analyzer, reports = (chosen.res as SpeciesReport[]).map((r, i) => ({ ...r, note: species[i].note }));
  reports.sort((a, b) => (kind === 'carbocation' || kind === 'base' ? b.value - a.value : a.value - b.value));
  const rel = reports.map((r, i) => (i === 0 ? r.label : (Math.abs(reports[i - 1].value - r.value) < (kind === 'carbocation' ? 3 : 0.05) ? ' ≈ ' : ' > ') + r.label)).join('');
  const caution = kind === 'carbocation' ? 'Qualitative additive model — it orders typical textbook cases but is not a calculated energy.' : kind === 'arene' ? 'σ⁺ describes the substituent at the para position; ortho effects and rates of specific reactions differ.' : 'Approximate aqueous values; pKa above ~16 or below ~0 are extrapolated and solvent-dependent.';
  return { context: { id: chosen.ctx.name, title: chosen.ctx.title, scale: chosen.ctx.scale, direction: chosen.ctx.direction }, ranking: reports, summary: `${chosen.ctx.direction[0].toUpperCase() + chosen.ctx.direction.slice(1)}: ${rel}`, alternatives: fits.filter(f => f !== chosen).map(f => f.ctx.name), caution };
}
