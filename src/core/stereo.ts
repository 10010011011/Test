/* Stereochemistry: stereo elements, symmetry-reduced enumeration (meso forms merge automatically),
   CIP descriptors, 2D wedge depiction and 3D conformers. */
import { Mol, canonical, findRings, ringBondFlags, Z, toLegacyGraph } from './chem';
import { lang } from './runtime';
import '../legacy/chemcore.js';

export interface StereoUnit { kind: 'center' | 'bond' | 'axis'; atom: number; atom2: number; nbrs: number[] }
export interface StereoIsomer { signs: number[]; descriptors: string[]; label: string; chiral: boolean; meso: boolean; relation?: string }
export interface StereoResult { units: StereoUnit[]; isomers: StereoIsomer[]; limit: string | null; notes: string[] }

const permSign = (from: number[], to: number[]) => { const p = from.map(x => to.indexOf(x)); let inv = 0; for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) if (p[i] > p[j]) inv++; return inv % 2 ? -1 : 1; };

function candidates(mol: Mol): StereoUnit[] {
  const out: StereoUnit[] = [], ring = ringBondFlags(mol);
  const leafTag = (i: number) => (mol.degree(i) === 1 ? `${mol.atoms[i].isotope || ''}${mol.atoms[i].el}|${mol.atoms[i].h}|${mol.atoms[i].charge}` : `#${i}`);
  mol.atoms.forEach((a, i) => {
    if (!['C', 'Si', 'N', 'P', 'S'].includes(a.el)) return;
    const nb = mol.adj[i];
    if ((a.el === 'N' && a.charge !== 1) || (a.el !== 'C' && a.el !== 'Si' && a.el !== 'N')) return;
    if (nb.some(e => mol.bonds[e.bond].order !== 1) || nb.length + a.h !== 4 || a.h > 1) return;
    const tags = nb.map(e => leafTag(e.to));
    if (new Set(tags).size !== tags.length) return;
    out.push({ kind: 'center', atom: i, atom2: -1, nbrs: [...nb.map(e => e.to).sort((x, y) => x - y), ...(a.h ? [-1] : [])] });
  });
  mol.bonds.forEach((b, bi) => {
    if (b.order !== 2 || ring[bi]) return;
    const refs: number[] = [];
    for (const [x, y] of [[b.a, b.b], [b.b, b.a]]) {
      const a = mol.atoms[x]; if (a.el !== 'C' && a.el !== 'N') return;
      const subs = mol.adj[x].filter(e => e.to !== y);
      if (subs.some(e => mol.bonds[e.bond].order !== 1) || !subs.length) return;
      if (a.el === 'C' && subs.length + a.h !== 2) return;
      if (a.el === 'N' && (subs.length !== 1 || a.h !== 0)) return;
      if (subs.length === 2 && leafTag(subs[0].to) === leafTag(subs[1].to)) return;
      refs.push(Math.min(...subs.map(e => e.to)));
    }
    out.push({ kind: 'bond', atom: b.a, atom2: b.b, nbrs: refs });
  });
  // Allene axial chirality: sp carbon flanked by two non-ring C=C double bonds: termA = center = termB
  mol.atoms.forEach((a, mid) => {
    if (a.el !== 'C' || mol.adj[mid].length !== 2) return;
    const dbs = mol.adj[mid].filter(e => mol.bonds[e.bond].order === 2 && !ring[e.bond]);
    if (dbs.length !== 2) return;
    const [t1, t2] = [dbs[0].to, dbs[1].to].sort((x, y) => x - y);
    const refs: number[] = [];
    for (const t of [t1, t2]) {
      if (mol.atoms[t].el !== 'C') return;
      const subs = mol.adj[t].filter(e => e.to !== mid);
      if (subs.some(e => mol.bonds[e.bond].order !== 1) || !subs.length || subs.length + mol.atoms[t].h !== 2) return;
      if (subs.length === 2 && leafTag(subs[0].to) === leafTag(subs[1].to)) return;
      refs.push(Math.min(...subs.map(e => e.to)));
    }
    out.push({ kind: 'axis', atom: t1, atom2: t2, nbrs: refs });
  });
  return out;
}

