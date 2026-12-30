/* C3 v2.0 Runtime — binds the C3L v2.0 Universal Chemistry Language to the chemistry kernel
   (OpenSMILES, SELFIES, C3InChI, SMARTS, Hückel MO, QSAR descriptors) and to the original
   Chem3D primitives (Lewis/ionic builder, IUPAC segmenter), loads the C3L modules and
   exposes the single resolution entry point the whole app uses. */
import { C3L, StageMiss, normName, type CompoundEntry } from '../lang/c3l';
import {
  Mol, ChemError, parseSmiles, toSmiles, canonKey, molFormula, parseComposition,
  isMolecularFormula, normalizeFormula, registerElement, en as enOf, elementOf,
  aromaticRings, ringCount, fromLegacyGraph, toLegacyGraph, ringBondFlags,
  hybridization, molecularWeight, exactMass, unsaturation, oxidationStates,
  wienerIndex, morganFingerprint, tanimoto, type LegacyGraph,
} from './chem';
import { parseCondensed } from './condensed';
import { hasSmarts, countSmarts, matchSmarts } from './smarts';
import { toSelfies, parseSelfies, toC3Inchi, parseC3Inchi, toStructureKey, computeDescriptors } from './identifiers';
import { solveHuckel } from './huckel';
import '../legacy/chemcore.js';
import '../legacy/iupac-addon.js';
import { coreSrc, namesSrc, resonanceSrc, effectsSrc, isomersSrc, reactionsSrc, spectroscopySrc } from '../c3l/sources.generated';

export interface AtomRef { mol: Mol; i: number }
export interface Structure { mol?: Mol | null; graph?: LegacyGraph; name?: string; note?: string; entry?: CompoundEntry }
export interface Resolution {
  ok: boolean; input: string; stage?: string; mol?: Mol; graph?: LegacyGraph;
  name?: string; note?: string; entry?: CompoundEntry; error?: string; trace: { stage: string; note: string }[];
}

const Legacy = (): any => (globalThis as any).Chem3DCore;
export const lang = new C3L();
const ref = (a: AtomRef) => { if (!a || !(a.mol instanceof Mol)) throw new ChemError('expected an atom'); return a; };
export const asMol = (m: unknown): Mol => {
  if (m instanceof Mol) return m;
  if (m && (m as Structure).mol instanceof Mol) return (m as Structure).mol as Mol;
  if (typeof m === 'string') return parseSmiles(m);
  throw new ChemError('expected a molecule');
};
const wordy = (s: string) => /[a-z]{4,}/.test(s);
const squash = (s: string) => normName(s).replace(/sulph/g, 'sulf').replace(/[\s\-,']/g, '');
const fkey = (s: string) => normalizeFormula(s).replace(/[\s^]/g, '');

/* ── generic builtins ── */
lang
  .define('len', (x: any) => (x == null ? 0 : typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).length : x.length))
  .define('lower', (s: string) => String(s).toLowerCase())
  .define('upper', (s: string) => String(s).toUpperCase())
  .define('trim', (s: string) => String(s).trim())
  .define('starts_with', (s: string, p: string) => String(s).startsWith(p))
  .define('ends_with', (s: string, p: string) => String(s).endsWith(p))
  .define('slice', (s: any, a: number, b?: number) => s.slice(a, b ?? undefined))
  .define('replace', (s: string, a: string, b: string) => String(s).split(a).join(b))
  .define('matches', (s: string, re: string) => new RegExp(re).test(String(s)))
  .define('abs', (x: number) => Math.abs(x))
  .define('sqrt', (x: number) => Math.sqrt(x))
  .define('exp', (x: number) => Math.exp(x))
  .define('ln', (x: number) => Math.log(x))
  .define('log10', (x: number) => Math.log10(x))
  .define('round', (x: number, d = 0) => Math.round(x * 10 ** d) / 10 ** d)
  .define('str', (x: unknown) => String(x))
  .define('keys', (r: object) => Object.keys(r))
  .define('contains', (xs: any, x: any) => (xs ? xs.includes(x) : false))
  .define('sort', (xs: any[]) => [...xs].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)))
  .define('join', (xs: any[], sep = ', ') => xs.join(sep))
  .define('zip', (a: any[], b: any[]) => Array.from({ length: Math.min(a.length, b.length) }, (_, i) => [a[i], b[i]]))
  .define('enumerate', (xs: any[]) => xs.map((x, i) => ({ index: i, value: x })))
  .define('flat_map', (xs: any[], fn: (x: any) => any[]) => xs.flatMap(x => fn(x)))
  .define('group_by', (xs: any[], fn: (x: any) => string) => {
    const out: Record<string, any[]> = {};
    for (const x of xs) { const k = String(fn(x)); (out[k] ||= []).push(x); }
    return out;
  })
  .define('min2', (a: number, b: number) => Math.min(a, b))
  .define('max2', (a: number, b: number) => Math.max(a, b))
  .define('unit', (val: number, from: string, to: string) => {
    const kJPerKcal = 4.184, eVPerKcal = 1 / 23.060548;
    let kcal = val;
    if (from === 'kJ/mol') kcal = val / kJPerKcal;
    else if (from === 'eV') kcal = val / eVPerKcal;
    if (to === 'kJ/mol') return kcal * kJPerKcal;
    if (to === 'eV') return kcal * eVPerKcal;
    return kcal;
  });

