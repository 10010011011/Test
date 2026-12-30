/* IUPAC substitutive names for generated structures (acyclic and monocyclic carbocyclic parents,
   C/H/N/O/S/halogen). Returns null — never a guess — when a structure is outside this scope. */
import { Mol, findRings, ringCount, implicitH, ringBondFlags } from './chem';
import { lang, setNameCheck } from './runtime';

const STEM = ['', 'meth', 'eth', 'prop', 'but', 'pent', 'hex', 'hept', 'oct', 'non', 'dec', 'undec', 'dodec', 'tridec', 'tetradec'];
const MULT = ['', '', 'di', 'tri', 'tetra', 'penta', 'hexa', 'hepta', 'octa', 'nona', 'deca'];
const BIS = ['', '', 'bis', 'tris', 'tetrakis', 'pentakis', 'hexakis'];
const HAL: Record<string, string> = { F: 'fluoro', Cl: 'chloro', Br: 'bromo', I: 'iodo' };
const RETAINED_GROUP: Record<string, string> = { '1-methylethyl': 'propan-2-yl', '1-methylpropyl': 'butan-2-yl', '1,1-dimethylethyl': 'tert-butyl', '1-methylethylidene': 'propan-2-ylidene' };
const SUFFIX: Record<string, [string, string]> = { acid: ['oic acid', 'carboxylic acid'], amide: ['amide', 'carboxamide'], nitrile: ['nitrile', 'carbonitrile'], aldehyde: ['al', 'carbaldehyde'], ketone: ['one', ''], alcohol: ['ol', ''], thiol: ['thiol', ''], amine: ['amine', ''] };
const SENIOR = ['acid', 'ester', 'amide', 'nitrile', 'aldehyde', 'ketone', 'alcohol', 'thiol', 'amine'];
class Unsupported extends Error {}
const no = (why: string): never => { throw new Unsupported(why); };

/** Functional classes present in a molecule (ids of the C3L `principal_groups` table). Works for any structure. */
export function functionalGroups(mol: Mol): string[] {
  const out = new Set<string>(), ring = ringBondFlags(mol);
  const el = (i: number) => mol.atoms[i].el, ord = (b: number) => mol.bonds[b].order;
  mol.atoms.forEach((a, i) => {
    const nb = mol.adj[i];
    if (a.el === 'C') {
      const dO = nb.some(e => el(e.to) === 'O' && ord(e.bond) === 2), oh = nb.some(e => el(e.to) === 'O' && ord(e.bond) === 1 && mol.atoms[e.to].h > 0);
      const oc = nb.some(e => el(e.to) === 'O' && ord(e.bond) === 1 && mol.atoms[e.to].h === 0 && mol.atoms[e.to].charge === 0), n = nb.some(e => el(e.to) === 'N' && ord(e.bond) === 1);
      const hal = nb.some(e => HAL[el(e.to)]), cc = nb.filter(e => el(e.to) === 'C').length;
      if (dO) out.add(oh ? 'acid' : oc ? 'ester' : n ? 'amide' : hal ? 'acyl_halide' : cc >= 2 ? 'ketone' : 'aldehyde');
      else if (oh) out.add(nb.some(e => el(e.to) === 'C' && ord(e.bond) >= 2 && !isAromaticBond(mol, e.bond)) ? 'enol' : 'alcohol');
      if (nb.some(e => el(e.to) === 'N' && ord(e.bond) === 3)) out.add('nitrile');
      if (nb.some(e => el(e.to) === 'N' && ord(e.bond) === 2)) out.add('imine');
      for (const e of nb) if (el(e.to) === 'C' && e.to > i) { if (ord(e.bond) === 3) out.add('alkyne'); else if (ord(e.bond) === 2) out.add(isAromaticBond(mol, e.bond) ? 'arene' : 'alkene'); }
    } else if (a.el === 'O') {
      if (nb.some(e => el(e.to) === 'O')) out.add('peroxide');
      else if (a.h === 0 && nb.length === 2 && nb.every(e => el(e.to) === 'C' && !mol.adj[e.to].some(x => el(x.to) === 'O' && ord(x.bond) === 2))) out.add('ether');
    } else if (a.el === 'N') {
      if (a.charge === 1 && nb.some(e => el(e.to) === 'O' && mol.atoms[e.to].charge === -1)) out.add('nitro');
      else if (nb.every(e => ord(e.bond) === 1) && !nb.some(e => el(e.to) === 'C' && mol.adj[e.to].some(x => el(x.to) === 'O' && ord(x.bond) === 2))) out.add('amine');
    } else if (a.el === 'S') { if (a.h > 0) out.add('thiol'); else if (nb.length === 2 && nb.every(e => ord(e.bond) === 1)) out.add('sulfide'); }
    else if (HAL[a.el] && !nb.some(e => mol.adj[e.to].some(x => el(x.to) === 'O' && ord(x.bond) === 2))) out.add('halide');
  });
  void ring;
  if (!out.size) out.add('alkane');
  return [...out];
}
let aromCache: WeakMap<Mol, Set<number>> = new WeakMap();
function isAromaticBond(mol: Mol, bond: number): boolean {
  let set = aromCache.get(mol);
  if (!set) {
    set = new Set();
    for (const r of findRings(mol)) if (r.length === 6 && r.every(i => mol.atoms[i].el === 'C') && r.filter((a, k) => mol.bonds[mol.bondBetween(a, r[(k + 1) % 6])].order === 2).length === 3) r.forEach((a, k) => set!.add(mol.bondBetween(a, r[(k + 1) % 6])));
    aromCache.set(mol, set);
  }
  return set.has(bond);
}
export function principalGroup(mol: Mol): { id: string; label: string } {
  const table = (lang.tables.get('principal_groups') || []) as { id: string; label: string; seniority: number }[];
  const present = functionalGroups(mol);
  const best = table.filter(r => present.includes(r.id)).sort((a, b) => b.seniority - a.seniority)[0];
  return best ? { id: best.id, label: best.label } : { id: 'alkane', label: 'alkane' };
}

