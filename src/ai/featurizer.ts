/* ─────────────────────────────────────────────────────────────────────────────
   Chem3D-HybridNet v1.1 — Physics-Informed 104D Molecular Featurizer.
   Used identically during open-source dataset pre-training (ESOL, FreeSolv,
   ChEMBL Lipophilicity, BBBP, Experimental pKa) and real-time inference.
   ───────────────────────────────────────────────────────────────────────────── */
import {
  Mol, ringCount, aromaticRings, hybridization, morganFingerprint, en, formulaCounts,
} from '../core/chem';
import { computeDescriptors } from '../core/identifiers';
import { solveHuckel } from '../core/huckel';
import { compileSmarts, countSmarts } from '../core/smarts';

export const FEATURE_DIM = 104;

export const FEATURE_NAMES: string[] = [
  'MW_scaled', 'Crippen_LogP', 'Crippen_MR_scaled', 'Ertl_TPSA_scaled',
  'Lipinski_HBD', 'Lipinski_HBA', 'Rotatable_Bonds', 'Fraction_sp3',
  'Unsaturation_IHD', 'Ring_Count', 'Aromatic_Rings', 'Huckel_HOMO',
  'Huckel_LUMO', 'HOMO_LUMO_Gap', 'Huckel_DE_pi', 'Log_Wiener_Index',
  'Atoms_C', 'Atoms_N', 'Atoms_O', 'Atoms_F',
  'Atoms_Cl', 'Atoms_Br_I', 'Atoms_S_P', 'Atoms_H',
  'Frac_sp', 'Frac_sp2', 'Frac_sp3_heavy', 'Net_Charge',
  'Total_Formal_Charges', 'Max_Bond_Polarity', 'Max_Fukui_HOMO', 'Max_Fukui_LUMO',
  'SMARTS_CarboxylicAcid', 'SMARTS_Ester', 'SMARTS_Amide', 'SMARTS_Carbonyl',
  'SMARTS_AliphAlcohol', 'SMARTS_Phenol', 'SMARTS_BasicAmine', 'SMARTS_Nitrile',
  'SMARTS_Sulfonyl', 'SMARTS_Nitro', 'SMARTS_Ether', 'SMARTS_AroHeterocycle',
  'SMARTS_CationicAcid', 'SMARTS_AlphaHaloAcid', 'SMARTS_TerminalAlkyne', 'SMARTS_ThiolOrMineralHX',
  'Ionizable_Acids_pH74', 'Ionizable_Bases_pH74', 'Net_Charge_pH74', 'Zwitterion_Sites_pH74',
  'Henderson_LogD74_Prior', 'Aromatic_Heavy_Fraction', 'TPSA_to_MW_Ratio', 'Total_Halogens',
  ...Array.from({ length: 48 }, (_, i) => `ECFP4_Bit_${i}`),
];

const SMARTS_PROBES = [
  '[CX3](=O)[OX2H1]',
  '[#6][CX3](=O)[OX2H0][#6]',
  '[NX3][CX3](=[OX1])',
  '[#6][CX3](=[OX1])[#6,#1]',
  '[OX2H1][CX4]',
  '[OX2H1][c]',
  '[NX3;H2,H1,H0;!$(NC=O);!$(NS=O);!$([N+](=O));!$(Nc)]',
  '[NX1]#[CX2]',
  '[SX4](=[OX1])(=[OX1])',
  '[NX3+](=O)[O-]',
  '[OX2]([#6])[#6]',
  '[a;!#6]',
  '[+;!$([N+](=O)[O-]);h1,h2,h3,h4]',
  '[F,Cl,Br,I][CX4][CX3](=O)[OX2H1]',
  '[CX2]#[CX2H1]',
  '[#16X2H1,FX1H1,ClX1H1,BrX1H1,IX1H1]',
].map(s => compileSmarts(s));

const SULFONIC_ACID_SMARTS = compileSmarts('[SX4](=[OX1])(=[OX1])[OX2H1]');

/** Select largest organic component when a salt SMILES like `[Na+].[O-]C(=O)...` or `...Cl` is provided */
export function primaryComponent(mol: Mol): Mol {
  const comps = mol.components();
  if (comps.length <= 1) return mol;
  let best = comps[0];
  for (const c of comps) {
    const scoreBest = best.filter(i => mol.atoms[i].el === 'C').length * 10 + best.length;
    const scoreCur = c.filter(i => mol.atoms[i].el === 'C').length * 10 + c.length;
    if (scoreCur > scoreBest) best = c;
  }
  const sub = new Mol();
  const map = new Map<number, number>();
  best.forEach(idx => {
    const a = mol.atoms[idx];
    map.set(idx, sub.addAtom(a.el, a.charge, a.h, a.isotope, a.chiral, a.map));
  });
  mol.bonds.forEach(b => {
    if (map.has(b.a) && map.has(b.b)) sub.addBond(map.get(b.a)!, map.get(b.b)!, b.order, b.dir, b.dative);
  });
  sub.touch();
  return sub;
}

