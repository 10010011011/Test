import { describe, expect, it } from 'vitest';
import { parseSmiles, toSmiles, canonical, canonKey, molFormula, parseComposition, isMolecularFormula, ringCount, aromaticRings, hybridization, toLegacyGraph, fromLegacyGraph, ChemError } from '../src/core/chem';
import { parseCondensed } from '../src/core/condensed';

const f = (s: string) => molFormula(parseSmiles(s), false);
describe('SMILES', () => {
  it('reads organic-subset, bracket, aromatic and charged atoms', () => {
    expect(f('CCO')).toBe('C2H6O');
    expect(f('c1ccccc1')).toBe('C6H6');
    expect(f('c1ccc2ccccc2c1')).toBe('C10H8');
    expect(f('c1cc[nH]c1')).toBe('C4H5N');
    expect(f('CC(=O)[O-]')).toBe('C2H3O2-');
    expect(f('[NH4+]')).toBe('H4N+');
    expect(f('[CH2]c1ccccc1')).toBe('C7H7');
    expect(f('C%10CCCCC%10')).toBe('C6H12');
    expect(f('[Na+].[Cl-]')).toBe('ClNa');
  });
  it('derives lone pairs and radicals from electron counts', () => {
    const rad = parseSmiles('[CH3]'); expect(rad.radicals(0)).toBe(1);
    const cat = parseSmiles('C[C+](C)C'); expect(cat.nonbonding(1)).toBe(0); expect(cat.shell(1)).toBe(6);
    const water = parseSmiles('O'); expect(water.lonePairs(0)).toBe(2);
    expect(parseSmiles('[C-]#[O+]').netCharge()).toBe(0);
  });
  it('round-trips through its own canonical writer', () => {
    for (const s of ['CC(C)(C)O', 'c1ccc2ccccc2c1', 'OC(=O)c1ccccc1O', 'C1CC2CCC1C2', 'C[N+]([O-])=O', '[CH2+]C=C', 'Cn1cnc2n(C)c(=O)n(C)c(=O)c12', 'C#CC=C', 'O=C1C=CC(=O)C=C1']) {
      const m = parseSmiles(s); expect(canonKey(parseSmiles(toSmiles(m))), s).toBe(canonKey(m));
    }
  });
  it('gives the same key for any atom order and either Kekulé structure', () => {
    expect(canonKey(parseSmiles('OCC'))).toBe(canonKey(parseSmiles('CCO')));
    expect(canonKey(parseSmiles('C1=CC=CC=C1'))).toBe(canonKey(parseSmiles('c1ccccc1')));
    expect(canonKey(parseSmiles('CC1=C(C)C=CC=C1'))).toBe(canonKey(parseSmiles('CC1=CC=CC=C1C')));
    expect(canonKey(parseSmiles('Cc1ccccc1C'))).not.toBe(canonKey(parseSmiles('Cc1cccc(C)c1')));
    expect(canonKey(parseSmiles('CCCO'))).not.toBe(canonKey(parseSmiles('CC(C)O')));
  });
  it('finds molecular symmetry', () => {
    expect(canonical(parseSmiles('c1ccccc1')).autos.length).toBe(12);
    expect(canonical(parseSmiles('CC(C)(C)C')).autos.length).toBe(24);
    expect(canonical(parseSmiles('CCO')).autos.length).toBe(1);
  });
  it('rejects malformed input with a specific message', () => {
    expect(() => parseSmiles('C(C')).toThrow(/unbalanced/);
    expect(() => parseSmiles('C1CC')).toThrow(/unclosed ring/);
    expect(() => parseSmiles('C(C)(C)(C)(C)C')).toThrow(/cannot form 5 bonds/);
    expect(() => parseSmiles('n1cccc1')).toThrow(/aromatic ring/);
    expect(() => parseSmiles('CXC')).toThrow(ChemError);
    expect(() => parseSmiles('')).toThrow(/Empty/);
    expect(() => parseSmiles('C==C')).toThrow();
  });
  it('perceives rings, aromaticity and hybridization', () => {
    expect(ringCount(parseSmiles('C1CC2CCC1C2'))).toBe(2);
    expect(aromaticRings(parseSmiles('c1ccc2ccccc2c1')).length).toBe(2);
    expect(aromaticRings(parseSmiles('C1=CC=C1')).length).toBe(0);
    expect(aromaticRings(parseSmiles('[CH+]1C=CC=CC=C1')).length).toBe(1);
    expect(aromaticRings(parseSmiles('[CH-]1C=CC=C1')).length).toBe(1);
    const amide = parseSmiles('CC(N)=O'); expect(hybridization(amide, 2)).toBe('sp2');
    expect(hybridization(parseSmiles('CN'), 1)).toBe('sp3'); expect(hybridization(parseSmiles('C#N'), 0)).toBe('sp');
  });
  it('converts to and from the explicit-hydrogen graph used by the 3D viewer', () => {
    const m = parseSmiles('CC(=O)O'), g = toLegacyGraph(m);
    expect(g.atoms.length).toBe(8); expect(canonKey(fromLegacyGraph(g))).toBe(canonKey(m));
  });
});

