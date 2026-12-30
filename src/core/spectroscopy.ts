/* ─────────────────────────────────────────────────────────────────────────────
   C3L v2.1 Spectroscopy (¹³C NMR, ¹H NMR, FT-IR, HRMS Isotopic Envelope) &
   Constructive Strategic Retrosynthesis Engine.
   ───────────────────────────────────────────────────────────────────────────── */
import {
  Mol, ChemError, canonical, toSmiles, molFormula, exactMass, hybridization,
  aromaticRings, ringBondFlags, formulaCounts,
} from './chem';
import { matchSmarts } from './smarts';
import { lang, resolve, namesFor } from './runtime';
import { iupacName } from './naming';

/* ═══ 1. Graph Automorphism Symmetry Orbits ═══════════════════════════════ */
export function atomSymmetryOrbits(mol: Mol): { orbitOf: number[]; orbits: number[][] } {
  const n = mol.atoms.length;
  const canon = canonical(mol);
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const unite = (a: number, b: number) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb); };

  for (const perm of canon.autos) {
    for (let i = 0; i < n; i++) unite(i, perm[i]);
  }
  const map = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    const list = map.get(r);
    if (list) list.push(i); else map.set(r, [i]);
  }
  const orbits = [...map.values()];
  const orbitOf = new Array<number>(n).fill(0);
  orbits.forEach((orb, idx) => orb.forEach(a => { orbitOf[a] = idx; }));
  return { orbitOf, orbits };
}

/* ═══ 2. ¹³C & ¹H NMR Predictors (Symmetry + Shoolery / Grant–Paul) ═══════ */
export interface C13Signal {
  id: number;
  ppm: number;
  carbonCount: number;
  atoms: number[];
  dept: 'C (quat)' | 'CH' | 'CH2' | 'CH3';
  environment: string;
}

export interface H1Signal {
  id: number;
  ppm: number;
  hydrogens: number;
  multiplicity: 's' | 'br s' | 'd' | 't' | 'q' | 'pent' | 'sext' | 'sept' | 'm';
  coupledProtons: number;
  atoms: number[];
  environment: string;
}

