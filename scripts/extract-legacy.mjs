// Splits the original single-file Chem3D app (C3/index.html) into real source modules
// so it can be mounted natively (no iframe) and bundled by Vite.  Re-runnable.
import fs from 'node:fs';
const L = fs.readFileSync('C3/index.html', 'utf8').split('\n');
const seg = (a, b) => L.slice(a - 1, b).join('\n');
const must = (c, m) => { if (!c) { console.error('EXTRACT FAILED: ' + m); process.exit(1); } };
must(L[4] === '<script>' && L[501] === '</script>', 'chemcore block');
must(L[502] === '<style>', 'style block');
must(L[611] === '<script>' && L[4305] === '</script>', 'three block');
must(L[4306] === '<script>' && L[4673] === '</script>', 'app block');
must(L[4674] === '<script>' && L[5087] === '</script>', 'addon block');
const out = (f, s) => { fs.writeFileSync('src/legacy/' + f, s); console.log(f.padEnd(20), s.length); };
// the originals also export through CommonJS when `module` exists — that breaks under ESM tooling, so drop it
const stripCjs = t => { const r = t.replace(/if\(typeof module!=='undefined'\)module\.exports=[^;]+;/g, ''); must(r !== t, 'cjs export not found'); return r; };
const HEAD = '/* AUTO-EXTRACTED from C3/index.html by scripts/extract-legacy.mjs — do not edit by hand. */\n';

// 1. chemistry kernel primitives (legacy chemcore): Lewis/ionic builder, VSEPR analysis, 3D embedder, name segmenter
out('chemcore.js', HEAD + stripCjs(seg(6, 501)) + '\nexport default (typeof window!=="undefined"?window:globalThis).Chem3DCore;\n');
// 2. three.js r160 bundle
out('three.bundle.js', HEAD + seg(613, 4305) + '\n;(typeof window!=="undefined"?window:globalThis).THREE3=THREE3;export default THREE3;\n');
// 3. IUPAC add-on
out('iupac-addon.js', HEAD + stripCjs(seg(4676, 5087)) + '\nexport default true;\n');
// 4. css
let css = seg(504, 595).replace(/<\/style><\/head>\s*$/, '');
must(!/<\/style>/.test(css), 'css tail');
css = css.replace(',url(splash.png) center/cover', '');
out('legacy.css', css + '\n');
// 5. markup
let html = seg(597, 611);
must(html.includes('src="error_mascot.png"') && html.includes('src="teach_bg.png"'), 'markup images');
html = html.replace('src="error_mascot.png"', 'data-asset="mascot"').replace('src="teach_bg.png"', 'data-asset="teach"');
html = html.replace('<section class="mgrid" id="grid"></section>', '<section class="mgrid" id="grid"></section><div id="c3-labs-slot"></div>');
must(html.includes('c3-labs-slot'), 'labs slot');
out('markup.html', html + '\n');
// 6. app: IIFE -> exported start function + bridge hooks
let app = seg(4308, 4673).trim();
const rep = (a, b) => { must(app.includes(a), 'patch anchor missing: ' + a.slice(0, 60)); app = app.replace(a, b); };
rep('(()=>{"use strict";', 'export function startLegacyApp(){"use strict";');
must(/\}\)\(\);?\s*$/.test(app), 'app tail: ' + app.slice(-80));
app = app.replace(/\}\)\(\);?\s*$/, '\nwindow.C3Legacy={open:k=>open(k),build:s=>build(s),home:()=>$("#back").onclick(),state:()=>({mode,atoms,bonds:BG})};\n}\n');
// resolution goes through the C3L runtime first (window.C3Runtime); legacy path remains as fallback
rep("function smart(t){t=(t||'').trim();", "function smart(t){t=(t||'').trim();if(window.C3Runtime){const R=window.C3Runtime.resolveForViewer(t);if(R)return R}");
rep('atoms=G.atoms;info=inf;show(atoms,G.bonds,true);report();', 'atoms=G.atoms;info=inf;show(atoms,G.bonds,true);report();window.C3Bridge&&window.C3Bridge.onBuild&&window.C3Bridge.onBuild({atoms:G.atoms,bonds:G.bonds,input:smi,mode});');
rep('isMol?molUI(k):orbUI(k);snap(1);}', 'isMol?molUI(k):orbUI(k);window.C3Bridge&&window.C3Bridge.onOpen&&window.C3Bridge.onOpen(k);snap(1);}');
out('app.js', HEAD + app);
