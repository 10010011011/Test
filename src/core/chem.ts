/* ─────────────────────────────────────────────────────────────────────────────
   C3 Universal Kernel v2.0 — Molecular Graph, OpenSMILES, Isotopes, Stereo Marks,
   118-Element Periodic Table, Topological Indices & Morgan ECFP-4 Fingerprints.
   ───────────────────────────────────────────────────────────────────────────── */

export class ChemError extends Error {
  code: string;
  constructor(message: string, code = 'chem') { super(message); this.code = code; this.name = 'ChemError'; }
}

export interface ElementInfo {
  sym: string; z: number; en: number; group: number; period: number; valences: number[];
  name?: string; mass: number; exactMass: number; color?: string; radius?: number;
}

const SYMS = (
  'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr ' +
  'Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu ' +
  'Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn ' +
  'Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'
).split(' ');

const EN = [
  2.2, 0, .98, 1.57, 2.04, 2.55, 3.04, 3.44, 3.98, 0, .93, 1.31, 1.61, 1.9, 2.19, 2.58, 3.16, 0,
  .82, 1, 1.36, 1.54, 1.63, 1.66, 1.55, 1.83, 1.88, 1.91, 1.9, 1.65, 1.81, 2.01, 2.18, 2.55, 2.96, 3,
  .82, .95, 1.22, 1.33, 1.6, 2.16, 1.9, 2.2, 2.28, 2.2, 1.93, 1.69, 1.78, 1.96, 2.05, 2.1, 2.66, 2.6,
  .79, .89, 1.1, 1.12, 1.13, 1.14, 1.13, 1.17, 1.2, 1.2, 1.1, 1.22, 1.23, 1.24, 1.25, 1.1, 1.27,
  1.3, 1.5, 2.36, 1.9, 2.2, 2.2, 2.28, 2.54, 2, 1.62, 2.33, 2.02, 2, 2.2, 0,
  .7, .9, 1.1, 1.3, 1.5, 1.38, 1.36, 1.28, 1.3, 1.3, 1.3, 1.3, 1.3, 1.3, 1.3, 1.3, 1.3,
  1.3, 1.3, 1.3, 1.3, 1.3, 1.3, 1.3, 1.3, 1.3, 1.3, 1.3, 1.3, 1.3, 1.3, 0,
];

const GRP = [
  1, 18, 1, 2, 13, 14, 15, 16, 17, 18, 1, 2, 13, 14, 15, 16, 17, 18,
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18,
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18,
  1, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3,
  4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18,
  1, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3,
  4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18,
];

const MASS = [
  1.008, 4.0026, 6.94, 9.0122, 10.81, 12.011, 14.007, 15.999, 18.998, 20.180,
  22.990, 24.305, 26.982, 28.085, 30.974, 32.06, 35.45, 39.948,
  39.098, 40.078, 44.956, 47.867, 50.942, 51.996, 54.938, 55.845, 58.933, 58.693, 63.546, 65.38, 69.723, 72.630, 74.922, 78.971, 79.904, 83.798,
  85.468, 87.62, 88.906, 91.224, 92.906, 95.95, 98, 101.07, 102.91, 106.42, 107.87, 112.41, 114.82, 118.71, 121.76, 127.60, 126.90, 131.29,
  132.91, 137.33, 138.91, 140.12, 140.91, 144.24, 145, 150.36, 151.96, 157.25, 158.93, 162.50, 164.93, 167.26, 168.93, 173.05, 174.97,
  178.49, 180.95, 183.84, 186.21, 190.23, 192.22, 195.08, 196.97, 200.59, 204.38, 207.2, 208.98, 209, 210, 222,
  223, 226, 227, 232.04, 231.04, 238.03, 237, 244, 243, 247, 247, 251, 252, 257, 258, 259, 266,
  267, 268, 269, 270, 277, 278, 281, 282, 285, 286, 289, 290, 293, 294, 294,
];

// Full 118-element AME2020 monoisotopic exact masses (most abundant natural isotope for Z=1–83, 90, 92; longest-lived isotope for radioactive elements)
const EXACT_MASS: number[] = [
  1.007825032, 4.002603254,
  7.016003437, 9.012183065, 11.009305167, 12.000000000, 14.003074004, 15.994914620, 18.998403163, 19.992440176,
  22.989769282, 23.985041697, 26.981538410, 27.976926535, 30.973761998, 31.972071174, 34.968852682, 39.962383124,
  38.963706487, 39.962590863, 44.955907050, 47.947940930, 50.943957040, 51.940506230, 54.938043910, 55.934935540, 58.933194290, 57.935341780, 62.929597120, 63.929142010, 68.925573500, 73.921177760, 74.921594570, 79.916521800, 78.918337600, 83.911497728,
  84.911789738, 87.905612257, 88.905838160, 89.904698760, 92.906373200, 97.905404820, 97.907212400, 101.904344100, 102.905494100, 105.903480400, 106.905091600, 113.903365090, 114.903878776, 119.902201630, 120.903812000, 129.906222748, 126.904471900, 131.904155086,
  132.905451961, 137.905247000, 138.906356260, 139.905443100, 140.907657600, 141.907729000, 144.912755900, 151.919739700, 152.921238000, 157.924112300, 158.925354700, 163.929181900, 164.930328800, 165.930299500, 168.934219500, 173.938867500, 174.940777800,
  179.946557000, 180.947995800, 183.950930920, 186.955750100, 191.961480700, 192.962926400, 194.964791700, 196.966570100, 201.970643400, 204.974427500, 207.976652100, 208.980398700, 208.982430400, 209.987147700, 222.017577700,
  223.019735900, 226.025409800, 227.027752100, 232.038055300, 231.035884000, 238.050788200, 237.048173400, 244.064204000, 243.061381100, 247.070354000, 247.070307000, 251.079587000, 252.082980000, 257.095106000, 258.098431000, 259.101030000, 266.119830000,
  267.121790000, 268.125670000, 269.128500000, 270.133360000, 277.151900000, 278.156310000, 281.164510000, 282.169120000, 285.177120000, 286.182210000, 289.190420000, 290.195980000, 293.204490000, 294.210460000, 294.213920000,
];