function predictCarbonShift(mol: Mol, idx: number, aroSet: Set<number>, ringFlags: boolean[]): { ppm: number; env: string } {
  const a = mol.atoms[idx];
  const hyb = hybridization(mol, idx);
  const nbrs = mol.adj[idx];

  // Carbonyl / acyl / imine / nitrile carbons
  const dblO = nbrs.find(e => mol.bonds[e.bond].order === 2 && mol.atoms[e.to].el === 'O');
  if (dblO) {
    const other = nbrs.filter(e => e.to !== dblO.to).map(e => mol.atoms[e.to]);
    if (other.some(x => x.el === 'O' && x.h > 0)) return { ppm: 176.5, env: 'Carboxylic acid C=O' };
    if (other.some(x => x.el === 'O' && x.charge < 0)) return { ppm: 181.0, env: 'Carboxylate C=O' };
    if (other.some(x => x.el === 'O')) return { ppm: 171.2, env: 'Ester / lactone C=O' };
    if (other.some(x => x.el === 'N')) return { ppm: 169.4, env: 'Amide / lactam C=O' };
    if (other.some(x => ['F', 'Cl', 'Br'].includes(x.el))) return { ppm: 170.5, env: 'Acyl halide C=O' };
    if (a.h >= 1) return { ppm: 199.8, env: 'Aldehyde CH=O' };
    return { ppm: 206.7, env: 'Ketone C=O' };
  }
  if (nbrs.some(e => mol.bonds[e.bond].order === 3 && mol.atoms[e.to].el === 'N')) {
    return { ppm: 118.2, env: 'Nitrile C≡N' };
  }

  // Aromatic carbon
  if (aroSet.has(idx)) {
    let ppm = 128.5;
    let env = a.h > 0 ? 'Aromatic C–H' : 'Aromatic quaternary C';
    for (const e of nbrs) {
      if (aroSet.has(e.to)) {
        if (mol.atoms[e.to].el === 'N') ppm += 19.5;
        else if (mol.atoms[e.to].el === 'O') ppm += 14.0;
        continue;
      }
      const sub = mol.atoms[e.to];
      if (sub.el === 'O') { ppm += 28.5; env = 'Aromatic C–O (ipso)'; }
      else if (sub.el === 'N') {
        const isNitro = mol.adj[e.to].some(e2 => mol.atoms[e2.to].el === 'O' && mol.bonds[e2.bond].order === 2);
        ppm += isNitro ? 19.8 : 18.5;
        env = isNitro ? 'Aromatic C–NO₂' : 'Aromatic C–N (ipso)';
      } else if (sub.el === 'F') { ppm += 34.8; env = 'Aromatic C–F'; }
      else if (sub.el === 'Cl') { ppm += 6.2; env = 'Aromatic C–Cl'; }
      else if (sub.el === 'Br') { ppm -= 5.5; env = 'Aromatic C–Br'; }
      else if (sub.el === 'I') { ppm -= 32.0; env = 'Aromatic C–I'; }
      else if (sub.el === 'B') { ppm += 2.5; env = 'Aromatic C–B'; }
      else if (sub.el === 'C') { ppm += 9.2; env = 'Substituted aromatic C'; }
    }
    // Ortho electronic shielding/deshielding from ring neighbors' exocyclic groups
    for (const e of nbrs) {
      if (!aroSet.has(e.to)) continue;
      for (const e2 of mol.adj[e.to]) {
        if (aroSet.has(e2.to)) continue;
        const exo = mol.atoms[e2.to];
        if (exo.el === 'O' || (exo.el === 'N' && exo.charge === 0)) ppm -= 13.2; // +M ortho shielding
        else if (exo.el === 'F') ppm -= 12.8;
        else if (exo.el === 'C' && mol.piCount(e2.to) >= 1) ppm += 1.5;
      }
    }
    return { ppm: Math.round(ppm * 10) / 10, env };
  }

  // sp alkyne carbon
  if (hyb === 'sp') {
    return { ppm: a.h > 0 ? 71.5 : 82.4, env: a.h > 0 ? 'Terminal alkyne ≡CH' : 'Internal alkyne C≡C' };
  }

  // Non-aromatic sp2 alkene / imine carbon
  if (hyb === 'sp2') {
    let ppm = 123.3;
    for (const e of nbrs) {
      const nb = mol.atoms[e.to];
      if (mol.bonds[e.bond].order === 2 && nb.el === 'N') return { ppm: 162.0, env: 'Imine C=N' };
      if (mol.bonds[e.bond].order === 1) {
        if (nb.el === 'O') ppm += 29.0;
        else if (nb.el === 'C' && mol.piCount(e.to) >= 1) ppm += 11.5;
        else if (nb.el === 'C') ppm += 10.5;
        else if (['Cl', 'Br'].includes(nb.el)) ppm += 5.0;
      }
    }
    return { ppm: Math.round(ppm * 10) / 10, env: 'Alkene sp2 C=C' };
  }

  // Saturated sp3 carbon (Grant–Paul + α/β heteroatom increments)
  let ppm = -2.3;
  let env = a.h === 3 ? 'Methyl CH₃' : a.h === 2 ? 'Methylene CH₂' : a.h === 1 ? 'Methine CH' : 'Quaternary sp3 C';
  if (nbrs.some(e => ringFlags[e.bond])) ppm += 3.5;

  for (const e of nbrs) {
    const nb = mol.atoms[e.to];
    if (nb.el === 'O') {
      const isEster = mol.adj[e.to].some(e2 => e2.to !== idx && mol.piCount(e2.to) >= 1);
      ppm += isEster ? 59.5 : 49.0;
      env = isEster ? 'Acyloxy –CHₙ–OC(=O)R' : 'Alkoxy / alcohol –CHₙ–O–';
    } else if (nb.el === 'N') {
      const isNitro = nb.charge > 0 && mol.adj[e.to].some(e2 => mol.atoms[e2.to].el === 'O');
      ppm += isNitro ? 63.0 : 30.5;
      env = isNitro ? 'Nitroalkyl –CHₙ–NO₂' : 'Aminoalkyl –CHₙ–N–';
    } else if (nb.el === 'F') { ppm += 70.0; env = 'Fluoroalkyl C–F'; }
    else if (nb.el === 'Cl') { ppm += 31.2; env = 'Chloroalkyl C–Cl'; }
    else if (nb.el === 'Br') { ppm += 20.2; env = 'Bromoalkyl C–Br'; }
    else if (nb.el === 'I') { ppm -= 6.0; env = 'Iodoalkyl C–I'; }
    else if (nb.el === 'S') { ppm += 21.0; env = 'Thioalkyl C–S'; }
    else if (nb.el === 'C') {
      if (aroSet.has(e.to)) { ppm += 21.5; env = 'Benzylic carbon'; }
      else if (mol.adj[e.to].some(e2 => mol.bonds[e2.bond].order === 2 && mol.atoms[e2.to].el === 'O')) {
        ppm += 22.8; env = 'α-Carbonyl carbon';
      } else if (mol.piCount(e.to) >= 1) {
        ppm += 15.5; env = 'Allylic / propargylic C';
      } else {
        ppm += 9.1;
      }
      // β-substituent increments
      for (const e2 of mol.adj[e.to]) {
        if (e2.to === idx) continue;
        const bAtom = mol.atoms[e2.to];
        if (bAtom.el === 'O') ppm += 9.5;
        else if (bAtom.el === 'N') ppm += 7.5;
        else if (['F', 'Cl', 'Br'].includes(bAtom.el)) ppm += 8.8;
        else if (bAtom.el === 'C') ppm += 8.4;
      }
    }
  }
  ppm = Math.max(0, ppm);
  return { ppm: Math.round(ppm * 10) / 10, env };
}

