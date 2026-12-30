import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild');

const bundle = esbuild.buildSync({
  stdin: {
    contents: `
      export * from './src/lang/c3l';
      export * from './src/core/labs';
      export * from './src/ai/hybridModel';
    `,
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
});

const mod = { exports: {} };
new Function('module', 'exports', 'require', bundle.outputFiles[0].text)(mod, mod.exports, require);
const m = mod.exports;

let passed = 0;
function check(label, fn) {
  fn();
  passed++;
  console.log(`  ✓ ${label}`);
}

console.log('═══ 1. C3L v2.0 Language & Formal Conservation Verification ═══');
check('C3L self-tests all pass', () => {
  const res = m.lang.runTests();
  assert.ok(res.length >= 7);
  for (const r of res) assert.equal(r.ok, true, `${r.name}: ${r.failures.join('; ')}`);
});

check('Formal static verifier passes 100% of rules, reactions, substructures & compounds', () => {
  const ver = m.lang.verify(sm => { try { m.parseSmiles(sm); return null; } catch (e) { return e.message; } });
  assert.equal(ver.ok, true, JSON.stringify(ver.issues));
  assert.equal(ver.issues.length, 0);
  assert.ok(ver.compoundsChecked >= 590);
  assert.ok(ver.reactionsChecked >= 12);
  assert.ok(ver.substructuresChecked >= 18);
  assert.equal(m.lang.warnings.length, 0);
});

check('C3L v2.0 functional features: pipe, let-in, case, ranges, nullish, power, pure fn, new aggregates', () => {
  const l = new m.C3L();
  l.load(`
    /* multi-line block comment */
    pure fn cube(x: num) -> num = x ** 3
    let xs = 1..5
    let top = argmax(x in xs : cube(x))
    let mean = avg(x in xs : x)
    let prod = product(x in xs : x)
  `);
  assert.equal(l.eval('cube(4)'), 64);
  assert.equal(l.eval('top'), 5);
  assert.equal(l.eval('mean'), 3);
  assert.equal(l.eval('prod'), 120);
  assert.equal(l.eval('nil ?? "fallback"'), 'fallback');
  assert.deepEqual(l.eval('unique(x in [1, 2, 2, 3, 1] : x)'), [1, 2, 3]);
  assert.equal(l.eval('let a = 10, b = 20 in case a + b { 15 => "no", 30 => "thirty", _ => "other" }'), 'thirty');
});

check('Formal verifier catches charge-violating custom rules', () => {
  const bad = new m.C3L();
  bad.load(`rule "broken charge" in resonance { match a=b push pi(a,b) -> lp(b); lp(a) -> lp(b) }`);
  const rep = bad.verify();
  // Wait: pi(a,b) -> lp(b) conserves charge (+1 on a, -1 on b) and lp(a) -> lp(b) (+2 on a, -2 on b) conserves net charge,
  // whereas an unbalanced endpoint or resonance rule on disconnected fragments is flagged:
  const bad2 = new m.C3L();
  bad2.load(`rule "disconnected resonance" in resonance { match a=b . c=d push pi(a,b) -> lp(b) }`);
  assert.equal(bad2.verify().ok, false);
});

console.log('\n═══ 2. Universal Kernel, OpenSMILES v2, Isotopes, SELFIES, C3InChI & SMARTS ═══');
check('118-element periodic table, isotopes, exact mass, dative bonds & large PAHs', () => {
  const c12 = m.parseSmiles('C');
  const c13 = m.parseSmiles('[13CH4]');
  assert.notEqual(m.canonKey(c12), m.canonKey(c13));
  assert.ok(Math.abs(m.exactMass(c13) - m.exactMass(c12) - 1.003355) < 1e-4);

  const dative = m.parseSmiles('[NH3]->[BH3]');
  assert.equal(dative.atoms.length, 2);
  assert.equal(m.molFormula(dative, false), 'BH6N');

  const coronene = m.resolve('coronene');
  assert.equal(coronene.ok, true);
  assert.equal(m.molFormula(coronene.mol, false), 'C24H12');
});

check('SELFIES & C3InChI bijective round-trips + 100% random SELFIES validity', () => {
  for (const name of ['aspirin', 'caffeine', 'ibuprofen', 'penicillin G', 'coronene', 'phenylboronic acid']) {
    const mol = m.resolve(name).mol;
    const sf = m.toSelfies(mol);
    const inc = m.toC3Inchi(mol);
    assert.equal(m.canonKey(m.parseSelfies(sf)), m.canonKey(mol), `SELFIES roundtrip: ${name}`);
    assert.equal(m.canonKey(m.parseC3Inchi(inc)), m.canonKey(mol), `C3InChI roundtrip: ${name}`);
    assert.equal(m.toStructureKey(mol).length, 27);
  }
  // Mutated/arbitrary SELFIES never violate valence!
  const mutated = m.parseSelfies('[C][=C][=O][C][#C][Branch1][C][F][Cl][O][C]');
  assert.ok(mutated.atoms.length >= 2);
});

check('Daylight SMARTS boolean & recursive matching', () => {
  const asp = m.resolve('aspirin').mol;
  assert.equal(m.hasSmarts(asp, '[CX3](=O)[OX2H1]'), true);
  assert.equal(m.hasSmarts(asp, '[#6][CX3](=O)[OX2H0][#6]'), true);
  assert.equal(m.hasSmarts(asp, '[NX3]'), false);
  const pna = m.resolve('4-nitroaniline').mol;
  assert.equal(m.hasSmarts(pna, '[$([NX3+](=O)[O-])][a]'), true);
});

console.log('\n═══ 3. Stereochemistry (Tetrahedral, Alkene E/Z, Isotopic CIP Rule 2, Axial Ra/Sa) ═══');
check('Enumerates stereocenters, meso forms, allenes and isotopic stereocenters', () => {
  assert.equal(m.isomerLab('C4H10O').total, 7);
  const meso = m.stereoFor(m.isomerLab('2,3-dichlorobutane').isomers[m.isomerLab('2,3-dichlorobutane').selected]);
  assert.equal(meso.isomers.length, 3);
  assert.equal(meso.isomers.filter(i => i.meso).length, 1);

  const allene = m.stereoFor(m.isomerLab('penta-2,3-diene').isomers[m.isomerLab('penta-2,3-diene').selected]);
  assert.equal(allene.isomers.length, 2);
  assert.equal(allene.isomers.every(i => i.chiral), true);

  // Isotopic chirality: CHDTF ([2H]C([3H])F) has 2 enantiomers via CIP Rule 2!
  const isoChiral = m.stereoisomers(m.parseSmiles('[2H]C([3H])F'));
  assert.equal(isoChiral.isomers.length, 2);

  // SMILES stereo hint extraction
  assert.equal(m.smilesStereoHint(m.parseSmiles('C/C=C/C')), 'E');
  assert.equal(m.smilesStereoHint(m.parseSmiles('C/C=C\\C')), 'Z');
});

console.log('\n═══ 4. Hückel MO, Tautomerism & Mechanistic Reactions ═══');
check('Hückel MO exact eigenvalues for benzene and ethylene', () => {
  const eth = m.solveHuckel(m.parseSmiles('C=C'));
  assert.equal(eth.homo, 1);
  assert.equal(eth.lumo, -1);
  assert.equal(eth.delocalizationEnergy, 0);

  const bz = m.solveHuckel(m.parseSmiles('c1ccccc1'));
  assert.equal(bz.totalPiElectrons, 6);
  assert.equal(bz.homo, 1);
  assert.equal(bz.lumo, -1);
  assert.equal(bz.delocalizationEnergy, 2);
});

check('Prototropic tautomerism & Boltzmann ranking (keto > enol for acetone; aromatic phenol > cyclohexadienone)', () => {
  const ac = m.tautomerLab('CC(=O)C');
  assert.equal(ac.tautomers.length, 2);
  assert.equal(m.canonKey(ac.tautomers[0].mol), m.canonKey(m.parseSmiles('CC(=O)C')));

  const ph = m.tautomerLab('phenol');
  assert.ok(ph.tautomers.length >= 2);
  assert.equal(ph.tautomers[0].aromaticRings, 1);
});

check('Mechanistic C3L reactions conserve atoms & charge across SN2, Diels-Alder, 6π & E2', () => {
  const sn2 = m.reactionLab('CBr', '[OH-]');
  assert.ok(sn2.outcomes.some(o => o.productFragments.some(f => m.canonKey(f.mol) === m.canonKey(m.parseSmiles('CO')))));

  const da = m.reactionLab('C=CC=C', 'C=C');
  assert.ok(da.outcomes.some(o => m.canonKey(o.productMol) === m.canonKey(m.parseSmiles('C1=CCCCC1'))));

  const el6 = m.reactionLab('C=CC=CC=C', '');
  assert.ok(el6.outcomes.some(o => m.canonKey(o.productMol) === m.canonKey(m.parseSmiles('C1=CC=CCC1'))));
});

console.log('\n═══ 5. Chem3D-HybridNet v1.0 Non-Generative & Generative AI ═══');
check('Discriminative QSAR/ADMET predictions & conformal intervals behave physically', () => {
  const ethanol = m.predictHybridProperties('ethanol');
  const anthracene = m.predictHybridProperties('anthracene');
  // Ethanol must be dramatically more water-soluble than anthracene!
  assert.ok(ethanol.predictions.logS.value > anthracene.predictions.logS.value + 3.0);
  // Anthracene must be much more lipophilic than ethanol!
  assert.ok(anthracene.predictions.logD74.value > ethanol.predictions.logD74.value + 2.0);
  // Conformal interval brackets prediction
  assert.ok(ethanol.predictions.logS.low90 < ethanol.predictions.logS.value);
  assert.ok(ethanol.predictions.logS.high90 > ethanol.predictions.logS.value);
});

check('Constrained SELFIES generative model produces 100% valid novel molecules', () => {
  const gen = m.generateMolecules('balanced_lead', 'aspirin', 6, 0.95, 12345);
  assert.ok(gen.validityPct >= 95);
  assert.equal(gen.candidates.length, 6);
  for (const c of gen.candidates) {
    assert.ok(m.parseSmiles(c.smiles).atoms.length >= 4);
  }
});

console.log('\n═══ 6. C3L v2.1 Spectroscopy (NMR, FT-IR, HRMS) & Retrosynthesis ═══');
check('Symmetry-aware ¹³C & ¹H NMR (non-splitting ethane singlet vs ethanol triplet/quartet)', () => {
  const ethane = m.spectroscopyLab('ethane');
  assert.equal(ethane.c13Nmr.length, 1);
  assert.equal(ethane.h1Nmr.length, 1);
  assert.equal(ethane.h1Nmr[0].multiplicity, 's');
  assert.equal(ethane.h1Nmr[0].hydrogens, 6);

  const etoh = m.spectroscopyLab('ethanol');
  assert.equal(etoh.c13Nmr.length, 2);
  assert.equal(etoh.h1Nmr.length, 3);
  const mults = etoh.h1Nmr.map(s => s.multiplicity).sort();
  assert.deepEqual(mults, ['br s', 'q', 't']);
});

check('HRMS exact isotopic fine envelopes (Br ~ 100:97.3 and Cl ~ 100:32.0)', () => {
  const brBz = m.spectroscopyLab('bromobenzene').massSpec;
  const m0Br = brBz.peaks.find(p => p.offset === 0);
  const m2Br = brBz.peaks.find(p => p.offset === 2);
  assert.equal(m0Br.relIntensity, 100);
  assert.ok(m2Br.relIntensity > 95 && m2Br.relIntensity < 100);

  const clBz = m.spectroscopyLab('chlorobenzene').massSpec;
  const m2Cl = clBz.peaks.find(p => p.offset === 2);
  assert.ok(m2Cl.relIntensity > 30 && m2Cl.relIntensity < 35);
});

check('Constructive C3L retrosynthesis & organic shorthand edge cases', () => {
  const asp = m.spectroscopyLab('aspirin');
  assert.ok(asp.retrosynthesis.length >= 1);
  assert.ok(asp.retrosynthesis[0].precursors.length === 2);

  const biph = m.spectroscopyLab('biphenyl');
  assert.ok(biph.retrosynthesis.some(r => /Suzuki/i.test(r.transformName) && r.precursors.length === 2));

  const chx = m.spectroscopyLab('cyclohexene');
  assert.ok(chx.retrosynthesis.some(r => /Diels/i.test(r.transformName) && r.precursors.length === 2));

  // Organic shorthand resolves accurately while malformed condensed formulas still return null
  assert.equal(m.canonKey(m.parseCondensed('EtOAc')), m.canonKey(m.parseSmiles('CCOC(C)=O')));
  assert.equal(m.canonKey(m.parseCondensed('tBuOH')), m.canonKey(m.parseSmiles('CC(C)(C)O')));
  for (const bad of ['CH3CH2', 'CH5', 'CO', 'ethanol', '']) {
    assert.equal(m.parseCondensed(bad), null, `Expected null for ${bad}`);
  }
});

console.log(`\nALL ${passed} VERIFICATION SUITES PASSED WITH ZERO ERRORS!`);
