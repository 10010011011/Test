import { describe, expect, it } from 'vitest';
import { resolve, isomerLab, groupIsomers, isomerType, stereoFor, stereoCounts, depict, conformer, resonanceLab, effectsLab, canonKey, parseSmiles, molFormula, type Mol, ChemError } from '../src/core/labs';

const resolveMol = (t: string): Mol => { const r = resolve(t); if (!r.ok || !r.mol) throw new Error(`${t}: ${r.error}`); return r.mol; };

describe('Isomerism lab', () => {
  it('finds every constitutional isomer of a formula', () => {
    const counts: Record<string, number> = { C4H10: 2, C5H12: 3, C6H14: 5, C7H16: 9, C8H18: 18, C2H6O: 2, C3H8O: 3, C4H10O: 7, C3H6O: 9, C3H6: 2, C4H8: 5, C5H10: 10, C3H4: 3, C4H6: 9, C3H9N: 4, C4H9Cl: 4, C2H4Cl2: 2, C3H7Cl: 2, CH4: 1, C2H6: 1 };
    for (const [formula, n] of Object.entries(counts)) expect(isomerLab(formula).total, formula).toBe(n);
  });
  it('accepts subscripts, condensed formulas with parentheses, and names', () => {
    expect(isomerLab('C₄H₁₀O').total).toBe(7);
    const a = isomerLab('(CH3)3COH'); expect(a.total).toBe(7); expect(a.inputKind).toBe('structure'); expect(a.isomers[a.selected].name).toBe('2-methylpropan-2-ol');
    const b = isomerLab('CH3CH(CH3)CH3'); expect(b.formula).toBe('C₄H₁₀'); expect(b.isomers[b.selected].name).toBe('2-methylpropane'); expect(b.isomers[b.selected].common).toBe('isobutane');
    const c = isomerLab('butan-2-ol'); expect(c.isomers[c.selected].name).toBe('butan-2-ol');
    const d = isomerLab('smiles:CCOCC'); expect(d.isomers[d.selected].name).toBe('ethoxyethane'); expect(d.isomers[d.selected].common).toBe('diethyl ether');
    expect(isomerLab('C6H6').isomers[isomerLab('C6H6').selected].common).toBe('benzene');
  });
  it('gives IUPAC names and retained names', () => {
    const s = isomerLab('C4H10O');
    expect(s.isomers.map(r => r.name).sort()).toEqual(['1-methoxypropane', '2-methoxypropane', '2-methylpropan-1-ol', '2-methylpropan-2-ol', 'butan-1-ol', 'butan-2-ol', 'ethoxyethane']);
    expect(s.isomers.find(r => r.name === '2-methylpropan-2-ol')!.common).toBe('tert-butanol');
    const k = isomerLab('C3H6O'); expect(k.isomers.map(r => r.display)).toEqual(expect.arrayContaining(['propanal', 'propan-2-one', 'prop-2-en-1-ol', 'methoxyethene', 'cyclopropanol', 'oxetane', 'propylene oxide']));
    expect(k.isomers.filter(r => r.tags.some(t => /enol/.test(t))).length).toBe(2);
    expect(new Set(s.isomers.map(r => r.key)).size).toBe(7);
    for (const r of s.isomers) expect(molFormula(r.mol, false)).toBe('C4H10O');
  });
  it('classifies isomer type relative to the selected molecule', () => {
    const s = isomerLab('butan-1-ol'), sel = s.isomers[s.selected], type = (name: string) => isomerType(s.isomers.find(r => r.name === name)!, sel);
    expect(type('butan-1-ol')).toBe('same'); expect(type('butan-2-ol')).toBe('position'); expect(type('2-methylpropan-1-ol')).toBe('skeleton'); expect(type('ethoxyethane')).toBe('functional');
    const e = isomerLab('diethyl ether'), esel = e.isomers[e.selected];
    expect(isomerType(e.isomers.find(r => r.name === '1-methoxypropane')!, esel)).toBe('metamer');
    const p = isomerLab('but-1-ene'), psel = p.isomers[p.selected];
    expect(isomerType(p.isomers.find(r => r.name === 'cyclobutane')!, psel)).toBe('ring'); expect(isomerType(p.isomers.find(r => r.name === 'but-2-ene')!, psel)).toBe('position'); expect(isomerType(p.isomers.find(r => r.name === '2-methylprop-1-ene')!, psel)).toBe('skeleton');
    const groups = groupIsomers(s, s.selected, 'type');
    expect(groups.map(g => [g.id, g.items.length])).toEqual([['same', 1], ['functional', 3], ['skeleton', 2], ['position', 1]]);
    expect(groupIsomers(s, s.selected, 'group').map(g => g.label).sort()).toEqual(['alcohol', 'ether']);
    expect(groupIsomers(p, p.selected, 'rings').map(g => g.label)).toEqual(['Acyclic', '1 ring']);
    expect(groupIsomers(s, s.selected, 'skeleton').length).toBeGreaterThan(2);
  });
  it('enumerates stereoisomers with descriptors, merging meso forms', () => {
    const st = (t: string) => { const s = isomerLab(t); return stereoFor(s.isomers[s.selected]); };
    expect(st('butan-2-ol').names.sort()).toEqual(['(2R)-butan-2-ol', '(2S)-butan-2-ol']);
    expect(st('but-2-ene').names.sort()).toEqual(['(2E)-but-2-ene', '(2Z)-but-2-ene']);
    const d = st('2,3-dichlorobutane'); expect(d.isomers.length).toBe(3); expect(d.isomers.filter(i => i.meso).length).toBe(1); expect(d.isomers.filter(i => i.chiral).length).toBe(2);
    expect(d.names.find(n => /meso/.test(n))).toMatch(/^\(2R,3S\)-|^\(2S,3R\)-/);
    expect(st('tartaric acid').isomers.length).toBe(3); expect(st('2-bromo-3-chlorobutane').isomers.length).toBe(4); expect(st('hexa-2,4-diene').isomers.length).toBe(3);
    const ring = st('1,2-dimethylcyclopropane'); expect(ring.isomers.map(i => i.relation).sort()).toEqual(['cis', 'trans', 'trans']);
    const c14 = st('1,4-dimethylcyclohexane'); expect(c14.names.sort()).toEqual(['cis-1,4-dimethylcyclohexane (achiral)', 'trans-1,4-dimethylcyclohexane (achiral)']);
    for (const t of ['butane', '3-methylpentane', 'propan-2-ol', '2-methylpropene', 'cyclohexane']) expect(st(t).isomers.length, t).toBe(1);
    expect(st('lactic acid').isomers.every(i => i.chiral)).toBe(true);
  });
  it('counts isomers including stereoisomers', () => {
    const totals: Record<string, number> = { C4H8: 6, C5H10: 13, C4H10O: 8, C4H9Cl: 5, C4H10: 2, C3H6O: 11, C2H2Cl2: 3 };
    for (const [formula, n] of Object.entries(totals)) expect(stereoCounts(isomerLab(formula))!.total, formula).toBe(n);
  });
  it('assigns R/S consistently with the geometry it draws', () => {
    // independent check on the 3D coordinates: looking with H away from the viewer, OH → C2H5 → CH3 runs clockwise for R
    const s = isomerLab('butan-2-ol'), rec = s.isomers[s.selected], st = stereoFor(rec);
    for (let k = 0; k < 2; k++) {
      const conf = conformer(rec.mol, st.units, st.isomers[k].signs)!; expect(conf).not.toBeNull();
      const c = st.units[0].atom, at = (i: number) => [conf.atoms[i].x, conf.atoms[i].y, conf.atoms[i].z];
      const nb = rec.mol.adj[c].map(e => e.to), O = nb.find(i => rec.mol.atoms[i].el === 'O')!, Et = nb.find(i => rec.mol.atoms[i].el === 'C' && rec.mol.degree(i) === 2)!, Me = nb.find(i => rec.mol.atoms[i].el === 'C' && rec.mol.degree(i) === 1)!;
      const H = conf.bonds.filter(b => (b[0] === c || b[1] === c)).map(b => (b[0] === c ? b[1] : b[0])).find(i => conf.atoms[i].el === 'H')!;
      const sub = (p: number[], q: number[]) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]], cross = (p: number[], q: number[]) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], dot = (p: number[], q: number[]) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
      const view = sub(at(c), at(H));                                         // from H through C toward the viewer
      const turn = dot(cross(sub(at(O), at(c)), sub(at(Et), at(c))), view) + dot(cross(sub(at(Et), at(c)), sub(at(Me), at(c))), view) + dot(cross(sub(at(Me), at(c)), sub(at(O), at(c))), view);
      expect(turn < 0 ? 'R' : 'S').toBe(st.isomers[k].descriptors[0].replace(/\d/g, ''));   // clockwise seen from the viewer = negative about the view axis
    }
  });
  it('draws wedges / double-bond geometry and builds 3D conformers', () => {
    const s = isomerLab('2,3-dichlorobutane'), rec = s.isomers[s.selected], st = stereoFor(rec);
    for (const iso of st.isomers) {
      const d = depict(rec.mol, st.units, iso.signs); expect(d.bonds.filter(b => b.style !== 'plain').length).toBe(2);
      const conf = conformer(rec.mol, st.units, iso.signs)!; expect(conf.atoms.length).toBe(14); expect(conf.atoms.every(a => [a.x, a.y, a.z].every(Number.isFinite))).toBe(true);
    }
    const e = isomerLab('but-2-ene'), er = e.isomers[e.selected], es = stereoFor(er);
    const side = (signs: number[]) => { const d = depict(er.mol, es.units, signs), u = es.units[0], A = d.atoms[u.atom], B = d.atoms[u.atom2], f = (p: { x: number; y: number }, o: { x: number; y: number }) => Math.sign((B.x - A.x) * (p.y - o.y) - (B.y - A.y) * (p.x - o.x)); return f(d.atoms[u.nbrs[0]], A) * f(d.atoms[u.nbrs[1]], B); };
    expect(side([1])).toBe(1); expect(side([-1])).toBe(-1);
    const dist = (signs: number[]) => { const c = conformer(er.mol, es.units, signs)!, u = es.units[0], a = c.atoms[u.nbrs[0]], b = c.atoms[u.nbrs[1]]; return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); };
    expect(dist([1])).toBeLessThan(dist([-1]));                                // cis methyls are closer than trans
    const d2 = depict(parseSmiles('CC(C)CC1CCCCC1')); expect(new Set(d2.atoms.map(a => `${a.x.toFixed(2)},${a.y.toFixed(2)}`)).size).toBe(d2.atoms.length);
  });
  it('reports limits and rejects unsupported input explicitly', () => {
    const big = isomerLab('C6H6'); expect(big.hiddenStrained).toBeGreaterThan(0); expect(isomerLab('C6H6', { includeStrained: true }).total).toBe(big.total + big.hiddenStrained);
    expect(() => isomerLab('C12H26')).toThrow(/limited to 10/);
    expect(() => isomerLab('C2H7')).toThrow(/hydrogen count does not fit/);
    expect(() => isomerLab('CH3COO-')).toThrow(/neutral/);
    expect(() => isomerLab('NaCl')).toThrow(/separate species|supports C, H, N, O, S/);
    expect(() => isomerLab('methyl radical')).toThrow(/closed-shell|radical/);
    expect(() => isomerLab('')).toThrow(ChemError); expect(() => isomerLab('qwertyuiop')).toThrow(ChemError);
  });
});