const MULT_LABELS: H1Signal['multiplicity'][] = ['s', 'd', 't', 'q', 'pent', 'sext', 'sept'];

function predictProtonShiftAndMult(
  mol: Mol,
  idx: number,
  orbitOf: number[],
  aroSet: Set<number>,
): { ppm: number; mult: H1Signal['multiplicity']; coupled: number; env: string } {
  const a = mol.atoms[idx];
  const myOrbit = orbitOf[idx];

  // Heteroatom exchangeable protons (O–H, N–H, S–H)
  if (a.el === 'O') {
    const nb = mol.adj[idx][0]?.to;
    if (nb !== undefined) {
      if (mol.adj[nb].some(e => mol.bonds[e.bond].order === 2 && mol.atoms[e.to].el === 'O')) {
        return { ppm: 11.65, mult: 'br s', coupled: 0, env: 'Carboxylic acid –COOH (exchangeable)' };
      }
      if (aroSet.has(nb)) {
        return { ppm: 5.85, mult: 'br s', coupled: 0, env: 'Phenolic Ar–OH (exchangeable)' };
      }
    }
    return { ppm: 3.45, mult: 'br s', coupled: 0, env: 'Alcoholic R–OH (exchangeable)' };
  }
  if (a.el === 'N') {
    const isAmide = mol.adj[idx].some(e => mol.adj[e.to].some(e2 => mol.bonds[e2.bond].order === 2 && mol.atoms[e2.to].el === 'O'));
    const onAro = aroSet.has(idx) || mol.adj[idx].some(e => aroSet.has(e.to));
    return {
      ppm: isAmide ? 7.65 : onAro ? 4.15 : 1.85,
      mult: 'br s',
      coupled: 0,
      env: isAmide ? 'Amide / lactam N–H' : onAro ? 'Aryl / heteroaromatic N–H' : 'Aliphatic amine N–H',
    };
  }
  if (a.el === 'S') {
    return { ppm: 1.55, mult: 's', coupled: 0, env: 'Thiol R–SH' };
  }

  // Carbon-bound protons: count spin-coupled vicinal C–H protons on NON-EQUIVALENT adjacent carbons!
  let coupled = 0;
  let nonEquivCNeighborsWithH = 0;
  for (const e of mol.adj[idx]) {
    const nb = mol.atoms[e.to];
    if (nb.el === 'C' && nb.h > 0 && orbitOf[e.to] !== myOrbit) {
      coupled += nb.h;
      nonEquivCNeighborsWithH++;
    }
  }
  const mult: H1Signal['multiplicity'] = coupled === 0
    ? 's'
    : nonEquivCNeighborsWithH > 1 && coupled > 3
      ? 'm'
      : coupled <= 6
        ? MULT_LABELS[coupled]
        : 'm';

  // Aldehyde CH=O
  if (mol.adj[idx].some(e => mol.bonds[e.bond].order === 2 && mol.atoms[e.to].el === 'O')) {
    return { ppm: 9.76, mult, coupled, env: 'Aldehyde –CH=O' };
  }

  // Aromatic Ar–H
  if (aroSet.has(idx)) {
    let ppm = 7.28;
    for (const e of mol.adj[idx]) {
      if (aroSet.has(e.to)) {
        if (mol.atoms[e.to].el === 'N') ppm += 1.15; // α to pyridine N (~8.5 ppm)
        for (const e2 of mol.adj[e.to]) {
          if (aroSet.has(e2.to)) continue;
          const exo = mol.atoms[e2.to];
          if (exo.el === 'O') ppm -= 0.42;
          else if (exo.el === 'N' && exo.charge === 0) ppm -= 0.55;
          else if (exo.el === 'N' && exo.charge > 0) ppm += 0.88; // ortho to NO2
          else if (exo.el === 'C' && mol.piCount(e2.to) >= 1) ppm += 0.62; // ortho to C=O / CN
        }
      }
    }
    return { ppm: Math.round(ppm * 100) / 100, mult, coupled, env: 'Aromatic Ar–H' };
  }

  const hyb = hybridization(mol, idx);
  if (hyb === 'sp') {
    return { ppm: 2.48, mult: 's', coupled: 0, env: 'Terminal alkyne ≡C–H' };
  }
  if (hyb === 'sp2') {
    let ppm = 5.35;
    for (const e of mol.adj[idx]) {
      if (mol.atoms[e.to].el === 'O') ppm += 1.15;
      else if (aroSet.has(e.to)) ppm += 0.65;
      else if (mol.piCount(e.to) >= 1 && e.to !== idx && mol.bonds[e.bond].order === 1) ppm += 0.55;
    }
    return { ppm: Math.round(ppm * 100) / 100, mult, coupled, env: 'Vinylic =C–H' };
  }

  // Aliphatic sp3 C–H (Shoolery's additive constants)
  let ppm = a.h === 3 ? 0.88 : a.h === 2 ? 1.25 : 1.55;
  let env = a.h === 3 ? 'Aliphatic –CH₃' : a.h === 2 ? 'Aliphatic –CH₂–' : 'Aliphatic >CH–';

  for (const e of mol.adj[idx]) {
    const nb = mol.atoms[e.to];
    if (nb.el === 'O') {
      const isAcylO = mol.adj[e.to].some(e2 => e2.to !== idx && mol.piCount(e2.to) >= 1);
      ppm += isAcylO ? 3.15 : 2.52;
      env = isAcylO ? 'Ester –OCHₙ–' : 'Alcohol / ether –OCHₙ–';
    } else if (nb.el === 'N') {
      const isNitro = nb.charge > 0;
      const isAmide = mol.adj[e.to].some(e2 => e2.to !== idx && mol.piCount(e2.to) >= 1);
      ppm += isNitro ? 3.40 : isAmide ? 1.95 : 1.55;
      env = isNitro ? 'α-Nitro –CHₙNO₂' : 'α-Amino / amido –NCHₙ–';
    } else if (nb.el === 'F') { ppm += 3.35; env = 'Fluoroalkyl –CHₙF'; }
    else if (nb.el === 'Cl') { ppm += 2.50; env = 'Chloroalkyl –CHₙCl'; }
    else if (nb.el === 'Br') { ppm += 2.32; env = 'Bromoalkyl –CHₙBr'; }
    else if (nb.el === 'I') { ppm += 2.15; env = 'Iodoalkyl –CHₙI'; }
    else if (nb.el === 'S') { ppm += 1.35; env = 'Thioalkyl –SCHₙ–'; }
    else if (nb.el === 'C') {
      if (aroSet.has(e.to)) { ppm += 1.45; env = 'Benzylic Ar–CHₙ–'; }
      else if (mol.adj[e.to].some(e2 => mol.bonds[e2.bond].order === 2 && mol.atoms[e2.to].el === 'O')) {
        ppm += 1.25; env = 'α-Carbonyl –C(=O)CHₙ–';
      } else if (mol.piCount(e.to) >= 1) {
        ppm += 0.85; env = 'Allylic / propargylic CHₙ';
      } else {
        // β-electronegative induction
        for (const e2 of mol.adj[e.to]) {
          if (e2.to === idx) continue;
          const bEl = mol.atoms[e2.to].el;
          if (['O', 'F', 'Cl', 'Br'].includes(bEl)) ppm += 0.28;
          else if (bEl === 'N') ppm += 0.18;
        }
      }
    }
  }
  return { ppm: Math.round(ppm * 100) / 100, mult, coupled, env };
}

