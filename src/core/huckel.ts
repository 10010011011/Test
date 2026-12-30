/* ─────────────────────────────────────────────────────────────────────────────
   Hückel Molecular Orbital (HMO) Quantum Engine (Streitwieser / Van Catledge
   heteroatom parameterization + exact Jacobi real-symmetric eigensolver).
   ───────────────────────────────────────────────────────────────────────────── */
import { Mol, hybridization } from './chem';

export interface HuckelOrbital {
  index: number;
  x: number;               // eigenvalue in β units: E = α + x·β (x > 0 is bonding)
  occupancy: number;       // 0, 1, or 2 electrons
  coeffs: number[];        // LCAO coefficients over the π-subset atoms (indexed by piAtoms)
}

export interface HuckelResult {
  piAtoms: number[];                    // indices of atoms participating in the π system
  totalPiElectrons: number;
  orbitals: HuckelOrbital[];
  homo: number | null;                  // x_HOMO (in β units)
  lumo: number | null;                  // x_LUMO (in β units)
  somo: number | null;
  homoLumoGap: number | null;           // |x_HOMO - x_LUMO| in |β| units
  totalPiEnergy: number;                // Σ n_k x_k (in β units)
  localizedEnergy: number;              // reference isolated π bonds + lone pairs (in β units)
  delocalizationEnergy: number;         // DE_π = totalPiEnergy - localizedEnergy (in |β|)
  repe: number;                         // Resonance Energy Per π Electron
  piPopulations: Record<number, number>;// q_r per atom index in Mol
  piCharges: Record<number, number>;    // z_r - q_r
  piBondOrders: number[];               // Coulson mobile π bond order per bond in Mol
  fukuiElectrophilic: Record<number, number>; // f⁻_r (HOMO density — EAS / electrophilic attack)
  fukuiNucleophilic: Record<number, number>;  // f⁺_r (LUMO density — nucleophilic attack)
  fukuiRadical: Record<number, number>;       // f⁰_r
}

// Van Catledge / Streitwieser heteroatom parameters:
// h_X for α_X = α_C + h_X·β (1e contributor vs 2e lone-pair contributor)
const H_1E: Record<string, number> = { B: -0.45, C: 0.0, N: 0.51, O: 0.97, S: 0.46, P: 0.35, Si: -0.2 };
const H_2E: Record<string, number> = { C: 0.0, N: 1.37, O: 2.09, S: 1.11, F: 2.71, Cl: 1.48, Br: 1.25, I: 1.0 };
const K_BOND: Record<string, number> = {
  'C-C': 1.0, 'C-N': 1.02, 'C-O': 0.96, 'C-S': 0.69, 'C-B': 0.73,
  'C-F': 0.52, 'C-Cl': 0.41, 'C-Br': 0.33, 'C-I': 0.25,
  'N-N': 0.98, 'N-O': 0.89, 'O-O': 0.75, 'C-P': 0.70,
};

function bondBeta(elA: string, elB: string): number {
  return K_BOND[`${elA}-${elB}`] ?? K_BOND[`${elB}-${elA}`] ?? 0.8;
}

/** Cyclic Jacobi symmetric eigenvalue solver: A = V diag(d) V^T */
function jacobiEigen(matrix: number[][]): { values: number[]; vectors: number[][] } {
  const n = matrix.length;
  if (n === 0) return { values: [], vectors: [] };
  const A = matrix.map(r => [...r]);
  const V: number[][] = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (__, j) => (i === j ? 1 : 0)));
  if (n === 1) return { values: [A[0][0]], vectors: V };

  for (let sweep = 0; sweep < 60; sweep++) {
    let maxOff = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) maxOff = Math.max(maxOff, Math.abs(A[p][q]));
    if (maxOff < 1e-11) break;

    for (let p = 0; p < n - 1; p++) {
      for (let q = p + 1; q < n; q++) {
        const apq = A[p][q];
        if (Math.abs(apq) < 1e-13) continue;
        const diff = A[q][q] - A[p][p];
        let t: number;
        if (Math.abs(apq) < 1e-15 * Math.abs(diff)) t = apq / diff;
        else {
          const phi = diff / (2 * apq);
          t = 1 / (Math.abs(phi) + Math.sqrt(phi * phi + 1));
          if (phi < 0) t = -t;
        }
        const c = 1 / Math.sqrt(1 + t * t), s = t * c, tau = s / (1 + c);
        A[p][p] -= t * apq;
        A[q][q] += t * apq;
        A[p][q] = A[q][p] = 0;
        for (let r = 0; r < p; r++) {
          const arp = A[r][p], arq = A[r][q];
          A[r][p] = A[p][r] = arp - s * (arq + tau * arp);
          A[r][q] = A[q][r] = arq + s * (arp - tau * arq);
        }
        for (let r = p + 1; r < q; r++) {
          const apr = A[p][r], arq = A[r][q];
          A[p][r] = A[r][p] = apr - s * (arq + tau * apr);
          A[r][q] = A[q][r] = arq + s * (apr - tau * arq);
        }
        for (let r = q + 1; r < n; r++) {
          const apr = A[p][r], aqr = A[q][r];
          A[p][r] = A[r][p] = apr - s * (aqr + tau * apr);
          A[q][r] = A[r][q] = aqr + s * (apr - tau * aqr);
        }
        for (let r = 0; r < n; r++) {
          const vrp = V[r][p], vrq = V[r][q];
          V[r][p] = vrp - s * (vrq + tau * vrp);
          V[r][q] = vrq + s * (vrp - tau * vrq);
        }
      }
    }
  }
  const order = Array.from({ length: n }, (_, i) => i).sort((i, j) => A[j][j] - A[i][i]); // descending x (lowest energy / most bonding first)
  return {
    values: order.map(i => A[i][i]),
    vectors: order.map(col => Array.from({ length: n }, (_, row) => V[row][col])),
  };
}