describe('2D structure layout', () => {
  it('keeps bonds near unit length and never puts two atoms on the same spot', () => {
    const cases = ['benzene', 'naphthalene', 'anthracene', 'phenanthrene', 'pyrene', 'indole', 'caffeine', 'aspirin', 'ibuprofen', 'norbornane', 'adamantane', 'cubane', 'spiropentane', 'decalin', 'camphor', 'glucose', 'citric acid', 'isooctane', 'limonene', 'nicotine', 'biphenyl', 'tnt', 'azulene', 'fluorene', 'sucrose', 'tryptophan', 'stearic acid', 'edta', 'lidocaine', 'ddt', 'smiles:CC(C)CCCC(C)C1CCC2C1(CCC3C2CC=C4C3(CCC(C4)O)C)C'];
    const bad: string[] = [];
    for (const name of cases) {
      const mol = resolveMol(name), d = depict(mol);
      const lengths = d.bonds.map(b => Math.hypot(d.atoms[b.a].x - d.atoms[b.b].x, d.atoms[b.a].y - d.atoms[b.b].y));
      let closest = 9; for (let i = 0; i < d.atoms.length; i++) for (let j = i + 1; j < d.atoms.length; j++) closest = Math.min(closest, Math.hypot(d.atoms[i].x - d.atoms[j].x, d.atoms[i].y - d.atoms[j].y));
      if (Math.min(...lengths) < 0.75 || Math.max(...lengths) > 1.3 || closest < 0.45 || d.atoms.some(a => !Number.isFinite(a.x) || !Number.isFinite(a.y))) bad.push(`${name}: bonds ${Math.min(...lengths).toFixed(2)}–${Math.max(...lengths).toFixed(2)}, closest atoms ${closest.toFixed(2)}`);
    }
    expect(bad).toEqual([]);
  });
  it('draws sp centres linearly and chains as a zig-zag', () => {
    const angle = (name: string, i: number, c: number, j: number) => { const d = depict(resolveMol(name)), v = (p: number) => [d.atoms[p].x - d.atoms[c].x, d.atoms[p].y - d.atoms[c].y], a = v(i), b = v(j); return (Math.acos((a[0] * b[0] + a[1] * b[1]) / (Math.hypot(a[0], a[1]) * Math.hypot(b[0], b[1]))) * 180) / Math.PI; };
    expect(angle('smiles:CC#CC', 0, 1, 2)).toBeCloseTo(180, 0); expect(angle('smiles:C=C=C', 0, 1, 2)).toBeCloseTo(180, 0);
    expect(angle('smiles:CCCCCC', 1, 2, 3)).toBeCloseTo(120, 0);
    const d = depict(resolveMol('smiles:CCCCCCCC')); expect(Math.abs(d.atoms[7].x - d.atoms[0].x)).toBeGreaterThan(5.5);          // extended, not curled
  });
});