/* ── chemistry primitives ── */
const ringCache = new WeakMap<Mol, boolean[]>();
const aroAtomCache = new WeakMap<Mol, Set<number>>();
function getAroSet(m: Mol): Set<number> {
  let s = aroAtomCache.get(m);
  if (!s) { s = new Set(aromaticRings(m).flat()); aroAtomCache.set(m, s); }
  return s;
}

lang
  .define('smiles', (s: string) => parseSmiles(s))
  .define('to_smiles', (m: unknown) => toSmiles(asMol(m)))
  .define('selfies', (s: string) => parseSelfies(s))
  .define('to_selfies', (m: unknown) => toSelfies(asMol(m)))
  .define('inchi', (s: string) => parseC3Inchi(s))
  .define('to_inchi', (m: unknown) => toC3Inchi(asMol(m)))
  .define('structure_key', (m: unknown) => toStructureKey(asMol(m)))
  .define('key', (m: unknown) => canonKey(asMol(m)))
  .define('same', (a: unknown, b: unknown) => canonKey(asMol(a)) === canonKey(asMol(b)))
  .define('formula', (m: unknown) => molFormula(asMol(m), false))
  .define('mw', (m: unknown) => molecularWeight(asMol(m)))
  .define('exact_mass', (m: unknown) => exactMass(asMol(m)))
  .define('unsaturation', (m: unknown) => unsaturation(asMol(m)))
  .define('oxidation_states', (m: unknown) => oxidationStates(asMol(m)))
  .define('wiener_index', (m: unknown) => wienerIndex(asMol(m)))
  .define('descriptors', (m: unknown) => computeDescriptors(asMol(m)))
  .define('tanimoto_sim', (a: unknown, b: unknown) => tanimoto(morganFingerprint(asMol(a)), morganFingerprint(asMol(b))))
  .define('matches_smarts', (m: unknown, pat: string) => hasSmarts(asMol(m), pat))
  .define('count_smarts', (m: unknown, pat: string) => countSmarts(asMol(m), pat))
  .define('find_smarts', (m: unknown, pat: string) => matchSmarts(asMol(m), pat))
  .define('huckel', (m: unknown) => solveHuckel(asMol(m)))
  .define('huckel_de', (m: unknown) => solveHuckel(asMol(m)).delocalizationEnergy)
  .define('homo', (m: unknown) => solveHuckel(asMol(m)).homo)
  .define('lumo', (m: unknown) => solveHuckel(asMol(m)).lumo)
  .define('homo_lumo_gap', (m: unknown) => solveHuckel(asMol(m)).homoLumoGap)
  .define('fukui_elec', (a: AtomRef) => solveHuckel(ref(a).mol).fukuiElectrophilic[a.i] ?? 0)
  .define('fukui_nuc', (a: AtomRef) => solveHuckel(ref(a).mol).fukuiNucleophilic[a.i] ?? 0)
  .define('fukui_rad', (a: AtomRef) => solveHuckel(ref(a).mol).fukuiRadical[a.i] ?? 0)
  .define('atoms', (m: unknown) => { const mol = asMol(m); return mol.atoms.map((_, i) => ({ mol, i })); })
  .define('bonds', (m: unknown) => { const mol = asMol(m); return mol.bonds.map(b => ({ a: { mol, i: b.a }, b: { mol, i: b.b }, order: b.order })); })
  .define('heavy_atoms', (m: unknown) => asMol(m).atoms.filter(a => a.el !== 'H').length)
  .define('net_charge', (m: unknown) => asMol(m).netCharge())
  .define('ring_count', (m: unknown) => ringCount(asMol(m)))
  .define('aromatic_rings', (m: unknown) => aromaticRings(asMol(m)).length)
  .define('element', (a: AtomRef) => ref(a).mol.atoms[a.i].el)
  .define('isotope', (a: AtomRef) => ref(a).mol.atoms[a.i].isotope ?? null)
  .define('hyb', (a: AtomRef) => hybridization(ref(a).mol, a.i))
  .define('aromatic_atom', (a: AtomRef) => getAroSet(ref(a).mol).has(a.i))
  .define('charge', (a: AtomRef) => ref(a).mol.atoms[a.i].charge)
  .define('hcount', (a: AtomRef) => ref(a).mol.atoms[a.i].h)
  .define('lone_pairs', (a: AtomRef) => ref(a).mol.lonePairs(a.i))
  .define('radical', (a: AtomRef) => ref(a).mol.radicals(a.i))
  .define('degree', (a: AtomRef) => ref(a).mol.degree(a.i))
  .define('pi_bonds', (a: AtomRef) => ref(a).mol.piCount(a.i))
  .define('in_ring', (a: AtomRef) => {
    const m = ref(a).mol;
    let f = ringCache.get(m); if (!f) ringCache.set(m, (f = ringBondFlags(m)));
    return m.adj[a.i].some(e => f![e.bond]);
  })
  .define('carbon_degree', (a: AtomRef) => ref(a).mol.adj[a.i].filter(e => a.mol.atoms[e.to].el === 'C').length)
  .define('vacant', (a: AtomRef) => { const m = ref(a).mol; return m.atoms[a.i].el !== 'H' && m.shell(a.i) <= m.shellTarget(a.i) - 2; })
  .define('incomplete', (a: AtomRef) => { const m = ref(a).mol; return m.shell(a.i) < m.shellTarget(a.i); })
  .define('en', (a: AtomRef | string) => (typeof a === 'string' ? enOf(a) : enOf(ref(a).mol.atoms[a.i].el)))
  .define('period', (a: AtomRef | string) => elementOf(typeof a === 'string' ? a : ref(a).mol.atoms[a.i].el).period);