export const ISOTOPE_MASS: Record<string, number> = {
  '1H': 1.007825032, '2H': 2.014101778, '3H': 3.016049281,
  '10B': 10.0129369, '11B': 11.00930536,
  '12C': 12.000000000, '13C': 13.003354835, '14C': 14.003241988,
  '14N': 14.003074004, '15N': 15.000108899,
  '16O': 15.994914620, '17O': 16.999131757, '18O': 17.999159613,
  '19F': 18.998403163, '32S': 31.972071174, '34S': 33.9678670,
  '35Cl': 34.968852682, '37Cl': 36.9659026,
  '79Br': 78.9183376, '81Br': 80.9162897,
};

const PERIOD_END = [2, 10, 18, 36, 54, 86, 118];
const BASE_VAL: Record<string, number[]> = {
  H: [1], B: [3], C: [4], N: [3, 5], O: [2], F: [1], Si: [4], P: [3, 5], S: [2, 4, 6],
  Cl: [1, 3, 5, 7], Br: [1, 3, 5, 7], I: [1, 3, 5, 7], Se: [2, 4, 6], As: [3, 5], Te: [2, 4, 6], At: [1, 3, 5, 7],
};

export const ELEMENTS: Record<string, ElementInfo> = {};
SYMS.forEach((sym, i) => {
  const z = i + 1, group = GRP[i], mass = MASS[i] ?? z * 2;
  ELEMENTS[sym] = {
    sym, z, en: EN[i] ?? 1.5, group,
    period: PERIOD_END.findIndex(e => z <= e) + 1,
    valences: BASE_VAL[sym] || [group <= 2 ? group : group >= 13 ? Math.min(group - 10, 18 - group) : 2],
    mass,
    exactMass: EXACT_MASS[i] ?? Math.round(mass),
  };
});

/** The language can refine or extend element data (`element` declarations). */
export function registerElement(sym: string, props: Partial<ElementInfo>) {
  const cur = ELEMENTS[sym] || ({ sym, z: 0, en: 0, group: 0, period: 0, valences: [], mass: 0, exactMass: 0 } as ElementInfo);
  ELEMENTS[sym] = { ...cur, ...props, sym };
}
export const elementOf = (sym: string): ElementInfo => {
  const e = ELEMENTS[sym];
  if (!e) throw new ChemError(`Unknown element "${sym}"`, 'element');
  return e;
};
export const Z = (sym: string) => ELEMENTS[sym]?.z ?? 0;
export const symbolOf = (z: number) => SYMS[z - 1] || '?';
export const en = (sym: string) => ELEMENTS[sym]?.en ?? 0;
/** valence electrons of a main-group element */
export const valenceElectrons = (sym: string) => { const g = elementOf(sym).group; return g <= 2 ? g : g >= 13 ? g - 10 : g; };

/** Allowed total valences (bonds incl. H) for an element carrying a formal charge. */
export function allowedValences(sym: string, charge = 0): number[] {
  const e = elementOf(sym), g = e.group;
  const shift = g >= 15 ? charge : g === 14 ? -Math.abs(charge) : -charge;
  return e.valences.map(v => v + shift).filter(v => v >= 0);
}
export function implicitH(sym: string, charge: number, bondSum: number): number {
  for (const v of allowedValences(sym, charge)) if (v >= bondSum) return v - bondSum;
  return 0;
}

export interface Atom {
  el: string;
  charge: number;
  h: number;
  isotope?: number;
  chiral?: '@' | '@@';
  map?: number;
}
export interface Bond {
  a: number;
  b: number;
  order: number;
  dir?: '/' | '\\';
  dative?: '->' | '<-';
}
export interface Edge { to: number; bond: number }