interface Prefix { loc: number; name: string; complex: boolean }
const alphaKey = (n: string) => n.replace(/^(tert|sec)-/, '').replace(/[^a-z]/g, '');
function prefixText(ps: Prefix[], cite: boolean): string {
  const groups = new Map<string, Prefix[]>();
  ps.forEach(p => { const g = groups.get(p.name); if (g) g.push(p); else groups.set(p.name, [p]); });
  const parts = [...groups.entries()].sort((a, b) => (alphaKey(a[0]) < alphaKey(b[0]) ? -1 : 1)).map(([name, g]) => {
    const cx = g[0].complex, mult = g.length > 1 ? (cx ? BIS[g.length] : MULT[g.length]) : '';
    return (cite ? g.map(x => x.loc).sort((a, b) => a - b).join(',') + '-' : '') + mult + (cx ? `(${name})` : name);
  });
  return parts.reduce((s, p) => s + (s && /^\d/.test(p) ? '-' : '') + p, '');
}
function unsatText(stem: string, enes: number[], ynes: number[], cite: boolean, tail: string): string {
  const vowel = /^[aeiouy]/.test(tail), E = tail === '' || !vowel ? 'e' : '';
  if (!enes.length && !ynes.length) return stem + 'an' + E + tail;
  let s = stem + (enes.length > 1 || (!enes.length && ynes.length > 1) ? 'a' : '');
  const part = (locs: number[], w: string) => (cite ? `-${[...locs].sort((a, b) => a - b).join(',')}-` : '') + MULT[locs.length] + w;
  if (enes.length) s += part(enes, 'en');
  if (ynes.length) s += part(ynes, 'yn');
  return s + E + tail;
}
const cmp = (a: number[], b: number[]) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] ?? -1e9) - (b[i] ?? -1e9); if (d) return d; } return 0; };

let lastLocants: Map<number, number> = new Map();
export function iupacName(mol: Mol): string | null {
  try { return nameMol(mol); } catch (e) { if (e instanceof Unsupported) return null; throw e; }
}
/** name plus the locant of every parent-chain / ring atom (for stereodescriptors such as 2R,3S) */
export function iupacNameWithLocants(mol: Mol): { name: string; locants: Map<number, number> } | null {
  try { lastLocants = new Map(); const name = nameMol(mol); return { name, locants: /\s/.test(name) && / \S+ate$/.test(name) ? new Map() : lastLocants }; } catch (e) { if (e instanceof Unsupported) return null; throw e; }
}

