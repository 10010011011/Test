// @vitest-environment jsdom
/* End-to-end: boots the real app (original Chem3D screens mounted natively + the React labs) in a DOM.
   Only the WebGL renderer is replaced by a no-op, because the test DOM has no GPU. */
import { beforeAll, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';

const noop: any = new Proxy(function () { /* no-op */ }, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'data' ? new Uint8ClampedArray(4) : noop), apply: () => noop });
class FakeRenderer { constructor() { const t: any = { domElement: document.createElement('canvas') }; return new Proxy(t, { get: (o, k) => (k in o ? o[k] : () => undefined), set: (o, k, v) => { o[k] = v; return true; } }); } }
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const $$ = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
const wait = (ms = 150) => act(async () => { await new Promise(r => setTimeout(r, ms)); });
const click = async (el: Element | null | undefined, ms = 150) => { expect(el, 'element to click').toBeTruthy(); await act(async () => { el!.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); await wait(ms); };
const type = async (el: HTMLInputElement, v: string) => { await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }); };
const legacy = () => (window as any).C3Legacy as { open: (k: string) => void; build: (s: string) => void; home: () => void; state: () => any };
const lab = () => $('.lab-root');
const button = (text: RegExp, scope: ParentNode = document) => [...scope.querySelectorAll('button')].find(b => text.test(b.textContent || ''));

beforeAll(async () => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  HTMLCanvasElement.prototype.getContext = (() => noop) as any;
  if (!(window as any).matchMedia) (window as any).matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  document.body.innerHTML = '<div id="root"></div>';
  await import('../src/legacy/three.bundle.js');
  (window as any).THREE3 = Object.create((window as any).THREE3, { WebGLRenderer: { value: FakeRenderer } });
  const { default: App } = await import('../src/App');
  await act(async () => { createRoot(document.getElementById('root')!).render(createElement(App)); });
  await wait(50);
});

describe('original app, mounted natively', () => {
  it('shows the original landing screen with all seven modules and no iframe', () => {
    expect($('.ltitle').textContent).toBe('Chem3D');
    expect($('.ltag').textContent).toBe("Visualize what textbooks can't show");
    expect($$('#grid .mc .ct').map(e => e.textContent)).toEqual(['Quantum Atom', 'Orbital Shapes', 'VSEPR Geometry', 'Hybridization', 'Oxidation States', 'Molecule Builder', 'Organic Structures']);
    expect($('#land').classList.contains('on')).toBe(true);
    expect(document.querySelectorAll('iframe').length).toBe(0);
    expect($('.lfoot').textContent).toMatch(/C3L core/);
    expect((window as any).C3Runtime && typeof (window as any).C3Runtime.resolveForViewer).toBe('function');
  });
  it('opens every module and returns home', async () => {
    const titles: Record<string, string> = { atom: 'Quantum Atom', orbital: 'Orbital Shapes', vsepr: 'VSEPR Geometry', hyb: 'Hybridization', ox: 'Oxidation States', mb: 'Molecule Builder', organic: 'Organic Structures' };
    for (const [k, title] of Object.entries(titles)) {
      await act(async () => { legacy().open(k); }); await wait(20);
      expect($('#mod').classList.contains('on'), k).toBe(true); expect($('#ttl').textContent, k).toBe(title); expect($('#body').children.length, k).toBeGreaterThan(0);
      await act(async () => { legacy().home(); });
      expect($('#land').classList.contains('on'), k).toBe(true);
    }
  });
  it('builds molecules in the five structure modules through the C3L runtime', async () => {
    const cases: [string, string, string][] = [['vsepr', 'SF4', 'F₄S'], ['vsepr', 'NH4+', 'H₄N⁺'], ['hyb', 'C2H4', 'C₂H₄'], ['ox', 'KMnO4', 'KMnO₄'], ['ox', 'H2SO4', 'H₂O₄S'], ['mb', 'aspirin', 'C₉H₈O₄'], ['mb', 'caffeine', 'C₈H₁₀N₄O₂'], ['mb', '(CH3)3COH', 'C₄H₁₀O'], ['mb', 'tert butanol', 'C₄H₁₀O'], ['organic', '2-methylbutane', 'C₅H₁₂'], ['organic', 'ethyl ethanoate', 'C₄H₈O₂'], ['organic', 'CH3CH=CH2', 'C₃H₆'], ['organic', 'allyl cation', 'C₃H₅⁺']];
    for (const [mode, text, formula] of cases) {
      await act(async () => { legacy().open(mode); legacy().build(text); }); await wait(10);
      expect($('#st').textContent, `${mode}: ${text}`).not.toMatch(/⚠/);
      expect($('#fm').textContent, `${mode}: ${text}`).toBe(formula);
      expect($$('#rows tr').length, text).toBeGreaterThan(0);
      expect(legacy().state().atoms.every((a: any) => [a.x, a.y, a.z3 ?? a.z].every((v: number) => Number.isFinite(v))), `${text}: 3D coordinates`).toBe(true);
    }
    await act(async () => { legacy().build('this is not chemistry'); });
    expect($('#eo').classList.contains('on')).toBe(true); expect($('#em').textContent!.length).toBeGreaterThan(5);
    await click($('#ok'), 10); await act(async () => { legacy().home(); });
  });
});

