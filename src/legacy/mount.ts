/* Mounts the original Chem3D app natively inside the page (no iframe): its markup goes into a host
   element, its script runs as a normal module function, and chemistry resolution is routed through C3L. */
import './three.bundle.js';
import { resolveForViewer } from '../core/runtime';
import markup from './markup.html?raw';
import mascotUrl from './assets/error_mascot.png';
import teachUrl from './assets/teach_bg.jpg';
import { startLegacyApp } from './app.js';

export interface LegacyBuild { atoms: { z: number; q: number }[]; bonds: [number, number, number][]; input: string; mode: string }
export interface LegacyBridge { onOpen?: (mode: string) => void; onBuild?: (info: LegacyBuild) => void }
export interface LegacyApi { open: (mode: string) => void; build: (text: string) => void; home: () => void; state: () => { mode: string | null; atoms: unknown; bonds: unknown } }

let started = false, failure: string | null = null;
/** Returns the original app's control surface, or null when its WebGL renderer could not start (the labs still work in 2D). */
export function mountLegacy(host: HTMLElement, bridge: LegacyBridge): LegacyApi | null {
  const w = window as any;
  if (!started) {
    started = true;
    host.innerHTML = markup;
    const set = (key: string, url: string) => { const img = host.querySelector<HTMLImageElement>(`img[data-asset="${key}"]`); if (img) img.src = url; };
    set('mascot', mascotUrl); set('teach', teachUrl);
    w.C3Runtime = { resolveForViewer };
    w.C3Bridge = bridge;
    try { startLegacyApp(); }
    catch (e) {
      // No WebGL (or it is blocked): keep the landing screen, say so, and leave the 2D labs usable instead of a blank page.
      failure = (e as Error).message || 'WebGL is not available';
      const grid = host.querySelector('#grid');
      if (grid && !grid.children.length) {
        const note = document.createElement('div');
        note.className = 'mc fw'; note.setAttribute('role', 'alert'); note.style.cursor = 'default'; note.style.setProperty('--c', 'var(--hyb)');
        note.innerHTML = '<div><div class="ci">⚠️</div><div><div class="ct">3D modules unavailable</div><div class="cd">The seven 3D modules need WebGL, which this browser or device did not provide. The Organic Chemistry Lab below still works with 2D structures.</div></div></div>';
        grid.appendChild(note);
      }
      console.warn('Chem3D: 3D modules disabled —', failure);
    }
    const foot = host.querySelector('.lfoot');
    if (foot && w.Chem3DCore && w.Chem3DCore.__c3addon && !/add-on/.test(foot.textContent || '')) foot.textContent = (foot.textContent || '') + ' · IUPAC add-on ✓';
    if (foot && !/C3L/.test(foot.textContent || '')) foot.textContent = (foot.textContent || '') + ' · C3L core ✓';
  } else w.C3Bridge = bridge;
  return failure ? null : (w.C3Legacy as LegacyApi);
}