function nameMol(mol: Mol): string {
  const A = mol.atoms, el = (i: number) => A[i].el, ord = (a: number, b: number) => mol.bonds[mol.bondBetween(a, b)].order, nbs = (i: number) => mol.adj[i].map(e => e.to);
  if (!A.some(a => a.el === 'C')) no('no carbon');
  if (mol.components().length !== 1) no('several fragments');
  const nitroN = new Set<number>(), nitroO = new Set<number>();
  A.forEach((a, i) => { if (a.el === 'N' && a.charge === 1) { const os = nbs(i).filter(o => el(o) === 'O'); if (os.length === 2 && nbs(i).length === 3 && os.some(o => A[o].charge === -1)) { nitroN.add(i); os.forEach(o => nitroO.add(o)); } } });
  A.forEach((a, i) => {
    if (!['C', 'N', 'O', 'S', 'F', 'Cl', 'Br', 'I'].includes(a.el)) no('element');
    if (a.charge !== 0 && !nitroN.has(i) && !nitroO.has(i)) no('charged');
    if (a.h !== implicitH(a.el, a.charge, mol.bondSum(i))) no('open shell');
  });
  const rc = ringCount(mol); if (rc > 1) no('polycyclic');
  const ring = rc ? findRings(mol)[0] : null;
  if (ring && !ring.every(i => el(i) === 'C')) no('heterocycle');
  const inRing = A.map((_, i) => !!ring && ring.includes(i));
  const aromatic = !!ring && ring.length === 6 && ring.filter((a, k) => ord(a, ring[(k + 1) % 6]) === 2).length === 3;
  // ── per-atom perception ──
  const dO = (c: number) => nbs(c).filter(x => el(x) === 'O' && ord(c, x) === 2), OH = (c: number) => nbs(c).filter(x => el(x) === 'O' && ord(c, x) === 1 && A[x].h === 1);
  const OR = (c: number) => nbs(c).filter(x => el(x) === 'O' && A[x].h === 0 && !nitroO.has(x) && nbs(x).length === 2 && ord(c, x) === 1), NS = (c: number) => nbs(c).filter(x => el(x) === 'N' && !nitroN.has(x) && ord(c, x) === 1);
  const CN = (c: number) => nbs(c).filter(x => el(x) === 'C');
  A.forEach((a, i) => {
    if (a.el === 'O' && !nitroO.has(i) && !nbs(i).every(x => el(x) === 'C')) no('O–heteroatom bond');
    if (a.el === 'N' && !nitroN.has(i)) { if (!nbs(i).every(x => el(x) === 'C')) no('N–heteroatom bond'); if (nbs(i).some(x => ord(i, x) === 2)) no('imine'); }
    if (a.el === 'S' && (!nbs(i).every(x => el(x) === 'C' && ord(i, x) === 1) || nbs(i).length + a.h !== 2)) no('sulfur');
    if (a.el === 'C' && (dO(i).length > 1 || (dO(i).length === 1 && OH(i).length + OR(i).length + NS(i).length > 1))) no('carbonic acid derivative');
    if (a.el === 'C' && dO(i).length === 1 && nbs(i).some(x => HAL[el(x)])) no('acyl halide');
  });
  const cls = (c: number): string | null => {
    if (el(c) !== 'C') return null;
    if (nbs(c).some(x => el(x) === 'N' && ord(c, x) === 3)) return 'nitrile';
    if (!dO(c).length) return null;
    if (OH(c).length) return 'acid'; if (OR(c).length) return 'ester'; if (NS(c).length) return 'amide';
    return CN(c).length >= 2 ? 'ketone' : 'aldehyde';
  };
  const carbonyl = (c: number) => el(c) === 'C' && dO(c).length > 0;
  const amineN = A.map((a, i) => a.el === 'N' && !nitroN.has(i) && nbs(i).every(x => ord(i, x) === 1 && !carbonyl(x)));
  // ── esters: alkyl + alkanoate ──
  const esters = A.map((_, i) => i).filter(i => cls(i) === 'ester');
  if (esters.length > 1) no('polyester');
  if (esters.length === 1) {
    const c = esters[0], o = OR(c)[0], alk = nbs(o).find(x => x !== c)!;
    const cut = mol.clone(); cut.bonds = cut.bonds.filter(b => !((b.a === o && b.b === alk) || (b.a === alk && b.b === o))); cut.touch(); cut.atoms[o].h = 1;
    const part = (seed: number) => { const comp = cut.components().find(k => k.includes(seed))!, map = new Map<number, number>(), m = new Mol(); comp.forEach(i => map.set(i, m.addAtom(cut.atoms[i].el, cut.atoms[i].charge, cut.atoms[i].h))); cut.bonds.forEach(b => { if (map.has(b.a) && map.has(b.b)) m.addBond(map.get(b.a)!, map.get(b.b)!, b.order); }); return { m, at: map.get(seed)! }; };
    const acid = nameMol(part(c).m), ap = part(alk);
    ap.m.atoms[ap.at].h += 1;                                      // close the valence so the fragment is a normal molecule
    const g = groupOf(ap.m, ap.at);
    if (!/ic acid$/.test(acid)) no('ester of unusual acid');
    return `${g} ${acid.replace(/ic acid$/, 'ate')}`;
  }
  const present = new Set<string>();
  A.forEach((a, i) => { const k = cls(i); if (k) present.add(k); if (a.el === 'O' && a.h === 1 && !carbonyl(nbs(i)[0])) present.add('alcohol'); if (a.el === 'S' && a.h === 1) present.add('thiol'); if (amineN[i]) present.add('amine'); });
  const P = SENIOR.find(k => present.has(k)) || null;
  const terminalP = P === 'acid' || P === 'amide' || P === 'nitrile' || P === 'aldehyde';
  // principal nitrogen handling (N-substituents)
  const amines = A.map((_, i) => i).filter(i => amineN[i]);
  let nPrefixN = -1;
  if (P === 'amine') { const sub = amines.filter(n => nbs(n).length > 1); if (sub.length && amines.length > 1) no('several substituted amines'); if (sub.length) nPrefixN = sub[0]; }
  if (P === 'amide') { const ams = A.map((_, i) => i).filter(i => cls(i) === 'amide'); const sub = ams.filter(c => nbs(NS(c)[0]).length > 1); if (sub.length && ams.length > 1) no('several substituted amides'); if (sub.length) nPrefixN = NS(sub[0])[0]; }
  // does atom p (in the parent) carry the principal group?  returns how many
  const principalAt = (p: number, parentIsRing: boolean): number => {
    if (!P) return 0;
    if (terminalP) return parentIsRing ? nbs(p).filter(x => !inRing[x] && cls(x) === P && CN(x).length === 1).length : cls(p) === P ? 1 : 0;
    if (P === 'ketone') return cls(p) === 'ketone' || (parentIsRing && carbonyl(p)) ? 1 : 0;
    if (P === 'alcohol') return carbonyl(p) ? 0 : OH(p).length;
    if (P === 'thiol') return nbs(p).filter(x => el(x) === 'S' && A[x].h === 1).length;
    return nbs(p).filter(x => amineN[x] && (nPrefixN < 0 || x === nPrefixN)).length;
  };
  const chainOK = (i: number) => el(i) === 'C' && !inRing[i] && !(cls(i) === 'nitrile' && P !== 'nitrile');

  /** name of the substituent that starts at atom x and hangs off parent atom p */
  function prefixOf(x: number, p: number): { name: string; complex: boolean } {
    const e = el(x);
    if (HAL[e]) return { name: HAL[e], complex: false };
    if (e === 'O') {
      if (ord(x, p) === 2) return { name: 'oxo', complex: false };
      if (A[x].h === 1) return { name: 'hydroxy', complex: false };
      const r = nbs(x).find(y => y !== p)!; if (carbonyl(r)) no('acyloxy');
      const g = groupName(r, x), short: Record<string, string> = { methyl: 'methoxy', ethyl: 'ethoxy', propyl: 'propoxy', butyl: 'butoxy', phenyl: 'phenoxy', 'tert-butyl': 'tert-butoxy' };
      return short[g.name] ? { name: short[g.name], complex: false } : { name: (g.complex ? `(${g.name})` : g.name) + 'oxy', complex: true };
    }
    if (e === 'N') {
      if (nitroN.has(x)) return { name: 'nitro', complex: false };
      if (nbs(x).some(y => y !== p && carbonyl(y))) no('acylamino');
      const subs = nbs(x).filter(y => y !== p).map(y => groupName(y, x));
      if (!subs.length) return { name: 'amino', complex: false };
      return { name: prefixText(subs.map(s => ({ loc: 0, ...s })), false) + 'amino', complex: true };
    }
    if (e === 'S') { if (A[x].h === 1) return { name: 'sulfanyl', complex: false }; const g = groupName(nbs(x).find(y => y !== p)!, x); return { name: (g.complex ? `(${g.name})` : g.name) + 'sulfanyl', complex: true }; }
    return groupName(x, p, ord(x, p) === 2);
  }
  function collect(parent: number[], pos: Map<number, number>, skip: (x: number, p: number) => boolean): Prefix[] {
    const out: Prefix[] = [];
    parent.forEach(p => nbs(p).forEach(x => { if (pos.has(x) || skip(x, p)) return; out.push({ loc: pos.get(p)!, ...prefixOf(x, p) }); }));
    return out;
  }
  const multi = (path: number[], closed: boolean) => {
    const enes: number[] = [], ynes: number[] = [], n = path.length;
    for (let k = 0; k < (closed ? n : n - 1); k++) { const o = ord(path[k], path[(k + 1) % n]); if (o === 2) enes.push(k === n - 1 ? n * 10 : k + 1); if (o === 3) ynes.push(k === n - 1 ? n * 10 : k + 1); }
    return { enes, ynes };
  };
  /** substituent group rooted at carbon c, attached to `from` (-1: free valence) */
  function groupName(c: number, from: number, ylidene = false): { name: string; complex: boolean } {
    if (el(c) !== 'C') no('heteroatom-linked group');
    const others = CN(c).filter(x => x !== from);
    if (!inRing[c] && !others.length && !ylidene) {
      const k = cls(c);
      if (k === 'acid') return { name: 'carboxy', complex: false };
      if (k === 'nitrile') return { name: 'cyano', complex: false };
      if (k === 'aldehyde') return { name: 'formyl', complex: false };
      if (k === 'amide' && nbs(NS(c)[0]).length === 1) return { name: 'carbamoyl', complex: false };
      if (k) no('group');
    }
    if (inRing[c]) {
      const R = ring!, n = R.length, s = R.indexOf(c);
      const cands = [1, -1].map(d => R.map((_, k) => R[(((s + d * k) % n) + n) % n])).map(path => {
        const pos = new Map(path.map((a, k) => [a, k + 1] as [number, number])), u = aromatic ? { enes: [], ynes: [] } : multi(path, true);
        const ps = collect(path, pos, x => x === from);
        return { u, ps, key: [...u.enes, ...u.ynes].sort((a, b) => a - b).concat([99], ps.map(p => p.loc).sort((a, b) => a - b)) };
      }).sort((a, b) => cmp(a.key, b.key));
      const best = cands[0], un = best.u.enes.length + best.u.ynes.length > 0;
      const base = aromatic ? 'phenyl' : un ? unsatText('cyclo' + STEM[n], best.u.enes, best.u.ynes, true, '').replace(/e$/, '') + '-1-yl' : 'cyclo' + STEM[n] + 'yl';
      return { name: prefixText(best.ps, true) + base + (ylidene ? 'idene' : ''), complex: best.ps.length > 0 || un };
    }
    const seen = new Set<number>([c]), cur = [c], all: number[][] = [];
    const walk = () => { all.push([...cur]); for (const y of CN(cur[cur.length - 1])) if (y !== from && chainOK(y) && !seen.has(y)) { seen.add(y); cur.push(y); walk(); cur.pop(); seen.delete(y); } };
    walk();
    const scored = all.map(path => { const pos = new Map(path.map((a, k) => [a, k + 1] as [number, number])); const ps = collect(path, pos, x => x === from); return { path, ps, u: multi(path, false), key: [-path.length, -ps.length, ...ps.map(p => p.loc).sort((a, b) => a - b)] }; }).sort((a, b) => cmp(a.key, b.key));
    const b = scored[0], L = b.path.length, un = b.u.enes.length + b.u.ynes.length > 0;
    let base: string;
    if (!un) base = STEM[L] + 'yl';
    else if (L === 2) base = b.u.enes.length ? 'ethenyl' : 'ethynyl';
    else base = unsatText(STEM[L], b.u.enes, b.u.ynes, true, '').replace(/e$/, '') + '-1-yl';
    let name = prefixText(b.ps, L > 1) + base + (ylidene ? 'idene' : '');
    const kept = RETAINED_GROUP[name]; if (kept) name = kept;
    return { name, complex: kept ? /\d/.test(kept) : b.ps.length > 0 || (un && L > 2) };
  }

  const nSkip = (x: number, p: number): boolean => {
    void p;
    if (el(x) === 'O' && ord(x, p) === 2) return P === 'ketone' ? cls(p) === 'ketone' || inRing[p] : cls(p) === P;
    if (el(x) === 'O' && A[x].h === 1) return carbonyl(p) ? cls(p) === P : P === 'alcohol';
    if (el(x) === 'S' && A[x].h === 1) return P === 'thiol';
    if (el(x) === 'N' && ord(x, p) === 3) return P === 'nitrile';
    if (el(x) === 'N' && !nitroN.has(x)) return carbonyl(p) ? cls(p) === P : P === 'amine' && amineN[x] && (nPrefixN < 0 || x === nPrefixN);
    return false;
  };
  const nPrefixes = (attached: number): string => {
    if (nPrefixN < 0) return '';
    const subs = nbs(nPrefixN).filter(y => y !== attached && !carbonyl(y)).map(y => groupName(y, nPrefixN));
    const groups = new Map<string, number>(); subs.forEach(s => groups.set(s.name, (groups.get(s.name) || 0) + 1));
    return [...groups.entries()].sort((a, b) => (alphaKey(a[0]) < alphaKey(b[0]) ? -1 : 1)).map(([n, k]) => Array(k).fill('N').join(',') + '-' + (k > 1 ? MULT[k] : '') + (/\d/.test(n) ? `(${n})` : n)).join('-');
  };
  const finish = (name: string) => name.replace(/^benzenol$/, 'phenol').replace(/benzenecarboxylic acid$/, 'benzoic acid').replace(/benzenecarbaldehyde$/, 'benzaldehyde').replace(/benzenecarbonitrile$/, 'benzonitrile').replace(/benzenecarboxamide$/, 'benzamide').replace(/^benzenamine$/, 'aniline');

  // ── choose the parent ──
  const ringHasP = !!ring && !!P && ring.some(p => principalAt(p, true) > 0);
  if (ring && (!P || ringHasP)) {
    const R = ring, n = R.length;
    const cands: { path: number[]; ps: Prefix[]; pl: number[]; u: { enes: number[]; ynes: number[] }; key: number[] }[] = [];
    for (let s = 0; s < n; s++) for (const d of [1, -1]) {
      const path = R.map((_, k) => R[(((s + d * k) % n) + n) % n]), pos = new Map(path.map((a, k) => [a, k + 1] as [number, number]));
      const pl: number[] = []; path.forEach((p, k) => { for (let q = 0; q < principalAt(p, true); q++) pl.push(k + 1); });
      const u = aromatic ? { enes: [], ynes: [] } : multi(path, true);
      const ps = collect(path, pos, (x, p) => nSkip(x, p) || (terminalP && !inRing[x] && cls(x) === P && CN(x).length === 1));
      const alpha = [...ps].sort((a, b) => (alphaKey(a.name) < alphaKey(b.name) ? -1 : alphaKey(a.name) > alphaKey(b.name) ? 1 : a.loc - b.loc)).map(p => p.loc);
      cands.push({ path, ps, pl, u, key: [...pl, 99, ...[...u.enes, ...u.ynes].sort((a, b) => a - b), 99, ...u.enes, 99, ...ps.map(p => p.loc).sort((a, b) => a - b), 99, ...alpha] });
    }
    const b = cands.sort((a, c) => cmp(a.key, c.key))[0];
    const feats = b.ps.length + b.pl.length + b.u.enes.length + b.u.ynes.length, cite = feats > 1;
    const suf = P ? SUFFIX[P][terminalP ? 1 : 0] : '';
    const tail = P ? (cite ? `-${b.pl.join(',')}-` : '') + MULT[b.pl.length] + suf : '';
    const attached = nPrefixN >= 0 ? (P === 'amine' ? b.path.find(p => nbs(p).includes(nPrefixN))! : nbs(nPrefixN).find(y => carbonyl(y))!) : -1;
    const np = nPrefixes(attached), pre = prefixText(b.ps, cite);
    const core = aromatic ? 'benzene'.replace(/e$/, /^[aeiouy]/.test(tail.replace(/^-[\d,]+-/, '')) && !/^-/.test(tail) ? '' : 'e') + tail : unsatText('cyclo' + STEM[n], b.u.enes, b.u.ynes, cite, '').replace(/e$/, '') + (/^[aeiouy]/.test(tail) ? '' : 'e') + tail;
    lastLocants = new Map(b.path.map((a, k) => [a, k + 1] as [number, number]));
    return finish(np + (np && /^\d/.test(pre) ? '-' : '') + pre + core);
  }
  // acyclic parent chain: principal groups → multiple bonds → length → double bonds → lowest locants
  const starts = A.map((_, i) => i).filter(chainOK);
  if (!starts.length) no('no chain');
  const cands: { path: number[]; ps: Prefix[]; pl: number[]; u: { enes: number[]; ynes: number[] }; key: number[] }[] = [];
  for (const s of starts) {
    const seen = new Set<number>([s]), cur = [s];
    const walk = () => {
      const path = [...cur], pos = new Map(path.map((a, k) => [a, k + 1] as [number, number]));
      const pl: number[] = []; path.forEach((p, k) => { for (let q = 0; q < principalAt(p, false); q++) pl.push(k + 1); });
      const u = multi(path, false);
      cands.push({ path, ps: [], pl, u, key: [-pl.length, -(u.enes.length + u.ynes.length), -path.length, -u.enes.length, ...pl, 99, ...[...u.enes, ...u.ynes].sort((a, b) => a - b), 99, ...u.enes] });
      void pos;
      for (const y of CN(cur[cur.length - 1])) if (chainOK(y) && !seen.has(y)) { seen.add(y); cur.push(y); walk(); cur.pop(); seen.delete(y); }
    };
    walk();
  }
  cands.sort((a, c) => cmp(a.key, c.key));
  const top = cands.filter(c => cmp(c.key, cands[0].key) === 0).slice(0, 40).map(c => {
    const pos = new Map(c.path.map((a, k) => [a, k + 1] as [number, number])), ps = collect(c.path, pos, nSkip);
    const alpha = [...ps].sort((a, b) => (alphaKey(a.name) < alphaKey(b.name) ? -1 : alphaKey(a.name) > alphaKey(b.name) ? 1 : a.loc - b.loc)).map(p => p.loc);
    return { ...c, ps, key: [-ps.length, ...ps.map(p => p.loc).sort((a, b) => a - b), 99, ...alpha] };
  }).sort((a, c) => cmp(a.key, c.key));
  const b = top[0], L = b.path.length;
  if (P && !b.pl.length) no('principal group is not on a chain');
  const U = b.u.enes.length + b.u.ynes.length, S = terminalP ? 0 : b.pl.length;
  const cite = L === 1 ? false : L === 2 ? b.ps.length + S > 1 : L === 3 ? !(b.ps.length === 0 && S === 0 && U === 1) : true;
  const suf = P ? SUFFIX[P][0] : '';
  const tail = P ? (terminalP ? MULT[b.pl.length] + suf : (cite ? `-${b.pl.join(',')}-` : '') + MULT[b.pl.length] + suf) : '';
  const attached = nPrefixN >= 0 ? (P === 'amine' ? b.path.find(p => nbs(p).includes(nPrefixN))! : nbs(nPrefixN).find(y => carbonyl(y))!) : -1;
  if (nPrefixN >= 0 && attached === undefined) no('N-substituted group off the chain');
  const np = nPrefixes(attached), pre = prefixText(b.ps, cite);
  const stemTail = tail.replace(/^-[\d,]+-/, '');
  const core = unsatText(STEM[L], b.u.enes, b.u.ynes, cite && L > 2, '').replace(/e$/, '') + (/^[aeiouy]/.test(stemTail) && tail !== '' ? '' : 'e') + tail;
  lastLocants = new Map(b.path.map((a, k) => [a, k + 1] as [number, number]));
  return finish(np + (np && /^\d/.test(pre) ? '-' : '') + pre + core);
}