describe('original presets', () => {
  it('every example chip shipped with the five structure modules still builds', async () => {
    const fs = await import('node:fs');
    const src = fs.readFileSync('src/legacy/app.js', 'utf8'), start = src.indexOf('const PRE={') + 'const PRE='.length;
    let depth = 0, end = start; for (let i = start; i < src.length; i++) { if (src[i] === '{') depth++; else if (src[i] === '}' && --depth === 0) { end = i + 1; break; } }
    const PRE = new Function('return ' + src.slice(start, end))() as Record<string, [string, string][]>;
    expect(Object.keys(PRE).sort()).toEqual(['hyb', 'mb', 'organic', 'ox', 'vsepr']);
    const failures: string[] = []; let n = 0;
    for (const [mode, list] of Object.entries(PRE)) {
      await act(async () => { legacy().open(mode); });
      expect($$('#chips .chip').length, mode).toBe(list.length);
      for (const [label, input] of list) {
        await act(async () => { legacy().build(input); }); n++;
        const status = $('#st').textContent || '';
        if (/⚠/.test(status) || !$('#fm').textContent || !$$('#rows tr').length) failures.push(`${mode} › ${label} (${input}): ${status}`);
        if ($('#eo').classList.contains('on')) await click($('#ok'), 0);
      }
    }
    expect(failures).toEqual([]); expect(n).toBeGreaterThan(40);
    await act(async () => { legacy().home(); });
  });
});