export function featurizeMol(rawMol: Mol): number[] {
  const mol = primaryComponent(rawMol);
  const x = new Array<number>(FEATURE_DIM).fill(0);
  const desc = computeDescriptors(mol);
  const hmo = solveHuckel(mol);
  const fc = formulaCounts(mol);
  const nHeavy = Math.max(1, desc.heavyAtoms);
  const aroRings = aromaticRings(mol);
  const aroAtomCount = new Set(aroRings.flat()).size;

  x[0] = desc.mw / 100;
  x[1] = desc.crippenLogP;
  x[2] = desc.crippenMR / 10;
  x[3] = desc.tpsa / 10;
  x[4] = desc.hbd;
  x[5] = desc.hba;
  x[6] = desc.rotatableBonds;
  x[7] = desc.fsp3;
  x[8] = desc.unsaturation;
  x[9] = ringCount(mol);
  x[10] = aroRings.length;
  x[11] = hmo.homo ?? 1.5;
  x[12] = hmo.lumo ?? -1.5;
  x[13] = hmo.homoLumoGap ?? 3.0;
  x[14] = hmo.delocalizationEnergy;
  x[15] = Math.log1p(Math.max(0, desc.wienerIndex));

  x[16] = fc.C || 0;
  x[17] = fc.N || 0;
  x[18] = fc.O || 0;
  x[19] = fc.F || 0;
  x[20] = fc.Cl || 0;
  x[21] = (fc.Br || 0) + (fc.I || 0);
  x[22] = (fc.S || 0) + (fc.P || 0);
  x[23] = fc.H || 0;

  let sp = 0, sp2 = 0, sp3 = 0, absQ = 0;
  for (let i = 0; i < mol.atoms.length; i++) {
    const a = mol.atoms[i];
    if (a.el === 'H') continue;
    const h = hybridization(mol, i);
    if (h === 'sp') sp++;
    else if (h === 'sp2') sp2++;
    else sp3++;
    absQ += Math.abs(a.charge);
  }
  let maxPol = 0;
  for (const b of mol.bonds) {
    maxPol = Math.max(maxPol, Math.abs(en(mol.atoms[b.a].el) - en(mol.atoms[b.b].el)));
  }
  const maxFm = Math.max(0, ...Object.values(hmo.fukuiElectrophilic));
  const maxFp = Math.max(0, ...Object.values(hmo.fukuiNucleophilic));

  x[24] = sp / nHeavy;
  x[25] = sp2 / nHeavy;
  x[26] = sp3 / nHeavy;
  x[27] = mol.netCharge();
  x[28] = absQ;
  x[29] = maxPol;
  x[30] = maxFm;
  x[31] = maxFp;

  for (let k = 0; k < 16; k++) {
    x[32 + k] = Math.min(6, countSmarts(mol, SMARTS_PROBES[k]));
  }

  // Physiological pH 7.4 ionization & Henderson-Hasselbalch interaction descriptors
  const nAcid = x[32] + Math.min(3, countSmarts(mol, SULFONIC_ACID_SMARTS));
  const nBase = x[38]; // basic aliphatic / non-amide amines (pKaH ~ 9-10.5)
  const netQ74 = mol.netCharge() + nBase - nAcid;
  const zwitSites = Math.min(nAcid, nBase) * 2 + Math.abs(netQ74);
  const logDPrior = desc.crippenLogP - 1.45 * nAcid - 0.95 * nBase - 0.75 * Math.max(0, absQ - countSmarts(mol, SMARTS_PROBES[9]) * 2);

  x[48] = nAcid;
  x[49] = nBase;
  x[50] = netQ74;
  x[51] = zwitSites;
  x[52] = logDPrior;
  x[53] = aroAtomCount / nHeavy;
  x[54] = desc.tpsa / Math.max(50, desc.mw);
  x[55] = (fc.F || 0) + (fc.Cl || 0) + (fc.Br || 0) + (fc.I || 0);

  const fp = morganFingerprint(mol, 2, 48);
  for (let k = 0; k < 48; k++) x[56 + k] = fp[k];

  return x;
}
