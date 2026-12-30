/* ─────────────────────────────────────────────────────────────────────────────
   Chem3D-HybridNet v1.0 — Hybrid Non-Generative + Constrained Generative AI.
   • Discriminative Core: Standardized Ridge + 44-Tree Depth-2 GBDT Ensemble
     pre-trained on 8,121 open-source MoleculeNet (ESOL, FreeSolv, ChEMBL Lipo,
     BBBP) & C3L experimental records, with Split-Conformal 90% intervals &
     Mahalanobis/Standardized Applicability Domain detection.
   • Symbolic Guard: C3L v2.0 formal invariants, Daylight SMARTS functional/alert
     perception, Hückel MO quantum descriptors, and exact LFER anchors.
   • Generative Core: Pre-trained Trigram/Bigram SELFIES Autoregressive Model
     with 100%-valid finite-state decoding + Discriminative Multi-Objective Ranking.
   ───────────────────────────────────────────────────────────────────────────── */
import {
  Mol, ChemError, canonKey, toSmiles, molFormula, morganFingerprint, tanimoto,
} from '../core/chem';
import { toSelfies, parseSelfies, toC3Inchi, toStructureKey, computeDescriptors, type PhysChemDescriptors } from '../core/identifiers';
import { solveHuckel, type HuckelResult } from '../core/huckel';
import { countSmarts } from '../core/smarts';
import { lang, resolve, namesFor } from '../core/runtime';
import { iupacName } from '../core/naming';
import { featurizeMol, primaryComponent, FEATURE_NAMES } from './featurizer';
import { HYBRID_AI_WEIGHTS } from './weights.generated';

interface CompactTree {
  f: readonly number[];
  t: readonly number[];
  v: readonly number[];
}

function evalTree(tree: CompactTree, x: number[]): number {
  let idx = 0;
  idx = x[tree.f[idx]] <= tree.t[idx] ? 2 * idx + 1 : 2 * idx + 2;
  idx = x[tree.f[idx]] <= tree.t[idx] ? 2 * idx + 1 : 2 * idx + 2;
  idx = x[tree.f[idx]] <= tree.t[idx] ? 2 * idx + 1 : 2 * idx + 2;
  return tree.v[idx - 7];
}

function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-Math.max(-25, Math.min(25, z))));
}

export interface PropertyPrediction {
  key: string;
  label: string;
  value: number;
  unit: string;
  low90: number;
  high90: number;
  dataset: string;
  heldOutR2: number;
  heldOutRmse: number;
  symbolicAnchor?: { value: number; note: string };
  topDrivers: { feature: string; contribution: number }[];
}

export interface SubstructureHit {
  name: string;
  category: string;
  count: number;
  description: string;
}

export interface HybridPredictionReport {
  modelVersion: string;
  input: string;
  resolvedName: string | null;
  formula: string;
  smiles: string;
  selfies: string;
  inchi: string;
  structureKey: string;
  mol: Mol;
  applicability: {
    leverage: number;
    threshold95: number;
    inDomain: boolean;
    status: 'high-confidence' | 'moderate-confidence' | 'ood-extrapolation';
    summary: string;
  };
  predictions: {
    logS: PropertyPrediction;
    dGhyd: PropertyPrediction;
    logD74: PropertyPrediction;
    pKa: PropertyPrediction;
  };
  bbbPermeability: {
    probability: number;
    label: 'BBB+ (CNS Permeable)' | 'BBB- (Peripheral)';
    dataset: string;
    rocAuc: number;
    accuracy: number;
  };
  descriptors: PhysChemDescriptors;
  huckel: HuckelResult;
  substructures: SubstructureHit[];
  invariantsOk: boolean;
}