describe('formulas', () => {
  it('parses compositions with subscripts, groups and charges', () => {
    expect(parseComposition('C₆H₁₂O₆')).toEqual({ counts: { C: 6, H: 12, O: 6 }, charge: 0 });
    expect(parseComposition('Ca(OH)2')).toEqual({ counts: { Ca: 1, O: 2, H: 2 }, charge: 0 });
    expect(parseComposition('Al2(SO4)3')!.counts).toEqual({ Al: 2, S: 3, O: 12 });
    expect(parseComposition('SO4^2-')!.charge).toBe(-2); expect(parseComposition('SO42-')!.charge).toBe(-2);
    expect(parseComposition('SO₄²⁻')!.charge).toBe(-2); expect(parseComposition('NH4+')!.charge).toBe(1);
    expect(parseComposition('Fe3+')).toEqual({ counts: { Fe: 1 }, charge: 3 });
    expect(parseComposition('NO3-')).toEqual({ counts: { N: 1, O: 3 }, charge: -1 });
    expect(parseComposition('ethanol')).toBeNull(); expect(parseComposition('C2H(')).toBeNull(); expect(parseComposition('')).toBeNull();
  });
  it('tells molecular formulas from condensed ones', () => {
    expect(isMolecularFormula('C4H10')).toBe(true); expect(isMolecularFormula('C₂H₆O')).toBe(true);
    expect(isMolecularFormula('CH3CH2OH')).toBe(false); expect(isMolecularFormula('(CH3)3COH')).toBe(false); expect(isMolecularFormula('butane')).toBe(false);
  });
  it('builds condensed structural formulas', () => {
    const same = (a: string, b: string) => expect(canonKey(parseCondensed(a)!), a).toBe(canonKey(parseSmiles(b)));
    same('CH3CH2OH', 'CCO'); same('C2H5OH', 'CCO'); same('(CH3)3COH', 'CC(C)(C)O'); same('CH3CH(CH3)CH3', 'CC(C)C');
    same('CH3COOH', 'CC(=O)O'); same('CH3CO2H', 'CC(=O)O'); same('HCOOH', 'OC=O'); same('CH3COOCH3', 'COC(C)=O'); same('CH3COOC2H5', 'CCOC(C)=O');
    same('CH3COCH3', 'CC(C)=O'); same('CH3C(=O)CH3', 'CC(C)=O'); same('CH3CHO', 'CC=O'); same('CH3OCH3', 'COC'); same('(C2H5)2O', 'CCOCC');
    same('CH3CH=CH2', 'CC=C'); same('HC≡CH', 'C#C'); same('H2C=CH2', 'C=C'); same('CH3C≡CCH3', 'CC#CC'); same('(CH3)2C=CH2', 'CC(C)=C');
    same('CH3(CH2)4CH3', 'CCCCCC'); same('CH3CH2CH(CH3)2', 'CCC(C)C'); same('(CH3)2CHCH2CH(CH3)2', 'CC(C)CC(C)C');
    same('HOCH2CH2OH', 'OCCO'); same('NH2CH2COOH', 'NCC(O)=O'); same('HOOCCH2COOH', 'OC(=O)CC(O)=O'); same('CH3CH(OH)COOH', 'CC(O)C(O)=O');
    same('CH3CN', 'CC#N'); same('CH3NO2', 'C[N+]([O-])=O'); same('CH3CONH2', 'CC(N)=O'); same('CH3COCl', 'CC(Cl)=O'); same('(CH3CO)2O', 'CC(=O)OC(C)=O');
    same('C6H5OH', 'Oc1ccccc1'); same('C6H5CH3', 'Cc1ccccc1'); same('C6H5NO2', '[O-][N+](=O)c1ccccc1'); same('C6H5CH=CH2', 'C=Cc1ccccc1');
    same('CCl4', 'ClC(Cl)(Cl)Cl'); same('CH2Cl2', 'ClCCl'); same('CF3COOH', 'OC(=O)C(F)(F)F'); same('CH3SOCH3', 'CS(C)=O'); same('CH3OOH', 'COO');
  });
  it('builds charged and radical condensed formulas', () => {
    const same = (a: string, b: string) => expect(canonKey(parseCondensed(a)!), a).toBe(canonKey(parseSmiles(b)));
    same('CH3COO-', 'CC([O-])=O'); same('(CH3)3C+', 'C[C+](C)C'); same('CH2=CH-CH2+', '[CH2+]C=C'); same('C6H5CH2+', '[CH2+]c1ccccc1');
    same('CH3NH3+', 'C[NH3+]'); same('CH3O-', 'C[O-]'); same('CH3•', '[CH3]'); same('C6H5O-', '[O-]c1ccccc1');
  });
  it('returns null instead of guessing when valences cannot be satisfied', () => {
    for (const bad of ['CH3CH2', 'CH5', 'CH3CH3CH3', 'C2H7', 'CH3=CH3', 'CO', 'H2SO4', 'ethanol', '(CH3', 'CH3)2', '']) expect(parseCondensed(bad), bad).toBeNull();
  });
});
