/* Isomerism lab engine: exhaustive constitutional isomers of a molecular formula (bounded, limits reported),
   curated positional/constitutional aromatic isomers for nitro and larger substituted rings,
   IUPAC / retained names, stereoisomers and the "isomer type" relation to a selected structure. */
import { Mol, ChemError, canonical, parseSmiles, toSmiles, formulaCounts, formulaText, parseComposition, isMolecularFormula, findRings, ringCount, aromaticRings, type Counts } from './chem';
import { lang, resolve, namesFor } from './runtime';
import { iupacNameWithLocants, functionalGroups, principalGroup } from './naming';
import { stereoisomers, smilesStereoHint, type StereoResult } from './stereo';

const VAL: Record<string, number> = { C: 4, N: 3, O: 2, S: 2, F: 1, Cl: 1, Br: 1, I: 1 };
export interface IsomerRecord {
  id: number; mol: Mol; smiles: string; key: string; name: string | null; common: string | null; display: string; locants: Map<number, number>;
  groups: string[]; principal: { id: string; label: string }; rings: number; skeleton: string; carbonSplit: string; tags: string[]; strained: boolean;
}
export interface IsomerSet {
  input: string; formula: string; counts: Counts; isomers: IsomerRecord[]; total: number; hiddenStrained: number; limit: string | null;
  selected: number; inputKind: 'formula' | 'structure'; resolvedAs?: string; stereoHint?: string; note?: string;
}
export type IsomerType = 'same' | 'ring' | 'functional' | 'skeleton' | 'metamer' | 'position';

/** Bare disubstituted aromatic family names that map to a default representative isomer */
const BARE_AROMATIC_FAMILIES: Record<string, string> = {
  nitrophenol: 'o-nitrophenol',
  nitroaniline: 'o-nitroaniline',
  dinitrobenzene: 'o-dinitrobenzene',
  chloronitrobenzene: 'o-chloronitrobenzene',
  nitrotoluene: 'o-nitrotoluene',
  'nitrobenzoic acid': 'o-nitrobenzoic acid',
  chlorophenol: 'o-chlorophenol',
  cresol: 'o-cresol',
  xylene: 'o-xylene',
  toluidine: 'o-toluidine',
  anisidine: 'o-anisidine',
  dihydroxybenzene: 'catechol',
  benzenediol: 'catechol',
};

function sameCounts(a: Counts, b: Counts): boolean {
  const ka = Object.keys(a).filter(k => a[k] > 0);
  const kb = Object.keys(b).filter(k => b[k] > 0);
  if (ka.length !== kb.length) return false;
  return ka.every(k => a[k] === b[k]);
}

function curatedNeutralIsomers(counts: Counts, selectedMol: Mol | null): Mol[] {
  const seen = new Map<string, Mol>();
  const push = (m: Mol) => {
    if (m.components().length !== 1 || m.netCharge() !== 0) return;
    if (m.atoms.some((_, i) => m.radicals(i) > 0)) return;
    if (!sameCounts(formulaCounts(m), counts)) return;
    const k = canonical(m, 300).key;
    if (!seen.has(k)) seen.set(k, m);
  };
  if (selectedMol) push(selectedMol);
  for (const entry of lang.compounds.values()) {
    try { push(parseSmiles(entry.smiles)); } catch { /* skip non-SMILES entries */ }
  }
  return [...seen.values()];
}