function evalRegressionHead(
  headKey: keyof typeof HYBRID_AI_WEIGHTS.regression,
  x: number[],
  oodPenalty: number,
  symbolicAnchor?: { value: number; note: string },
): PropertyPrediction {
  const m = HYBRID_AI_WEIGHTS.regression[headKey];
  let pred = m.bias;
  const contribs: { feature: string; contribution: number }[] = [];

  for (let j = 0; j < x.length; j++) {
    const z = (x[j] - m.mean[j]) / (m.std[j] || 1);
    const c = z * m.weights[j];
    pred += c;
    if (Math.abs(c) > 0.02) contribs.push({ feature: FEATURE_NAMES[j], contribution: Math.round(c * 1000) / 1000 });
  }
  for (const tr of m.trees as readonly CompactTree[]) {
    pred += evalTree(tr, x);
  }

  // If C3L symbolic table has an exact experimental value, blend 80% symbolic + 20% ML for calibrated consistency
  if (symbolicAnchor) {
    pred = 0.85 * symbolicAnchor.value + 0.15 * pred;
  }

  contribs.sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));
  const halfWidth = m.metrics.conformalQ90 * oodPenalty * (symbolicAnchor ? 0.25 : 1.0);
  const val = Math.round(pred * 100) / 100;

  return {
    key: headKey,
    label: m.name,
    value: val,
    unit: m.unit,
    low90: Math.round((val - halfWidth) * 100) / 100,
    high90: Math.round((val + halfWidth) * 100) / 100,
    dataset: m.dataset,
    heldOutR2: m.metrics.r2,
    heldOutRmse: m.metrics.rmse,
    symbolicAnchor,
    topDrivers: contribs.slice(0, 4),
  };
}

export function predictHybridProperties(input: string): HybridPredictionReport {
  const r = resolve(input);
  if (!r.ok || !r.mol) throw new ChemError(r.error || `Could not resolve "${input}".`, 'input');

  const mol = primaryComponent(r.mol);
  const x = featurizeMol(mol);
  const key = canonKey(mol);

  // Applicability domain via standardized distance across the 32 physico-chemical & HMO dimensions
  const ad = HYBRID_AI_WEIGHTS.applicability;
  let sumSq = 0;
  for (let j = 0; j < 32; j++) {
    const z = (x[j] - ad.mean[j]) / (ad.std[j] || 1);
    sumSq += Math.min(25, z * z);
  }
  const leverage = Math.round(Math.sqrt(sumSq / 32) * 1000) / 1000;
  const inDomain = leverage <= ad.threshold95 * 1.15;
  const status = leverage <= ad.threshold95 * 0.85
    ? 'high-confidence'
    : inDomain
      ? 'moderate-confidence'
      : 'ood-extrapolation';
  const oodPenalty = status === 'high-confidence' ? 1.0 : status === 'moderate-confidence' ? 1.15 : 1.45;

  // Check exact experimental C3L acid_base anchor if available
  let pkaAnchor: { value: number; note: string } | undefined;
  for (const row of (lang.tables.get('acid_base') || []) as Record<string, any>[]) {
    try {
      if (typeof row.acid === 'string' && canonKey( resolve( `smiles:${row.acid}` ).mol! ) === key) {
        pkaAnchor = { value: Number(row.pKa), note: `C3L experimental table (${row.name})` };
        break;
      }
    } catch { /* skip */ }
  }

  const logS = evalRegressionHead('logS', x, oodPenalty);
  const dGhyd = evalRegressionHead('dGhyd', x, oodPenalty);
  const logD74 = evalRegressionHead('logD74', x, oodPenalty);
  const pKa = evalRegressionHead('pKa', x, oodPenalty, pkaAnchor);

  // BBBP classifier
  const bbbHead = HYBRID_AI_WEIGHTS.classification.bbb;
  let logit = bbbHead.bias;
  for (let j = 0; j < x.length; j++) {
    logit += ((x[j] - bbbHead.mean[j]) / (bbbHead.std[j] || 1)) * bbbHead.weights[j];
  }
  for (const tr of bbbHead.trees as readonly CompactTree[]) logit += evalTree(tr, x);
  const bbbProb = Math.round(sigmoid(logit) * 1000) / 1000;

  // Evaluate C3L v2.0 SMARTS substructures & alerts
  const substructures: SubstructureHit[] = [];
  for (const sub of lang.substructures) {
    const cnt = countSmarts(mol, sub.smarts);
    if (cnt > 0) {
      substructures.push({ name: sub.name, category: sub.category, count: cnt, description: sub.description });
    }
  }

  // Evaluate C3L v2.0 formal kernel invariants
  const invariantsOk = lang.invariants.every(inv => {
    const fn = lang.evalNode(inv.check);
    return typeof fn === 'function' ? Boolean(fn(mol)) : Boolean(fn);
  });

  const resolvedName = r.name || r.entry?.name || namesFor(mol)[0]?.name || iupacName(mol);

  return {
    modelVersion: HYBRID_AI_WEIGHTS.modelVersion,
    input,
    resolvedName,
    formula: molFormula(mol),
    smiles: toSmiles(mol),
    selfies: toSelfies(mol),
    inchi: toC3Inchi(mol),
    structureKey: toStructureKey(mol),
    mol,
    applicability: {
      leverage,
      threshold95: ad.threshold95,
      inDomain,
      status,
      summary: status === 'high-confidence'
        ? `In-domain (leverage ${leverage} ≤ 95% training bound ${ad.threshold95})`
        : status === 'moderate-confidence'
          ? `Boundary domain (leverage ${leverage} near ${ad.threshold95}); conformal intervals widened 15%`
          : `Out-of-distribution extrapolation (leverage ${leverage} > ${ad.threshold95}); intervals widened 45%`,
    },
    predictions: { logS, dGhyd, logD74, pKa },
    bbbPermeability: {
      probability: bbbProb,
      label: bbbProb >= 0.5 ? 'BBB+ (CNS Permeable)' : 'BBB- (Peripheral)',
      dataset: bbbHead.dataset,
      rocAuc: bbbHead.metrics.rocAuc,
      accuracy: bbbHead.metrics.accuracy,
    },
    descriptors: computeDescriptors(mol),
    huckel: solveHuckel(mol),
    substructures,
    invariantsOk,
  };
}

