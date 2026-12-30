import { describe, it, expect } from 'vitest';
import { C3L, C3L_VERSION } from '../src/lang/c3l';
import { ELEMENTS } from '../src/core/chem';
import {
  lang,
  quantity,
  convert,
  addQuantities,
  validateDocument,
  retrieveName,
  getRetrievalModel,
  reactionLab,
  resonanceLab,
  isomerLab,
  effectsLab,
  spectroscopyLab,
  solveHuckel,
  parseSmiles,
  toSelfies,
  parseSelfies,
  canonKey,
} from '../src/core/labs';

describe('C3L v2.2 Unified — Strict Language Security & Bounds', () => {
  it('reports unified 2.2.0 version', () => {
    expect(C3L_VERSION).toBe('2.2.0-unified');
  });

  it('blocks prototype traversal on member and index access', () => {
    const c = new C3L({ strict: true });
    for (const expr of ['{}.constructor', '{}["__proto__"]', '{ a: 1 }["prototype"]', '"x".constructor']) {
      expect(() => c.eval(expr)).toThrow(/forbidden/i);
    }
  });

  it('rejects division by zero, non-finite math, and type mismatches in strict mode', () => {
    const c = new C3L({ strict: true });
    for (const expr of ['1 / 0', '5 % 0', '1e308 * 1e308', '-"water"', '1 + "1"']) {
      expect(() => c.eval(expr)).toThrow();
    }
  });

  it('rejects duplicate record keys, duplicate params, and builtin redefinition in strict mode', () => {
    const c = new C3L({ strict: true });
    c.define('formula', () => 'H2O');
    expect(() => c.load('let x = { a: 1, a: 2 }')).toThrow(/duplicate/i);
    expect(() => c.load('fn bad(a, a) = a')).toThrow(/duplicate/i);
    expect(() => c.load('fn formula(x) = "fake"')).toThrow(/already defined/i);
  });

  it('bounds infinite recursion via maxCallDepth', () => {
    const c = new C3L({ strict: true, maxCallDepth: 25 });
    c.load('fn loop(n) = loop(n + 1)');
    expect(() => c.call('loop', 0)).toThrow(/call depth/i);
  });
});

describe('C3L v2.2 Unified — Dimensional Units & Quantities', () => {
  it('converts temperatures, energies, lengths, and concentrations with uncertainty', () => {
    expect(convert(quantity(25, 'degC', 0.2), 'K')).toMatchObject({ value: 298.15, unit: 'K', uncertainty: 0.2 });
    expect(convert(quantity(1, 'kcal/mol'), 'kJ/mol').value).toBeCloseTo(4.184, 5);
    expect(convert(quantity(1.54, 'Å'), 'pm').value).toBeCloseTo(154, 5);
    expect(convert(quantity(2, 'mM'), 'M').value).toBeCloseTo(0.002, 8);
  });

  it('rejects incompatible dimensions, sub-zero Kelvin, negative uncertainty, and adding absolute temperatures', () => {
    expect(() => convert(quantity(1, 'g'), 'mol')).toThrow(/Cannot convert/i);
    expect(() => quantity(-274, 'degC')).toThrow(/absolute zero/i);
    expect(() => quantity(1, 'g', -0.1)).toThrow(/non-negative/i);
    expect(() => quantity(1, 'made_up_unit')).toThrow(/Unsupported unit/i);
    expect(() => addQuantities(quantity(20, 'degC'), quantity(25, 'degC'))).toThrow(/absolute temperatures/i);
  });

  it('propagates independent uncertainties on addQuantities and works inside C3L expressions', () => {
    const sum = addQuantities(quantity(1, 'g', 0.3), quantity(1000, 'mg', 400));
    expect(sum.value).toBeCloseTo(2, 6);
    expect(sum.uncertainty).toBeCloseTo(0.5, 6);
    const fromC3L = lang.eval('convert(quantity(100, "degC"), "K").value');
    expect(fromC3L).toBeCloseTo(373.15, 5);
  });
});