describe('Resonance lab', () => {
  const majors = (t: string) => resonanceLab(t).contributors.filter(c => c.weight === 'major').length;
  it('generates the textbook contributors', () => {
    expect(resonanceLab('benzene').contributors.length).toBe(2); expect(majors('naphthalene')).toBe(3); expect(majors('anthracene')).toBe(4); expect(majors('phenanthrene')).toBe(5);
    expect(majors('acetate')).toBe(2); expect(majors('NO3-')).toBe(3); expect(majors('CO3 2-')).toBe(3); expect(majors('allyl cation')).toBe(2); expect(majors('allyl radical')).toBe(2); expect(majors('ozone')).toBe(2);
    expect(resonanceLab('benzyl cation').contributors.length).toBe(5); expect(resonanceLab('tropylium').contributors.length).toBe(7); expect(majors('cyclopentadienide')).toBe(5);
    expect(resonanceLab('azide').contributors.length).toBe(3); expect(majors('azide')).toBe(1);          // N≡N⁺–N²⁻ concentrates charge: not major
    // in-plane sp2 orbitals do not conjugate with the ring: only the two Kekulé structures carry these centres
    for (const t of ['phenyl anion', 'phenyl cation', 'phenyl radical']) expect(resonanceLab(t).contributors.filter(c => c.weight !== 'minor').length, t).toBe(2);
    expect(resonanceLab('pyridine').contributors.every(c => c.mol.atoms.every(a => !(a.el === 'N' && a.charge > 0)))).toBe(true); expect(resonanceLab('ethane').contributors.length).toBe(1); expect(resonanceLab('butane').message).toMatch(/No other valid contributor/);
  });
  it('accepts names, charged formulas, structural names and connected SMILES', () => {
    for (const t of ['nitrate', 'NO₃⁻', 'SO4 2-', 'CH3COO-', 'prop-2-en-1-yl cation', 'CC(=O)[CH-]C(C)=O', 'c1ccc2ccccc2c1', '[O-]c1ccccc1', 'smiles:C=CC=O', 'benzyl radical', 'acetone enolate', 'DMSO']) expect(resonanceLab(t).contributors.length, t).toBeGreaterThan(1);
    expect(() => resonanceLab('NaCl')).toThrow(/one connected species/); expect(() => resonanceLab('[Na+].[Cl-]')).toThrow(/one connected species/);
    expect(() => resonanceLab('KMnO4')).toThrow(); expect(() => resonanceLab('florp')).toThrow(ChemError);
  });
  it('never changes atoms, hydrogens, sigma connectivity or net charge', () => {
    const sigma = (m: Mol) => m.bonds.map(b => `${b.a}-${b.b}`).join(','), atoms = (m: Mol) => m.atoms.map(a => `${a.el}${a.h}`).join(',');
    for (const t of ['benzene', 'acetate', 'NO3-', 'benzyl cation', 'phenoxide', 'acetamide', 'allyl radical', 'pyrrole', 'SO4 2-', 'diazomethane', 'phenoxyl radical', 'aniline', 'nitrobenzene', 'naphthalene', 'acetylacetonate', 'carbon dioxide', 'tempo']) {
      const r = resonanceLab(t), first = r.contributors.find(c => c.isInput)!.mol;
      const keys = new Set<string>();
      for (const c of r.contributors) {
        expect(atoms(c.mol), t).toBe(atoms(first)); expect(sigma(c.mol), t).toBe(sigma(first)); expect(c.mol.netCharge(), t).toBe(r.netCharge);
        expect(c.mol.bonds.every(b => b.order >= 1 && b.order <= 3), t).toBe(true);
        expect(c.mol.atoms.every((_, i) => c.mol.nonbonding(i) >= 0 && c.mol.shell(i) <= 12), t).toBe(true);
        const unpaired = c.mol.atoms.reduce((s, _, i) => s + c.mol.radicals(i), 0), unpaired0 = first.atoms.reduce((s, _, i) => s + first.radicals(i), 0);
        expect(unpaired % 2, t).toBe(unpaired0 % 2);
        keys.add(c.mol.bonds.map(b => b.order).join('') + c.mol.atoms.map(a => a.charge).join(','));
      }
      expect(keys.size, `${t}: contributors must be distinct`).toBe(r.contributors.length);
    }
  });
  it('ranks contributors qualitatively', () => {
    const top = (t: string) => resonanceLab(t).contributors[0], key = (s: string) => canonKey(parseSmiles(s));
    expect(canonKey(top('acetone').mol)).toBe(key('CC(C)=O')); expect(resonanceLab('acetone').contributors[1].weight).toBe('minor');                    // complete shells, no charges
    expect(resonanceLab('acetamide').contributors.map(c => c.weight)).toEqual(['major', 'significant', 'minor']);                                   // charge magnitude
    expect(canonKey(top('acetone enolate').mol)).toBe(key('CC([O-])=C')); expect(canonKey(top('[CH2-]C(C)=O').mol)).toBe(key('CC([O-])=C'));         // electronegativity: O⁻ beats C⁻
    expect(canonKey(top('C[C+]=O').mol)).toBe(key('CC#[O+]'));                                                                                       // shell completion beats charge placement
    expect(canonKey(top('[CH2+]OC').mol)).toBe(key('C=[O+]C'));
    const bz = resonanceLab('benzyl cation'); expect(bz.contributors.filter(c => c.weight === 'major').every(c => c.criteria.find(k => /ring conjugation/.test(k.label))!.value === 1)).toBe(true);   // ring conjugation
    const sub = resonanceLab('C=CC(C)(C)[CH2+]'); expect(sub.contributors.length).toBe(1);
    const me = resonanceLab('CC=C[CH2+]'); expect(canonKey(me.contributors[0].mol)).toBe(key('C[CH+]C=C'));                                           // substitution: 2° allylic cation over 1°
    expect(top('phenoxide').reasons.join()).toMatch(/best/); expect(resonanceLab('phenoxide').contributors.some(c => c.reasons.some(r => /worse/.test(r)))).toBe(true);
  });
  it('reports the limit when the search is bounded, never silently truncating', () => {
    const big = resonanceLab('pyrene'); expect(big.contributors.length).toBeGreaterThan(1);
    const huge = resonanceLab('[O]c1ccc2cc3ccccc3cc2c1');                       // anthracenyloxyl radical: very many forms
    expect(huge.limit).toMatch(/not complete|was stopped/); expect(huge.contributors.length).toBeLessThanOrEqual(40);
    expect(resonanceLab('benzene').limit).toBeNull();
  });
});