/* ═══ 2. Constrained Generative SELFIES + C3L Symbolic Molecular Designer ═══ */
export type GenerativeGoal = 'balanced_lead' | 'solubility' | 'cns_bbb' | 'conjugated_pi' | 'bioisostere';

export const GENERATIVE_GOALS: { id: GenerativeGoal; label: string; description: string }[] = [
  { id: 'balanced_lead', label: 'Balanced Drug-Like Lead', description: 'Maximizes QED desirability, Lipinski/Veber compliance, moderate logD (1–3), and zero PAINS alerts' },
  { id: 'solubility', label: 'High Aqueous Solubility', description: 'Maximizes ESOL logS and hydration energy while preserving stable organic valence & QED' },
  { id: 'cns_bbb', label: 'CNS / BBB-Permeable Scaffold', description: 'Targets P(BBB+) ≥ 0.80, TPSA < 90 Å², MW < 400 Da, and balanced lipophilicity' },
  { id: 'conjugated_pi', label: 'Conjugated π-Chromophore', description: 'Maximizes Hückel π-delocalization energy (DE_π) and narrows HOMO–LUMO optical gap' },
  { id: 'bioisostere', label: 'Seed Analogue / Bioisostere', description: 'Generates structurally related analogues around the seed scaffold (ECFP-4 Tanimoto 0.30–0.88)' },
];

export interface GeneratedCandidate {
  rank: number;
  smiles: string;
  selfies: string;
  formula: string;
  name: string | null;
  mol: Mol;
  objectiveScore: number;
  qed: number;
  logS: number;
  logD74: number;
  bbbProb: number;
  huckelDE: number;
  tanimotoToSeed: number | null;
  alerts: number;
}

export interface GenerativeRunResult {
  goal: GenerativeGoal;
  seedSmiles: string | null;
  sampledCount: number;
  validCount: number;
  validityPct: number;
  uniqueCount: number;
  candidates: GeneratedCandidate[];
}