describe('C3L v2.2 Unified — Strict Document & Stoichiometry Validator', () => {
  const ref = 'source "ref" { title: "IUPAC", url: "https://iupac.org", accessed: "2026-12-28" }\n';

  it('validates balanced combustion, measurements, mixtures, and tests', () => {
    const doc = `${ref}
molecule "h2" { smiles: "[H][H]", formula: "H2", charge: 0, source: "ref" }
molecule "o2" { smiles: "O=O", formula: "O2", charge: 0, source: "ref" }
molecule "h2o" { smiles: "O", formula: "H2O", charge: 0, source: "ref" }
reaction "combustion" {
  reactants: [{ molecule: "h2", coefficient: 2 }, "o2"],
  products: [{ molecule: "h2o", coefficient: 2 }],
  source: "ref"
}
measurement "bp" { molecule: "h2o", property: "boiling_point", value: quantity(100, "degC", 0.1), source: "ref" }
mixture "air_water" { basis: "mole_fraction", components: [{ molecule: "o2", fraction: 0.25 }, { molecule: "h2o", fraction: 0.75 }], source: "ref" }
test "formula check" { expect formula("h2o") == "H2O" }
`;
    const rep = validateDocument(doc);
    expect(rep.diagnostics.filter(d => d.severity === 'error')).toEqual([]);
    expect(rep.ok).toBe(true);
    expect(rep.diagnostics.filter(d => d.severity === 'error')).toEqual([]);
    expect(rep.reactions[0].balanced).toBe(true);
    expect(rep.measurements).toHaveLength(1);
  });

  it('catches isotope imbalance, charge imbalance, formula mismatch, bad dates, and unit errors', () => {
    const badIso = validateDocument(`${ref}
molecule "a" { smiles: "[13CH4]", source: "ref" }
molecule "b" { smiles: "C", source: "ref" }
reaction "bad_iso" { reactants: ["a"], products: ["b"], source: "ref" }`);
    expect(badIso.diagnostics.map(d => d.code)).toContain('UNBALANCED_REACTION');

    const badCharge = validateDocument(`${ref}
molecule "a" { smiles: "[Na+]", source: "ref" }
molecule "b" { smiles: "[Na]", source: "ref" }
reaction "bad_q" { reactants: ["a"], products: ["b"], source: "ref" }`);
    expect(badCharge.diagnostics.map(d => d.code)).toContain('UNBALANCED_REACTION');

    const badMeta = validateDocument(`
source "bad_date" { title: "Bad", url: "https://example.org", accessed: "2026-02-30" }
molecule "eth" { smiles: "CCO", formula: "C3H8O", charge: 1, source: "missing_src" }
measurement "t" { molecule: "eth", property: "temperature", value: quantity(25, "mg"), source: "bad_date" }`);
    const codes = badMeta.diagnostics.map(d => d.code);
    expect(codes).toEqual(expect.arrayContaining(['SOURCE_DATE', 'FORMULA_MISMATCH', 'CHARGE_MISMATCH', 'UNKNOWN_SOURCE', 'DIMENSION_MISMATCH']));
  });
});