/** name of an alkyl-type group: the fragment `m` attached through atom `at` (used for esters) */
export function groupOf(m: Mol, at: number): string {
  // name the fragment as the corresponding alcohol-free substituent: attach a dummy parent and reuse the namer
  const probe = m.clone(), x = probe.addAtom('Cl', 0, 0);
  probe.atoms[at].h -= 1; probe.addBond(at, x, 1);
  const full = nameMol2(probe, at);
  return full;
}
function nameMol2(probe: Mol, at: number): string {
  // "chloro" derivative trick: R–Cl is named "<locants>chloro…"; the group name is derived from the hydrocarbon skeleton instead
  const rootedName = rooted(probe, at);
  if (!rootedName) throw new Unsupported('alkyl part');
  return rootedName;
}
function rooted(m: Mol, c: number): string | null {
  const el = (i: number) => m.atoms[i].el;
  const cl = m.adj[c].find(e => el(e.to) === 'Cl' && m.degree(e.to) === 1 && e.to === m.atoms.length - 1)!.to;
  const rest = m.atoms.map((_, i) => i).filter(i => i !== cl);
  if (!rest.every(i => el(i) === 'C') || ringCount(m) > 0) {
    if (ringCount(m) === 1 && rest.every(i => el(i) === 'C')) { const r = findRings(m)[0]; if (r.length === rest.length && r.includes(c)) { const arom = r.length === 6 && r.filter((a, k) => m.bonds[m.bondBetween(a, r[(k + 1) % 6])].order === 2).length === 3; return arom ? 'phenyl' : r.every((a, k) => m.bonds[m.bondBetween(a, r[(k + 1) % r.length])].order === 1) ? 'cyclo' + STEM[r.length] + 'yl' : null; } }
    return null;
  }
  const CNb = (i: number) => m.adj[i].filter(e => el(e.to) === 'C').map(e => e.to);
  const walk = (i: number, from: number): { len: number; path: number[] } => { let best = { len: 1, path: [i] }; for (const y of CNb(i)) if (y !== from) { const w = walk(y, i); if (w.len + 1 > best.len) best = { len: w.len + 1, path: [i, ...w.path] }; } return best; };
  const main = walk(c, -1), pos = new Map(main.path.map((a, k) => [a, k + 1] as [number, number]));
  const ps: Prefix[] = [];
  for (const p of main.path) for (const y of CNb(p)) if (!pos.has(y)) { if (CNb(y).length > 1) return null; ps.push({ loc: pos.get(p)!, name: 'methyl', complex: false }); }
  const L = main.path.length, enes: number[] = [], ynes: number[] = [];
  for (let k = 0; k < L - 1; k++) { const o = m.bonds[m.bondBetween(main.path[k], main.path[k + 1])].order; if (o === 2) enes.push(k + 1); if (o === 3) ynes.push(k + 1); }
  const un = enes.length + ynes.length > 0;
  const base = !un ? STEM[L] + 'yl' : L === 2 ? (enes.length ? 'ethenyl' : 'ethynyl') : unsatText(STEM[L], enes, ynes, true, '').replace(/e$/, '') + '-1-yl';
  const name = prefixText(ps, L > 1) + base;
  return RETAINED_GROUP[name] || name;
}

setNameCheck(iupacName);