export class Mol {
  atoms: Atom[] = [];
  bonds: Bond[] = [];
  private _adj: Edge[][] | null = null;
  addAtom(el: string, charge = 0, h = 0, isotope?: number, chiral?: '@' | '@@', map?: number): number {
    const atom: Atom = { el, charge, h };
    if (isotope !== undefined) atom.isotope = isotope;
    if (chiral !== undefined) atom.chiral = chiral;
    if (map !== undefined) atom.map = map;
    this.atoms.push(atom);
    this._adj = null;
    return this.atoms.length - 1;
  }
  addBond(a: number, b: number, order = 1, dir?: '/' | '\\', dative?: '->' | '<-'): number {
    const bond: Bond = { a, b, order };
    if (dir !== undefined) bond.dir = dir;
    if (dative !== undefined) bond.dative = dative;
    this.bonds.push(bond);
    this._adj = null;
    return this.bonds.length - 1;
  }
  touch() { this._adj = null; }
  get adj(): Edge[][] {
    if (!this._adj) {
      this._adj = this.atoms.map(() => []);
      this.bonds.forEach((b, i) => { this._adj![b.a].push({ to: b.b, bond: i }); this._adj![b.b].push({ to: b.a, bond: i }); });
    }
    return this._adj;
  }
  bondBetween(a: number, b: number): number { for (const e of this.adj[a]) if (e.to === b) return e.bond; return -1; }
  bondSum(i: number): number { let s = 0; for (const e of this.adj[i]) s += this.bonds[e.bond].order; return s; }
  degree(i: number): number { return this.adj[i].length; }
  piCount(i: number): number { let s = 0; for (const e of this.adj[i]) s += Math.max(0, this.bonds[e.bond].order - 1); return s; }
  /** non-bonding valence electrons (lone pairs ×2 + unpaired electrons) */
  nonbonding(i: number): number { const a = this.atoms[i]; return valenceElectrons(a.el) - a.charge - this.bondSum(i) - a.h; }
  lonePairs(i: number): number { return Math.floor(Math.max(0, this.nonbonding(i)) / 2); }
  radicals(i: number): number { return Math.max(0, this.nonbonding(i)) % 2; }
  /** electrons in the valence shell (shared + unshared) */
  shell(i: number): number { return Math.max(0, this.nonbonding(i)) + 2 * (this.bondSum(i) + this.atoms[i].h); }
  shellTarget(i: number): number { return this.atoms[i].el === 'H' || this.atoms[i].el === 'He' ? 2 : 8; }
  netCharge(): number { return this.atoms.reduce((s, a) => s + a.charge, 0); }
  clone(): Mol {
    const m = new Mol();
    m.atoms = this.atoms.map(a => ({ ...a }));
    m.bonds = this.bonds.map(b => ({ ...b }));
    return m;
  }
  components(): number[][] {
    const seen = new Array(this.atoms.length).fill(false), out: number[][] = [];
    for (let s = 0; s < seen.length; s++) if (!seen[s]) {
      const comp = [s]; seen[s] = true;
      for (let k = 0; k < comp.length; k++) for (const e of this.adj[comp[k]]) if (!seen[e.to]) { seen[e.to] = true; comp.push(e.to); }
      out.push(comp);
    }
    return out;
  }
}

/* ── rings ─────────────────────────────────────────────────────────────── */
export function ringBondFlags(mol: Mol): boolean[] {
  const adj = mol.adj;
  return mol.bonds.map((b, bi) => {
    const seen = new Set<number>([b.a]), q = [b.a];
    while (q.length) {
      const u = q.pop()!;
      for (const e of adj[u]) {
        if (e.bond === bi || seen.has(e.to)) continue;
        if (e.to === b.b) return true;
        seen.add(e.to); q.push(e.to);
      }
    }
    return false;
  });
}

/** smallest ring through every ring bond (a small superset of the SSSR), atoms in cycle order */
export function findRings(mol: Mol): number[][] {
  const adj = mol.adj, out: number[][] = [], keys = new Set<string>();
  mol.bonds.forEach((b, bi) => {
    const prev = new Map<number, number>([[b.a, -1]]), q = [b.a];
    let found = false;
    for (let k = 0; k < q.length && !found; k++) {
      const u = q[k];
      for (const e of adj[u]) {
        if (e.bond === bi || prev.has(e.to)) continue;
        prev.set(e.to, u);
        if (e.to === b.b) { found = true; break; }
        q.push(e.to);
      }
    }
    if (!found) return;
    const ring: number[] = []; for (let x = b.b; x !== -1; x = prev.get(x)!) ring.push(x);
    const key = [...ring].sort((x, y) => x - y).join(',');
    if (!keys.has(key)) { keys.add(key); out.push(ring); }
  });
  return out;
}
export const ringCount = (mol: Mol) => mol.bonds.length - mol.atoms.length + mol.components().length;

/** Bonds whose order differs between Kekulé structures (they lie on an alternating single/double cycle). */
export function delocalizedBonds(mol: Mol): boolean[] {
  const flags = mol.bonds.map(() => false), ring = ringBondFlags(mol), adj = mol.adj;
  const sp2 = mol.atoms.map((_, i) => adj[i].some(e => mol.bonds[e.bond].order === 2));
  mol.bonds.forEach((b0, bi) => {
    if (flags[bi] || !ring[bi] || b0.order > 2 || !sp2[b0.a] || !sp2[b0.b]) return;
    const path: number[] = [bi], onPath = new Set<number>([b0.a, b0.b]);
    let steps = 0;
    const dfs = (at: number, want: number): boolean => {
      if (++steps > 20000) return false;
      for (const e of adj[at]) {
        const b = mol.bonds[e.bond];
        if (b.order !== want || !ring[e.bond]) continue;
        if (e.to === b0.a && want !== b0.order && path.length >= 3) { path.push(e.bond); return true; }
        if (onPath.has(e.to) || !sp2[e.to]) continue;
        onPath.add(e.to); path.push(e.bond);
        if (dfs(e.to, want === 1 ? 2 : 1)) return true;
        onPath.delete(e.to); path.pop();
      }
      return false;
    };
    if (dfs(b0.b, b0.order === 1 ? 2 : 1)) path.forEach(p => { flags[p] = true; });
  });
  return flags;
}

/** Hückel-aromatic rings (4n+2 π electrons, every ring atom able to contribute a p orbital). */
export function aromaticRings(mol: Mol, rings = findRings(mol)): number[][] {
  const ring = ringBondFlags(mol);
  return rings.filter(r => {
    if (r.length < 3 || r.length > 18) return false;
    let e = 0;
    for (const i of r) {
      const a = mol.atoms[i];
      let ringDouble = false, exoHetero = false, exoC = false;
      for (const ed of mol.adj[i]) {
        const b = mol.bonds[ed.bond];
        if (b.order === 2) {
          if (ring[ed.bond]) ringDouble = true;
          else if (mol.atoms[ed.to].el === 'C') exoC = true;
          else exoHetero = true;
        }
        if (b.order === 3) return false;
      }
      if (ringDouble) e += 1;
      else if (exoC) return false;
      else if (exoHetero) e += 0;
      else if (mol.nonbonding(i) >= 2 && a.el !== 'C' ? true : a.el === 'C' && a.charge < 0) e += 2;
      else if (mol.nonbonding(i) === 0 && mol.bondSum(i) + a.h === 3) e += 0;
      else return false;
    }
    return e % 4 === 2;
  });
}