/** set by the naming module (avoids a circular import): structure → generated IUPAC name, or null */
let nameCheck: ((mol: Mol) => string | null) | null = null;
export function setNameCheck(fn: (mol: Mol) => string | null) { nameCheck = fn; }

/** optimal-string-alignment distance: insert, delete, substitute or swap two neighbouring letters = 1 */
function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}

/* ── resolution stages (used by the `resolve` / `view` pipelines in core.c3l) ── */
let squashIndex: Map<string, CompoundEntry> | null = null, formulaIndex: Map<string, CompoundEntry> | null = null, keyIndex: Map<string, CompoundEntry[]> | null = null;
export function invalidateCompoundIndexes() {
  squashIndex = null; formulaIndex = null; keyIndex = null;
}
function buildIndexes() {
  squashIndex = new Map(); formulaIndex = new Map();
  for (const e of lang.compoundList) {
    if (e.category === 'formulas') { for (const n of e.names) formulaIndex.set(fkey(n), e); continue; }
    for (const n of e.names) if (!squashIndex.has(squash(n))) squashIndex.set(squash(n), e);
  }
}
export function lookupCompound(name: string): CompoundEntry | null {
  if (!squashIndex) buildIndexes();
  const direct = lang.compounds.get(normName(name));
  if (direct && direct.category !== 'formulas') return direct;
  return squashIndex!.get(squash(name)) || null;
}
/** curated names for a structure (reverse lookup by canonical key) */
export function namesFor(mol: Mol): CompoundEntry[] {
  if (!keyIndex) {
    keyIndex = new Map();
    for (const e of lang.compoundList) {
      if (e.category === 'formulas') continue;
      try {
        const k = canonKey(parseSmiles(e.smiles));
        const arr = keyIndex.get(k); if (arr) arr.push(e); else keyIndex.set(k, [e]);
      } catch { /* reported by the test-suite */ }
    }
  }
  return keyIndex.get(canonKey(mol)) || [];
}
const fromEntry = (e: CompoundEntry): Structure => ({ mol: parseSmiles(e.smiles), name: e.name, entry: e });