/** every connected multigraph with these heavy atoms whose valences are completed by exactly counts.H hydrogens */
export function enumerateSkeletons(counts: Counts, cap: number, budgetMs = 4000): { mols: Mol[]; limit: string | null } {
  const started = Date.now();
  const heavy: string[] = [];
  for (const el of Object.keys(counts).sort()) { if (el === 'H') continue; if (!VAL[el]) throw new ChemError(`Isomer enumeration supports C, H, N, O, S and halogens — not ${el}.`, 'unsupported'); for (let k = 0; k < counts[el]; k++) heavy.push(el); }
  const n = heavy.length, H = counts.H || 0, V = heavy.reduce((s, e) => s + VAL[e], 0);
  if (!n) throw new ChemError('The formula has no heavy atoms to arrange.', 'unsupported');
  if ((V - H) % 2 !== 0 || V - H < 2 * (n - 1) || H < 0) throw new ChemError(`No neutral closed-shell structure has the formula ${formulaText(counts)} (hydrogen count does not fit the valences).`, 'valence');
  const extra = (V - H) / 2 - (n - 1);
  const free = (m: Mol, i: number) => VAL[m.atoms[i].el] - m.bondSum(i);
  const seal = (m: Mol) => { m.atoms.forEach((a, i) => { a.h = free(m, i); }); return m; };
  let limit: string | null = null;
  const dedupe = (cands: Mol[]): Mol[] => {
    const seen = new Map<string, Mol>();
    let tick = 0;
    for (const m of cands) {
      const k = canonical(seal(m), 300).key; if (!seen.has(k)) seen.set(k, m);
      if (seen.size >= cap) { limit = `The search was stopped at ${cap} structures per growth step, so the list is incomplete.`; break; }
      if (++tick % 64 === 0 && Date.now() - started > budgetMs && seen.size >= 8) { limit = `This formula has very many isomers: the search used its ${budgetMs / 1000} s time budget, so the list is incomplete.`; break; }
    }
    return [...seen.values()];
  };
  const remaining = (m: Mol) => { const c: Record<string, number> = {}; heavy.forEach(e => { c[e] = (c[e] || 0) + 1; }); m.atoms.forEach(a => { c[a.el]--; }); return c; };
  let level: Mol[] = dedupe([...new Set(heavy)].map(e => { const m = new Mol(); m.addAtom(e); return m; }));
  for (let size = 1; size < n; size++) {
    const next: Mol[] = [];
    for (const m of level) { const rem = remaining(m); for (const e of Object.keys(rem)) if (rem[e] > 0) for (let i = 0; i < m.atoms.length; i++) if (free(m, i) >= 1) { const c = m.clone(); c.addBond(i, c.addAtom(e), 1); next.push(c); } }
    level = dedupe(next);
  }
  for (let u = 0; u < extra; u++) {
    const next: Mol[] = [];
    for (const m of level) for (let i = 0; i < n; i++) { if (free(m, i) < 1) continue; for (let j = i + 1; j < n; j++) { if (free(m, j) < 1) continue; const b = m.bondBetween(i, j); if (b >= 0 && m.bonds[b].order >= 3) continue; const c = m.clone(); if (b >= 0) c.bonds[b].order++; else c.addBond(i, j, 1); c.touch(); next.push(c); } }
    level = dedupe(next);
  }
  level.forEach(seal);
  return { mols: level.filter(m => m.atoms.every((_, i) => free(m, i) === 0 || m.atoms[i].h === free(m, i))), limit };
}

/** structures that cannot be isolated: small-ring alkynes / allenes and double bonds shared by two small rings */
function strain(mol: Mol): string[] {
  const out = new Set<string>(), rings = findRings(mol);
  for (const r of rings) {
    const n = r.length;
    r.forEach((a, k) => {
      const b = r[(k + 1) % n], o = mol.bonds[mol.bondBetween(a, b)].order;
      if (o === 3 && n < 8) out.add('triple bond in a small ring');
      if (o === 2 && n < 8 && mol.adj[a].filter(e => mol.bonds[e.bond].order === 2).length === 2) out.add('cumulated double bond in a small ring');
      if (o === 2 && n <= 5 && rings.filter(q => q !== r && q.length <= 5 && q.includes(a) && q.includes(b)).length) out.add('double bond shared by two small rings');
    });
  }
  mol.atoms.forEach((_, i) => { if (mol.adj[i].filter(e => mol.bonds[e.bond].order === 2).length === 2 && rings.some(r => r.length < 8 && r.includes(i))) out.add('cumulated double bond in a small ring'); });
  return [...out];
}
function carbonSkeleton(mol: Mol): { skeleton: string; split: string } {
  const map = new Map<number, number>(), sk = new Mol();
  mol.atoms.forEach((a, i) => { if (a.el === 'C') map.set(i, sk.addAtom('C')); });
  mol.bonds.forEach(b => { if (map.has(b.a) && map.has(b.b)) sk.addBond(map.get(b.a)!, map.get(b.b)!, 1); });
  return { skeleton: canonical(sk, 300).key, split: sk.components().map(c => c.length).sort((a, b) => b - a).join('+') };
}
const seniority = (id: string) => ((lang.tables.get('principal_groups') || []) as { id: string; seniority: number }[]).find(r => r.id === id)?.seniority ?? 0;

export function describeIsomer(mol: Mol, id: number): IsomerRecord {
  const canon = canonical(mol), named = iupacNameWithLocants(mol), curated = namesFor(mol), sk = carbonSkeleton(mol), st = strain(mol), groups = functionalGroups(mol);
  const common = curated.length ? curated[0].name : null, tags = [...st];
  if (groups.includes('enol')) tags.push('enol (tautomerises to the carbonyl compound)');
  if (mol.atoms.some((a, i) => a.el === 'C' && mol.adj[i].filter(e => mol.atoms[e.to].el === 'O' && mol.atoms[e.to].h === 1 && mol.bonds[e.bond].order === 1).length > 1 && !mol.adj[i].some(e => mol.bonds[e.bond].order === 2))) tags.push('geminal diol (hydrate)');
  const smiles = toSmiles(mol, canon.rank);
  return { id, mol, smiles, key: canon.key, name: named ? named.name : null, common, display: named ? named.name : common || `${principalGroup(mol).label}, ${ringCount(mol)} ring${ringCount(mol) === 1 ? '' : 's'} · ${smiles}`, locants: named ? named.locants : new Map(),
    groups, principal: principalGroup(mol), rings: ringCount(mol), skeleton: sk.skeleton, carbonSplit: sk.split, tags, strained: st.length > 0 };
}