export type Hyb = 'sp' | 'sp2' | 'sp3' | 's';
/** Hybridization with resonance taken into account (a lone pair next to a π bond or empty p orbital is in a p orbital). */
export function hybridization(mol: Mol, i: number): Hyb {
  const a = mol.atoms[i];
  if (a.el === 'H') return 's';
  const pi = mol.piCount(i);
  if (pi >= 2) return 'sp';
  if (pi === 1) return 'sp2';
  const sigma = mol.degree(i) + a.h, nb = mol.nonbonding(i);
  if (nb === 0 && sigma === 3) return 'sp2';
  if (nb === 0 && sigma === 2) return 'sp';
  if (nb === 1 && sigma === 3) return 'sp2';
  if (nb >= 2 && sigma <= 3 && mol.adj[i].some(e =>
    mol.piCount(e.to) > 0 || (mol.nonbonding(e.to) === 0 && mol.degree(e.to) + mol.atoms[e.to].h === 3 && mol.atoms[e.to].el !== 'H')
  )) return 'sp2';
  return 'sp3';
}

/* ── OpenSMILES v2 Parser (with Isotopes, Stereo, Dative Bonds, PAHs) ──── */
const ORGANIC = new Set(['B', 'C', 'N', 'O', 'P', 'S', 'F', 'Cl', 'Br', 'I']);
const AROM = new Set(['b', 'c', 'n', 'o', 'p', 's', 'se', 'as', 'te']);