function removeAtom(mol: Mol, idx: number): Mol {
  const out = new Mol(), map = mol.atoms.map((_, i) => (i === idx ? -1 : i < idx ? i : i - 1));
  mol.atoms.forEach((a, i) => { if (i !== idx) out.addAtom(a.el, a.charge, a.h); });
  mol.bonds.forEach(b => { if (b.a !== idx && b.b !== idx) out.addBond(map[b.a], map[b.b], b.order); });
  return out;
}
function quietMol(text: string): Mol | null {
  const e = lookupCompound(text); if (e) return parseSmiles(e.smiles);
  try {
    const r = Legacy().fromName(text);
    if (!r || r.err) return null;
    const G = Legacy().resolve(r.src);
    return G.atoms ? fromLegacyGraph(G) : null;
  } catch { return null; }
}
/** a group with one open valence: { mol, at } */
function groupRadical(base: string): { mol: Mol; at: number } | null {
  const rows = (lang.tables.get('substituents') || []) as { name: string; smiles: string }[];
  const row = rows.find(r => squash(r.name) === squash(base));
  if (row) { const mol = parseSmiles(row.smiles); if (mol.atoms[0].h < 1) return null; mol.atoms[0].h -= 1; return { mol, at: 0 }; }
  if (!/yl$/.test(base)) return null;
  for (const alc of [base.replace(/yl$/, 'ol'), base.replace(/yl$/, 'anol'), base.replace(/an-(\d+)-yl$/, 'an-$1-ol')]) {
    const m = quietMol(alc); if (!m) continue;
    const oh = m.atoms.map((a, i) => (a.el === 'O' && a.h === 1 && m.degree(i) === 1 && m.atoms[m.adj[i][0].to].el === 'C' ? i : -1)).filter(i => i >= 0);
    if (oh.length !== 1) continue;
    const c = m.adj[oh[0]][0].to; return { mol: removeAtom(m, oh[0]), at: c > oh[0] ? c - 1 : c };
  }
  return null;
}
function species(input: string): Structure | null {
  const t = normName(input);
  let m = /^(.*?)[\s-]+(carbocation|cation|carbanion|anion|radical)$/.exec(t);
  if (m) {
    const kind = /cation/.test(m[2]) ? 1 : /anion/.test(m[2]) ? -1 : 0, g = groupRadical(m[1].trim());
    if (!g) throw new StageMiss(`"${m[1].trim()}" is not a group C3L can turn into a ${m[2]} (try e.g. allyl, benzyl, tert-butyl, propan-2-yl)`);
    g.mol.atoms[g.at].charge += kind;
    return { mol: g.mol, name: `${m[1].trim()} ${m[2]}` };
  }
  if ((m = /^(.*\S)\s+ion$/.exec(t))) { const e = lookupCompound(m[1]); if (e) return fromEntry(e); return species(m[1]); }
  if (/\s/.test(t)) return null;
  if ((m = /^(.+)oxide$/.exec(t))) {
    const alc = quietMol(m[1] + 'anol'); if (!alc) return null;
    const oh = alc.atoms.findIndex((a, i) => a.el === 'O' && a.h === 1 && alc.degree(i) === 1);
    if (oh < 0) return null; alc.atoms[oh].h = 0; alc.atoms[oh].charge = -1; return { mol: alc, name: t };
  }
  if ((m = /^(.+)ate$/.exec(t))) {
    const acid = quietMol(m[1] + 'ic acid'); if (!acid) return null;
    let n = 0;
    acid.atoms.forEach((a, i) => {
      if (a.el === 'O' && a.h === 1 && acid.degree(i) === 1) {
        const c = acid.adj[i][0].to;
        if (acid.adj[c].some(e => acid.atoms[e.to].el === 'O' && acid.bonds[e.bond].order === 2)) { a.h = 0; a.charge = -1; n++; }
      }
    });
    return n ? { mol: acid, name: t } : null;
  }
  return null;
}