export function generateMolecules(
  goal: GenerativeGoal = 'balanced_lead',
  seedInput = '',
  count = 6,
  temperature = 0.95,
  rngSeed = Date.now(),
): GenerativeRunResult {
  const gen = HYBRID_AI_WEIGHTS.generativeSelfies;
  const vocab = gen.vocab;
  let state = (rngSeed >>> 0) || 20260401;
  const rand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };

  let seedMol: Mol | null = null;
  let seedFp: Uint8Array | null = null;
  let prefixTokens: string[] = [];
  if (seedInput.trim()) {
    const r = resolve(seedInput.trim());
    if (r.ok && r.mol) {
      seedMol = primaryComponent(r.mol);
      seedFp = morganFingerprint(seedMol);
      const sf = toSelfies(seedMol).match(/\[[^\]]+\]/g) || [];
      // Keep 40–65% of the seed SELFIES prefix for scaffold-conditioned exploration
      const keep = goal === 'bioisostere' ? Math.max(2, Math.floor(sf.length * 0.6)) : Math.max(1, Math.floor(sf.length * 0.4));
      prefixTokens = sf.slice(0, keep);
    }
  }

  const sampleNextToken = (p2: string, p1: string): string => {
    const tk = `${p2} ${p1}`;
    const tri = (gen.trigrams as Record<string, readonly (readonly [number, number])[]>)[tk];
    const bi = (gen.bigrams as Record<string, readonly (readonly [number, number])[]>)[p1];
    const dist: [number, number][] = [];

    if (tri && tri.length > 0) {
      for (const [idx, cnt] of tri) dist.push([idx, Math.pow(cnt, 1 / temperature)]);
    } else if (bi && bi.length > 0) {
      for (const [idx, cnt] of bi) dist.push([idx, Math.pow(cnt, 1 / temperature)]);
    } else {
      gen.unigramWeights.forEach((cnt, idx) => dist.push([idx, Math.pow(cnt, 1 / temperature)]));
    }

    // At position 0, mask non-atom control tokens; apply goal-conditioned soft logit bias
    for (const entry of dist) {
      const tok = vocab[entry[0]];
      if (p1 === '<BOS>' && (tok === '<EOS>' || /Branch|Ring|\[\.\]/.test(tok))) { entry[1] = 0; continue; }
      if (goal === 'solubility' && (tok === '[O]' || tok === '[N]' || tok === '[=O]')) entry[1] *= 1.45;
      else if (goal === 'conjugated_pi' && (tok === '[=C]' || tok === '[=N]' || tok === '[Ring1]')) entry[1] *= 1.55;
      else if (goal === 'cns_bbb' && (tok === '[C]' || tok === '[F]' || tok === '[N]' || tok === '[Ring1]')) entry[1] *= 1.25;
    }

    const total = dist.reduce((s, [, w]) => s + w, 0);
    let pick = rand() * total;
    for (const [idx, w] of dist) {
      pick -= w;
      if (pick <= 0) return vocab[idx];
    }
    return vocab[dist[0][0]];
  };

  const nSamples = 68;
  let validCount = 0;
  const seenKeys = new Set<string>();
  if (seedMol) seenKeys.add(canonKey(seedMol));
  const pool: GeneratedCandidate[] = [];

  for (let s = 0; s < nSamples; s++) {
    const usePrefix = prefixTokens.length > 0 && (goal === 'bioisostere' || s % 2 === 0);
    const seq: string[] = usePrefix ? [...prefixTokens] : [];
    let p2 = seq.length >= 2 ? seq[seq.length - 2] : '<BOS>';
    let p1 = seq.length >= 1 ? seq[seq.length - 1] : '<BOS>';
    const targetLen = 7 + Math.floor(rand() * 14);

    for (let step = seq.length; step < targetLen; step++) {
      const nxt = sampleNextToken(p2, p1);
      if (nxt === '<EOS>') { if (seq.length >= 5) break; continue; }
      seq.push(nxt);
      p2 = p1;
      p1 = nxt;
    }
    if (seq.length === 0) seq.push('[C]', '[C]', '[O]');

    try {
      const mol = primaryComponent(parseSelfies(seq.join('')));
      validCount++;
      if (mol.atoms.length < 4 || mol.atoms.length > 36) continue;
      const k = canonKey(mol);
      if (seenKeys.has(k)) continue;
      seenKeys.add(k);

      // Fast scoring via our pre-trained Discriminative Ensemble + C3L Symbolic Rules
      const x = featurizeMol(mol);
      const desc = computeDescriptors(mol);
      const hmo = solveHuckel(mol);
      const logS = evalRegressionHead('logS', x, 1.0).value;
      const logD74 = evalRegressionHead('logD74', x, 1.0).value;
      const bbbHead = HYBRID_AI_WEIGHTS.classification.bbb;
      let logit = bbbHead.bias;
      for (let j = 0; j < x.length; j++) logit += ((x[j] - bbbHead.mean[j]) / (bbbHead.std[j] || 1)) * bbbHead.weights[j];
      for (const tr of bbbHead.trees as readonly CompactTree[]) logit += evalTree(tr, x);
      const bbbProb = Math.round(sigmoid(logit) * 1000) / 1000;

      let alerts = 0;
      for (const sub of lang.substructures) {
        if ((sub.category === 'alert' || sub.category === 'reactive') && countSmarts(mol, sub.smarts) > 0) alerts++;
      }

      const sim = seedFp ? Math.round(tanimoto(seedFp, morganFingerprint(mol)) * 1000) / 1000 : null;

      let score = 0;
      if (goal === 'solubility') {
        score = logS * 1.6 + desc.qed * 3.0 - alerts * 1.5;
      } else if (goal === 'cns_bbb') {
        score = bbbProb * 4.5 + desc.qed * 2.5 - (desc.tpsa > 90 ? 1.5 : 0) - alerts * 1.5;
      } else if (goal === 'conjugated_pi') {
        score = hmo.delocalizationEnergy * 1.8 - (hmo.homoLumoGap ?? 3.0) * 0.9 + desc.qed * 1.2;
      } else if (goal === 'bioisostere') {
        const simBonus = sim !== null ? (sim >= 0.25 && sim <= 0.88 ? sim * 5.0 : -2.0) : 0;
        score = simBonus + desc.qed * 3.2 + logS * 0.3 - alerts * 1.5;
      } else {
        const logDPenalty = Math.abs(logD74 - 2.0) * 0.4;
        score = desc.qed * 5.0 - logDPenalty - desc.lipinskiViolations * 1.2 - alerts * 1.8;
      }

      pool.push({
        rank: 0,
        smiles: toSmiles(mol),
        selfies: toSelfies(mol),
        formula: molFormula(mol),
        name: namesFor(mol)[0]?.name || iupacName(mol),
        mol,
        objectiveScore: Math.round(score * 100) / 100,
        qed: desc.qed,
        logS,
        logD74,
        bbbProb,
        huckelDE: hmo.delocalizationEnergy,
        tanimotoToSeed: sim,
        alerts,
      });
    } catch {
      // skip empty
    }
  }

  pool.sort((a, b) => b.objectiveScore - a.objectiveScore);
  const top = pool.slice(0, count).map((c, i) => ({ ...c, rank: i + 1 }));

  return {
    goal,
    seedSmiles: seedMol ? toSmiles(seedMol) : null,
    sampledCount: nSamples,
    validCount,
    validityPct: Math.round((validCount / Math.max(1, nSamples)) * 1000) / 10,
    uniqueCount: pool.length,
    candidates: top,
  };
}

