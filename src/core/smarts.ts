/* ─────────────────────────────────────────────────────────────────────────────
   Daylight SMARTS Compiler & Subgraph Isomorphism Matcher for C3L v2.0.
   Supports boolean combinators (; , & !), recursive SMARTS $(...), atomic
   primitives (#Z, A, a, *, D, X, H, v, R, r, +/-), and bond primitives (- = # : ~ @ !@).
   ───────────────────────────────────────────────────────────────────────────── */
import { Mol, ChemError, Z, findRings, aromaticRings, ringBondFlags, delocalizedBonds } from './chem';

interface MolContext {
  mol: Mol;
  ringFlags: boolean[];
  delocFlags: boolean[];
  aroAtoms: Set<number>;
  atomRingSizes: Set<number>[];
  atomRingCount: number[];
}

const ctxCache = new WeakMap<Mol, MolContext>();
function getContext(mol: Mol): MolContext {
  let c = ctxCache.get(mol);
  if (c) return c;
  const rings = findRings(mol);
  const aro = aromaticRings(mol, rings);
  const aroAtoms = new Set<number>(aro.flat());
  const atomRingSizes = mol.atoms.map(() => new Set<number>());
  const atomRingCount = new Array<number>(mol.atoms.length).fill(0);
  for (const r of rings) {
    for (const ai of r) {
      atomRingSizes[ai].add(r.length);
      atomRingCount[ai]++;
    }
  }
  c = {
    mol,
    ringFlags: ringBondFlags(mol),
    delocFlags: delocalizedBonds(mol),
    aroAtoms,
    atomRingSizes,
    atomRingCount,
  };
  ctxCache.set(mol, c);
  return c;
}

type AtomPred = (ctx: MolContext, i: number) => boolean;
type BondPred = (ctx: MolContext, bondIdx: number) => boolean;

export interface SmartsGraph {
  pattern: string;
  atoms: AtomPred[];
  edges: { a: number; b: number; pred: BondPred }[];
}

function parseAtomExpr(expr: string): AtomPred {
  // Low-precedence AND: `;`
  const semiParts = splitTopLevel(expr, ';');
  if (semiParts.length > 1) {
    const subs = semiParts.map(parseAtomExpr);
    return (ctx, i) => subs.every(fn => fn(ctx, i));
  }
  // OR: `,`
  const commaParts = splitTopLevel(expr, ',');
  if (commaParts.length > 1) {
    const subs = commaParts.map(parseAtomExpr);
    return (ctx, i) => subs.some(fn => fn(ctx, i));
  }
  // High-precedence AND: `&` or implicit juxtaposition
  const preds = parseAndChain(expr);
  return (ctx, i) => preds.every(fn => fn(ctx, i));
}

function splitTopLevel(s: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0, last = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(') depth++;
    else if (s[i] === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0 && s[i] === sep) {
      out.push(s.slice(last, i));
      last = i + 1;
    }
  }
  out.push(s.slice(last));
  return out;
}