export function parseSmiles(input: string): Mol {
  const s = input.trim();
  if (!s) throw new ChemError('Empty SMILES', 'smiles');
  const mol = new Mol();
  const arom: boolean[] = [], bracket: boolean[] = [], aroBond: boolean[] = [];
  const stack: number[] = [];
  const rings = new Map<number, { atom: number; order: number | null; dir?: '/' | '\\'; dative?: '->' | '<-' }>();
  let prev = -1, pend: number | null = null, pendDir: '/' | '\\' | undefined, pendDative: '->' | '<-' | undefined, i = 0;
  const fail = (m: string): never => { throw new ChemError(`SMILES "${input}": ${m} (position ${i + 1})`, 'smiles'); };

  const link = (a: number, b: number, order: number | null, dir?: '/' | '\\', dative?: '->' | '<-') => {
    if (a === b) fail('atom bonded to itself');
    if (mol.bondBetween(a, b) >= 0) fail('duplicate bond');
    const bothAro = arom[a] && arom[b];
    mol.addBond(a, b, order ?? 1, dir, dative);
    aroBond.push(order === null && bothAro && !dative);
  };
  const add = (el: string, isAro: boolean, isBr: boolean, charge = 0, h = 0, isotope?: number, chiral?: '@' | '@@', map?: number) => {
    const id = mol.addAtom(el, charge, h, isotope, chiral, map);
    arom[id] = isAro; bracket[id] = isBr;
    if (prev >= 0) link(prev, id, pend, pendDir, pendDative);
    pend = null; pendDir = undefined; pendDative = undefined; prev = id;
  };

  while (i < s.length) {
    const c = s[i];
    if (c === '(') { if (prev < 0) fail('branch before any atom'); stack.push(prev); i++; }
    else if (c === ')') { if (!stack.length) fail('unbalanced ")"'); prev = stack.pop()!; i++; }
    else if (s.startsWith('->', i) || s.startsWith('<-', i)) {
      if (pend !== null) fail('two bond symbols in a row');
      if (prev < 0) fail('bond symbol before any atom');
      pend = 1; pendDative = s.slice(i, i + 2) as '->' | '<-'; i += 2;
    }
    else if (c === '-' || c === '/' || c === '\\' || c === '=' || c === '#' || c === '$') {
      if (pend !== null) fail('two bond symbols in a row');
      if (prev < 0) fail('bond symbol before any atom');
      pend = c === '=' ? 2 : c === '#' ? 3 : c === '$' ? 4 : 1;
      if (c === '/' || c === '\\') pendDir = c;
      i++;
    }
    else if (c === ':') { pend = null; i++; }
    else if (c === '.') { if (stack.length) fail('"." inside a branch'); prev = -1; pend = null; pendDir = undefined; pendDative = undefined; i++; }
    else if (/\d|%/.test(c)) {
      let n: number;
      if (c === '%') { const m = /^%(\d\d)/.exec(s.slice(i)); if (!m) fail('bad ring closure'); n = +m![1]; i += 3; } else { n = +c; i++; }
      if (prev < 0) fail('ring closure before any atom');
      const open = rings.get(n);
      if (open) {
        if (open.order !== null && pend !== null && open.order !== pend) fail('conflicting ring-closure bond orders');
        link(open.atom, prev, open.order ?? pend, open.dir ?? pendDir, open.dative ?? pendDative);
        rings.delete(n);
      } else rings.set(n, { atom: prev, order: pend, dir: pendDir, dative: pendDative });
      pend = null; pendDir = undefined; pendDative = undefined;
    }
    else if (c === '[') {
      const end = s.indexOf(']', i); if (end < 0) fail('unclosed "["');
      const m = /^(\d+)?([A-Z][a-z]?|[a-z][a-z]?|\*)(@{0,2})(H\d*)?(\+{1,4}|-{1,4}|[+-]\d*)?(?::(\d+))?$/.exec(s.slice(i + 1, end));
      if (!m) fail(`cannot read atom "${s.slice(i, end + 1)}"`);
      let el = m![2]; const isAro = AROM.has(el);
      if (el === 'D' && !m![1]) { el = 'H'; m![1] = '2'; }
      else if (el === 'T' && !m![1]) { el = 'H'; m![1] = '3'; }
      if (isAro) el = el[0].toUpperCase() + el.slice(1);
      if (!ELEMENTS[el]) fail(`unknown element "${m![2]}"`);
      const isotope = m![1] ? +m![1] : undefined;
      const chiral = m![3] === '@' || m![3] === '@@' ? (m![3] as '@' | '@@') : undefined;
      const h = m![4] ? (m![4].length > 1 ? +m![4].slice(1) : 1) : 0;
      let q = 0;
      if (m![5]) {
        if (/^\++$/.test(m![5])) q = m![5].length;
        else if (/^-+$/.test(m![5])) q = -m![5].length;
        else q = (m![5][0] === '+' ? 1 : -1) * (m![5].length > 1 ? +m![5].slice(1) : 1);
      }
      const map = m![6] ? +m![6] : undefined;
      add(el, isAro, true, q, h, isotope, chiral, map);
      i = end + 1;
    }
    else {
      const two = s.slice(i, i + 2);
      if (two === 'Cl' || two === 'Br') { add(two, false, false); i += 2; }
      else if (ORGANIC.has(c)) { add(c, false, false); i++; }
      else if (AROM.has(c)) { add(c.toUpperCase(), true, false); i++; }
      else fail(`unexpected character "${c}"`);
    }
  }
  if (stack.length) fail('unbalanced "("');
  if (rings.size) fail('unclosed ring bond');
  if (pend !== null) fail('dangling bond');
  if (!mol.atoms.length) fail('no atoms');

  // Aromatic atoms → Kekulé structure (degree-constrained minimum-remaining-values matching)
  const needs: boolean[] = mol.atoms.map(() => false);
  mol.atoms.forEach((a, k) => {
    if (!arom[k]) return;
    const sigma = mol.bondSum(k);
    if (bracket[k]) {
      const v = allowedValences(a.el, a.charge).find(x => x >= sigma + a.h);
      needs[k] = v !== undefined && v - sigma - a.h >= 1;
    }
    else if (a.el === 'C') { needs[k] = sigma <= 3; a.h = Math.max(0, 4 - sigma - 1); }
    else if (a.el === 'N' || a.el === 'P' || a.el === 'As') { needs[k] = sigma === 2; a.h = 0; }
    else if (a.el === 'B') { a.h = Math.max(0, 3 - sigma); }
    else a.h = 0;
  });
  const cand = mol.bonds.map((b, k) => aroBond[k] && needs[b.a] && needs[b.b]);
  const todo = needs.map((x, k) => (x ? k : -1)).filter(k => k >= 0);
  if (todo.length % 2 !== 0) throw new ChemError(`SMILES "${input}": aromatic ring cannot be assigned alternating double bonds (check [nH] / charges)`, 'smiles');
  const matched = needs.map(() => false);
  let rem = todo.length;
  const solveKekule = (): boolean => {
    if (rem === 0) return true;
    // MRV heuristic: pick unmatched atom with fewest available aromatic candidate neighbours
    let bestU = -1, bestDeg = Infinity;
    for (const u of todo) {
      if (matched[u]) continue;
      let deg = 0;
      for (const e of mol.adj[u]) if (cand[e.bond] && !matched[e.to]) deg++;
      if (deg === 0) return false;
      if (deg < bestDeg) { bestDeg = deg; bestU = u; if (deg === 1) break; }
    }
    matched[bestU] = true; rem--;
    for (const e of mol.adj[bestU]) {
      if (!cand[e.bond] || matched[e.to]) continue;
      matched[e.to] = true; rem--; mol.bonds[e.bond].order = 2;
      if (solveKekule()) return true;
      matched[e.to] = false; rem++; mol.bonds[e.bond].order = 1;
    }
    matched[bestU] = false; rem++;
    return false;
  };
  if (todo.length && !solveKekule()) throw new ChemError(`SMILES "${input}": aromatic ring cannot be assigned alternating double bonds (check [nH] / charges)`, 'smiles');

  mol.atoms.forEach((a, k) => { if (!arom[k] && !bracket[k]) a.h = implicitH(a.el, 0, mol.bondSum(k)); });
  mol.touch();
  // Valence check for main-group elements with well-defined valences (unless dative coordination bond is present)
  mol.atoms.forEach((a, k) => {
    if (!BASE_VAL[a.el]) return;
    if (mol.adj[k].some(e => !!mol.bonds[e.bond].dative)) return;
    const used = mol.bondSum(k) + a.h, vs = allowedValences(a.el, a.charge), max = vs.length ? vs[vs.length - 1] : 0;
    if (used > max) throw new ChemError(`SMILES "${input}": ${ELEMENTS[a.el].name || a.el}${a.charge ? ` (charge ${a.charge > 0 ? '+' : ''}${a.charge})` : ''} cannot form ${used} bonds`, 'valence');
  });
  return mol;
}

/* ── canonical form (Kekulé-invariant) + automorphisms ─────────────────── */
export interface Canon { key: string; rank: number[]; autos: number[][]; exact: boolean }
const cmpArr = (a: number[], b: number[]) => {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
};

