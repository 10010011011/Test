import { describe, expect, it } from 'vitest';
import { lang, resolve, resolveForViewer, parseSmiles, canonKey, molFormula, iupacName } from '../src/core/labs';

const formula = (t: string) => { const r = resolve(t); if (!r.ok || !r.mol) throw new Error(`${t}: ${r.error}`); return molFormula(r.mol, false); };
const same = (a: string, b: string) => { const x = resolve(a), y = resolve(b); expect(x.ok, `${a}: ${x.error}`).toBe(true); expect(y.ok, `${b}: ${y.error}`).toBe(true); expect(canonKey(x.mol!), `${a} vs ${b}`).toBe(canonKey(y.mol!)); };

describe('offline name database', () => {
  it('every curated structure is a valid molecule', () => {
    const bad: string[] = [];
    for (const e of lang.compoundList) { try { parseSmiles(e.smiles); } catch (x) { bad.push(`${e.name}: ${(x as Error).message}`); } }
    expect(bad).toEqual([]);
    expect(lang.compoundList.length).toBeGreaterThan(500);
    expect(lang.compounds.size).toBeGreaterThan(850);
  });
  it('no name is declared with two different structures', () => {
    const real = lang.warnings.filter(w => canonKey(parseSmiles(w.a)) !== canonKey(parseSmiles(w.b)));
    expect(real).toEqual([]);
  });
  it('curated structures have the known molecular formulas', () => {
    const known: Record<string, string> = {
      aspirin: 'C9H8O4', caffeine: 'C8H10N4O2', glucose: 'C6H12O6', fructose: 'C6H12O6', sucrose: 'C12H22O11', nicotine: 'C10H14N2', ibuprofen: 'C13H18O2', paracetamol: 'C8H9NO2',
      adenine: 'C5H5N5', guanine: 'C5H5N5O', cytosine: 'C4H5N3O', thymine: 'C5H6N2O2', uracil: 'C4H4N2O2', tryptophan: 'C11H12N2O2', histidine: 'C6H9N3O2', arginine: 'C6H14N4O2', lysine: 'C6H14N2O2',
      phenylalanine: 'C9H11NO2', tyrosine: 'C9H11NO3', methionine: 'C5H11NO2S', proline: 'C5H9NO2', glutamine: 'C5H10N2O3', naphthalene: 'C10H8', anthracene: 'C14H10', phenanthrene: 'C14H10', pyrene: 'C16H10',
      azulene: 'C10H8', biphenyl: 'C12H10', fluorene: 'C13H10', indene: 'C9H8', 'citric acid': 'C6H8O7', 'tartaric acid': 'C4H6O6', tnt: 'C7H5N3O6', 'picric acid': 'C6H3N3O7', ddt: 'C14H9Cl5', lidocaine: 'C14H22N2O',
      serotonin: 'C10H12N2O', dopamine: 'C8H11NO2', adrenaline: 'C9H13NO3', camphor: 'C10H16O', menthol: 'C10H20O', limonene: 'C10H16', 'alpha-pinene': 'C10H16', adamantane: 'C10H16', cubane: 'C8H8', norbornane: 'C7H12',
      vanillin: 'C8H8O3', saccharin: 'C7H5NO3S', 'uric acid': 'C5H4N4O3', edta: 'C10H16N2O8', 'bisphenol a': 'C15H16O2', naproxen: 'C14H14O3', indole: 'C8H7N', quinoline: 'C9H7N', purine: 'C5H4N4', nitroglycerin: 'C3H5N3O9',
      'ascorbic acid': 'C6H8O6', 'oleic acid': 'C18H34O2', 'stearic acid': 'C18H36O2', 'palmitic acid': 'C16H32O2', coumarin: 'C9H6O2', benzimidazole: 'C7H6N2', dabco: 'C6H12N2', quinuclidine: 'C7H13N', dmap: 'C7H10N2',
      thf: 'C4H8O', dmso: 'C2H6OS', dmf: 'C3H7NO', toluene: 'C7H8', styrene: 'C8H8', mesitylene: 'C9H12', acetylcholine: 'C7H16NO2+', tempo: 'C9H18NO', eugenol: 'C10H12O2', thymol: 'C10H14O', geraniol: 'C10H18O',
      'phthalic anhydride': 'C8H4O3', 'maleic anhydride': 'C4H2O3', benzophenone: 'C13H10O', tropone: 'C7H6O', decalin: 'C10H18', isooctane: 'C8H18', cyclooctatetraene: 'C8H8', benzocaine: 'C9H11NO2', amphetamine: 'C9H13N',
    };
    const wrong: string[] = [];
    for (const [name, want] of Object.entries(known)) { const got = formula(name); if (got !== want) wrong.push(`${name}: ${got} (expected ${want})`); }
    expect(wrong).toEqual([]);
  });
  it('resolves spelling, spacing and case variants', () => {
    same('Acetic Acid', 'ethanoic acid'); same('tert butanol', 't-butyl alcohol'); same('sulphuric acid', 'H2SO4'); same('TERT-BUTANOL', '2-methylpropan-2-ol');
    same('p-Xylene', 'para-xylene'); same('isopropyl alcohol', 'propan-2-ol'); same('MEK', 'butan-2-one'); same('  acetone  ', 'CH3COCH3'); same('grain alcohol', 'C2H5OH');
  });
});