/* ═══ 3. FT-IR Transmittance Spectrum (Driven by C3L `spectrum` Rules) ═══ */
export interface IrPeak {
  name: string;
  freq: number;
  range: [number, number];
  intensity: 'strong' | 'medium' | 'weak';
  width: number;
  mode: string;
  atoms: number[];
}

/* ═══ 4. High-Resolution Mass Spec (HRMS) Exact Isotopic Envelope ═══════ */
export interface MsPeak {
  offset: number;
  mz: number;
  relIntensity: number; // 0..100 (base peak = 100)
  probability: number;
  label: string;
}

// IUPAC natural isotopic abundance distributions: [massOffset, exactDeltaDa, probability][]
const NATURAL_ISOTOPES: Record<string, [number, number, number][]> = {
  H:  [[0, 0, 0.999885], [1, 1.006277, 0.000115]],
  B:  [[0, 0, 0.199],    [1, 1.000931, 0.801]], // Note: B base is 10B or 11B; relative to 11B:
  C:  [[0, 0, 0.9893],   [1, 1.003355, 0.0107]],
  N:  [[0, 0, 0.99636],  [1, 0.997035, 0.00364]],
  O:  [[0, 0, 0.99757],  [1, 1.004217, 0.00038], [2, 2.004245, 0.00205]],
  F:  [[0, 0, 1.0]],
  Si: [[0, 0, 0.92223],  [1, 0.999568, 0.04685], [2, 1.996844, 0.03092]],
  P:  [[0, 0, 1.0]],
  S:  [[0, 0, 0.9499],   [1, 0.999388, 0.0075],  [2, 1.995796, 0.0425]],
  Cl: [[0, 0, 0.7576],   [2, 1.997050, 0.2424]],
  Br: [[0, 0, 0.5069],   [2, 1.997952, 0.4931]],
  I:  [[0, 0, 1.0]],
};