describe('Organic Chemistry Lab', () => {
  it('is launched from three cards on the home screen', async () => {
    expect($$('[data-lab-card]').map(e => e.dataset.labCard)).toEqual(['isomerism', 'resonance', 'effects', 'reactions', 'spectroscopy', 'ai', 'c3l']);
    await click($('[data-lab-card="isomerism"]'));
    expect(lab().textContent).toMatch(/C₄H₁₀O — 7 constitutional isomers/);
    expect(lab().textContent).toMatch(/Functional-group isomers/); expect(lab().textContent).toMatch(/Position isomers/);
    expect($$('.lab-root svg').length).toBeGreaterThanOrEqual(8);
    await click(button(/Back/, lab()), 20);
    expect(document.querySelector('.lab-root')).toBeNull(); expect($('#land').classList.contains('on')).toBe(true);
  });
  it('isomerism: regrouping, selecting, stereo picker, and 2D fallback when no 3D view is possible', async () => {
    await click($('[data-lab-card="isomerism"]'));
    const input = $<HTMLInputElement>('.lab-root input[type=text]');
    await type(input, '2,3-dichlorobutane'); await click(button(/Find isomers/, lab()));
    expect(lab().textContent).toMatch(/C₄H₈Cl₂ — 9 constitutional isomers/); expect(lab().textContent).toMatch(/Stereoisomers · 3/); expect(lab().textContent).toMatch(/meso/);
    expect($$('.lab-root aside [data-stereo-bond]').length).toBe(2);                          // one wedge or hashed bond per stereocentre
    await click(button(/3D conformer/, lab()));
    expect(lab().textContent).toMatch(/WebGL is not available here — showing the 2D drawing instead/);
    const select = $<HTMLSelectElement>('.lab-root select');
    await act(async () => { select.value = 'rings'; select.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(lab().textContent).toMatch(/Acyclic/);
    await type(input, 'C12H26'); await click(button(/Find isomers/, lab()));
    expect($('.lab-root [role=alert]').textContent).toMatch(/limited to 10/);
    await click(button(/Back/, lab()), 20);
  });
  it('receives the molecule on screen from Molecule Builder and Organic Structures', async () => {
    await act(async () => { legacy().open('mb'); legacy().build('2-methylbutane'); });
    expect($$('#opts [data-lab]').map(e => e.dataset.lab)).toEqual(['isomerism', 'resonance', 'effects', 'reactions', 'spectroscopy', 'ai', 'c3l']);
    await click($('#opts [data-lab="isomerism"]'));
    expect(lab().textContent).toMatch(/C₅H₁₂ — 3 constitutional isomers/); expect(lab().textContent).toMatch(/Input read as 2-methylbutane/);
    expect($<HTMLInputElement>('.lab-root input[type=text]').value).toBe('2-methylbutane');
    await click(button(/Back/, lab()), 20);
    expect($('#mod').classList.contains('on')).toBe(true);                                     // back to the module it was launched from
    await act(async () => { legacy().open('organic'); legacy().build('CH3COO-'); });
    await click($('#opts [data-lab="resonance"]'));
    expect(lab().textContent).toMatch(/2 major/); expect(lab().textContent).toMatch(/Net charge -1/);
    await click(button(/Back/, lab()), 20);
    await act(async () => { legacy().build('phenol'); });
    await click($('#opts [data-lab="effects"]'));
    expect($<HTMLInputElement>('.lab-root input[type=text]').value).toBe('phenol');
    await click(button(/Back/, lab()), 20); await act(async () => { legacy().home(); });
  });
  it('resonance: contributors, limits and errors', async () => {
    await click($('[data-lab-card="resonance"]'));
    expect(lab().textContent).toMatch(/5 contributors · 2 major/); expect(lab().textContent).toMatch(/Resonance hybrid/);
    const input = $<HTMLInputElement>('.lab-root input[type=text]');
    await type(input, 'NO3-'); await click(button(/Draw contributors/, lab()));
    expect(lab().textContent).toMatch(/3 contributors · 3 major/);
    await type(input, '[O]c1ccc2cc3ccccc3cc2c1'); await click(button(/Draw contributors/, lab()));
    expect($('.lab-root [role=alert]').textContent).toMatch(/Search limit reached/);
    await type(input, 'NaCl'); await click(button(/Draw contributors/, lab()));
    expect($('.lab-root [role=alert]').textContent).toMatch(/one connected species/);
    await click(button(/Back/, lab()), 20);
  });
  it('electron effects: ranking, context choice and rejection', async () => {
    await click($('[data-lab-card="effects"]'));
    expect(lab().textContent).toMatch(/Most stable first: tert-butyl cation > isopropyl cation > ethyl cation > methyl cation/);
    await click(button(/Haloacetic acids/, lab()));
    expect(lab().textContent).toMatch(/Brønsted acidity/); expect(lab().textContent).toMatch(/pKa ≈ 0.23/);
    await click(button(/Mismatch/, lab()));
    expect($('.lab-root [role=alert]').textContent).toMatch(/do not share a comparison context/);
    await click(button(/C3L ✓/, lab()));
    const m = /(\d+)\/(\d+) language self-tests pass/.exec($('[role=dialog]').textContent || '')!;
    expect(m && m[1] === m[2] && +m[1] >= 5).toBe(true);
    await click(button(/Close/, $('[role=dialog]')), 20); await click(button(/Back/, lab()), 20);
  });
});