function parseAndChain(s: string): AtomPred[] {
  const out: AtomPred[] = [];
  let i = 0;
  while (i < s.length) {
    if (s[i] === '&') { i++; continue; }
    let neg = false;
    while (s[i] === '!') { neg = !neg; i++; }
    let p: AtomPred;
    if (s.startsWith('$(', i)) {
      let depth = 1, j = i + 2;
      while (j < s.length && depth > 0) {
        if (s[j] === '(') depth++;
        else if (s[j] === ')') depth--;
        j++;
      }
      if (depth !== 0) throw new ChemError(`SMARTS: unclosed recursive "$(" in [${s}]`, 'smarts');
      const subGraph = compileSmarts(s.slice(i + 2, j - 1));
      p = (ctx, at) => matchSmartsAnchored(ctx, subGraph, at);
      i = j;
    } else if (s[i] === '#') {
      const m = /^#(\d+)/.exec(s.slice(i));
      if (!m) throw new ChemError(`SMARTS: invalid atomic number in [${s}]`, 'smarts');
      const z = +m[1]; i += m[0].length;
      p = (ctx, at) => Z(ctx.mol.atoms[at].el) === z;
    } else if (s[i] === '*') {
      i++; p = () => true;
    } else if (s[i] === 'a' && !/^(as|se|te)/.test(s.slice(i, i + 2))) {
      i++; p = (ctx, at) => ctx.aroAtoms.has(at);
    } else if (s[i] === 'A' && !/^(Al|Ar|As|Ag|Au|At|Ac|Am)/.test(s.slice(i, i + 2))) {
      i++; p = (ctx, at) => !ctx.aroAtoms.has(at);
    } else if (/^[DXHvRr]/.test(s[i]) && !/^(He|Hf|Ho|Hs|Hg|Rb|Re|Rh|Rn|Ru|Ra|Rf|Rg)/.test(s.slice(i, i + 2))) {
      const code = s[i++];
      const dm = /^\d+/.exec(s.slice(i));
      const num = dm ? +dm[0] : null;
      if (dm) i += dm[0].length;
      if (code === 'D') { const want = num ?? 1; p = (ctx, at) => ctx.mol.degree(at) === want; }
      else if (code === 'X') { const want = num ?? 1; p = (ctx, at) => ctx.mol.degree(at) + ctx.mol.atoms[at].h === want; }
      else if (code === 'H') { const want = num ?? 1; p = (ctx, at) => ctx.mol.atoms[at].h === want; }
      else if (code === 'v') { const want = num ?? 1; p = (ctx, at) => ctx.mol.bondSum(at) + ctx.mol.atoms[at].h === want; }
      else if (code === 'R') {
        p = num === null ? (ctx, at) => ctx.atomRingCount[at] > 0 : (ctx, at) => ctx.atomRingCount[at] === num;
      } else { // 'r'
        p = num === null ? (ctx, at) => ctx.atomRingCount[at] > 0 : (ctx, at) => ctx.atomRingSizes[at].has(num);
      }
    } else if (s[i] === '+' || s[i] === '-') {
      const sign = s[i] === '+' ? 1 : -1;
      const rep = /^[+-]+/.exec(s.slice(i));
      const dm = /^[+-](\d+)/.exec(s.slice(i));
      let q: number;
      if (dm) { q = sign * +dm[1]; i += dm[0].length; }
      else if (rep && rep[0].length > 1 && new Set(rep[0]).size === 1) { q = sign * rep[0].length; i += rep[0].length; }
      else {
        i++;
        // bare `+` or `-` without number means positive (>0) or +1; in Daylight SMARTS `+` means +1 unless `+0`
        p = (ctx, at) => (sign > 0 ? ctx.mol.atoms[at].charge > 0 : ctx.mol.atoms[at].charge < 0);
        out.push(neg ? (ctx, at) => !p(ctx, at) : p);
        continue;
      }
      p = (ctx, at) => ctx.mol.atoms[at].charge === q;
    } else if (s[i] === '@') {
      while (s[i] === '@') i++;
      p = () => true;
    } else if (/^\d+/.test(s.slice(i))) {
      const dm = /^\d+/.exec(s.slice(i))!;
      const iso = +dm[0]; i += dm[0].length;
      p = (ctx, at) => ctx.mol.atoms[at].isotope === iso;
    } else {
      // Element symbol (aromatic lowercase or aliphatic uppercase)
      const two = s.slice(i, i + 2);
      if (/^(se|as|te)$/.test(two)) {
        const sym = two[0].toUpperCase() + two[1]; i += 2;
        p = (ctx, at) => ctx.mol.atoms[at].el === sym && ctx.aroAtoms.has(at);
      } else if (/^[bcnoCBNOFPSI]|[A-Z][a-z]/.test(s.slice(i))) {
        const isLower = /^[bcnops]/.test(s[i]);
        if (isLower) {
          const sym = s[i].toUpperCase(); i++;
          p = (ctx, at) => ctx.mol.atoms[at].el === sym && ctx.aroAtoms.has(at);
        } else {
          const em = /^[A-Z][a-z]?/.exec(s.slice(i))!;
          let sym = em[0];
          // Avoid consuming `H` in `[OH]` or `[CH3]` as `Oh` (doesn't exist) vs `Cl`/`Br`/`Si`
          if (sym.length === 2 && Z(sym) === 0) sym = sym[0];
          i += sym.length;
          const mustAliph = ['B', 'C', 'N', 'O', 'P', 'S'].includes(sym);
          p = (ctx, at) => ctx.mol.atoms[at].el === sym && (!mustAliph || !ctx.aroAtoms.has(at));
        }
      } else if (s[i] === 'h') {
        i++;
        const dm = /^\d+/.exec(s.slice(i));
        const want = dm ? +dm[0] : null;
        if (dm) i += dm[0].length;
        p = want === null ? (ctx, at) => ctx.mol.atoms[at].h >= 1 : (ctx, at) => ctx.mol.atoms[at].h === want;
      } else {
        throw new ChemError(`SMARTS: unrecognized token at "${s.slice(i)}" in [${s}]`, 'smarts');
      }
    }
    const base = p;
    out.push(neg ? (ctx, at) => !base(ctx, at) : base);
  }
  return out;
}

