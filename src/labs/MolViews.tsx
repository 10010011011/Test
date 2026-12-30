import { useEffect, useMemo, useRef, useState } from "react";
import { ELEMENTS, type Conformer, type Depiction } from "../core/labs";

const INK: Record<string, string> = { N: "#2f5bd8", O: "#d92c2c", S: "#b58900", P: "#d97706", F: "#2e9e3e", Cl: "#1f9d1f", Br: "#a62929", I: "#7b1fa2", B: "#c2410c", Si: "#92400e" };
const SUB = "₀₁₂₃₄₅₆₇₈₉";
const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const toSup = (n: number) => String(n).replace(/\d/g, d => SUP[+d]);

/** Skeletal 2D drawing. Layout coordinates are mathematical (y up); the SVG flips y so wedge = toward the viewer. */
export function MolSvg({
  d,
  height = 150,
  title,
  fractional,
  highlightAtoms,
  highlightColor = "#8B5CF6",
  orbitalCoeffs,
}: {
  d: Depiction;
  height?: number;
  title?: string;
  fractional?: { bondOrders: number[]; charges: number[] };
  highlightAtoms?: number[];
  highlightColor?: string;
  orbitalCoeffs?: Record<number, number>;
}) {
  const g = useMemo(() => {
    const xs = d.atoms.map(a => a.x), ys = d.atoms.map(a => -a.y), pad = 1.0;
    const minX = Math.min(...xs) - pad, minY = Math.min(...ys) - pad;
    const w = Math.max(1.2, Math.max(...xs) - Math.min(...xs) + 2 * pad);
    const h = Math.max(1.2, Math.max(...ys) - Math.min(...ys) + 2 * pad);
    const deg = d.atoms.map(() => 0);
    d.bonds.forEach(b => { deg[b.a]++; deg[b.b]++; });
    const shown = d.atoms.map((a, i) => a.el !== "C" || a.charge !== 0 || a.radical > 0 || !!a.isotope || deg[i] === 0);
    return { vb: `${minX} ${minY} ${w} ${h}`, w, h, shown };
  }, [d]);

  const hlSet = useMemo(() => (highlightAtoms && highlightAtoms.length ? new Set(highlightAtoms) : null), [highlightAtoms]);
  const P = (i: number): [number, number] => [d.atoms[i].x, -d.atoms[i].y];

  return (
    <svg
      viewBox={g.vb}
      role="img"
      aria-label={title || "structure"}
      style={{
        height,
        width: "100%",
        maxWidth: "100%",
        display: "block",
        margin: "0 auto",
        color: "var(--text)",
      }}
    >
      {title ? <title>{title}</title> : null}

      {/* Highlighted bonds & atom halos (for NMR equivalent orbits, IR vibrations, SMARTS & Retrosynthesis) */}
      {hlSet ? (
        <g>
          {d.bonds.map((b, k) => {
            if (!hlSet.has(b.a) || !hlSet.has(b.b)) return null;
            const [x1, y1] = P(b.a), [x2, y2] = P(b.b);
            return <line key={`hb-${k}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={highlightColor} strokeOpacity={0.28} strokeWidth={0.34} strokeLinecap="round" />;
          })}
          {highlightAtoms!.map(i => {
            if (!d.atoms[i]) return null;
            const [x, y] = P(i);
            return <circle key={`ha-${i}`} cx={x} cy={y} r={0.36} fill={highlightColor} fillOpacity={0.22} stroke={highlightColor} strokeOpacity={0.55} strokeWidth={0.04} />;
          })}
        </g>
      ) : null}

      {/* Hückel LCAO π-orbital phase lobes */}
      {orbitalCoeffs ? (
        <g>
          {Object.entries(orbitalCoeffs).map(([idxStr, coeff]) => {
            const idx = +idxStr;
            if (!d.atoms[idx] || Math.abs(coeff) < 0.04) return null;
            const [x, y] = P(idx);
            const r = Math.min(0.52, 0.12 + Math.abs(coeff) * 0.45);
            const col = coeff >= 0 ? "#2f6fed" : "#e07b5a";
            return <circle key={`mo-${idx}`} cx={x} cy={y} r={r} fill={col} fillOpacity={0.26} stroke={col} strokeOpacity={0.8} strokeWidth={0.045} />;
          })}
        </g>
      ) : null}

      {d.bonds.map((b, k) => {
        let [x1, y1] = P(b.a), [x2, y2] = P(b.b);
        const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
        const t1 = g.shown[b.a] ? 0.3 : 0, t2 = g.shown[b.b] ? 0.3 : 0;
        x1 += ux * t1; y1 += uy * t1; x2 -= ux * t2; y2 -= uy * t2;
        const frac = fractional ? fractional.bondOrders[k] : b.order, partial = fractional && Math.abs(frac - Math.round(frac)) > 0.05;
        if (partial) {
          const base = Math.floor(frac);
          return (
            <g key={k} stroke="currentColor" strokeWidth={0.065} strokeLinecap="round">
              {Array.from({ length: base }, (_, j) => {
                const o = (j - (base - 1) / 2) * 0.16 - 0.08;
                return <line key={j} x1={x1 + nx * o} y1={y1 + ny * o} x2={x2 + nx * o} y2={y2 + ny * o} />;
              })}
              <line x1={x1 + nx * (base * 0.08 + 0.02)} y1={y1 + ny * (base * 0.08 + 0.02)} x2={x2 + nx * (base * 0.08 + 0.02)} y2={y2 + ny * (base * 0.08 + 0.02)} strokeDasharray="0.14 0.12" />
            </g>
          );
        }
        if (b.style === "wedge") return <polygon key={k} data-stereo-bond="wedge" points={`${x1},${y1} ${x2 + nx * 0.13},${y2 + ny * 0.13} ${x2 - nx * 0.13},${y2 - ny * 0.13}`} fill="currentColor" />;
        if (b.style === "hash") {
          return (
            <g key={k} data-stereo-bond="hash" stroke="currentColor" strokeWidth={0.05}>
              {[0.12, 0.3, 0.48, 0.66, 0.84, 1].map((t, j) => {
                const cx = x1 + (x2 - x1) * t, cy = y1 + (y2 - y1) * t, wv = 0.13 * t;
                return <line key={j} x1={cx + nx * wv} y1={cy + ny * wv} x2={cx - nx * wv} y2={cy - ny * wv} />;
              })}
            </g>
          );
        }
        const offs = b.order === 2 ? [-0.075, 0.075] : b.order === 3 ? [-0.14, 0, 0.14] : [0];
        return (
          <g key={k} stroke="currentColor" strokeWidth={0.065} strokeLinecap="round">
            {offs.map((o, j) => <line key={j} x1={x1 + nx * o} y1={y1 + ny * o} x2={x2 + nx * o} y2={y2 + ny * o} />)}
          </g>
        );
      })}

      {d.atoms.map((a, i) => {
        const [x, y] = P(i), q = fractional ? fractional.charges[i] : a.charge;
        const qText = Math.abs(q) < 0.05 ? "" : Number.isInteger(q) ? (Math.abs(q) > 1 ? Math.abs(q) : "") + (q > 0 ? "+" : "−") : (q > 0 ? "δ+" : "δ−");
        if (!g.shown[i] && !qText) return null;
        const hs = a.h ? "H" + (a.h > 1 ? SUB[a.h] || a.h : "") : "";
        const isoStr = a.isotope ? toSup(a.isotope) : "";
        return (
          <g key={i}>
            {g.shown[i] ? (
              <text
                x={x}
                y={y}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={0.5}
                fontWeight={600}
                fill={INK[a.el] || "currentColor"}
                fontFamily="Inter, system-ui, sans-serif"
                stroke="var(--surface)"
                strokeWidth={0.16}
                paintOrder="stroke"
              >
                {isoStr}{a.el}{hs}{a.radical ? "•" : ""}
              </text>
            ) : null}
            {qText ? (
              <text
                x={x + (g.shown[i] ? 0.2 + 0.13 * hs.length : 0.22)}
                y={y - 0.3}
                textAnchor="start"
                fontSize={0.36}
                fontWeight={700}
                fill={q > 0 ? "#2f6fed" : "#e5484d"}
                fontFamily="Inter, system-ui, sans-serif"
              >
                {qText}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

const RADIUS: Record<string, number> = { H: 0.24, C: 0.4, N: 0.38, O: 0.37, F: 0.34, S: 0.5, P: 0.5, Cl: 0.48, Br: 0.55, I: 0.62 };

/** Ball-and-stick conformer on its own WebGL canvas (drag/touch to rotate, pinch to zoom). */
export function Mol3D({ conf, height = 240, onFail }: { conf: Conformer; height?: number; onFail?: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const fail = useRef(onFail);
  fail.current = onFail;
  const [dead, setDead] = useState(false);

  useEffect(() => {
    const THREE = (window as any).THREE3, el = host.current;
    if (!THREE || !el) { setDead(true); fail.current?.(); return; }
    let ren: any;
    try { ren = new THREE.WebGLRenderer({ antialias: true, alpha: true }); if (!ren.getContext()) throw new Error("no context"); }
    catch { setDead(true); fail.current?.(); return; }
    const w = el.clientWidth || 300;
    ren.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    ren.setSize(w, height);
    ren.domElement.style.touchAction = "none";
    ren.domElement.style.display = "block";
    el.appendChild(ren.domElement);

    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(40, w / height, 0.1, 300);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x556677, 1.25));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(3, 5, 4);
    scene.add(sun);

    const n = conf.atoms.length, c = [0, 0, 0];
    conf.atoms.forEach(a => { c[0] += a.x / n; c[1] += a.y / n; c[2] += a.z / n; });
    let far = 1;
    const group = new THREE.Group();
    conf.atoms.forEach(a => {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(RADIUS[a.el] || 0.45, 28, 18),
        new THREE.MeshStandardMaterial({ color: new THREE.Color(ELEMENTS[a.el]?.color || "#ff69b4"), roughness: 0.45, metalness: 0.05 }),
      );
      mesh.position.set(a.x - c[0], a.y - c[1], a.z - c[2]);
      far = Math.max(far, mesh.position.length());
      group.add(mesh);
    });
    const up = new THREE.Vector3(0, 1, 0);
    conf.bonds.forEach(([i, j, order]) => {
      const A = new THREE.Vector3(conf.atoms[i].x - c[0], conf.atoms[i].y - c[1], conf.atoms[i].z - c[2]);
      const B = new THREE.Vector3(conf.atoms[j].x - c[0], conf.atoms[j].y - c[1], conf.atoms[j].z - c[2]);
      const dir = B.clone().sub(A), len = dir.length();
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(order > 1 ? 0.15 : 0.09, order > 1 ? 0.15 : 0.09, len, 14),
        new THREE.MeshStandardMaterial({ color: new THREE.Color(order > 1 ? "#6b7280" : "#9ca3af"), roughness: 0.6 }),
      );
      mesh.position.copy(A.clone().add(B).multiplyScalar(0.5));
      mesh.quaternion.setFromUnitVectors(up, dir.normalize());
      group.add(mesh);
    });
    scene.add(group);
    cam.position.set(0, 0, far * 2.7 + 3.5);
    const ctl = new THREE.OrbitControls(cam, ren.domElement);
    ctl.enablePan = false;
    ctl.minDistance = 2;

    let raf = 0;
    const draw = () => { raf = 0; ren.render(scene, cam); };
    const req = () => { if (!raf) raf = requestAnimationFrame(draw); };
    ctl.addEventListener("change", req);
    req();

    const onResize = () => {
      const ww = el.clientWidth || w;
      ren.setSize(ww, height);
      cam.aspect = ww / height;
      cam.updateProjectionMatrix();
      req();
    };
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(onResize) : null;
    ro?.observe(el);
    window.addEventListener("resize", onResize);

    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(raf);
      ctl.dispose();
      group.traverse((o: any) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
      ren.dispose();
      ren.forceContextLoss?.();
      if (ren.domElement.parentNode === el) el.removeChild(ren.domElement);
    };
  }, [conf, height]);

  if (dead) return null;
  return (
    <div className="relative">
      <div ref={host} style={{ height }} className="w-full overflow-hidden rounded-xl bg-[var(--bg2)]" aria-label="3D conformer, drag to rotate" />
      <span className="pointer-events-none absolute bottom-2 right-2.5 rounded-md bg-[var(--surface)]/80 px-2 py-0.5 text-[10.5px] text-[var(--text3)] backdrop-blur-xs">
        Drag to rotate · Pinch to zoom
      </span>
    </div>
  );
}