describe('resolution pipeline (declared in core.c3l)', () => {
  it('reports which strategy answered', () => {
    const stage = (t: string) => resolve(t).stage;
    expect(stage('acetone')).toBe('curated name'); expect(stage('NO3-')).toBe('curated formula'); expect(stage('allyl cation')).toBe('species name');
    expect(stage('CH3CH2OH')).toBe('condensed formula'); expect(stage('CCO')).toBe('SMILES'); expect(stage('smiles:CCO')).toBe('explicit SMILES');
    expect(stage('2-methylbutane')).toBe('systematic name'); expect(stage('KMnO4')).toBe('formula (Lewis / ionic)');
  });
  it('agrees across names, formulas, condensed formulas and SMILES', () => {
    same('ethanol', 'CH3CH2OH'); same('ethanol', 'CCO'); same('acetic acid', 'CH3COOH'); same('isobutane', 'CH3CH(CH3)CH3'); same('tert-butanol', '(CH3)3COH');
    same('propan-2-ol', 'CC(C)O'); same('but-3-en-2-one', 'methyl vinyl ketone'); same('ethyl ethanoate', 'CH3COOC2H5'); same('cyclohexanol', 'OC1CCCCC1');
    same('benzene', 'C6H6'); same('2-methylbutane', 'isopentane'); same('butanoic acid', 'butyric acid'); same('neopentane', 'C(CH3)4');
  });
  it('resolves common charged formulas written in different ways', () => {
    for (const [a, b] of [['NO3-', 'nitrate'], ['NO₃⁻', 'nitrate'], ['CO3 2-', 'carbonate'], ['CO3^2-', 'carbonate'], ['CO32-', 'carbonate'], ['SO₄²⁻', 'sulfate'], ['NH4+', 'ammonium'], ['H3O+', 'hydronium'], ['CH3COO-', 'acetate'], ['N3-', 'azide'], ['CN-', 'cyanide'], ['PO4 3-', 'phosphate'], ['C7H7+', 'tropylium'], ['C5H5-', 'cyclopentadienide']]) same(a, b);
    expect(resolve('SO4 2-').mol!.netCharge()).toBe(-2); expect(resolve('PO4 3-').mol!.netCharge()).toBe(-3);
  });
  it('builds cations, anions and radicals from group names', () => {
    same('allyl cation', '[CH2+]C=C'); same('tert-butyl cation', 'C[C+](C)C'); same('propan-2-yl cation', 'isopropyl cation'); same('prop-2-en-1-yl cation', 'allyl cation');
    same('benzyl radical', '[CH2]c1ccccc1'); same('methyl radical', '[CH3]'); same('ethyl anion', 'C[CH2-]'); same('phenyl anion', '[c-]1ccccc1'); same('trityl cation', '(C6H5)3C+');
    same('ethoxide', 'CC[O-]'); same('propanoate', 'CCC([O-])=O'); same('benzoate', '[O-]C(=O)c1ccccc1'); same('acetate ion', 'CH3COO-'); same('hexan-3-yl cation', 'CCC[CH+]CC');
  });
  it('explains failures instead of guessing', () => {
    expect(resolve('').error).toMatch(/Type a name/);
    expect(resolve('xyzzy').ok).toBe(false);
    expect(resolve('foo cation').error).toMatch(/not a group/);
    expect(resolve('smiles:C(C)(C)(C)(C)C').error).toMatch(/cannot form 5 bonds/);
    expect(resolve('smiles:C1CC').error).toMatch(/unclosed ring/);
    expect(resolve('x'.repeat(900)).error).toMatch(/too long/);
  });
  it('accepts close typos but refuses to turn arbitrary words into molecules', () => {
    same('ethnol', 'ethanol'); same('ehtanol', 'ethanol'); same('cyclohexnol', 'cyclohexanol'); same('propan-2-oll', 'propan-2-ol'); same('2-methylbutan', '2-methylbutane');
    for (const word of ['nonsense', 'pentagon', 'hexagon', 'decade', 'penta', 'hello', 'banana', 'octopus', 'chair']) { const r = resolve(word); expect(r.ok, `${word} must not resolve`).toBe(false); expect(r.error, word).toMatch(/not a recognised name|Could not recognise/); }
    expect(resolve('nonsense').error).toMatch(/closest systematic name is "nonene"/);
    expect((resolveForViewer('pentagon') as any).err).toBeTruthy();
  });
  it('gives complete-octet Lewis structures where the original builder did not (CO, CN-), and reads C6H12O6', () => {
    const co = resolve('CO').mol!, cn = resolve('CN-').mol!;
    expect(co.bonds[0].order).toBe(3); expect(co.atoms.every((_, i) => co.shell(i) === 8)).toBe(true); expect(co.netCharge()).toBe(0);
    expect(cn.bonds[0].order).toBe(3); expect(cn.atoms.every((_, i) => cn.shell(i) === 8)).toBe(true); expect(cn.netCharge()).toBe(-1);
    expect((resolveForViewer('CO') as any).bonds).toEqual([[0, 1, 3]]);
    expect(molFormula(resolve('C6H12O6').mol!, false)).toBe('C6H12O6');
  });
  it('feeds the original 3D modules with explicit-hydrogen graphs', () => {
    for (const [t, n] of [['H2O', 3], ['CH4', 5], ['aspirin', 21], ['SF6', 7], ['benzene', 12], ['acetic acid', 8], ['NH4+', 5], ['CH3CH(CH3)CH3', 14]] as [string, number][]) {
      const g = resolveForViewer(t) as any; expect(g.err, t).toBeUndefined(); expect(g.atoms.length, t).toBe(n); expect(g.bonds.every((b: number[]) => b.length === 3)).toBe(true);
    }
    for (const t of ['H2SO4', 'KMnO4', 'K2Cr2O7', 'Fe2O3', 'NH4NO3', 'CaCO3', 'XeF4', 'I3-', 'PCl5', 'ClF3', 'NaH', 'MnO4-', 'sulphuric acid', '2-methylbutane', 'ethyl ethanoate', 'cyclohexanol', 'neopentane', 'NH2CONH2', 'C6H5OH', 'HCN', 'BF3', 'C2H2', 'CO2', 'SO2']) expect((resolveForViewer(t) as any).err, t).toBeUndefined();
    expect((resolveForViewer('not a molecule!!') as any).err).toBeTruthy();
  });
});