export function canonical(mol: Mol, leafCap = 4000): Canon {
  const n = mol.atoms.length, adj = mol.adj;
  if (!n) return { key: '', rank: [], autos: [], exact: true };
  const deloc = delocalizedBonds(mol), lab = mol.bonds.map((b, i) => (deloc[i] ? 4 : b.order));
  const tag = mol.atoms.map(a => `${a.isotope ?? ''}${a.el}${a.charge || ''}h${a.h}`);
  const init = mol.atoms.map((a, i) =>
    a.isotope ? [Z(a.el), a.charge + 9, a.h, adj[i].length, a.isotope] : [Z(a.el), a.charge + 9, a.h, adj[i].length]
  );
  const refine = (col: number[]): number[] => {
    let k = -1;
    for (;;) {
      const sig = col.map((c, i) => [c, ...adj[i].map(e => col[e.to] * 8 + lab[e.bond]).sort((x, y) => x - y)]);
      const idx = col.map((_, i) => i).sort((x, y) => cmpArr(sig[x], sig[y]));
      const nc = new Array<number>(n); let r = -1;
      idx.forEach((v, p) => { if (p === 0 || cmpArr(sig[v], sig[idx[p - 1]]) !== 0) r++; nc[v] = r; });
      col = nc; if (r + 1 === k) return col; k = r + 1;
    }
  };
  const idx0 = init.map((_, i) => i).sort((x, y) => cmpArr(init[x], init[y]));
  const col0 = new Array<number>(n); let r0 = -1;
  idx0.forEach((v, p) => { if (p === 0 || cmpArr(init[v], init[idx0[p - 1]]) !== 0) r0++; col0[v] = r0; });
  let best: string | null = null, leaves: number[][] = [], count = 0;
  const leafKey = (rank: number[]) => {
    const ord = new Array<number>(n); rank.forEach((r, i) => { ord[r] = i; });
    const bs = mol.bonds.map((b, i) => {
      const x = rank[b.a], y = rank[b.b];
      return (x < y ? x * 1000 + y : y * 1000 + x) * 8 + lab[i];
    }).sort((x, y) => x - y);
    return ord.map(i => tag[i]).join(' ') + '|' + bs.join(',');
  };
  const search = (c: number[]) => {
    const col = refine(c);
    const cls = new Map<number, number[]>();
    col.forEach((v, i) => { const a = cls.get(v); if (a) a.push(i); else cls.set(v, [i]); });
    let target: number[] | null = null, tc = Infinity;
    cls.forEach((arr, v) => { if (arr.length > 1 && v < tc) { tc = v; target = arr; } });
    if (!target) {
      const key = leafKey(col); count++;
      if (best === null || key < best) { best = key; leaves = [col]; } else if (key === best) leaves.push(col);
      return;
    }
    for (const a of target as number[]) {
      if (count >= leafCap) return;
      const c2 = col.map(v => v * 2 + 1); c2[a] -= 1; search(c2);
    }
  };
  search(col0);
  const ref = leaves[0], autos = leaves.map(L => {
    const at = new Array<number>(n); L.forEach((r, j) => { at[r] = j; });
    return ref.map(r => at[r]);
  });
  return { key: best!, rank: ref, autos, exact: count < leafCap };
}
export const canonKey = (mol: Mol) => canonical(mol).key;

const BSYM = ['', '', '=', '#', '$'];
export function atomSmiles(mol: Mol, i: number): string {
  const a = mol.atoms[i];
  if (!a.isotope && a.charge === 0 && ORGANIC.has(a.el) && a.h === implicitH(a.el, 0, mol.bondSum(i))) return a.el;
  const iso = a.isotope ? String(a.isotope) : '';
  const q = a.charge === 0 ? '' : (a.charge > 0 ? '+' : '-') + (Math.abs(a.charge) > 1 ? Math.abs(a.charge) : '');
  return `[${iso}${a.el}${a.h ? 'H' + (a.h > 1 ? a.h : '') : ''}${q}]`;
}

/** Canonical-order Kekulé SMILES (always re-parseable by parseSmiles). */
export function toSmiles(mol: Mol, rank: number[] = canonical(mol).rank): string {
  const n = mol.atoms.length, adj = mol.adj, seen = new Array(n).fill(false), parent = new Array(n).fill(-1), tree = new Set<number>(), pos = new Array(n).fill(-1);
  const sorted = (i: number) => [...adj[i]].sort((x, y) => rank[x.to] - rank[y.to]);
  const parts: string[] = [];
  const roots = mol.atoms.map((_, i) => i).sort((x, y) => rank[x] - rank[y]);
  let clock = 0, digit = 0;
  for (const root of roots) {
    if (seen[root]) continue;
    const walk = (i: number) => {
      seen[i] = true; pos[i] = clock++;
      for (const e of sorted(i)) if (!seen[e.to]) { tree.add(e.bond); parent[e.to] = i; walk(e.to); }
    };
    walk(root);
    const closure = new Map<number, number>();
    const emit = (i: number): string => {
      let out = atomSmiles(mol, i);
      for (const e of sorted(i)) {
        if (tree.has(e.bond)) continue;
        let d = closure.get(e.bond);
        if (d === undefined) {
          d = ++digit; closure.set(e.bond, d);
          out += (BSYM[mol.bonds[e.bond].order] || '') + (d > 9 ? '%' + d : d);
        } else out += d > 9 ? '%' + d : d;
      }
      const kids = sorted(i).filter(e => tree.has(e.bond) && parent[e.to] === i);
      kids.forEach((e, k) => {
        const b = mol.bonds[e.bond];
        const bsym = b.dative ? (b.a === i ? b.dative : (b.dative === '->' ? '<-' : '->')) : (BSYM[b.order] || '');
        const sub = bsym + emit(e.to);
        out += k < kids.length - 1 ? `(${sub})` : sub;
      });
      return out;
    };
    parts.push(emit(root));
  }
  return parts.join('.');
}