const DEFAULT_BOND: BondPred = (ctx, bi) => ctx.mol.bonds[bi].order === 1 || ctx.delocFlags[bi];

function makeBondPred(tok: string): BondPred {
  if (!tok) return DEFAULT_BOND;
  if (tok === '~') return () => true;
  if (tok === '-') return (ctx, bi) => ctx.mol.bonds[bi].order === 1 && !ctx.delocFlags[bi];
  if (tok === '=' ) return (ctx, bi) => ctx.mol.bonds[bi].order === 2 && !ctx.delocFlags[bi];
  if (tok === '#') return (ctx, bi) => ctx.mol.bonds[bi].order === 3;
  if (tok === ':') return (ctx, bi) => ctx.delocFlags[bi] || (ctx.aroAtoms.has(ctx.mol.bonds[bi].a) && ctx.aroAtoms.has(ctx.mol.bonds[bi].b));
  if (tok === '@') return (ctx, bi) => ctx.ringFlags[bi];
  if (tok === '!@') return (ctx, bi) => !ctx.ringFlags[bi];
  return DEFAULT_BOND;
}

const smartsCache = new Map<string, SmartsGraph>();

export function compileSmarts(pattern: string): SmartsGraph {
  const s = pattern.trim();
  if (!s) throw new ChemError('Empty SMARTS pattern', 'smarts');
  const hit = smartsCache.get(s);
  if (hit) return hit;

  const atoms: AtomPred[] = [];
  const edges: { a: number; b: number; pred: BondPred }[] = [];
  const stack: number[] = [];
  const rings = new Map<number, { atom: number; bond: string }>();
  let prev = -1, pendBond = '', i = 0;

  const link = (a: number, b: number, btok: string) => {
    edges.push({ a, b, pred: makeBondPred(btok) });
  };
  const addAtom = (pred: AtomPred) => {
    const id = atoms.length;
    atoms.push(pred);
    if (prev >= 0) link(prev, id, pendBond);
    pendBond = ''; prev = id;
  };

  while (i < s.length) {
    const c = s[i];
    if (c === '(') { stack.push(prev); i++; }
    else if (c === ')') { if (!stack.length) throw new ChemError(`SMARTS "${s}": unbalanced ")"`, 'smarts'); prev = stack.pop()!; i++; }
    else if (c === '.') { prev = -1; pendBond = ''; i++; }
    else if (s.startsWith('!@', i)) { pendBond = '!@'; i += 2; }
    else if ('-=#:~@/\\'.includes(c)) {
      pendBond = (c === '/' || c === '\\') ? '-' : c;
      i++;
    }
    else if (/\d|%/.test(c)) {
      let n: number;
      if (c === '%') { n = +s.slice(i + 1, i + 3); i += 3; } else { n = +c; i++; }
      const open = rings.get(n);
      if (open) { link(open.atom, prev, open.bond || pendBond); rings.delete(n); }
      else rings.set(n, { atom: prev, bond: pendBond });
      pendBond = '';
    }
    else if (c === '[') {
      let depth = 1, j = i + 1;
      while (j < s.length && depth > 0) {
        if (s[j] === '[' || s[j] === '(') depth++;
        else if (s[j] === ']' || s[j] === ')') depth--;
        j++;
      }
      if (depth !== 0) throw new ChemError(`SMARTS "${s}": unclosed "["`, 'smarts');
      let inner = s.slice(i + 1, j - 1);
      // strip atom map `:n` if present at end
      inner = inner.replace(/:\d+$/, '');
      addAtom(parseAtomExpr(inner));
      i = j;
    }
    else if (c === '*') { addAtom(() => true); i++; }
    else if (c === 'a') { addAtom((ctx, at) => ctx.aroAtoms.has(at)); i++; }
    else if (c === 'A' && !/^(Cl|Br)/.test(s.slice(i, i + 2))) { addAtom((ctx, at) => !ctx.aroAtoms.has(at)); i++; }
    else {
      const two = s.slice(i, i + 2);
      if (two === 'Cl' || two === 'Br') { addAtom((ctx, at) => ctx.mol.atoms[at].el === two); i += 2; }
      else if (/^[bcnops]$/.test(c)) {
        const sym = c.toUpperCase(); i++;
        addAtom((ctx, at) => ctx.mol.atoms[at].el === sym && ctx.aroAtoms.has(at));
      }
      else if (/^[BCNOFPSI]$/.test(c)) {
        const sym = c; i++;
        addAtom((ctx, at) => ctx.mol.atoms[at].el === sym && !ctx.aroAtoms.has(at));
      }
      else if (c === 'H') {
        i++;
        addAtom((ctx, at) => ctx.mol.atoms[at].el === 'H');
      }
      else throw new ChemError(`SMARTS "${s}": unexpected "${c}" at position ${i + 1}`, 'smarts');
    }
  }
  if (stack.length || rings.size) throw new ChemError(`SMARTS "${s}": unclosed branch or ring`, 'smarts');
  const compiled: SmartsGraph = { pattern: s, atoms, edges };
  if (smartsCache.size < 1024) smartsCache.set(s, compiled);
  return compiled;
}