/* CIP sequence rules 1 & 2 (atomic number + isotopic mass number, duplicated atoms for multiple bonds & ring closures) */
const atomCipVal = (mol: Mol, idx: number) => Z(mol.atoms[idx].el) * 1000 + (mol.atoms[idx].isotope || 0);
function spheres(mol: Mol, root: number, start: number, depth = 7): number[][] {
  if (start < 0) return [[1000]];
  type SNode = { atom: number; z: number; path: number[]; leaf: boolean };
  let level: SNode[] = [{ atom: start, z: atomCipVal(mol, start), path: [root, start], leaf: false }];
  const out: number[][] = [];
  for (let d = 0; d < depth && level.length; d++) {
    out.push(level.map(n => n.z).sort((x, y) => y - x));
    const next: SNode[] = [];
    for (const n of level) {
      if (n.leaf) continue;
      const prev = n.path[n.path.length - 2];
      for (const e of mol.adj[n.atom]) {
        const o = mol.bonds[e.bond].order, z = atomCipVal(mol, e.to);
        if (e.to !== prev) next.push(n.path.includes(e.to) ? { atom: e.to, z, path: n.path, leaf: true } : { atom: e.to, z, path: [...n.path, e.to], leaf: false });
        for (let k = 1; k < o; k++) next.push({ atom: e.to, z, path: n.path, leaf: true });
      }
      for (let k = 0; k < mol.atoms[n.atom].h; k++) next.push({ atom: -1, z: 1000, path: n.path, leaf: true });
    }
    level = next;
  }
  return out;
}
/** >0 when branch a outranks branch b at `root`; 0 = not distinguished by rules 1–2 */
export function cipCompare(mol: Mol, root: number, a: number, b: number): number {
  const A = spheres(mol, root, a), B = spheres(mol, root, b);
  for (let d = 0; d < Math.max(A.length, B.length); d++) {
    const x = A[d] || [], y = B[d] || [];
    for (let k = 0; k < Math.max(x.length, y.length); k++) { const diff = (x[k] || 0) - (y[k] || 0); if (diff) return diff; }
  }
  return 0;
}

/** Extract R/S or E/Z hint when user enters stereochemical SMILES (@/@@ or / \) */
export function smilesStereoHint(mol: Mol): string | undefined {
  for (let i = 0; i < mol.atoms.length; i++) {
    const ch = mol.atoms[i].chiral;
    if (!ch) continue;
    const nb = mol.adj[i].map(e => e.to);
    if (nb.length + mol.atoms[i].h !== 4 || mol.atoms[i].h > 1) continue;
    // In SMILES: [C@H](X)(Y)Z looking from first bond toward C, remaining 3 (including H right at C) go anticlockwise (@) or clockwise (@@)
    const ligands = nb.length === 4 ? [nb[0], nb[1], nb[2], nb[3]] : [nb[0], -1, nb[1], nb[2]];
    const order = [...ligands].sort((a, b) => cipCompare(mol, i, b, a));
    if (cipCompare(mol, i, order[0], order[1]) === 0 || cipCompare(mol, i, order[1], order[2]) === 0 || cipCompare(mol, i, order[2], order[3]) === 0) continue;
    const pSign = permSign(ligands, order);
    const sgn = (ch === '@@' ? 1 : -1) * pSign;
    return sgn > 0 ? 'R' : 'S';
  }
  for (const b of mol.bonds) {
    if (b.order !== 2) continue;
    const dA = mol.adj[b.a].find(e => e.to !== b.b && !!mol.bonds[e.bond].dir);
    const dB = mol.adj[b.b].find(e => e.to !== b.a && !!mol.bonds[e.bond].dir);
    if (!dA || !dB) continue;
    const bA = mol.bonds[dA.bond], bB = mol.bonds[dB.bond];
    // Normalise directional slash relative to moving away from the alkene carbon
    const awayA = bA.a === b.a ? bA.dir! : (bA.dir === '/' ? '\\' : '/');
    const awayB = bB.a === b.b ? bB.dir! : (bB.dir === '/' ? '\\' : '/');
    // Note: in `X/C=C/Y`, X->C is `/`, so C->X is `\`; C->Y is `/`. Different away-directions = trans, same away-directions = cis!
    let cis = awayA === awayB ? 1 : -1;
    for (const [x, y, ref] of [[b.a, b.b, dA.to], [b.b, b.a, dB.to]] as const) {
      const subs = mol.adj[x].filter(e => e.to !== y).map(e => e.to), other = subs.find(s => s !== ref) ?? -1;
      const c = cipCompare(mol, x, ref, other);
      if (c === 0) return undefined;
      if (c < 0) cis = -cis;
    }
    return cis > 0 ? 'Z' : 'E';
  }
  return undefined;
}