/* ── formulas, masses, topological descriptors & Morgan fingerprints ───── */
export type Counts = Record<string, number>;
const SUBS = '₀₁₂₃₄₅₆₇₈₉', SUPS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
export function formulaCounts(mol: Mol): Counts {
  const c: Counts = {};
  for (const a of mol.atoms) { c[a.el] = (c[a.el] || 0) + 1; if (a.h) c.H = (c.H || 0) + a.h; }
  return c;
}
export function hillOrder(c: Counts): string[] {
  const ks = Object.keys(c).filter(k => c[k] > 0);
  return c.C ? ['C', ...(c.H ? ['H'] : []), ...ks.filter(k => k !== 'C' && k !== 'H').sort()] : ks.sort();
}
export function formulaText(c: Counts, charge = 0, pretty = true): string {
  const body = hillOrder(c).map(k => k + (c[k] > 1 ? (pretty ? String(c[k]).replace(/\d/g, d => SUBS[+d]) : c[k]) : '')).join('');
  if (!charge) return body;
  const mag = Math.abs(charge) > 1 ? String(Math.abs(charge)) : '';
  return pretty ? body + mag.replace(/\d/g, d => SUPS[+d]) + (charge > 0 ? '⁺' : '⁻') : body + (mag ? '^' + mag : '') + (charge > 0 ? '+' : '-');
}
export const molFormula = (mol: Mol, pretty = true) => formulaText(formulaCounts(mol), mol.netCharge(), pretty);

/** IUPAC standard molecular weight (g/mol), respecting isotopic overrides */
export function molecularWeight(mol: Mol): number {
  let mw = 0;
  for (const a of mol.atoms) {
    const isoKey = a.isotope ? `${a.isotope}${a.el}` : '';
    mw += (isoKey && ISOTOPE_MASS[isoKey] ? ISOTOPE_MASS[isoKey] : a.isotope ?? elementOf(a.el).mass) + a.h * ELEMENTS.H.mass;
  }
  return Math.round(mw * 10000) / 10000;
}

/** Monoisotopic exact mass (Da), including electron mass adjustment for ions */
export function exactMass(mol: Mol): number {
  let m = 0;
  for (const a of mol.atoms) {
    const isoKey = a.isotope ? `${a.isotope}${a.el}` : '';
    m += (isoKey && ISOTOPE_MASS[isoKey] ? ISOTOPE_MASS[isoKey] : a.isotope ?? elementOf(a.el).exactMass) + a.h * ELEMENTS.H.exactMass;
  }
  m -= mol.netCharge() * 0.0005485799;
  return Math.round(m * 1e6) / 1e6;
}

/** Index of Hydrogen Deficiency / Degree of Unsaturation */
export function unsaturation(mol: Mol): number {
  const c = formulaCounts(mol);
  const C = (c.C || 0) + (c.Si || 0);
  const H = (c.H || 0) + (c.F || 0) + (c.Cl || 0) + (c.Br || 0) + (c.I || 0);
  const N = (c.N || 0) + (c.P || 0) + (c.B || 0);
  return (2 * C + 2 + N - H - mol.netCharge()) / 2;
}

/** IUPAC electronegativity-partitioned formal oxidation states */
export function oxidationStates(mol: Mol): number[] {
  return mol.atoms.map((a, i) => {
    let os = a.charge;
    const enA = en(a.el);
    // attached hydrogens
    if (a.h) {
      const diffH = en('H') - enA;
      os += diffH > 0.001 ? a.h : diffH < -0.001 ? -a.h : 0;
    }
    for (const e of mol.adj[i]) {
      const b = mol.bonds[e.bond];
      const diff = en(mol.atoms[e.to].el) - enA;
      os += diff > 0.001 ? b.order : diff < -0.001 ? -b.order : 0;
    }
    return os;
  });
}

/** Wiener topological path index (sum of all shortest-path distances between heavy atoms) */
export function wienerIndex(mol: Mol): number {
  const n = mol.atoms.length;
  if (n <= 1) return 0;
  let total = 0;
  for (let s = 0; s < n; s++) {
    const dist = new Int32Array(n).fill(-1);
    dist[s] = 0;
    const q = [s];
    for (let k = 0; k < q.length; k++) {
      const u = q[k];
      for (const e of mol.adj[u]) if (dist[e.to] < 0) {
        dist[e.to] = dist[u] + 1;
        if (e.to > s) total += dist[e.to];
        q.push(e.to);
      }
    }
  }
  return total;
}

/** Deterministic Morgan / ECFP-4 circular fingerprint (folded bit vector) */
export function morganFingerprint(mol: Mol, radius = 2, nBits = 256): Uint8Array {
  const bits = new Uint8Array(nBits);
  const n = mol.atoms.length;
  if (!n) return bits;
  const ring = ringBondFlags(mol);
  const aroSet = new Set(aromaticRings(mol).flat());
  const mix = (h: number, x: number) => Math.imul(h ^ x, 0x9e3779b1) >>> 0;

  let ids = mol.atoms.map((a, i) => {
    const inR = mol.adj[i].some(e => ring[e.bond]) ? 1 : 0;
    let h = 2166136261 >>> 0;
    h = mix(h, Z(a.el));
    h = mix(h, mol.degree(i));
    h = mix(h, a.h);
    h = mix(h, a.charge + 16);
    h = mix(h, inR * 2 + (aroSet.has(i) ? 1 : 0));
    return h;
  });
  for (const id of ids) bits[id % nBits] = 1;

  for (let r = 1; r <= radius; r++) {
    const next = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      const nbrs = mol.adj[i]
        .map(e => mix(aroSet.has(i) && aroSet.has(e.to) ? 4 : mol.bonds[e.bond].order, ids[e.to]))
        .sort((a, b) => a - b);
      let h = mix(ids[i], r * 1315423911);
      for (const v of nbrs) h = mix(h, v);
      next[i] = h;
      bits[h % nBits] = 1;
    }
    ids = next;
  }
  return bits;
}