describe('C3L v2.2 Unified — Non-Generative TF-IDF Name Retrieval & Chemistry Engines', () => {
  it('recovers typos from the RDKit-validated corpus and abstains on gibberish', () => {
    const model = getRetrievalModel();
    expect(model.entries.length).toBeGreaterThan(500);
    expect(model.entries.every(e => e.sourceUrl.startsWith('https://'))).toBe(true);

    const typo = retrieveName('caffiene');
    expect(typo.decision).not.toBe('abstain');
    expect(typo.candidates[0].name.toLowerCase()).toContain('caffeine');

    expect(retrieveName('zyxwvutqp').decision).toBe('abstain');
    expect(retrieveName('C').decision).toBe('abstain');
  });

  it('runs C3L v2.1+ mechanistic reactions, spectroscopy, Hückel MO, and SELFIES round-trips', () => {
    const rx = reactionLab('[OH-]', 'CCBr');
    expect(rx.outcomes.length).toBeGreaterThan(0);

    const spec = spectroscopyLab('ethanol');
    expect(spec.c13Nmr.length).toBe(2);
    expect(spec.irPeaks.length).toBeGreaterThan(0);

    const hmo = solveHuckel(parseSmiles('c1ccccc1'));
    expect(hmo.piAtoms.length).toBe(6);

    const m = parseSmiles('CC(=O)Oc1ccccc1C(=O)O');
    expect(canonKey(parseSelfies(toSelfies(m)))).toBe(canonKey(m));
  });
});

describe('C3L v2.2 Unified — Canonical Organic Resonance & Aromatic Positional Isomerism', () => {
  it('produces exact canonical resonance counts for substituted aromatics without hitting search limits', () => {
    const expected: Record<string, number> = {
      'o-nitrophenol': 6,
      'p-nitrophenol': 6,
      'm-nitrophenol': 5,
      'o-nitroaniline': 6,
      'p-nitroaniline': 6,
      'm-nitroaniline': 5,
      phenol: 5,
      nitrobenzene: 5,
      aniline: 5,
      chlorobenzene: 5,
      anisole: 5,
      benzaldehyde: 5,
      benzonitrile: 5,
      phenoxide: 5,
      'benzyl cation': 5,
      acetate: 2,
      'NO3-': 3,
      'CO3 2-': 3,
      pyrrole: 5,
      furan: 5,
      thiophene: 6,
      '2,4-dinitrophenol': 7,
      'picric acid': 8,
    };
    for (const [molName, count] of Object.entries(expected)) {
      const r = resonanceLab(molName);
      expect(r.contributors.length, molName).toBe(count);
      expect(r.limit, `${molName} should not hit limit`).toBeNull();
    }
    // Bare ambiguous aromatic names expose quick-switch positional isomers
    const bare = resonanceLab('nitrophenol');
    expect(bare.contributors.length).toBe(6);
    expect(bare.relatedIsomers).toEqual(['o-nitrophenol', 'm-nitrophenol', 'p-nitrophenol']);
    // Exhaustive mode remains available
    expect(resonanceLab('o-nitrophenol', 'exhaustive').contributors.length).toBeGreaterThan(6);
  });

  it('enumerates positional aromatic isomers for nitro and disubstituted benzenes', () => {
    const np = isomerLab('nitrophenol');
    expect(np.total).toBe(3);
    expect(np.isomers.map(i => i.common)).toEqual(expect.arrayContaining(['o-nitrophenol', 'm-nitrophenol', 'p-nitrophenol']));

    const byFormula = isomerLab('C6H5NO3');
    expect(byFormula.total).toBe(3);
    expect(byFormula.isomers.map(i => i.common)).toEqual(expect.arrayContaining(['o-nitrophenol', 'm-nitrophenol', 'p-nitrophenol']));

    for (const family of ['nitroaniline', 'dinitrobenzene', 'chloronitrobenzene', 'nitrotoluene', 'chlorophenol', 'phthalic acid']) {
      const s = isomerLab(family);
      expect(s.total, family).toBeGreaterThanOrEqual(3);
    }

    const xyl = isomerLab('xylene');
    expect(xyl.isomers.map(i => i.common)).toEqual(expect.arrayContaining(['o-xylene', 'm-xylene', 'p-xylene']));

    const cres = isomerLab('cresol');
    expect(cres.isomers.map(i => i.common)).toEqual(expect.arrayContaining(['o-cresol', 'm-cresol', 'p-cresol']));
  });

  it('ranks nitrophenol/benzoic acid acidity and substituted benzyl carbocations accurately', () => {
    const npAcid = effectsLab(['p-nitrophenol', 'o-nitrophenol', 'm-nitrophenol', 'phenol'], 'acids');
    expect(npAcid.ranking.map(r => r.label)).toEqual(['p-nitrophenol', 'o-nitrophenol', 'm-nitrophenol', 'phenol']);

    const bzAcid = effectsLab([
      'OC(=O)c1ccc([N+](=O)[O-])c([N+](=O)[O-])c1',
      'p-nitrobenzoic acid',
      'benzoic acid',
      'COc1ccc(C(=O)O)cc1',
    ], 'acids');
    expect(bzAcid.ranking.map(r => r.value)).toEqual([2.82, 3.44, 4.2, 4.47]);

    // Hammett fallback for an untabulated multi-substituted benzoic acid (2,4-dichlorobenzoic acid vs benzoic acid)
    const est = effectsLab(['OC(=O)c1ccc(Cl)cc1Cl', 'benzoic acid'], 'acids');
    expect(est.ranking[0].value).toBeLessThan(est.ranking[1].value);

    const cations = effectsLab(['COc1ccc([CH2+])cc1', 'benzyl cation', '[O-][N+](=O)c1ccc([CH2+])cc1'], 'carbocations');
    expect(cations.ranking.map(r => r.input)).toEqual(['COc1ccc([CH2+])cc1', 'benzyl cation', '[O-][N+](=O)c1ccc([CH2+])cc1']);
  });
});