export function stereoisomers(mol: Mol, named?: Map<number, number>): StereoResult {
  const notes: string[] = [], maxUnits = lang.setting('isomers', 'max_stereo_elements', 8);
  let units = candidates(mol);
  const canon = canonical(mol);
  if (!canon.exact) notes.push('Molecular symmetry search hit its bound; symmetry-equivalent stereoisomers may be listed twice.');
  const H = -1;
  for (;;) {
    if (units.length > maxUnits) return { units, isomers: [], limit: `${units.length} potential stereo elements exceed the limit of ${maxUnits}; stereoisomers were not enumerated.`, notes };
    const k = units.length, byAtom = new Map<number, number>(), byBond = new Map<string, number>();
    units.forEach((u, i) => { if (u.kind === 'center') byAtom.set(u.atom, i); else byBond.set(Math.min(u.atom, u.atom2) + '-' + Math.max(u.atom, u.atom2), i); });
    const acts = canon.autos.map(pi => units.map(u => {
      if (u.kind === 'center') { const t = byAtom.get(pi[u.atom])!; return [t, permSign(u.nbrs.map(x => (x === H ? H : pi[x])), units[t].nbrs)]; }
      const a = pi[u.atom], b = pi[u.atom2], t = byBond.get(Math.min(a, b) + '-' + Math.max(a, b))!, v = units[t];
      const f = v.atom === a ? (pi[u.nbrs[0]] === v.nbrs[0] ? 1 : -1) * (pi[u.nbrs[1]] === v.nbrs[1] ? 1 : -1) : (pi[u.nbrs[0]] === v.nbrs[1] ? 1 : -1) * (pi[u.nbrs[1]] === v.nbrs[0] ? 1 : -1);
      return [t, f];
    }));
    const rep = (mask: number) => { let best = mask; for (const act of acts) { let m = 0; for (let i = 0; i < k; i++) { const bit = (mask >> i) & 1; if (act[i][1] < 0 ? !bit : bit) m |= 1 << act[i][0]; } if (m < best) best = m; } return best; };
    const reps = new Array<number>(1 << k); for (let m = 0; m < 1 << k; m++) reps[m] = rep(m);
    const dead = units.map((_, i) => reps.every((r, m) => reps[m ^ (1 << i)] === r));
    if (dead.some(Boolean)) { units = units.filter((_, i) => !dead[i]); continue; }
    const centerMask = units.reduce((m, u, i) => (u.kind === 'center' || u.kind === 'axis' ? m | (1 << i) : m), 0);
    const uniq = [...new Set(reps)].sort((a, b) => b - a);
    const isomers: StereoIsomer[] = uniq.map(m => {
      const signs = units.map((_, i) => ((m >> i) & 1 ? 1 : -1));
      const mirror = reps[m ^ centerMask], chiral = mirror !== m;
      const desc = units.map((u, i) => describe(mol, u, signs[i], named));
      const hasCenters = centerMask !== 0;
      return { signs, descriptors: desc, label: desc.filter(Boolean).join(','), chiral, meso: !chiral && hasCenters && units.filter(u => u.kind === 'center' || u.kind === 'axis').length > 1 };
    });
    // ring cis/trans annotation for exactly two ring stereocentres in the same ring
    const cents = units.map((u, i) => ({ u, i })).filter(x => x.u.kind === 'center');
    if (cents.length === 2) {
      const ringOf = findRings(mol).find(r => r.includes(cents[0].u.atom) && r.includes(cents[1].u.atom));
      if (ringOf) for (const iso of isomers) {
        const face = cents.map(({ u, i }) => { const p = ringOf.indexOf(u.atom), n = ringOf.length, prev = ringOf[(p + n - 1) % n], next = ringOf[(p + 1) % n]; const exo = u.nbrs.filter(x => x !== prev && x !== next); const ref = exo.filter(x => x >= 0).sort((a, b) => a - b)[0] ?? exo[0]; const other = exo.find(x => x !== ref)!; return iso.signs[i] * permSign(u.nbrs, [prev, next, ref, other]); });
        iso.relation = face[0] === face[1] ? 'cis' : 'trans';
      }
    }
    return { units, isomers, limit: null, notes };
  }
}
function describe(mol: Mol, u: StereoUnit, sign: number, locants?: Map<number, number>): string {
  if (u.kind === 'center') {
    const order = [...u.nbrs].sort((a, b) => cipCompare(mol, u.atom, b, a));
    for (let i = 0; i < 3; i++) if (cipCompare(mol, u.atom, order[i], order[i + 1]) === 0) return (locants?.get(u.atom) ?? '') + (sign > 0 ? 'α' : 'β');
    const chi = sign * permSign(u.nbrs, order);
    return (locants?.get(u.atom) ?? '') + (chi < 0 ? 'R' : 'S');
  }
  if (u.kind === 'axis') {
    const mid = mol.adj[u.atom].find(e => mol.adj[u.atom2].some(e2 => e2.to === e.to))?.to ?? u.atom;
    let same = sign;
    for (const [x, ref] of [[u.atom, u.nbrs[0]], [u.atom2, u.nbrs[1]]] as const) {
      const subs = mol.adj[x].filter(e => e.to !== mid).map(e => e.to), other = subs.find(s => s !== ref) ?? -1;
      const c = cipCompare(mol, x, ref, other); if (c === 0) return '';
      if (c < 0) same = -same;
    }
    const la = locants?.get(u.atom);
    return (la !== undefined ? la : '') + (same > 0 ? 'Ra' : 'Sa');
  }
  let same = sign;
  for (const [x, y, ref] of [[u.atom, u.atom2, u.nbrs[0]], [u.atom2, u.atom, u.nbrs[1]]]) {
    const subs = mol.adj[x].filter(e => e.to !== y).map(e => e.to), other = subs.find(s => s !== ref) ?? -1;
    const c = cipCompare(mol, x, ref, other); if (c === 0) return '';
    if (c < 0) same = -same;
  }
  const la = locants?.get(u.atom), lb = locants?.get(u.atom2);
  return (la !== undefined && lb !== undefined ? Math.min(la, lb) : '') + (same > 0 ? 'Z' : 'E');
}