export function tanimoto(a: Uint8Array, b: Uint8Array): number {
  let inter = 0, union = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    if (a[i] && b[i]) inter++;
    if (a[i] || b[i]) union++;
  }
  return union === 0 ? 0 : inter / union;
}

/** normalise typographic variants: subscripts, superscripts, unicode minus/bonds */
export function normalizeFormula(text: string): string {
  return text.trim()
    .replace(/[₀-₉]/g, d => String(SUBS.indexOf(d)))
    .replace(/([⁰¹²³⁴-⁹]*)([⁺⁻])/g, (_, d: string, sg: string) => '^' + d.replace(/./g, ch => String(SUPS.indexOf(ch))) + (sg === '⁺' ? '+' : '-'))
    .replace(/[−–—]/g, '-').replace(/≡/g, '#').replace(/[·•∙]/g, '•').replace(/\s+/g, ' ');
}
export interface Composition { counts: Counts; charge: number }
/** Molecular formula → composition. Handles nesting, subscripts and trailing charges. Returns null if it is not a formula. */
export function parseComposition(text: string): Composition | null {
  let s = normalizeFormula(text), charge = 0;
  let m = /(?:\^| )(\d*)([+-])$/.exec(s);
  if (m) { charge = (m[2] === '+' ? 1 : -1) * (m[1] ? +m[1] : 1); s = s.slice(0, m.index); }
  else if ((m = /([+-])$/.exec(s))) {
    const body = s.slice(0, -1), dm = /(\d+)$/.exec(body), nEl = (body.match(/[A-Z]/g) || []).length;
    let mag = 1;
    if (dm && nEl === 1 && dm[1].length === 1 && /^[A-Z][a-z]?\d$/.test(body)) { mag = +dm[1]; s = body.slice(0, -1); }
    else if (dm && dm[1].length >= 2 && nEl > 1) { mag = +dm[1].slice(-1); s = body.slice(0, -1); }
    else s = body;
    charge = (m[1] === '+' ? 1 : -1) * mag;
  }
  s = s.replace(/ /g, '');
  if (!s || /[^A-Za-z0-9()[\]]/.test(s)) return null;
  let i = 0;
  const group = (close: string): Counts | null => {
    const c: Counts = {};
    while (i < s.length) {
      const ch = s[i];
      if (ch === '(' || ch === '[') {
        i++; const inner = group(ch === '(' ? ')' : ']'); if (!inner) return null;
        const d = /^\d+/.exec(s.slice(i)); const k = d ? +d[0] : 1; if (d) i += d[0].length;
        for (const e in inner) c[e] = (c[e] || 0) + inner[e] * k;
      } else if (ch === ')' || ch === ']') { if (ch !== close) return null; i++; return c; }
      else {
        const em = /^[A-Z][a-z]?/.exec(s.slice(i)); if (!em) return null;
        let el = em[0]; if (!ELEMENTS[el]) { el = el[0]; if (!ELEMENTS[el]) return null; }
        i += el.length;
        const d = /^\d+/.exec(s.slice(i)); const k = d ? +d[0] : 1; if (d) i += d[0].length;
        if (k === 0) return null;
        c[el] = (c[el] || 0) + k;
      }
    }
    return close ? null : c;
  };
  const counts = group('');
  return counts && Object.keys(counts).length ? { counts, charge } : null;
}
/** true when the text lists each element once with no structure (C4H10, C2H6O) */
export function isMolecularFormula(text: string): boolean {
  const s = normalizeFormula(text).replace(/(?:\^| )?\d*[+-]$/, '').replace(/ /g, '');
  if (!/^([A-Z][a-z]?\d*)+$/.test(s)) return false;
  const els = s.match(/[A-Z][a-z]?/g) || [];
  return els.every(e => !!ELEMENTS[e]) && new Set(els).size === els.length;
}

/* ── bridge to the explicit-hydrogen graphs used by the 3D viewer ──────── */
export interface LegacyGraph { atoms: { z: number; q: number; x?: number; y?: number; z3?: number }[]; bonds: [number, number, number][] }
export function toLegacyGraph(mol: Mol): LegacyGraph & { hOf: number[][] } {
  const atoms: LegacyGraph['atoms'] = mol.atoms.map(a => ({ z: Z(a.el), q: a.charge }));
  const bonds: [number, number, number][] = mol.bonds.map(b => [b.a, b.b, b.order]);
  const hOf: number[][] = mol.atoms.map(() => []);
  mol.atoms.forEach((a, i) => {
    for (let k = 0; k < a.h; k++) {
      atoms.push({ z: 1, q: 0 });
      bonds.push([i, atoms.length - 1, 1]);
      hOf[i].push(atoms.length - 1);
    }
  });
  return { atoms, bonds, hOf };
}
export function fromLegacyGraph(g: LegacyGraph): Mol {
  const n = g.atoms.length, deg = new Array(n).fill(0), nb: number[][] = g.atoms.map(() => []);
  g.bonds.forEach(([a, b]) => { deg[a]++; deg[b]++; nb[a].push(b); nb[b].push(a); });
  const fold = g.atoms.map((a, i) => a.z === 1 && a.q === 0 && deg[i] === 1 && g.atoms[nb[i][0]].z > 1);
  const map = new Array(n).fill(-1), mol = new Mol();
  g.atoms.forEach((a, i) => { if (!fold[i]) map[i] = mol.addAtom(symbolOf(a.z), a.q, 0); });
  g.bonds.forEach(([a, b, o]) => {
    if (fold[a]) mol.atoms[map[b]].h++;
    else if (fold[b]) mol.atoms[map[a]].h++;
    else mol.addBond(map[a], map[b], Math.round(o));
  });
  return mol;
}