export function computeMassSpectrum(mol: Mol): { monoisotopicMz: number; molecularIonFormula: string; peaks: MsPeak[] } {
  const baseMass = exactMass(mol);
  // Convolve discrete nominal offset distributions up to M+8
  let dist = new Map<number, { prob: number; weightedDelta: number }>([[0, { prob: 1, weightedDelta: 0 }]]);

  const convolveOne = (isos: [number, number, number][]) => {
    const next = new Map<number, { prob: number; weightedDelta: number }>();
    for (const [off, cur] of dist.entries()) {
      if (cur.prob < 1e-6) continue;
      for (const [dOff, dMass, p] of isos) {
        const nOff = off + dOff;
        if (nOff > 8) continue;
        const addProb = cur.prob * p;
        const addDelta = cur.weightedDelta * p + cur.prob * p * dMass;
        const prev = next.get(nOff);
        if (prev) {
          prev.prob += addProb;
          prev.weightedDelta += addDelta;
        } else {
          next.set(nOff, { prob: addProb, weightedDelta: addDelta });
        }
      }
    }
    dist = next;
  };

  for (const a of mol.atoms) {
    if (!a.isotope && NATURAL_ISOTOPES[a.el] && a.el !== 'B') {
      convolveOne(NATURAL_ISOTOPES[a.el]);
    }
    for (let h = 0; h < a.h; h++) convolveOne(NATURAL_ISOTOPES.H);
  }

  const rawPeaks = [...dist.entries()]
    .map(([offset, v]) => ({
      offset,
      prob: v.prob,
      mz: Math.round((baseMass + (v.prob > 0 ? v.weightedDelta / v.prob : offset)) * 10000) / 10000,
    }))
    .filter(p => p.prob >= 0.002)
    .sort((a, b) => a.offset - b.offset);

  const maxProb = Math.max(...rawPeaks.map(p => p.prob), 1e-9);
  const peaks: MsPeak[] = rawPeaks.map(p => ({
    offset: p.offset,
    mz: p.mz,
    probability: Math.round(p.prob * 10000) / 10000,
    relIntensity: Math.round((p.prob / maxProb) * 1000) / 10,
    label: p.offset === 0 ? '[M]•+' : `[M+${p.offset}]`,
  }));

  return {
    monoisotopicMz: baseMass,
    molecularIonFormula: `[${molFormula(mol, false)}]•+`,
    peaks,
  };
}

/* ═══ 5. Constructive C3L Retrosynthetic Disconnection Engine ═══════════ */
export interface RetrosynDisconnection {
  id: number;
  transformName: string;
  reactionClass: string;
  reagents: string;
  synthons: string;
  targetAtoms: number[];
  precursors: { mol: Mol; smiles: string; formula: string; name: string | null }[];
}