export function isomerLab(input: string, opts: { includeStrained?: boolean } = {}): IsomerSet {
  const text = (input || '').trim();
  if (!text) throw new ChemError('Enter a molecular formula (C4H10O), a condensed formula ((CH3)3COH) or a name.', 'input');
  const maxHeavy = lang.setting('isomers', 'max_heavy_atoms', 10), cap = lang.setting('isomers', 'max_structures', 1200);
  let counts: Counts, selectedMol: Mol | null = null, inputKind: IsomerSet['inputKind'] = 'formula', resolvedAs: string | undefined, stereoHint: string | undefined, note: string | undefined;
  let hasChargeSeparated = false;

  const bareRep = BARE_AROMATIC_FAMILIES[text.toLowerCase()];
  const comp = !bareRep && isMolecularFormula(text) ? parseComposition(text) : null;
  if (comp && comp.charge === 0 && Object.keys(comp.counts).every(e => e === 'H' || VAL[e]) && Object.keys(comp.counts).some(e => e !== 'H')) {
    counts = comp.counts;
    const r = lang.call('curated_formula', text) as { mol?: Mol; name?: string } | null;
    if (r && r.mol) { selectedMol = r.mol; resolvedAs = r.name; }
  } else {
    const r = resolve(bareRep || text);
    if (!r.ok || !r.mol) throw new ChemError(r.error || `Could not read "${text}".`, 'input');
    if (r.mol.components().length > 1) throw new ChemError('This input is several separate species (for example a salt); enter a single molecule.', 'unsupported');
    if (r.mol.netCharge() !== 0 || r.mol.atoms.some(a => a.charge !== 0 && !(a.el === 'N' || a.el === 'O'))) throw new ChemError('Isomer enumeration is defined here for neutral molecules; this species carries a charge.', 'unsupported');
    if (r.mol.atoms.some((_, i) => r.mol!.radicals(i) > 0)) throw new ChemError('Isomer enumeration is defined here for closed-shell molecules; this species is a radical.', 'unsupported');
    hasChargeSeparated = r.mol.atoms.some(a => a.charge !== 0);
    counts = formulaCounts(r.mol); selectedMol = r.mol; inputKind = 'structure'; resolvedAs = r.name || (r.entry ? r.entry.name : undefined); note = bareRep ? `showing positional isomers of ${text}` : r.note;
    stereoHint = (r.entry && typeof r.entry.props.stereo === 'string' ? (r.entry.props.stereo as string) : undefined) || smilesStereoHint(r.mol) || (/^\((?:\d*)(Ra|Sa|R|S|E|Z)\)-/.exec(text)?.[1]);
  }

  const heavyN = Object.keys(counts).filter(e => e !== 'H').reduce((s, e) => s + counts[e], 0);
  const curated = curatedNeutralIsomers(counts, selectedMol);
  const isCuratedNitroFormula = inputKind === 'formula' && curated.length >= 2 && curated.some(m => m.atoms.some(a => a.charge !== 0));
  const isCuratedSubstitutedAromatic = inputKind === 'structure' && selectedMol !== null && aromaticRings(selectedMol).length > 0 && heavyN >= 8 && curated.length >= 2;
  const useCurated = hasChargeSeparated || isCuratedNitroFormula || isCuratedSubstitutedAromatic || (heavyN > maxHeavy && curated.length >= 2);

  let mols: Mol[];
  let limit: string | null = null;
  if (useCurated) {
    mols = curated;
    if (!note) {
      note = hasChargeSeparated || isCuratedNitroFormula
        ? `Curated positional and constitutional isomers for ${formulaText(counts)} (including charge-separated groups such as -NO2)`
        : `Curated positional and constitutional isomers for ${formulaText(counts)}`;
    }
  } else {
    if (heavyN > maxHeavy) throw new ChemError(`${formulaText(counts)} has ${heavyN} non-hydrogen atoms; the isomer search is limited to ${maxHeavy} (the number of isomers grows explosively beyond that).`, 'limit');
    const res = enumerateSkeletons(counts, cap, lang.setting('isomers', 'time_budget_ms', 4000));
    mols = res.mols;
    limit = res.limit;
  }

  let records = mols.map((m, i) => describeIsomer(m, i));
  const selKey = selectedMol ? canonical(selectedMol).key : null;
  const hidden = opts.includeStrained ? 0 : records.filter(r => r.strained && r.key !== selKey).length;
  if (!opts.includeStrained) records = records.filter(r => !r.strained || r.key === selKey);
  if (selKey && !records.some(r => r.key === selKey)) records.push(describeIsomer(selectedMol!, records.length));
  records.sort((a, b) => a.rings - b.rings || seniority(b.principal.id) - seniority(a.principal.id) || a.display.length - b.display.length || (a.display < b.display ? -1 : 1));
  records.forEach((r, i) => { r.id = i; });
  if (!records.length) throw new ChemError(`No stable neutral structure was found for ${formulaText(counts)}.`, 'valence');
  const selected = selKey ? Math.max(0, records.findIndex(r => r.key === selKey)) : 0;
  return { input: text, formula: formulaText(counts), counts, isomers: records, total: records.length, hiddenStrained: hidden, limit, selected, inputKind, resolvedAs, stereoHint, note };
}

