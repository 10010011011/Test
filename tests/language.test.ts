import { describe, expect, it } from 'vitest';
import { C3L, C3LError, StageMiss, lex } from '../src/lang/c3l';
import { lang } from '../src/core/labs';

describe('C3L language', () => {
  it('tokenises strings, numbers, comments and arrows', () => {
    const t = lex('let x = 4.76 // comment\npush pi(a,b) -> bond(b,c); lp(d) ~> radical(c) "a//b"');
    expect(t.map(k => k.v)).toEqual(['let', 'x', '=', 4.76, 'push', 'pi', '(', 'a', ',', 'b', ')', '->', 'bond', '(', 'b', ',', 'c', ')', ';', 'lp', '(', 'd', ')', '~>', 'radical', '(', 'c', ')', 'a//b', '']);
  });
  it('evaluates expressions, functions, records, comprehensions and aggregates', () => {
    const l = new C3L();
    l.define('len', (x: any) => x.length);
    l.load(`let xs = [3, 1, 4, 1, 5]
            fn sq(x) = x * x
            fn fact(n) = if n <= 1 then 1 else n * fact(n - 1)
            let rec = { name: "acetic acid", pKa: 4.76 }`);
    expect(l.eval('1 + 2 * 3 - 4 / 2')).toBe(5);
    expect(l.eval('sq(7) % 5')).toBe(4);
    expect(l.eval('fact(6)')).toBe(720);
    expect(l.eval('[x in xs where x > 1 : sq(x)]')).toEqual([9, 16, 25]);
    expect(l.eval('sum(x in xs : x)')).toBe(14);
    expect(l.eval('count(x in xs where x == 1)')).toBe(2);
    expect(l.eval('any(x in xs where x > 4)')).toBe(true);
    expect(l.eval('all(x in xs : x > 0)')).toBe(true);
    expect(l.eval('max(x in xs : x) - min(x in xs : x)')).toBe(4);
    expect(l.eval('first(x in xs where x > 3)')).toBe(4);
    expect(l.eval('rec.pKa < 5 and not (rec.name == "x")')).toBe(true);
    expect(l.eval('xs[0 - 1] + len(xs)')).toBe(10);
    expect(l.eval('"C" in ["C", "N"] and "et" in "acetate"')).toBe(true);
    expect((l.eval('fn(a, b) => a - b') as any)(9, 4)).toBe(5);
    expect(l.eval('x * 2', { x: 21 })).toBe(42);
  });
  it('does not let an operator on a new line continue the previous expression', () => {
    const l = new C3L();
    l.load('table t(a, b) {\n "x", 1\n "y", -2\n }');
    expect(l.tables.get('t')).toEqual([{ a: 'x', b: 1 }, { a: 'y', b: -2 }]);
  });
  it('stores data declarations, including new kinds with no parser change', () => {
    const l = new C3L();
    l.load(`module demo
            compound "acetone" | "propanone" = "CC(C)=O" { class: "ketone" }
            compounds acids { "formic acid" = "OC=O"
                              "acetic acid" | "ethanoic acid" = "CC(O)=O" }
            spectrum "IR carbonyl" { range: [1650, 1750], unit: "cm-1", strong: true }`);
    expect(l.compounds.get('propanone')!.smiles).toBe('CC(C)=O');
    expect(l.compounds.get('propanone')!.props.class).toBe('ketone');
    expect(l.compounds.get('ethanoic acid')!.category).toBe('acids');
    expect(l.kind('spectrum')[0]).toMatchObject({ name: 'IR carbonyl', range: [1650, 1750], strong: true });
    expect(l.modules.has('demo')).toBe(true);
  });
  it('parses rewrite rules with patterns, guards and electron arrows', () => {
    const l = new C3L();
    l.load(`rule "allyl" in demo { match a:b~c  where charge(c) > 0  push pi(a,b) -> bond(b,c); radical(c) ~> bond(b,c)  note "shift" }`);
    const r = l.rules[0];
    expect(r.set).toBe('demo'); expect(r.pattern.vars).toEqual(['a', 'b', 'c']);
    expect(r.pattern.bonds).toEqual([{ a: 'a', b: 'b', type: ':' }, { a: 'b', b: 'c', type: '~' }]);
    expect(r.arrows.map(a => a.electrons)).toEqual([2, 1]); expect(r.note).toBe('shift'); expect(r.where).not.toBeNull();
  });
  it('runs pipelines in order and keeps the reasons for misses', () => {
    const l = new C3L();
    l.define('miss', (why: string) => { throw new StageMiss(why); }).define('hard', () => { throw new StageMiss('stop here', true); });
    l.load(`pipeline p { stage "a" = nil
                         stage "b" = miss("not b")
                         stage "c" = if input == "x" then "found" else nil
                         stage "d" = hard()
                         stage "e" = "never" }`);
    expect(l.runPipeline('p', { input: 'x' })).toMatchObject({ stage: 'c', value: 'found' });
    const r = l.runPipeline('p', { input: 'y' });
    expect(r.stage).toBeNull(); expect(r.trace.map(t => t.note)).toEqual(['', 'not b', '', 'stop here']);
  });
  it('reports errors with file, line and column', () => {
    const l = new C3L();
    expect(() => l.load('let x = \n  (1 + ', 'bad.c3l')).toThrow(C3LError);
    expect(() => l.load('let x = 1\nlet y = @', 'bad.c3l')).toThrow(/bad\.c3l:2:9 unexpected character/);
    expect(() => l.load('rule "r" { match a-b push pi(a,z) -> lp(b) }', 'r.c3l')).toThrow(/"z", which is not bound/);
    expect(() => l.load('table t(a, b) { 1, 2, 3 }', 't.c3l')).toThrow(/row has 3 values, expected 2/);
    expect(() => l.load('module m\nuse nowhere', 'm.c3l')).toThrow(/has not been loaded/);
    expect(() => l.load('frobnicate 12', 'k.c3l')).toThrow(/unknown declaration "frobnicate"/);
    expect(() => l.eval('nope + 1')).toThrow(/unknown name "nope"/);
    expect(() => l.eval('1 2')).toThrow(/after expression/);
    expect(() => l.eval('"abc"(1)')).toThrow(/not callable/);
  });
  it('runs tests written in the language', () => {
    const l = new C3L();
    l.load('test "math" { expect 1 + 1 == 2\n expect 2 > 3 }\n test "ok" { expect true }');
    const r = l.runTests();
    expect(r.map(x => x.ok)).toEqual([false, true]); expect(r[0].failures[0]).toMatch(/line 2: expect 2 > 3/);
  });
});