const hmoCache = new WeakMap<Mol, HuckelResult>();

export function solveHuckel(mol: Mol): HuckelResult {
  const cached = hmoCache.get(mol);
  if (cached) return cached;

  // Determine which atoms contribute a p-orbital and how many π electrons (0, 1, or 2)
  const piContrib = new Array<number>(mol.atoms.length).fill(-1);
  for (let i = 0; i < mol.atoms.length; i++) {
    const a = mol.atoms[i];
    if (a.el === 'H') continue;
    const pi = mol.piCount(i);
    if (pi >= 1) {
      // An atom with ≥1 π bond contributes 1 electron to the main π plane (e.g. C=C, pyridine N, C=O)
      piContrib[i] = 1;
    } else {
      const hyb = hybridization(mol, i);
      if (hyb === 'sp2' || hyb === 'sp') {
        const nb = mol.nonbonding(i);
        if (nb === 0) piContrib[i] = 0;       // carbocation / borane empty p orbital
        else if (nb === 1) piContrib[i] = 1;  // π-delocalizable radical
        else piContrib[i] = 2;                // pyrrole N, furan O, aniline N, phenoxide O⁻, carbanion C⁻
      }
    }
  }

  const piAtoms = piContrib.map((c, i) => (c >= 0 ? i : -1)).filter(i => i >= 0);
  const m = piAtoms.length;
  const idxOf = new Map<number, number>(piAtoms.map((at, k) => [at, k]));

  if (m === 0) {
    const empty: HuckelResult = {
      piAtoms: [], totalPiElectrons: 0, orbitals: [],
      homo: null, lumo: null, somo: null, homoLumoGap: null,
      totalPiEnergy: 0, localizedEnergy: 0, delocalizationEnergy: 0, repe: 0,
      piPopulations: {}, piCharges: {}, piBondOrders: mol.bonds.map(() => 0),
      fukuiElectrophilic: {}, fukuiNucleophilic: {}, fukuiRadical: {},
    };
    hmoCache.set(mol, empty);
    return empty;
  }

  const H = Array.from({ length: m }, () => new Array<number>(m).fill(0));
  for (let u = 0; u < m; u++) {
    const ai = piAtoms[u], a = mol.atoms[ai], z = piContrib[ai];
    let hParam = z === 2 ? (H_2E[a.el] ?? 1.0) : (H_1E[a.el] ?? 0.0);
    // Formal charge shifts Coulomb integral slightly (more positive = deeper orbital)
    hParam += a.charge * 0.35;
    H[u][u] = hParam;
  }
  for (const b of mol.bonds) {
    const u = idxOf.get(b.a), v = idxOf.get(b.b);
    if (u !== undefined && v !== undefined) {
      const k = bondBeta(mol.atoms[b.a].el, mol.atoms[b.b].el);
      H[u][v] = H[v][u] = k;
    }
  }

  const { values, vectors } = jacobiEigen(H);
  const totalPiElectrons = piAtoms.reduce((s, ai) => s + piContrib[ai], 0);

  // Fill orbitals respecting degenerate shells (Aufbau + Hund average for degenerate frontier)
  const occ = new Array<number>(m).fill(0);
  let rem = totalPiElectrons;
  let idx = 0;
  while (idx < m && rem > 0) {
    let end = idx + 1;
    while (end < m && Math.abs(values[end] - values[idx]) < 1e-6) end++;
    const deg = end - idx, cap = 2 * deg;
    if (rem >= cap) {
      for (let k = idx; k < end; k++) occ[k] = 2;
      rem -= cap;
    } else {
      const each = rem / deg;
      for (let k = idx; k < end; k++) occ[k] = each;
      rem = 0;
    }
    idx = end;
  }

  const orbitals: HuckelOrbital[] = values.map((x, k) => ({
    index: k + 1,
    x: Math.round(x * 10000) / 10000,
    occupancy: Math.round(occ[k] * 1000) / 1000,
    coeffs: vectors[k].map(c => Math.round(c * 10000) / 10000),
  }));

  let homoIdx = -1, lumoIdx = -1, somoIdx = -1;
  for (let k = 0; k < m; k++) {
    if (occ[k] > 0.01) homoIdx = k;
    if (Math.abs(occ[k] - 1) < 0.4) somoIdx = k;
    if (lumoIdx < 0 && occ[k] < 1.99 && (occ[k] < 0.01 || k > homoIdx)) lumoIdx = k;
  }
  if (lumoIdx < 0) {
    for (let k = 0; k < m; k++) if (occ[k] < 1.99) { lumoIdx = k; break; }
  }

  const homo = homoIdx >= 0 ? orbitals[homoIdx].x : null;
  const lumo = lumoIdx >= 0 ? orbitals[lumoIdx].x : null;
  const somo = somoIdx >= 0 ? orbitals[somoIdx].x : null;
  const homoLumoGap = homo !== null && lumo !== null ? Math.round(Math.abs(homo - lumo) * 10000) / 10000 : null;

  const totalPiEnergy = values.reduce((s, x, k) => s + occ[k] * x, 0);

  // Localized reference energy: isolated double bonds + isolated 2e lone pairs + isolated empty/1e centres
  let localizedEnergy = 0;
  const usedInRef = new Set<number>();
  for (const b of mol.bonds) {
    if (b.order >= 2 && idxOf.has(b.a) && idxOf.has(b.b) && !usedInRef.has(b.a) && !usedInRef.has(b.b)) {
      usedInRef.add(b.a); usedInRef.add(b.b);
      const ha = H[idxOf.get(b.a)!][idxOf.get(b.a)!], hb = H[idxOf.get(b.b)!][idxOf.get(b.b)!];
      const kab = H[idxOf.get(b.a)!][idxOf.get(b.b)!];
      const root = 0.5 * (ha + hb + Math.sqrt((ha - hb) ** 2 + 4 * kab * kab));
      localizedEnergy += 2 * root;
    }
  }
  for (const ai of piAtoms) {
    if (usedInRef.has(ai)) continue;
    const u = idxOf.get(ai)!;
    localizedEnergy += piContrib[ai] * H[u][u];
  }
  const delocalizationEnergy = Math.round((totalPiEnergy - localizedEnergy) * 10000) / 10000;
  const repe = totalPiElectrons > 0 ? Math.round((delocalizationEnergy / totalPiElectrons) * 10000) / 10000 : 0;

  // Populations, charges, bond orders, and frontier Fukui indices
  const piPopulations: Record<number, number> = {};
  const piCharges: Record<number, number> = {};
  const fukuiElectrophilic: Record<number, number> = {};
  const fukuiNucleophilic: Record<number, number> = {};
  const fukuiRadical: Record<number, number> = {};

  const homoGroup = homoIdx >= 0 ? values.map((v, k) => (Math.abs(v - values[homoIdx]) < 1e-5 ? k : -1)).filter(k => k >= 0) : [];
  const lumoGroup = lumoIdx >= 0 ? values.map((v, k) => (Math.abs(v - values[lumoIdx]) < 1e-5 ? k : -1)).filter(k => k >= 0) : [];

  for (let u = 0; u < m; u++) {
    const ai = piAtoms[u];
    let q = 0;
    for (let k = 0; k < m; k++) q += occ[k] * vectors[k][u] * vectors[k][u];
    piPopulations[ai] = Math.round(q * 10000) / 10000;
    piCharges[ai] = Math.round((piContrib[ai] - q) * 10000) / 10000;

    const fm = homoGroup.length ? homoGroup.reduce((s, k) => s + vectors[k][u] ** 2, 0) / homoGroup.length : 0;
    const fp = lumoGroup.length ? lumoGroup.reduce((s, k) => s + vectors[k][u] ** 2, 0) / lumoGroup.length : 0;
    fukuiElectrophilic[ai] = Math.round(fm * 10000) / 10000;
    fukuiNucleophilic[ai] = Math.round(fp * 10000) / 10000;
    fukuiRadical[ai] = Math.round(0.5 * (fm + fp) * 10000) / 10000;
  }

  const piBondOrders = mol.bonds.map(b => {
    const u = idxOf.get(b.a), v = idxOf.get(b.b);
    if (u === undefined || v === undefined) return 0;
    let p = 0;
    for (let k = 0; k < m; k++) p += occ[k] * vectors[k][u] * vectors[k][v];
    return Math.round(p * 10000) / 10000;
  });

  const result: HuckelResult = {
    piAtoms,
    totalPiElectrons,
    orbitals,
    homo,
    lumo,
    somo,
    homoLumoGap,
    totalPiEnergy: Math.round(totalPiEnergy * 10000) / 10000,
    localizedEnergy: Math.round(localizedEnergy * 10000) / 10000,
    delocalizationEnergy,
    repe,
    piPopulations,
    piCharges,
    piBondOrders,
    fukuiElectrophilic,
    fukuiNucleophilic,
    fukuiRadical,
  };
  hmoCache.set(mol, result);
  return result;
}