function splitIntoPrecursors(rawMol: Mol): { mol: Mol; smiles: string; formula: string; name: string | null }[] {
  const mol = rawMol.clone();
  mol.bonds = mol.bonds.filter(b => b.order >= 1);
  mol.touch();
  return mol.components().map(comp => {
    const sub = new Mol();
    const smap = new Map<number, number>();
    comp.forEach(idx => {
      const a = mol.atoms[idx];
      smap.set(idx, sub.addAtom(a.el, a.charge, a.h, a.isotope));
    });
    mol.bonds.forEach(b => {
      if (smap.has(b.a) && smap.has(b.b) && b.order >= 1) {
        sub.addBond(smap.get(b.a)!, smap.get(b.b)!, b.order);
      }
    });
    sub.touch();
    return {
      mol: sub,
      smiles: toSmiles(sub),
      formula: molFormula(sub),
      name: namesFor(sub)[0]?.name || iupacName(sub),
    };
  });
}

function constructRetrosynPrecursors(mol: Mol, transformName: string, matchedAtoms: number[]): { mol: Mol; smiles: string; formula: string; name: string | null }[] | null {
  try {
    const ringFlags = ringBondFlags(mol);
    // 1. Ester: R-C(=O)-O-R' (matchedAtoms from "[#6][CX3](=O)[OX2H0][#6]": [0]=R, [1]=C, [2]=O(=), [3]=O(-), [4]=R')
    if (/Ester/i.test(transformName)) {
      const cAcyl = matchedAtoms.find(i => mol.atoms[i].el === 'C' && mol.adj[i].some(e => mol.bonds[e.bond].order === 2 && mol.atoms[e.to].el === 'O'));
      const oAlk = matchedAtoms.find(i => mol.atoms[i].el === 'O' && mol.degree(i) === 2);
      if (cAcyl !== undefined && oAlk !== undefined) {
        const bi = mol.bondBetween(cAcyl, oAlk);
        if (bi >= 0 && !ringFlags[bi]) {
          const w = mol.clone();
          w.bonds[bi].order = 0;
          w.atoms[oAlk].h += 1; // R'OH
          const oh = w.addAtom('O', 0, 1);
          w.addBond(cAcyl, oh, 1); // RCOOH
          w.touch();
          return splitIntoPrecursors(w);
        }
      }
    }
    // 2. Amide: R-C(=O)-NR'R''
    if (/Amide/i.test(transformName)) {
      const cAcyl = matchedAtoms.find(i => mol.atoms[i].el === 'C' && mol.adj[i].some(e => mol.bonds[e.bond].order === 2 && mol.atoms[e.to].el === 'O'));
      const nAm = matchedAtoms.find(i => mol.atoms[i].el === 'N');
      if (cAcyl !== undefined && nAm !== undefined) {
        const bi = mol.bondBetween(cAcyl, nAm);
        if (bi >= 0 && !ringFlags[bi]) {
          const w = mol.clone();
          w.bonds[bi].order = 0;
          w.atoms[nAm].h += 1; // HNR'R''
          const oh = w.addAtom('O', 0, 1);
          w.addBond(cAcyl, oh, 1); // RCOOH
          w.touch();
          return splitIntoPrecursors(w);
        }
      }
    }
    // 3. Suzuki Biaryl: [c]!@[c] -> Ar-B(OH)2 + Ar'-Br
    if (/Suzuki/i.test(transformName) && matchedAtoms.length >= 2) {
      const [c1, c2] = matchedAtoms;
      const bi = mol.bondBetween(c1, c2);
      if (bi >= 0 && !ringFlags[bi]) {
        const w = mol.clone();
        w.bonds[bi].order = 0;
        const bAtom = w.addAtom('B', 0, 0);
        const o1 = w.addAtom('O', 0, 1), o2 = w.addAtom('O', 0, 1);
        w.addBond(c1, bAtom, 1); w.addBond(bAtom, o1, 1); w.addBond(bAtom, o2, 1);
        const br = w.addAtom('Br', 0, 0);
        w.addBond(c2, br, 1);
        w.touch();
        return splitIntoPrecursors(w);
      }
    }
    // 4. Williamson Ether: [CX4][OX2H0][#6] -> R-Br + HO-R'
    if (/Williamson/i.test(transformName)) {
      const oEth = matchedAtoms.find(i => mol.atoms[i].el === 'O');
      const cSp3 = matchedAtoms.find(i => mol.atoms[i].el === 'C' && hybridization(mol, i) === 'sp3' && mol.bondBetween(i, oEth ?? -1) >= 0);
      if (oEth !== undefined && cSp3 !== undefined) {
        const bi = mol.bondBetween(cSp3, oEth);
        if (bi >= 0 && !ringFlags[bi]) {
          const w = mol.clone();
          w.bonds[bi].order = 0;
          w.atoms[oEth].h += 1;
          const br = w.addAtom('Br', 0, 0);
          w.addBond(cSp3, br, 1);
          w.touch();
          return splitIntoPrecursors(w);
        }
      }
    }
    // 5. Retro-Diels-Alder on 6-membered cyclohexene ring: [CX4;r6]1[CX3;r6]=[CX3;r6][CX4;r6][CX4;r6][CX4;r6]1
    if (/Diels/i.test(transformName) && matchedAtoms.length === 6) {
      // Find the C=C bond inside the 6-membered matched ring
      let dblPair: [number, number] | null = null;
      for (let k = 0; k < 6; k++) {
        for (let m = k + 1; m < 6; m++) {
          const bi = mol.bondBetween(matchedAtoms[k], matchedAtoms[m]);
          if (bi >= 0 && mol.bonds[bi].order === 2) { dblPair = [matchedAtoms[k], matchedAtoms[m]]; break; }
        }
        if (dblPair) break;
      }
      if (dblPair) {
        const [c2, c3] = dblPair;
        const c1 = matchedAtoms.find(x => x !== c3 && mol.bondBetween(x, c2) >= 0);
        const c4 = matchedAtoms.find(x => x !== c2 && mol.bondBetween(x, c3) >= 0);
        const c6 = matchedAtoms.find(x => x !== c2 && x !== c4 && mol.bondBetween(x, c1 ?? -1) >= 0);
        const c5 = matchedAtoms.find(x => x !== c3 && x !== c1 && x !== c6 && mol.bondBetween(x, c4 ?? -1) >= 0);
        if (c1 !== undefined && c4 !== undefined && c5 !== undefined && c6 !== undefined) {
          const b16 = mol.bondBetween(c1, c6), b45 = mol.bondBetween(c4, c5), b23 = mol.bondBetween(c2, c3);
          const b12 = mol.bondBetween(c1, c2), b34 = mol.bondBetween(c3, c4), b56 = mol.bondBetween(c5, c6);
          if ([b16, b45, b23, b12, b34, b56].every(b => b >= 0)) {
            const w = mol.clone();
            w.bonds[b16].order -= 1;
            w.bonds[b45].order -= 1;
            w.bonds[b23].order = 1;
            w.bonds[b12].order += 1;
            w.bonds[b34].order += 1;
            w.bonds[b56].order += 1;
            w.touch();
            return splitIntoPrecursors(w);
          }
        }
      }
    }
    // 6. Sonogashira / Heck: cleave non-ring C(aryl)-C(unsaturated)
    if (/Sonogashira|Heck/i.test(transformName) && matchedAtoms.length >= 2) {
      for (let i = 0; i < matchedAtoms.length; i++) {
        for (let j = i + 1; j < matchedAtoms.length; j++) {
          const u = matchedAtoms[i], v = matchedAtoms[j], bi = mol.bondBetween(u, v);
          if (bi >= 0 && mol.bonds[bi].order === 1 && !ringFlags[bi]) {
            const w = mol.clone();
            w.bonds[bi].order = 0;
            const br = w.addAtom('Br', 0, 0);
            w.addBond(u, br, 1);
            w.atoms[v].h += 1;
            w.touch();
            return splitIntoPrecursors(w);
          }
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

export interface SpectroscopyReport {
  input: string;
  resolvedName: string | null;
  formula: string;
  smiles: string;
  mol: Mol;
  symmetryGroupSize: number;
  c13Nmr: C13Signal[];
  h1Nmr: H1Signal[];
  irPeaks: IrPeak[];
  irCurve: [number, number][]; // [wavenumber cm^-1, transmittance % 0..100]
  massSpec: { monoisotopicMz: number; molecularIonFormula: string; peaks: MsPeak[] };
  retrosynthesis: RetrosynDisconnection[];
}

export function spectroscopyLab(input: string): SpectroscopyReport {
  const r = resolve(input);
  if (!r.ok || !r.mol) throw new ChemError(r.error || `Could not resolve "${input}".`, 'input');
  const mol = r.mol;
  if (mol.components().length > 1) {
    throw new ChemError('Spectroscopy & Retrosynthesis analyzes a single connected molecule; enter one component without counterions.', 'disconnected');
  }

  const canon = canonical(mol);
  const { orbitOf, orbits } = atomSymmetryOrbits(mol);
  const aroSet = new Set(aromaticRings(mol).flat());
  const ringFlags = ringBondFlags(mol);

  // 1. ¹³C NMR signals (one signal per symmetry orbit of Carbon atoms)
  const c13Nmr: C13Signal[] = [];
  for (const orb of orbits) {
    const rep = orb[0];
    if (mol.atoms[rep].el !== 'C') continue;
    const { ppm, env } = predictCarbonShift(mol, rep, aroSet, ringFlags);
    const h = mol.atoms[rep].h;
    const dept: C13Signal['dept'] = h === 0 ? 'C (quat)' : h === 1 ? 'CH' : h === 2 ? 'CH2' : 'CH3';
    c13Nmr.push({
      id: c13Nmr.length + 1,
      ppm,
      carbonCount: orb.length,
      atoms: orb,
      dept,
      environment: env,
    });
  }
  c13Nmr.sort((a, b) => b.ppm - a.ppm);
  c13Nmr.forEach((s, idx) => { s.id = idx + 1; });

  // 2. ¹H NMR signals (one signal per symmetry orbit of proton-bearing heavy atoms)
  const h1Nmr: H1Signal[] = [];
  for (const orb of orbits) {
    const rep = orb[0];
    if (mol.atoms[rep].h <= 0) continue;
    const { ppm, mult, coupled, env } = predictProtonShiftAndMult(mol, rep, orbitOf, aroSet);
    h1Nmr.push({
      id: h1Nmr.length + 1,
      ppm,
      hydrogens: orb.length * mol.atoms[rep].h,
      multiplicity: mult,
      coupledProtons: coupled,
      atoms: orb,
      environment: env,
    });
  }
  h1Nmr.sort((a, b) => b.ppm - a.ppm);
  h1Nmr.forEach((s, idx) => { s.id = idx + 1; });

  // 3. FT-IR peaks & Lorentzian transmittance curve
  const irPeaks: IrPeak[] = [];
  for (const sp of lang.kind('spectrum')) {
    const hits = matchSmarts(mol, String(sp.smarts), 16);
    if (hits.length > 0) {
      irPeaks.push({
        name: String(sp.name),
        freq: Number(sp.freq),
        range: (sp.range as [number, number]) || [Number(sp.freq) - 30, Number(sp.freq) + 30],
        intensity: (sp.intensity as IrPeak['intensity']) || 'medium',
        width: Number(sp.width) || 26,
        mode: String(sp.mode || ''),
        atoms: [...new Set(hits.flat())],
      });
    }
  }
  irPeaks.sort((a, b) => b.freq - a.freq);

  const irCurve: [number, number][] = [];
  for (let wn = 4000; wn >= 500; wn -= 20) {
    let absorbance = 0.015; // slight baseline
    for (const pk of irPeaks) {
      const amp = pk.intensity === 'strong' ? 0.85 : pk.intensity === 'medium' ? 0.45 : 0.20;
      const gamma = pk.width;
      absorbance += amp * ((gamma * gamma) / ((wn - pk.freq) ** 2 + gamma * gamma));
    }
    const transPct = Math.max(4, Math.min(99, Math.round(100 * Math.exp(-absorbance) * 10) / 10));
    irCurve.push([wn, transPct]);
  }

  // 4. Exact HRMS Isotopic Envelope
  const fc = formulaCounts(mol);
  void fc;
  const massSpec = computeMassSpectrum(mol);

  // 5. Strategic Retrosynthetic Disconnections
  const retrosynthesis: RetrosynDisconnection[] = [];
  const seenRetro = new Set<string>();
  for (const rt of lang.kind('retrosyn')) {
    const matches = matchSmarts(mol, String(rt.smarts), 6);
    for (const mAtoms of matches) {
      const precursors = constructRetrosynPrecursors(mol, String(rt.name), mAtoms) || [];
      const sig = `${rt.name}|${precursors.map(p => p.smiles).sort().join('.') || mAtoms.join(',')}`;
      if (seenRetro.has(sig)) continue;
      seenRetro.add(sig);
      retrosynthesis.push({
        id: retrosynthesis.length + 1,
        transformName: String(rt.name),
        reactionClass: String(rt.reaction_class || ''),
        reagents: String(rt.reagents || ''),
        synthons: String(rt.synthons || ''),
        targetAtoms: mAtoms,
        precursors,
      });
      if (retrosynthesis.length >= 8) break;
    }
  }

  return {
    input,
    resolvedName: r.name || r.entry?.name || namesFor(mol)[0]?.name || iupacName(mol),
    formula: molFormula(mol),
    smiles: toSmiles(mol),
    mol,
    symmetryGroupSize: canon.autos.length,
    c13Nmr,
    h1Nmr,
    irPeaks,
    irCurve,
    massSpec,
    retrosynthesis,
  };
}