export function isomerType(x: IsomerRecord, sel: IsomerRecord): IsomerType {
  if (x.key === sel.key) return 'same';
  if (x.rings !== sel.rings) return 'ring';
  if (x.principal.id !== sel.principal.id) return 'functional';
  if (x.skeleton !== sel.skeleton) return x.carbonSplit !== sel.carbonSplit && x.carbonSplit.includes('+') && sel.carbonSplit.includes('+') ? 'metamer' : 'skeleton';
  return 'position';
}
export type GroupMode = 'none' | 'type' | 'group' | 'rings' | 'skeleton';
export interface IsomerGroup { id: string; label: string; description: string; items: IsomerRecord[] }
export function groupIsomers(set: IsomerSet, selectedId: number, mode: GroupMode): IsomerGroup[] {
  const sel = set.isomers[selectedId] || set.isomers[0];
  if (mode === 'none') return [{ id: 'all', label: `All ${set.isomers.length} constitutional isomers`, description: '', items: set.isomers }];
  const groups = new Map<string, IsomerGroup>();
  const push = (id: string, label: string, description: string, r: IsomerRecord) => { let g = groups.get(id); if (!g) groups.set(id, (g = { id, label, description, items: [] })); g.items.push(r); };
  if (mode === 'type') {
    const types = (lang.tables.get('isomer_types') || []) as { id: string; label: string; description: string }[];
    for (const t of types) groups.set(t.id, { id: t.id, label: t.label, description: t.description, items: [] });
    for (const r of set.isomers) groups.get(isomerType(r, sel))!.items.push(r);
    return [...groups.values()].filter(g => g.items.length);
  }
  for (const r of set.isomers) {
    if (mode === 'group') push(r.principal.id, r.principal.label, 'principal functional group', r);
    else if (mode === 'rings') push(String(r.rings), r.rings === 0 ? 'Acyclic' : `${r.rings} ring${r.rings > 1 ? 's' : ''}`, 'ring count', r);
    else push(r.skeleton, `Carbon skeleton ${r.carbonSplit.replace(/\+/g, ' + ')} C`, r.skeleton === sel.skeleton ? 'same skeleton as the selected molecule' : 'carbon atoms per connected carbon fragment', r);
  }
  return [...groups.values()];
}

/** stereoisomers of one constitutional isomer, labelled with CIP descriptors and full names */
export function stereoFor(rec: IsomerRecord): StereoResult & { names: string[] } {
  const res = stereoisomers(rec.mol, rec.locants);
  const names = res.isomers.map(iso => {
    const base = rec.name || rec.common || rec.smiles;
    const undetermined = iso.descriptors.some(x => /[αβ]/.test(x));
    const d = undetermined ? [] : iso.descriptors.filter(Boolean).sort((a, b) => (parseInt(a) || 0) - (parseInt(b) || 0));
    if (undetermined) return (iso.relation ? `${iso.relation}-` : '') + base + (iso.relation ? '' : ` — stereoisomer ${res.isomers.indexOf(iso) + 1}`) + (iso.chiral ? '' : ' (achiral)');
    const tag = [iso.relation, iso.meso ? 'meso' : ''].filter(Boolean).join(', ');
    return (d.length ? `(${d.join(',')})-` : '') + base + (tag ? ` — ${tag}` : '');
  });
  return { ...res, names };
}

/** number of stereoisomers of every constitutional isomer (null when the set is too large to analyse quickly) */
export function stereoCounts(set: IsomerSet, maxRecords = 250): { perIsomer: Map<number, number>; total: number } | null {
  if (set.isomers.length > maxRecords) return null;
  const perIsomer = new Map<number, number>();
  for (const r of set.isomers) { let n = 1; try { const st = stereoisomers(r.mol, r.locants); n = st.limit ? 1 : Math.max(1, st.isomers.length); } catch { n = 1; } perIsomer.set(r.id, n); }
  return { perIsomer, total: [...perIsomer.values()].reduce((a, b) => a + b, 0) };
}