/* ── 2D layout ─────────────────────────────────────────────────────────── */
export type P2 = [number, number];
export function layout2D(mol: Mol): P2[] {
  const n = mol.atoms.length, pos: (P2 | null)[] = new Array(n).fill(null), adj = mol.adj;
  if (!n) return [];
  const rings = findRings(mol), sysOf = new Array(n).fill(-1), systems: number[][][] = [];
  rings.forEach(r => {
    const hit = [...new Set(r.map(a => sysOf[a]).filter(s => s >= 0))];
    const id = hit.length ? hit[0] : systems.push([]) - 1;
    for (const h of hit.slice(1)) { systems[h].forEach(rr => { systems[id].push(rr); rr.forEach(a => { sysOf[a] = id; }); }); systems[h] = []; }
    systems[id].push(r); r.forEach(a => { sysOf[a] = id; });
  });
  const ringLocal = (sys: number[][]): Map<number, P2> => {
    const L = new Map<number, P2>(), todo = [...sys].sort((a, b) => b.length - a.length);
    const first = todo.shift()!, r0 = 1 / (2 * Math.sin(Math.PI / first.length));
    first.forEach((a, k) => L.set(a, [r0 * Math.cos((2 * Math.PI * k) / first.length), r0 * Math.sin((2 * Math.PI * k) / first.length)]));
    for (let guard = 0; todo.length && guard < 50; guard++) {
      const idx = todo.findIndex(r => r.some(a => L.has(a)) && r.some(a => !L.has(a)));
      if (idx < 0) { const r = todo.shift()!; if (r.every(a => L.has(a))) continue; todo.push(r); if (guard > 40) break; continue; }
      const r = todo.splice(idx, 1)[0], m = r.length;
      let s = r.findIndex((a, k) => L.has(a) && !L.has(r[(k + 1) % m]));
      const rot = r.map((_, k) => r[(s + k) % m]);                    // rot[0] placed, rot[1..] unplaced run
      let run = 1; while (run < m && !L.has(rot[run])) run++;
      const A = L.get(rot[0])!, cen: P2 = [0, 0]; L.forEach(p => { cen[0] += p[0] / L.size; cen[1] += p[1] / L.size; });
      const k = run - 1;
      if (run >= m) {                                                 // spiro: only one shared atom
        const rr = 1 / (2 * Math.sin(Math.PI / m)); let dx = A[0] - cen[0], dy = A[1] - cen[1]; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
        const c: P2 = [A[0] + dx * rr, A[1] + dy * rr], a0 = Math.atan2(A[1] - c[1], A[0] - c[0]);
        for (let j = 1; j < m; j++) L.set(rot[j], [c[0] + rr * Math.cos(a0 + (2 * Math.PI * j) / m), c[1] + rr * Math.sin(a0 + (2 * Math.PI * j) / m)]);
        continue;
      }
      const B = L.get(rot[run % m])!, chord = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, phi = Math.min((2 * Math.PI * (k + 1)) / m, 2 * Math.PI - 0.6);
      const rad = chord / (2 * Math.sin(phi / 2)), mid: P2 = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
      let nx = -(B[1] - A[1]) / chord, ny = (B[0] - A[0]) / chord;
      if ((mid[0] - cen[0]) * nx + (mid[1] - cen[1]) * ny < 0) { nx = -nx; ny = -ny; }
      const c: P2 = [mid[0] - nx * rad * Math.cos(phi / 2), mid[1] - ny * rad * Math.cos(phi / 2)];
      const a0 = Math.atan2(A[1] - c[1], A[0] - c[0]), a1 = Math.atan2(B[1] - c[1], B[0] - c[0]);
      let sweep = a1 - a0; const cross = (A[0] - c[0]) * ny - (A[1] - c[1]) * nx; void cross;
      const out: P2 = [mid[0] + nx, mid[1] + ny];
      const viaPlus = Math.atan2(out[1] - c[1], out[0] - c[0]);
      const norm = (x: number) => ((x % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      sweep = norm(viaPlus - a0) < norm(a1 - a0) ? norm(a1 - a0) : -norm(a0 - a1);
      for (let j = 1; j <= k; j++) L.set(rot[j], [c[0] + rad * Math.cos(a0 + (sweep * j) / (k + 1)), c[1] + rad * Math.sin(a0 + (sweep * j) / (k + 1))]);
      void s;
    }
    sys.forEach(r => r.forEach((a, j) => { if (!L.has(a)) L.set(a, [Math.cos(j) * 0.8, Math.sin(j) * 0.8]); }));
    // bridged / cage systems cannot be drawn from fused polygons: if atoms clash or bonds are stretched, relax with springs
    const ids = [...L.keys()], at = new Map(ids.map((a, k) => [a, k] as [number, number])), P = ids.map((a, k) => [L.get(a)![0] + 0.013 * k, L.get(a)![1] - 0.007 * k]);
    const bs = mol.bonds.filter(b => at.has(b.a) && at.has(b.b)).map(b => [at.get(b.a)!, at.get(b.b)!]), bonded = new Set(bs.map(([i, j]) => i * 1000 + j));
    const bad = () => bs.some(([i, j]) => { const d = Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]); return d < 0.7 || d > 1.35; }) || P.some((p, i) => P.some((q, j) => j > i && Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.5));
    if (bad()) {
      for (let it = 0; it < 500; it++) {
        const F = P.map(() => [0, 0]);
        for (const [i, j] of bs) { const dx = P[j][0] - P[i][0], dy = P[j][1] - P[i][1], d = Math.hypot(dx, dy) || 1e-3, f = (d - 1) * 0.35; F[i][0] += (dx / d) * f; F[i][1] += (dy / d) * f; F[j][0] -= (dx / d) * f; F[j][1] -= (dy / d) * f; }
        for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { if (bonded.has(i * 1000 + j) || bonded.has(j * 1000 + i)) continue; const dx = P[j][0] - P[i][0], dy = P[j][1] - P[i][1], d = Math.hypot(dx, dy) || 1e-3; if (d < 1.6) { const f = (1.6 - d) * 0.12; F[i][0] -= (dx / d) * f; F[i][1] -= (dy / d) * f; F[j][0] += (dx / d) * f; F[j][1] += (dy / d) * f; } }
        P.forEach((p, i) => { p[0] += F[i][0]; p[1] += F[i][1]; });
      }
      ids.forEach((a, k) => L.set(a, [P[k][0], P[k][1]]));
    }
    return L;
  };
  const placed: number[] = [];
  const put = (a: number, p: P2) => { pos[a] = p; placed.push(a); };
  const dropSystem = (sid: number, entry: number, at: P2 | null, dir: number) => {
    const L = ringLocal(systems[sid]); let cx = 0, cy = 0; L.forEach(p => { cx += p[0] / L.size; cy += p[1] / L.size; });
    if (!at) { L.forEach((p, a) => put(a, [p[0] - cx, p[1] - cy])); return; }
    const e = L.get(entry)!, cur = Math.atan2(cy - e[1], cx - e[0]), th = dir - cur, co = Math.cos(th), si = Math.sin(th);
    L.forEach((p, a) => { const x = p[0] - e[0], y = p[1] - e[1]; put(a, [at[0] + x * co - y * si, at[1] + x * si + y * co]); });
  };
  const minDist = (p: P2) => { let d = 1e9; for (const a of placed) d = Math.min(d, Math.hypot(pos[a]![0] - p[0], pos[a]![1] - p[1])); return d; };
  for (const comp of mol.components()) {
    const ox = placed.length ? Math.max(...placed.map(a => pos[a]![0])) + 2.5 : 0;
    const big = systems.map((s, i) => ({ i, size: new Set(s.flat()).size })).filter(s => s.size && comp.includes(systems[s.i][0][0])).sort((a, b) => b.size - a.size)[0];
    const before = placed.length;
    if (big) dropSystem(big.i, -1, null, 0);
    else { let far = comp[0]; for (let pass = 0; pass < 2; pass++) { const dist = new Map<number, number>([[far, 0]]), q = [far]; for (let k = 0; k < q.length; k++) for (const e of adj[q[k]]) if (!dist.has(e.to)) { dist.set(e.to, dist.get(q[k])! + 1); q.push(e.to); } far = q[q.length - 1]; } put(far, [0, 0]); }
    for (let k = before; k < placed.length; k++) pos[placed[k]] = [pos[placed[k]]![0] + ox, pos[placed[k]]![1]];
    for (let qi = before; qi < placed.length; qi++) {
      const a = placed[qi], P = pos[a]!, done = adj[a].filter(e => pos[e.to]), todo = adj[a].filter(e => !pos[e.to]).map(e => e.to);
      if (!todo.length) continue;
      const linear = mol.piCount(a) >= 2 && adj[a].length === 2;
      let angles: number[];
      if (!done.length) angles = todo.map((_, j) => Math.PI / 6 + (2 * Math.PI * j) / Math.max(todo.length, 1));
      else {
        let sx = 0, sy = 0; for (const e of done) { const q = pos[e.to]!, d = Math.hypot(q[0] - P[0], q[1] - P[1]) || 1; sx += (q[0] - P[0]) / d; sy += (q[1] - P[1]) / d; }
        const out = Math.hypot(sx, sy) < 1e-6 ? Math.PI / 2 : Math.atan2(-sy, -sx), m = todo.length;
        if (done.length === 1 && !linear) angles = m === 1 ? [out + Math.PI / 3, out - Math.PI / 3] : m === 2 ? [out + Math.PI / 3, out - Math.PI / 3] : m === 3 ? [out, out + Math.PI / 2, out - Math.PI / 2] : todo.map((_, j) => out + (2 * Math.PI * (j + 1)) / (m + 1) - Math.PI);
        else angles = m === 1 ? [out] : m === 2 ? [out + 0.52, out - 0.52] : todo.map((_, j) => out + ((j - (m - 1) / 2) * 2 * Math.PI) / (m + done.length));
        if (done.length === 1 && !linear && m <= 3) {
          // weight of each branch = atoms still to be placed behind it; the heaviest one is the main chain
          const weight = (t: number) => { const seen = new Set<number>([a, t]), q = [t]; for (let k = 0; k < q.length && q.length < 60; k++) for (const e of adj[q[k]]) if (!seen.has(e.to) && !pos[e.to]) { seen.add(e.to); q.push(e.to); } return q.length; };
          todo.sort((x, y) => weight(y) - weight(x));
          if (m <= 2) { const sc = angles.map(t => { const p: P2 = [P[0] + Math.cos(t), P[1] + Math.sin(t)]; return minDist(p) * 100 - Math.abs(Math.sin(t)); }); if (sc[1] > sc[0]) angles = [angles[1], angles[0]]; }
        }
      }
      todo.forEach((t, j) => {
        if (pos[t]) return;
        const th = angles[j % angles.length], p: P2 = [P[0] + Math.cos(th), P[1] + Math.sin(th)];
        if (sysOf[t] >= 0) dropSystem(sysOf[t], t, p, th); else put(t, p);
      });
    }
  }
  // last pass: where two non-bonded atoms still collide, swing the smaller branch about its bond to the freest angle
  const xy = pos.map(p => p || ([0, 0] as P2)), ringB = ringBondFlags(mol);
  const bondedTo = (i: number, j: number) => mol.bondBetween(i, j) >= 0;
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      if (bondedTo(i, j) || Math.hypot(xy[i][0] - xy[j][0], xy[i][1] - xy[j][1]) >= 0.5) continue;
      let best: { branch: number[]; pivot: number } | null = null;
      for (const [t, other] of [[i, j], [j, i]]) for (const e of adj[t]) {
        if (ringB[e.bond]) continue;
        const branch = side(mol, e.to, t);
        if (!branch.includes(other) && (!best || branch.length < best.branch.length)) best = { branch, pivot: e.to };
      }
      if (!best) continue;
      const inBranch = new Set(best.branch), o = xy[best.pivot];
      const clearance = (th: number) => { const c = Math.cos(th), sn = Math.sin(th); let d = 9; for (const t of best!.branch) { const x = xy[t][0] - o[0], y = xy[t][1] - o[1], px = o[0] + x * c - y * sn, py = o[1] + x * sn + y * c; for (let k = 0; k < n; k++) if (!inBranch.has(k) && k !== best!.pivot) d = Math.min(d, Math.hypot(xy[k][0] - px, xy[k][1] - py)); } return d; };
      let bestTh = 0, bestD = clearance(0);
      for (const deg of [20, -20, 40, -40, 60, -60, 90, -90, 120, -120, 180]) { const d = clearance((deg * Math.PI) / 180) - Math.abs(deg) * 0.0005; if (d > bestD + 0.05) { bestD = d; bestTh = (deg * Math.PI) / 180; } }
      if (bestTh) { const c = Math.cos(bestTh), sn = Math.sin(bestTh); for (const t of best.branch) { const x = xy[t][0] - o[0], y = xy[t][1] - o[1]; xy[t] = [o[0] + x * c - y * sn, o[1] + x * sn + y * c]; } moved = true; }
    }
    if (!moved) break;
  }
  return xy;
}