describe('C3L v2.2 Unified — Periodic Table & Exact Mass Kernel Integrity', () => {
  it('registers C3L element metadata onto real symbols with zero ghost entries', () => {
    const keys = Object.keys(ELEMENTS);
    expect(keys).toHaveLength(118);
    expect(ELEMENTS['hydrogen']).toBeUndefined();
    expect(ELEMENTS['carbon']).toBeUndefined();
    expect(ELEMENTS['gold']).toBeUndefined();
    expect(ELEMENTS.H).toMatchObject({ sym: 'H', z: 1, name: 'hydrogen', color: '#ffffff', radius: 0.31 });
    expect(ELEMENTS.C).toMatchObject({ sym: 'C', z: 6, name: 'carbon', color: '#8a8a8a', radius: 0.76 });
    expect(ELEMENTS.Au).toMatchObject({ sym: 'Au', z: 79, name: 'gold' });
    for (const el of Object.values(ELEMENTS)) {
      expect(el.z).toBeGreaterThanOrEqual(1);
      expect(el.z).toBeLessThanOrEqual(118);
      expect(el.period).toBeGreaterThanOrEqual(1);
      expect(el.period).toBeLessThanOrEqual(7);
    }
  });

  it('provides AME2020 monoisotopic exact masses for all 118 elements', () => {
    for (const el of Object.values(ELEMENTS)) {
      expect(el.exactMass).toBeGreaterThan(0);
      if (el.sym !== 'C') {
        expect(Number.isInteger(el.exactMass), `${el.sym} should not fall back to integer mass`).toBe(false);
      }
    }
    expect(ELEMENTS.H.exactMass).toBeCloseTo(1.007825, 6);
    expect(ELEMENTS.He.exactMass).toBeCloseTo(4.002603, 6);
    expect(ELEMENTS.Li.exactMass).toBeCloseTo(7.016003, 6);
    expect(ELEMENTS.C.exactMass).toBe(12);
    expect(ELEMENTS.Cr.exactMass).toBeCloseTo(51.940506, 6);
    expect(ELEMENTS.Ni.exactMass).toBeCloseTo(57.935342, 6);
    expect(ELEMENTS.Pb.exactMass).toBeCloseTo(207.976652, 6);
    expect(ELEMENTS.U.exactMass).toBeCloseTo(238.050788, 6);
    expect(ELEMENTS.Og.exactMass).toBeCloseTo(294.21392, 5);
  });
});