describe('IUPAC names for structures', () => {
  it('names chains, rings, unsaturation and functional groups', () => {
    const cases: [string, string][] = [['CCCC', 'butane'], ['CC(C)C', '2-methylpropane'], ['CC(C)(C)C', '2,2-dimethylpropane'], ['CCC(CC)C(C)C', '3-ethyl-2-methylpentane'], ['CC(C)C(C(C)C)C(C)C', '2,4-dimethyl-3-(propan-2-yl)pentane'],
      ['C=C', 'ethene'], ['CC=C', 'propene'], ['CCC=C', 'but-1-ene'], ['C=CC=C', 'buta-1,3-diene'], ['C=CC#C', 'but-1-en-3-yne'], ['C=C(CC)CC', '2-ethylbut-1-ene'], ['ClC=CCl', '1,2-dichloroethene'],
      ['CCO', 'ethanol'], ['CC(C)O', 'propan-2-ol'], ['CC(C)(C)O', '2-methylpropan-2-ol'], ['OCCO', 'ethane-1,2-diol'], ['OC=C', 'ethenol'], ['OCC=C', 'prop-2-en-1-ol'], ['COC', 'methoxymethane'], ['CC(C)OC', '2-methoxypropane'],
      ['CC=O', 'ethanal'], ['CC(C)=O', 'propan-2-one'], ['CC(=O)C=C', 'but-3-en-2-one'], ['CC=CC=O', 'but-2-enal'], ['CC(O)=O', 'ethanoic acid'], ['OC(=O)CCC(O)=O', 'butanedioic acid'], ['CC(O)C(O)=O', '2-hydroxypropanoic acid'], ['CC(=O)C(O)=O', '2-oxopropanoic acid'],
      ['COC(C)=O', 'methyl ethanoate'], ['CC(C)OC(C)=O', 'propan-2-yl ethanoate'], ['CC#N', 'ethanenitrile'], ['CC(N)=O', 'ethanamide'], ['CCCN', 'propan-1-amine'], ['CNCC', 'N-methylethanamine'], ['CN(C)C', 'N,N-dimethylmethanamine'], ['OCCN', '2-aminoethan-1-ol'],
      ['CCCl', 'chloroethane'], ['CC(Cl)Cl', '1,1-dichloroethane'], ['CC(C)(C)Cl', '2-chloro-2-methylpropane'], ['FC(F)(F)CO', '2,2,2-trifluoroethan-1-ol'], ['C[N+]([O-])=O', 'nitromethane'], ['CS', 'methanethiol'],
      ['C1CC1', 'cyclopropane'], ['CC1CC1', 'methylcyclopropane'], ['CC1CCC1C', '1,2-dimethylcyclobutane'], ['OC1CCCCC1', 'cyclohexanol'], ['O=C1CCCCC1', 'cyclohexanone'], ['C1=CCCCC1', 'cyclohexene'], ['C1=CC=CCC1', 'cyclohexa-1,3-diene'],
      ['OCC1CC1', 'cyclopropylmethanol'], ['OC(=O)C1CC1', 'cyclopropanecarboxylic acid'], ['C=C1CC1', 'methylidenecyclopropane'], ['CC1C=C1', '3-methylcycloprop-1-ene'],
      ['c1ccccc1', 'benzene'], ['Cc1ccccc1', 'methylbenzene'], ['Cc1ccccc1C', '1,2-dimethylbenzene'], ['Oc1ccccc1', 'phenol'], ['OC(=O)c1ccccc1', 'benzoic acid'], ['Nc1ccccc1', 'aniline']];
    const wrong = cases.filter(([s, want]) => iupacName(parseSmiles(s)) !== want).map(([s, want]) => `${s}: ${iupacName(parseSmiles(s))} (expected ${want})`);
    expect(wrong).toEqual([]);
  });
  it('returns null rather than a wrong name outside its scope', () => {
    for (const s of ['OO', 'C1CC2CC12', 'C1CO1', '[CH3+]', 'C[CH2]', 'O', '[Na+].[Cl-]', 'CC(=O)OC(C)=O']) expect(iupacName(parseSmiles(s)), s).toBeNull();
  });
  it('generated names are read back to the same structure by the name parser', () => {
    for (const s of ['CCC(C)C', 'CC(C)O', 'CCC(C)=O', 'CC(O)=O', 'CCC=C', 'OC1CCCCC1', 'CC(C)(C)Cl', 'COC(C)=O', 'CC(=O)C=C']) {
      const name = iupacName(parseSmiles(s))!, back = resolve(name);
      expect(back.ok, `${name}: ${back.error}`).toBe(true); expect(canonKey(back.mol!), name).toBe(canonKey(parseSmiles(s)));
    }
  });
});