lang
  .define('explicit_smiles', (input: string) => {
    const m = /^smiles:\s*(.+)$/i.exec(input); if (!m) return null;
    try { return { mol: parseSmiles(m[1]) }; } catch (e) { throw new StageMiss((e as Error).message, true); }
  })
  .define('explicit_selfies', (input: string) => {
    const m = /^selfies:\s*(.+)$/i.exec(input); if (!m) return null;
    try { return { mol: parseSelfies(m[1]) }; } catch (e) { throw new StageMiss((e as Error).message, true); }
  })
  .define('explicit_inchi', (input: string) => {
    const s = input.trim();
    if (!/^C3InChI=1S\//i.test(s)) return null;
    try { return { mol: parseC3Inchi(s) }; } catch (e) { throw new StageMiss((e as Error).message, true); }
  })
  .define('compound', (input: string) => { const e = lookupCompound(input); return e ? fromEntry(e) : null; })
  .define('curated_formula', (input: string) => { if (!formulaIndex) buildIndexes(); const e = formulaIndex!.get(fkey(input)); return e ? fromEntry(e) : null; })
  .define('species', species)
  .define('condensed', (input: string) => { if (wordy(input) || /\s/.test(input.trim())) return null; const mol = parseCondensed(input); return mol ? { mol } : null; })
  .define('try_smiles', (input: string) => {
    const s = input.trim();
    if (!/^[A-Za-z0-9@+\-[\]()\\/%=#:.$<>]+$/.test(s) || isMolecularFormula(s)) return null;
    // Do not treat multi-token SELFIES `[C][=O]` (consecutive brackets >= 2 with SELFIES keywords or = inside brackets) as SMILES
    if (/^(\[[^\]]+\]){2,}$/.test(s) && (/\[(=|#)|Branch|Ring/.test(s) || !/^\[[A-Za-z0-9@+\-:]+\]\[[A-Za-z0-9@+\-:]+\]$/.test(s))) {
      try { return { mol: parseSmiles(s) }; } catch { return null; }
    }
    try { return { mol: parseSmiles(s) }; } catch { return null; }
  })
  .define('try_selfies', (input: string) => {
    const s = input.trim();
    if (!/^(\[[^\]]+\]){2,}$/.test(s)) return null;
    try { return { mol: parseSelfies(s) }; } catch { return null; }
  })
  .define('is_wordy', wordy)
  .define('is_plain_formula', (input: string) => !wordy(input) && parseComposition(input) !== null)
  .define('has_carbon', (input: string) => (parseComposition(input)?.counts.C || 0) > 0)
  .define('legacy_formula', (input: string) => {
    const G = Legacy().resolve(input);
    if (!G || !G.atoms) throw new StageMiss((G && G.err) || 'not a formula');
    return { graph: { atoms: G.atoms, bonds: G.bonds }, note: G.note };
  })
  .define('legacy_name', (input: string) => {
    const r = Legacy().fromName(input); if (!r || r.err) throw new StageMiss((r && r.err) || 'not a name');
    if (/spelling corrected/.test(r.note || '')) {
      const guess = String(r.name || '').trim(), a = normName(input).replace(/[^a-z0-9]/g, ''), b = guess.toLowerCase().replace(/[^a-z0-9]/g, '');
      const keyOf = (src: string): string => {
        try {
          if (/^smiles:/i.test(src)) return canonKey(parseSmiles(src.replace(/^smiles:/i, '')));
          const G = Legacy().resolve(src); return G && G.atoms ? canonKey(fromLegacyGraph(G)) : '?';
        } catch { return '?'; }
      };
      const again = guess ? Legacy().fromName(guess) : null;
      const exact = !!again && !again.err && !/spelling corrected/.test(again.note || '') && keyOf(again.src) !== '?' && keyOf(again.src) === keyOf(r.src);
      const d = editDistance(a, b);
      let agrees = true;
      const check = nameCheck;
      if (exact && check) {
        try {
          const own = check(parseSmiles(String(r.src).replace(/^smiles:/i, '')));
          if (own) {
            const o = own.toLowerCase().replace(/[^a-z]/g, ''), g = b.replace(/[^a-z]/g, '');
            agrees = editDistance(o, g) / Math.max(g.length, 1) <= 0.2;
          }
        } catch { agrees = true; }
      }
      if (!exact || !agrees || d > 2 || d / Math.max(a.length, 1) > 0.2) {
        throw new StageMiss(`"${input.trim()}" is not a recognised name.${exact && agrees ? ` The closest systematic name is "${guess}" — type it exactly if that is what you meant.` : ''}`);
      }
    }
    const G = Legacy().resolve(r.src); if (!G || !G.atoms) throw new StageMiss((G && G.err) || 'name could not be built');
    return { graph: { atoms: G.atoms, bonds: G.bonds }, note: r.note, name: r.name };
  });

/* ── load the C3L v2.0 modules ── */
lang.load(coreSrc, 'core.c3l');
lang.load(namesSrc, 'names.c3l');
lang.load(resonanceSrc, 'resonance.c3l');
lang.load(effectsSrc, 'effects.c3l');
lang.load(isomersSrc, 'isomers.c3l');
lang.load(reactionsSrc, 'reactions.c3l');
lang.load(spectroscopySrc, 'spectroscopy.c3l');
for (const [sym, e] of lang.decls.get('element') || []) registerElement(sym, { name: e.name as string, color: e.color as string, radius: e.radius as number });

/** Resolve any user text (name, formula, condensed formula, SMILES, SELFIES, C3InChI) through a C3L pipeline. */
export function resolve(input: string, pipeline: 'resolve' | 'view' = 'resolve'): Resolution {
  const text = (input || '').trim();
  if (!text) return { ok: false, input: text, error: 'Type a name, a formula, SMILES, SELFIES or C3InChI.', trace: [] };
  if (text.length > 800) return { ok: false, input: text, error: 'Input is too long.', trace: [] };
  let r;
  try { r = lang.runPipeline(pipeline, { input: text }); }
  catch (e) { return { ok: false, input: text, error: (e as Error).message, trace: [] }; }
  if (r.value) {
    const s = r.value as Structure;
    let mol = s.mol || undefined;
    try { if (!mol && s.graph) mol = fromLegacyGraph(s.graph); } catch { /* viewer-only structure */ }
    return { ok: true, input: text, stage: r.stage || undefined, mol, graph: s.graph, name: s.name, note: s.note, entry: s.entry, trace: r.trace };
  }
  const notes = r.trace.filter(t => t.note);
  const pick = notes.find(t => /SMILES/.test(t.stage) && /SMILES "/.test(t.note))
    || notes.find(t => t.stage === 'species name')
    || notes.find(t => (wordy(text) ? /name/ : /formula/).test(t.stage))
    || notes[notes.length - 1];
  return { ok: false, input: text, error: pick ? pick.note : `Could not read "${text}" as a name, formula, SMILES, SELFIES or C3InChI.`, trace: r.trace };
}

/** Bridge used by the original 3D modules (replaces their ad-hoc name/formula switch). */
export function resolveForViewer(text: string): { atoms: LegacyGraph['atoms']; bonds: LegacyGraph['bonds']; note?: string } | { err: string } {
  const r = resolve(text, 'view');
  if (!r.ok) return { err: r.error || 'Could not read that input.' };
  const g = r.graph || toLegacyGraph(r.mol!);
  return { atoms: g.atoms.map(a => ({ ...a })), bonds: g.bonds.map(b => [b[0], b[1], b[2]] as [number, number, number]), note: r.note || (r.entry ? r.entry.name : r.name) };
}
export function describe(mol: Mol): { formula: string; smiles: string; names: string[] } {
  return { formula: molFormula(mol), smiles: toSmiles(mol), names: namesFor(mol).flatMap(e => e.names) };
}