describe('Electron effects lab', () => {
  const order = (items: string[], ctx?: string) => effectsLab(items, ctx).ranking.map(r => r.label);
  const code = (items: string[], ctx?: string) => { try { effectsLab(items, ctx); return 'ok'; } catch (e) { return (e as ChemError).code; } };
  it('orders carbocations and separates the effects behind the order', () => {
    expect(order(['methyl cation', 'ethyl cation', 'isopropyl cation', 'tert-butyl cation'])).toEqual(['tert-butyl cation', 'isopropyl cation', 'ethyl cation', 'methyl cation']);
    expect(order(['allyl cation', 'benzyl cation', 'ethyl cation', 'vinyl cation'])).toEqual(['benzyl cation', 'allyl cation', 'ethyl cation', 'vinyl cation']);
    expect(order(['trityl cation', 'benzhydryl cation', 'benzyl cation'])).toEqual(['trityl cation', 'benzhydryl cation', 'benzyl cation']);
    expect(order(['tropylium', 'cyclopentadienyl cation', 'allyl cation'])[0]).toBe('tropylium');
    expect(order(['ethyl cation', '2,2,2-trifluoroethyl cation', 'methoxymethyl cation'])).toEqual(['methoxymethyl cation', 'ethyl cation', '2,2,2-trifluoroethyl cation']);
    expect(order(['1-norbornyl cation', 'tert-butyl cation'])).toEqual(['tert-butyl cation', '1-norbornyl cation']);
    const r = effectsLab(['tert-butyl cation', 'benzyl cation', 'vinyl cation', '2,2,2-trifluoroethyl cation', '1-norbornyl cation']);
    const kinds = (label: string) => r.ranking.find(x => x.label === label)!.effects.map(e => e.effect);
    expect(kinds('tert-butyl cation')).toEqual(expect.arrayContaining(['hyperconjugation', 'branching', 'hybridization']));
    expect(kinds('benzyl cation')).toContain('resonance'); expect(kinds('2,2,2-trifluoroethyl cation')).toContain('inductive'); expect(kinds('1-norbornyl cation')).toContain('steric');
    expect(r.ranking.find(x => x.label === 'vinyl cation')!.effects.find(e => e.effect === 'hybridization')!.direction).toBe('lowers');
    expect(r.ranking.find(x => x.label === 'tert-butyl cation')!.reference).toMatch(/231/);
    expect(effectsLab(['C=[O+]C', 'ethyl cation']).context.id).toBe('carbocations');                   // oxocarbenium form is recognised through resonance
  });
  it('orders acids by approximate aqueous pKa', () => {
    expect(order(['acetic acid', 'chloroacetic acid', 'dichloroacetic acid', 'trichloroacetic acid'])).toEqual(['trichloroacetic acid', 'dichloroacetic acid', 'chloroacetic acid', 'acetic acid']);
    expect(order(['ethanol', 'phenol', 'acetic acid', 'water', 'tert-butanol'])).toEqual(['acetic acid', 'phenol', 'water', 'ethanol', 'tert-butanol']);
    expect(order(['ethane', 'ethylene', 'acetylene'])).toEqual(['acetylene', 'ethylene', 'ethane']);
    expect(order(['phenol', 'p-nitrophenol', 'p-cresol'])).toEqual(['p-nitrophenol', 'phenol', 'p-cresol']);
    const r = effectsLab(['acetic acid', 'trifluoroacetic acid', 'ethanol', 'tert-butanol', 'acetylene', 'ethane']);
    const fx = (label: string, kind: string) => r.ranking.find(x => x.label === label)!.effects.filter(e => e.effect === kind);
    expect(r.context.id).toBe('acids'); expect(r.ranking[0].valueText).toBe('pKa ≈ 0.23');
    expect(fx('acetic acid', 'resonance')[0].text).toMatch(/delocalised/); expect(fx('ethanol', 'resonance')[0].text).toMatch(/none/);
    expect(fx('trifluoroacetic acid', 'inductive')[0].text).toMatch(/F \(3 bonds away\)/);
    expect(fx('acetylene', 'hybridization')[0].text).toMatch(/sp carbon \(50% s/); expect(fx('ethane', 'hybridization')[0].text).toMatch(/sp3/);
    expect(fx('tert-butanol', 'branching').length).toBe(1); expect(fx('tert-butanol', 'steric').length).toBe(1);
  });
  it('orders bases by pKaH', () => {
    expect(order(['ammonia', 'methylamine', 'aniline', 'pyridine', 'pyrrole'])).toEqual(['methylamine', 'ammonia', 'pyridine', 'aniline', 'pyrrole']);
    expect(order(['piperidine', 'pyridine', 'acetonitrile'])).toEqual(['piperidine', 'pyridine', 'acetonitrile']);
    expect(order(['acetate', 'phenoxide', 'hydroxide', 'ethoxide', 'tert-butoxide'])).toEqual(['tert-butoxide', 'ethoxide', 'hydroxide', 'phenoxide', 'acetate']);   // anionic bases: pKa of the conjugate acid
    const r = effectsLab(['aniline', 'cyclohexylamine', 'pyridine', 'triethylamine', 'guanidine']);
    expect(r.context.id).toBe('bases'); expect(r.ranking[0].label).toBe('guanidine');
    const fx = (label: string, kind: string) => r.ranking.find(x => x.label === label)!.effects.filter(e => e.effect === kind);
    expect(fx('aniline', 'resonance')[0].text).toMatch(/lone pair is delocalised/); expect(fx('guanidine', 'resonance').some(e => /positive charge/.test(e.text))).toBe(true);
    expect(fx('pyridine', 'hybridization')[0].text).toMatch(/sp2 nitrogen/); expect(fx('triethylamine', 'steric').length).toBe(1); expect(fx('triethylamine', 'inductive')[0].text).toMatch(/3 alkyl groups/);
  });
  it('orders substituted benzenes by para σ+', () => {
    expect(order(['nitrobenzene', 'toluene', 'anisole', 'benzene', 'chlorobenzene'])).toEqual(['anisole', 'toluene', 'benzene', 'chlorobenzene', 'nitrobenzene']);
    const r = effectsLab(['toluene', 'tert-butylbenzene', 'benzonitrile', 'aniline'], 'arenes');
    expect(r.ranking.map(x => x.valueText)).toEqual(['σp⁺ = -1.30', 'σp⁺ = -0.31', 'σp⁺ = -0.26', 'σp⁺ = +0.66']);
    const kinds = (label: string) => r.ranking.find(x => x.label === label)!.effects.map(e => e.effect);
    expect(kinds('toluene')).toContain('hyperconjugation'); expect(kinds('tert-butylbenzene')).toContain('steric'); expect(kinds('benzonitrile')).toContain('hybridization');
    expect(effectsLab(['benzene', 'toluene']).context.id).toBe('arenes'); expect(effectsLab(['benzene', 'toluene']).alternatives).toContain('acids');
    expect(effectsLab(['phenol', 'aniline']).context.id).toBe('arenes');
  });
  it('rejects unrelated, unsupported and malformed comparisons with a reason', () => {
    expect(code(['ethanol', 'tert-butyl cation'])).toBe('unrelated'); expect(() => effectsLab(['ethanol', 'tert-butyl cation'])).toThrow(/do not share a comparison context/);
    expect(code(['glucose', 'ethanol'])).toBe('unsupported'); expect(() => effectsLab(['glucose', 'ethanol'])).toThrow(/No supported comparison covers glucose/);
    expect(code(['benzene', 'p-xylene'])).toBe('unsupported'); expect(code(['toluene', 'ethanol'], 'carbocations')).toBe('unsupported');
    expect(code(['acetic acid'])).toBe('count'); expect(code([])).toBe('count'); expect(code(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'])).toBe('count');
    expect(code(['ethanol', 'CH3CH2OH'])).toBe('duplicate'); expect(code(['ethanol', 'blorp'])).toBe('unresolved'); expect(code(['NaCl', 'ethanol'])).toBe('unsupported');
    expect(code(['ethanol', 'water'], 'nonsense')).toBe('context'); expect(code(['ethanol', 'water', 'phenol', 'acetic acid', 'methanol', 'acetone', 'ammonia', 'acetylene'])).toBe('ok');
  });
});