function matchSmartsAnchored(ctx: MolContext, g: SmartsGraph, anchorMolAtom: number): boolean {
  if (g.atoms.length === 0) return false;
  if (!g.atoms[0](ctx, anchorMolAtom)) return false;
  const m = g.atoms.length, mol = ctx.mol;
  const map = new Int32Array(m).fill(-1);
  const used = new Uint8Array(mol.atoms.length);
  map[0] = anchorMolAtom; used[anchorMolAtom] = 1;

  const search = (k: number): boolean => {
    if (k === m) return true;
    const prevEdge = g.edges.find(e => (e.a === k && e.b < k) || (e.b === k && e.a < k));
    const cands = prevEdge
      ? mol.adj[map[prevEdge.a === k ? prevEdge.b : prevEdge.a]].map(e => e.to)
      : mol.atoms.map((_, idx) => idx);

    for (const cand of cands) {
      if (used[cand] || !g.atoms[k](ctx, cand)) continue;
      let edgesOk = true;
      for (const e of g.edges) {
        if ((e.a === k && e.b < k) || (e.b === k && e.a < k)) {
          const other = map[e.a === k ? e.b : e.a];
          const bi = mol.bondBetween(cand, other);
          if (bi < 0 || !e.pred(ctx, bi)) { edgesOk = false; break; }
        }
      }
      if (!edgesOk) continue;
      map[k] = cand; used[cand] = 1;
      if (search(k + 1)) return true;
      map[k] = -1; used[cand] = 0;
    }
    return false;
  };
  return search(1);
}

/** Find all unique atom-set matches of a SMARTS pattern in a molecule */
export function matchSmarts(mol: Mol, pattern: string | SmartsGraph, maxMatches = 256): number[][] {
  const g = typeof pattern === 'string' ? compileSmarts(pattern) : pattern;
  const m = g.atoms.length;
  if (m === 0 || mol.atoms.length < m) return [];
  const ctx = getContext(mol);

  // Pre-filter candidate lists per pattern atom
  const domain = g.atoms.map(pred => {
    const list: number[] = [];
    for (let i = 0; i < mol.atoms.length; i++) if (pred(ctx, i)) list.push(i);
    return list;
  });
  if (domain.some(d => d.length === 0)) return [];

  const map = new Int32Array(m).fill(-1);
  const used = new Uint8Array(mol.atoms.length);
  const seenSets = new Set<string>();
  const out: number[][] = [];

  const search = (k: number) => {
    if (out.length >= maxMatches) return;
    if (k === m) {
      const key = [...map].sort((a, b) => a - b).join(',');
      if (!seenSets.has(key)) {
        seenSets.add(key);
        out.push(Array.from(map));
      }
      return;
    }
    const prevEdge = g.edges.find(e => (e.a === k && e.b < k) || (e.b === k && e.a < k));
    const cands = prevEdge
      ? mol.adj[map[prevEdge.a === k ? prevEdge.b : prevEdge.a]].map(e => e.to)
      : domain[k];

    for (const cand of cands) {
      if (used[cand] || !g.atoms[k](ctx, cand)) continue;
      let edgesOk = true;
      for (const e of g.edges) {
        if ((e.a === k && e.b < k) || (e.b === k && e.a < k)) {
          const other = map[e.a === k ? e.b : e.a];
          const bi = mol.bondBetween(cand, other);
          if (bi < 0 || !e.pred(ctx, bi)) { edgesOk = false; break; }
        }
      }
      if (!edgesOk) continue;
      map[k] = cand; used[cand] = 1;
      search(k + 1);
      map[k] = -1; used[cand] = 0;
      if (out.length >= maxMatches) return;
    }
  };
  search(0);
  return out;
}

export function hasSmarts(mol: Mol, pattern: string | SmartsGraph): boolean {
  return matchSmarts(mol, pattern, 1).length > 0;
}

export function countSmarts(mol: Mol, pattern: string | SmartsGraph): number {
  return matchSmarts(mol, pattern, 512).length;
}
