import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { mountLegacy, type LegacyBuild } from './legacy/mount';
import { LabApp, LABS, type LabId, type LabLaunch } from './labs/LabApp';
import { fromLegacyGraph, toSmiles } from './core/labs';

/**
 * Chem3D · C3L v2.2 Unified Shell
 * Preserves the exact original Project Kitsune design and layout:
 *  • The original landing screen and its seven 3D modules are mounted natively (same DOM, same code, no iframe);
 *    their name/formula/SMILES/SELFIES/InChI resolution runs through the C3L v2.2 unified runtime.
 *  • The Organic Chemistry & Research Lab (Isomerism · Resonance · Electron effects · Reactions & Tautomers ·
 *    Spectroscopy & Retrosynthesis · ChemAI & Retrieval · C3L v2.2 Studio) launches from `#c3-labs-slot`
 *    on the home screen or directly from Molecule Builder / Organic Structures with the molecule on screen.
 */
export function App() {
  const host = useRef<HTMLDivElement>(null);
  const active = useRef<LegacyBuild | null>(null);
  const nonce = useRef(0);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [launch, setLaunch] = useState<LabLaunch | null>(null);

  const openLab = useCallback(
    (lab: LabId, input?: string, label?: string) => setLaunch({ lab, input, label, nonce: ++nonce.current }),
    [],
  );

  useEffect(() => {
    if (!host.current) return;
    mountLegacy(host.current, {
      onBuild: info => { active.current = info; },
      onOpen: mode => {
        active.current = null;
        if (mode !== 'mb' && mode !== 'organic') return;
        const opts = document.getElementById('opts');
        if (!opts) return;
        for (const lab of LABS) {
          if (opts.querySelector(`[data-lab="${lab.id}"]`)) continue;
          const b = document.createElement('button');
          b.className = 'chip';
          b.dataset.lab = lab.id;
          b.textContent = `${lab.title} lab ↗`;
          b.title = `Open the molecule on screen in the ${lab.title} lab`;
          b.onclick = () => {
            const typed = (document.getElementById('in') as HTMLInputElement | null)?.value.trim() || '';
            const cur = active.current;
            if (!cur) { openLab(lab.id, typed || undefined); return; }
            let exact: string | undefined;
            try { exact = 'smiles:' + toSmiles(fromLegacyGraph(cur)); } catch { exact = undefined; }
            openLab(lab.id, exact || cur.input, cur.input);
          };
          opts.appendChild(b);
        }
      },
    });
    setSlot(document.getElementById('c3-labs-slot'));
  }, [openLab]);

  return (
    <>
      <div ref={host} id="c3-legacy" />
      {slot
        ? createPortal(
            <>
              <div className="lab-head">
                <h2>Organic Chemistry &amp; Research Lab</h2>
                <p>Isomers, resonance, electron effects, reactions, spectroscopy, non-generative ChemAI and C3L v2.2 — 100% offline.</p>
              </div>
              <section className="mgrid" aria-label="Organic Chemistry Lab">
                {LABS.map((l, i) => (
                  <div
                    key={l.id}
                    role="button"
                    tabIndex={0}
                    data-lab-card={l.id}
                    className={'mc lab' + (LABS.length % 2 === 1 && i === LABS.length - 1 ? ' fw' : '')}
                    style={{ ['--c' as string]: l.color }}
                    onClick={() => openLab(l.id)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openLab(l.id);
                      }
                    }}
                  >
                    <div>
                      <div className="ci">{l.icon}</div>
                      <div>
                        <div className="ct">{l.title}</div>
                        <div className="cd">{l.blurb}</div>
                      </div>
                    </div>
                    <span className="ca">→</span>
                  </div>
                ))}
              </section>
            </>,
            slot,
          )
        : null}
      {launch ? (
        <LabApp
          launch={launch}
          onClose={() => setLaunch(null)}
          onSwitch={lab => openLab(lab, launch.input, launch.label)}
        />
      ) : null}
    </>
  );
}

export default App;