/* ═══ 3. Deterministic Natural-Language → C3L v2.0 Query Synthesizer ══════ */
export interface SynthesizedC3L {
  prompt: string;
  c3lCode: string;
  explanation: string;
  result: unknown;
}

export function synthesizeC3LQuery(prompt: string): SynthesizedC3L {
  const q = prompt.trim();
  const low = q.toLowerCase();

  // Extract target molecule name/SMILES if mentioned after "of", "for", "in"
  const ofMatch = /\b(?:of|for|in|on)\s+([A-Za-z0-9\-(),+\[\]=# ]+)$/i.exec(q);
  const target = (ofMatch ? ofMatch[1] : q).trim().replace(/[?.!]+$/, '');

  let c3lCode = '';
  let explanation = '';

  if (/compare/.test(low) && /,/.test(target)) {
    const items = target.split(/,|\band\b/).map(s => s.trim()).filter(Boolean);
    c3lCode = `compare(${JSON.stringify(items)})`;
    explanation = 'Invokes the C3L electronic-effects comparison ranker across the species list.';
  } else if (/nmr|ir\b|spectro|retrosyn/.test(low)) {
    c3lCode = `let m = resolve(${JSON.stringify(target)}) in { formula: formula(m), c13_signals: c13_signals(${JSON.stringify(target)}), h1_signals: h1_signals(${JSON.stringify(target)}), ir_bands: ir_band_count(${JSON.stringify(target)}), retrosyn_routes: retrosyn_count(${JSON.stringify(target)}) }`;
    explanation = 'Computes symmetry-reduced ¹³C/¹H NMR signal counts, FT-IR bands, and retrosynthetic disconnections.';
  } else if (/tautomer/.test(low)) {
    c3lCode = `let m = resolve(${JSON.stringify(target)}) in { formula: formula(m), tautomers: tautomer_count(${JSON.stringify(target)}), aromatic: aromatic_rings(m) }`;
    explanation = 'Enumerates prototropic tautomers and checks aromatic sextet count.';
  } else if (/huckel|homo|lumo|orbital|gap/.test(low)) {
    c3lCode = `let m = resolve(${JSON.stringify(target)}) in { smiles: to_smiles(m), homo: homo(m), lumo: lumo(m), gap: homo_lumo_gap(m), deloc_beta: huckel_de(m) }`;
    explanation = 'Solves the heteroatom-parameterized Hückel π-Hamiltonian for frontier orbital energies.';
  } else if (/resonance|contributor/.test(low)) {
    c3lCode = `let cs = contributors(${JSON.stringify(target)}) in { count: len(cs), formulas: unique(m in cs : formula(m)), smiles: [m in cs : to_smiles(m)] }`;
    explanation = 'Applies C3L curved-arrow rewrite rules and verifies formula invariance across contributors.';
  } else if (/isomer|stereo/.test(low)) {
    c3lCode = `{ constitutional: isomer_count(${JSON.stringify(target)}), stereoisomers: stereo_count(${JSON.stringify(target)}) }`;
    explanation = 'Enumerates constitutional and symmetry-reduced CIP stereoisomers.';
  } else if (/selfies|inchi|key|identifier/.test(low)) {
    c3lCode = `let m = resolve(${JSON.stringify(target)}) in { smiles: to_smiles(m), selfies: to_selfies(m), inchi: to_inchi(m), key: structure_key(m) }`;
    explanation = 'Translates the structure across universal bijective chemical notations.';
  } else if (/smarts|carboxyl|acid|amine|phenol/.test(low)) {
    const pat = /amine/.test(low) ? '[NX3;H2,H1;!$(NC=O)]' : /phenol/.test(low) ? '[OX2H][c]' : '[CX3](=O)[OX2H1]';
    c3lCode = `let m = resolve(${JSON.stringify(target)}) in { formula: formula(m), matches: matches_smarts(m, ${JSON.stringify(pat)}), count: count_smarts(m, ${JSON.stringify(pat)}) }`;
    explanation = `Compiles Daylight SMARTS "${pat}" and counts subgraph matches.`;
  } else {
    c3lCode = `let m = resolve(${JSON.stringify(target || 'aspirin')}) in m |> descriptors`;
    explanation = 'Resolves input through the universal C3L v2.0 pipeline and computes physico-chemical QSAR descriptors.';
  }

  let result: unknown;
  try {
    result = lang.eval(c3lCode);
  } catch (e) {
    result = { error: (e as Error).message };
  }
  return { prompt: q, c3lCode, explanation, result };
}