export interface Depiction { atoms: { x: number; y: number; el: string; h: number; charge: number; radical: number; isotope?: number; label: string }[]; bonds: { a: number; b: number; order: number; style: 'plain' | 'wedge' | 'hash' }[] }
const side = (mol: Mol, a: number, b: number) => { const seen = new Set<number>([a, b]), q = [b]; for (let k = 0; k < q.length; k++) for (const e of mol.adj[q[k]]) if (!seen.has(e.to)) { seen.add(e.to); q.push(e.to); } return q; };
const det3 = (a: number[], b: number[], c: number[]) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
const sub3 = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** 2D drawing; with `units` + `signs` the double-bond geometry is enforced and one wedge/hash is drawn per stereocentre */
export function depict(mol: Mol, units: StereoUnit[] = [], signs: number[] = [], fixed?: P2[]): Depiction {
  const pos = fixed ? fixed.map(p => [p[0], p[1]] as P2) : layout2D(mol);
  units.forEach((u, i) => {
    if (u.kind !== 'bond') return;
    const A = pos[u.atom], B = pos[u.atom2], ax = B[0] - A[0], ay = B[1] - A[1];
    const sd = (p: P2, o: P2) => Math.sign(ax * (p[1] - o[1]) - ay * (p[0] - o[0]));
    if (sd(pos[u.nbrs[0]], A) * sd(pos[u.nbrs[1]], B) !== signs[i]) {
      const L = ax * ax + ay * ay;
      for (const t of side(mol, u.atom, u.atom2)) { if (t === u.atom2) continue; const px = pos[t][0] - A[0], py = pos[t][1] - A[1], d = (px * ax + py * ay) / L; pos[t] = [A[0] + 2 * d * ax - px, A[1] + 2 * d * ay - py]; }
    }
  });
  const ring = ringBondFlags(mol), isCenter = new Set(units.filter(u => u.kind === 'center').map(u => u.atom));
  const bonds: Depiction['bonds'] = mol.bonds.map(b => ({ a: b.a, b: b.b, order: b.order, style: 'plain' }));
  units.forEach((u, i) => {
    if (u.kind === 'axis') {
      const bi = mol.bondBetween(u.atom2, u.nbrs[1]);
      if (bi >= 0) {
        bonds[bi].style = signs[i] > 0 ? 'wedge' : 'hash';
        if (bonds[bi].a !== u.atom2) { bonds[bi].b = bonds[bi].a; bonds[bi].a = u.atom2; }
      }
      return;
    }
    if (u.kind !== 'center') return;
    const c = u.atom, heavy = u.nbrs.filter(x => x >= 0);
    const score = (x: number) => (isCenter.has(x) ? 100 : 0) + (ring[mol.bondBetween(c, x)] ? 10 : 0) + mol.degree(x);
    for (const w of [...heavy].sort((x, y) => score(x) - score(y))) {
      const vec = new Map<number, number[]>();
      let sx = 0, sy = 0;
      heavy.forEach(x => { const dx = pos[x][0] - pos[c][0], dy = pos[x][1] - pos[c][1], d = Math.hypot(dx, dy) || 1; vec.set(x, [dx / d, dy / d, x === w ? 0.9 : 0]); sx += dx / d; sy += dy / d; });
      if (u.nbrs.includes(-1)) { const d = Math.hypot(sx, sy); vec.set(-1, d > 0.25 ? [(-sx / d) * 0.6, (-sy / d) * 0.6, -0.8] : [0, 0, -1]); }
      else if (heavy.length === 4) heavy.forEach(x => { if (x !== w) vec.get(x)![2] = -0.3; });
      const v = u.nbrs.map(x => vec.get(x)!), vol = det3(sub3(v[0], v[3]), sub3(v[1], v[3]), sub3(v[2], v[3]));
      if (Math.abs(vol) < 0.05) continue;
      const bi = mol.bondBetween(c, w), bd = bonds[bi];
      bd.style = Math.sign(vol) === signs[i] ? 'wedge' : 'hash';
      if (bd.a !== c) { bd.b = bd.a; bd.a = c; }
      break;
    }
  });
  return { atoms: mol.atoms.map((a, i) => ({ x: pos[i][0], y: pos[i][1], el: a.el, h: a.h, charge: a.charge, radical: mol.radicals(i), isotope: a.isotope, label: a.el })), bonds };
}