describe('the app runtime (C3L modules shipped with the app)', () => {
  it('loads every module with its dependencies', () => {
    expect([...lang.modules.keys()]).toEqual(['core', 'names', 'resonance', 'effects', 'isomers', 'reactions', 'spectroscopy', 'selftest']);
    expect(lang.rules.filter(r => r.set === 'resonance').length).toBeGreaterThanOrEqual(8);
    expect(lang.pipelines.has('resolve') && lang.pipelines.has('view')).toBe(true);
    expect(lang.tables.get('acid_base')!.length).toBeGreaterThan(100);
    expect(lang.kind('context').map(c => c.name)).toEqual(['carbocations', 'acids', 'bases', 'arenes']);
  });
  it('passes the self-tests written in C3L', () => {
    const results = lang.runTests();
    expect(results.length).toBeGreaterThanOrEqual(5);
    expect(results.filter(r => !r.ok).map(r => `${r.name}: ${r.failures.join('; ')}`)).toEqual([]);
  });
  it('lets chemistry predicates be queried directly', () => {
    expect(lang.eval('count(a in atoms(smiles("CC(=O)[O-]")) where charge(a) < 0)')).toBe(1);
    expect(lang.eval('any(a in atoms(smiles("C[C+](C)C")) where vacant(a))')).toBe(true);
    expect(lang.eval('formula(smiles("c1ccccc1"))')).toBe('C6H6');
    expect(lang.eval('first(r in acid_base where r.name == "acetic acid").pKa')).toBe(4.76);
  });
});