/* ── 3D conformer with the requested configuration (null → caller falls back to the 2D drawing) ── */
export interface Conformer { atoms: { el: string; x: number; y: number; z: number }[]; bonds: [number, number, number][] }
export function conformer(mol: Mol, units: StereoUnit[] = [], signs: number[] = []): Conformer | null {
  const Core = (globalThis as any).Chem3DCore;
  if (!Core || mol.atoms.length > 60) return null;
  try {
    const g = toLegacyGraph(mol), info = Core.analyze(g.atoms, g.bonds);
    Core.embed3D(g.atoms, g.bonds, info);
    if (g.atoms.length > 1 && !Core.valid3D(g.atoms)) return null;
    const P: number[][] = g.atoms.map((a: any) => [a.x, a.y, a.z3 ?? a.z ?? 0]);
    if (P.some(p => p.some(v => typeof v !== 'number' || !isFinite(v)))) return null;
    const nb: number[][] = g.atoms.map(() => []); g.bonds.forEach(([a, b]) => { nb[a].push(b); nb[b].push(a); });
    const branch = (from: number, to: number): number[] | null => { const seen = new Set<number>([from, to]), q = [to]; for (let k = 0; k < q.length; k++) for (const y of nb[q[k]]) { if (y === from && q[k] !== to) return null; if (!seen.has(y)) { seen.add(y); q.push(y); } } return q; };
    const idx = (u: StereoUnit, x: number) => (x >= 0 ? x : g.hOf[u.atom][0]);
    const centerSign = (u: StereoUnit) => { const v = u.nbrs.map(x => P[idx(u, x)]); return Math.sign(det3(sub3(v[0], v[3]), sub3(v[1], v[3]), sub3(v[2], v[3]))); };
    const bondSign = (u: StereoUnit) => { const A = P[u.atom], B = P[u.atom2], ax = sub3(B, A), L = ax[0] ** 2 + ax[1] ** 2 + ax[2] ** 2; const perp = (p: number[], o: number[]) => { const d = sub3(p, o), t = (d[0] * ax[0] + d[1] * ax[1] + d[2] * ax[2]) / L; return [d[0] - t * ax[0], d[1] - t * ax[1], d[2] - t * ax[2]]; }; const x = perp(P[u.nbrs[0]], A), y = perp(P[u.nbrs[1]], B); return Math.sign(x[0] * y[0] + x[1] * y[1] + x[2] * y[2]); };
    const spin = (atoms: number[], o: number[], axis: number[]) => { const L = Math.hypot(axis[0], axis[1], axis[2]) || 1, k = axis.map(v => v / L); for (const t of atoms) { const d = sub3(P[t], o), dot = d[0] * k[0] + d[1] * k[1] + d[2] * k[2]; P[t] = [o[0] + 2 * dot * k[0] - d[0], o[1] + 2 * dot * k[1] - d[1], o[2] + 2 * dot * k[2] - d[2]]; } };
    if (units.some(u => u.kind === 'axis')) return null;
    const wrong = () => units.filter((u, i) => (u.kind === 'center' ? centerSign(u) : bondSign(u)) !== signs[i]).length;
    if (units.length) {
      const before = wrong(); P.forEach(p => { p[0] = -p[0]; }); if (wrong() > before) P.forEach(p => { p[0] = -p[0]; });
      for (let pass = 0; pass < 3 && wrong(); pass++) units.forEach((u, i) => {
        if (u.kind === 'bond') { if (bondSign(u) !== signs[i]) { const br = branch(u.atom, u.atom2); if (br) spin(br.filter(t => t !== u.atom2), P[u.atom], sub3(P[u.atom2], P[u.atom])); } return; }
        if (u.kind !== 'center' || centerSign(u) === signs[i]) return;
        const free = u.nbrs.map(x => idx(u, x)).map(x => ({ x, br: branch(u.atom, x) })).filter(o => o.br).sort((a, b) => a.br!.length - b.br!.length);
        if (free.length < 2) return;
        const c = P[u.atom], ua = sub3(P[free[0].x], c), ub = sub3(P[free[1].x], c), la = Math.hypot(ua[0], ua[1], ua[2]) || 1, lb = Math.hypot(ub[0], ub[1], ub[2]) || 1;
        spin([...free[0].br!, ...free[1].br!], c, [ua[0] / la + ub[0] / lb, ua[1] / la + ub[1] / lb, ua[2] / la + ub[2] / lb]);
      });
      if (wrong()) return null;
    }
    return { atoms: g.atoms.map((_a: any, i: number) => ({ el: i < mol.atoms.length ? mol.atoms[i].el : 'H', x: P[i][0], y: P[i][1], z: P[i][2] })), bonds: g.bonds };
  } catch { return null; }
}
