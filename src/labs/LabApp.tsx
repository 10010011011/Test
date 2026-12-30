"use client";

import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { C3L_VERSION } from "../lang/c3l";
import {
  lang, parseSmiles, compileSmarts, solveHuckel, isomerLab, groupIsomers, stereoFor, stereoCounts,
  depict, conformer, layout2D, resonanceLab, effectsLab, effectsContexts,
  type IsomerSet, type GroupMode, type ResonanceResult, type ResonanceMode, type EffectsResult, type EffectKind,
} from "../core/labs";
import { MolSvg, Mol3D } from "./MolViews";
import { ReactionsLab, SpectroscopyLab, HybridAiLab, C3LStudioLab } from "./ResearchLabs";
import { KitsuneTeach } from "./KitsuneTeach";

export type LabId = "isomerism" | "resonance" | "effects" | "reactions" | "spectroscopy" | "ai" | "c3l";
export interface LabLaunch { lab: LabId; input?: string; label?: string; nonce: number }
export const LABS: { id: LabId; title: string; icon: string; blurb: string; color: string }[] = [
  { id: "isomerism", title: "Isomerism", icon: "🧩", blurb: "Every constitutional isomer of a formula, stereoisomers with wedges, axial chirality and 3D conformers", color: "#8B5CF6" },
  { id: "resonance", title: "Resonance", icon: "⇌", blurb: "Curved-arrow contributors, ranked — charges, radicals, ring shifts and Hückel π-orbitals", color: "#E07B5A" },
  { id: "effects", title: "Electron effects", icon: "⚡", blurb: "Compare 2–8 species: resonance, inductive, hyperconjugation, hybridization, sterics", color: "#4DB89E" },
  { id: "reactions", title: "Reactions & Tautomers", icon: "⚗️", blurb: "C3L v2.2 σ/π elementary mechanisms, FMO Fukui selectivity and Boltzmann tautomerism", color: "#D97706" },
  { id: "spectroscopy", title: "Spectroscopy & Retrosyn", icon: "🔬", blurb: "Symmetry-exact ¹³C & ¹H NMR, declarative FT-IR, HRMS isotopic envelopes & retrosynthesis", color: "#0EA5E9" },
  { id: "ai", title: "Hybrid ChemAI", icon: "🧠", blurb: "Pre-trained MoleculeNet QSAR/ADMET ensemble (90% conformal intervals) + SELFIES molecular designer", color: "#2F6FED" },
  { id: "c3l", title: "C3L v2.2 Studio", icon: "⌘", blurb: "Universal chemistry language IDE, OpenSMILES ⇄ SELFIES ⇄ InChI, SMARTS & formal rule verifier", color: "#5B9BD5" },
];

/* ── small shared mobile-friendly pieces ── */
const card = "min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--sh)]";
const btn = "min-h-[42px] shrink-0 rounded-xl px-4 py-2.5 text-sm font-bold text-white bg-[var(--acc)] active:scale-[.98] transition-transform";
const chip = "min-h-[36px] shrink-0 rounded-full border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-[13px] hover:border-[var(--acc)] active:scale-[.98] transition-transform";

function Notice({ tone, children }: { tone: "error" | "warn" | "info"; children: ReactNode }) {
  const c = tone === "error"
    ? "border-[#e5484d] bg-[#e5484d14]"
    : tone === "warn"
      ? "border-[#d97706] bg-[#d9770614]"
      : "border-[var(--border)] bg-[var(--bg2)]";
  return <div role={tone === "info" ? "status" : "alert"} className={`rounded-xl border px-3.5 py-2.5 text-[13px] leading-relaxed break-words ${c}`}>{children}</div>;
}

function Query({
  value, onChange, onRun, placeholder, action, busy, label,
}: {
  value: string; onChange: (v: string) => void; onRun: () => void; placeholder: string; action: string; busy?: boolean; label: string;
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <input
        type="text"
        aria-label={label}
        value={value}
        placeholder={placeholder}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        onChange={e => onChange(e.target.value)}
        onKeyDown={e => { if (e.key === "Enter") onRun(); }}
        className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-[var(--text)]"
      />
      <button className={`${btn} w-full sm:w-auto`} onClick={onRun} disabled={busy || !value.trim()}>
        {busy ? "Working…" : action}
      </button>
    </div>
  );
}

function Examples({ items, onPick }: { items: string[]; onPick: (s: string) => void }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  return (
    <div ref={boxRef} className="pt-2.5">
      {/* Mobile compact dropdown menu */}
      <div className="relative sm:hidden">
        <button
          type="button"
          onClick={() => setOpen(o => !o)}
          aria-expanded={open}
          className="flex min-h-[38px] w-full items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-[13px] font-medium text-[var(--text2)]"
        >
          <span>Quick examples ({items.length})</span>
          <span className="text-[11px] text-[var(--text3)]">{open ? "▲" : "▼"}</span>
        </button>
        {open ? (
          <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 max-h-60 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-lg">
            <div className="flex flex-wrap gap-1.5">
              {items.map(s => (
                <button
                  key={s}
                  type="button"
                  className={`${chip} lab-mono text-left`}
                  onClick={() => { onPick(s); setOpen(false); }}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
      {/* Tablet/desktop wrapping chips */}
      <div className="hidden flex-wrap gap-1.5 sm:flex">
        {items.map(s => <button key={s} className={`${chip} lab-mono`} onClick={() => onPick(s)}>{s}</button>)}
      </div>
    </div>
  );
}

const Tag = ({ children, color }: { children: ReactNode; color?: string }) => (
  <span
    className="inline-block rounded-md px-1.5 py-0.5 text-[11px] font-semibold leading-tight"
    style={{ background: (color || "#8A867E") + "22", color: color || "var(--text2)" }}
  >
    {children}
  </span>
);

class Boundary extends Component<{ children: ReactNode }, { error: string }> {
  state = { error: "" };
  static getDerivedStateFromError(e: Error) { return { error: e.message || String(e) }; }
  render() {
    return this.state.error
      ? <Notice tone="error"><b>This view could not be drawn.</b> {this.state.error} — go back and try a different input.</Notice>
      : this.props.children;
  }
}

/* ═══ Isomerism ═══ */
function IsomerismLab({ launch }: { launch: LabLaunch }) {
  const [text, setText] = useState(launch.input || "C4H10O");
  const [strained, setStrained] = useState(false);
  const [set, setSet] = useState<IsomerSet | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState(0);
  const [mode, setMode] = useState<GroupMode>("type");
  const [stereoIdx, setStereoIdx] = useState(0);
  const [view, setView] = useState<"2d" | "3d">("2d");
  const [noGL, setNoGL] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const inspectorRef = useRef<HTMLElement>(null);

  const run = useCallback((q: string, incl: boolean) => {
    if (!q.trim()) return;
    setBusy(true); setError("");
    setTimeout(() => {
      try {
        const s = isomerLab(q, { includeStrained: incl });
        setSet(s); setSel(s.selected); setStereoIdx(-1); setOpen({});
      } catch (e) { setSet(null); setError((e as Error).message); }
      setBusy(false);
    }, 30);
  }, []);

  useEffect(() => {
    run(launch.input || "C4H10O", false);
    if (launch.input) setText(launch.label || launch.input);
  }, [launch.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const groups = useMemo(() => (set ? groupIsomers(set, sel, mode) : []), [set, sel, mode]);
  const pics = useMemo(() => new Map((set ? set.isomers : []).map(r => [r.id, depict(r.mol)])), [set]);
  const sc = useMemo(() => (set ? stereoCounts(set) : null), [set]);
  const rec = set ? set.isomers[sel] : null;
  const stereo = useMemo(() => (rec ? stereoFor(rec) : null), [rec]);
  const si = useMemo(() => {
    if (!stereo || !stereo.isomers.length) return 0;
    if (stereoIdx >= 0 && stereoIdx < stereo.isomers.length) return stereoIdx;
    const hint = set && set.selected === sel ? set.stereoHint : undefined;
    const k = hint ? stereo.isomers.findIndex(i => i.label.replace(/\d/g, "") === hint) : -1;
    return k >= 0 ? k : 0;
  }, [stereo, stereoIdx, set, sel]);
  const iso = stereo && stereo.isomers[si];
  const pic = useMemo(() => (rec && stereo && iso ? depict(rec.mol, stereo.units, iso.signs) : rec ? depict(rec.mol) : null), [rec, stereo, iso]);
  const conf = useMemo(() => (rec && view === "3d" ? conformer(rec.mol, stereo ? stereo.units : [], iso ? iso.signs : []) : null), [rec, stereo, iso, view]);

  const handleSelectIsomer = (id: number) => {
    setSel(id);
    setStereoIdx(-1);
    if (typeof window !== "undefined" && window.innerWidth < 1024 && inspectorRef.current) {
      inspectorRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  };

  return (
    <div className="space-y-4">
      <div className={`${card} p-3.5 sm:p-4`}>
        <Query
          label="Molecular formula, condensed formula or name"
          value={text}
          onChange={setText}
          onRun={() => run(text, strained)}
          placeholder="C4H10O · (CH3)3COH · EtOAc · butan-2-ol"
          action="Find isomers"
          busy={busy}
        />
        <Examples
          items={["C4H10O", "nitrophenol", "C6H5NO3", "xylene", "C5H10", "C3H6O", "(CH3)3COH", "C₄H₉Cl", "2,3-dichlorobutane", "but-2-ene", "penta-2,3-diene", "tartaric acid", "C6H6"]}
          onPick={s => { setText(s); run(s, strained); }}
        />
        <label className="mt-2.5 flex items-start gap-2.5 text-[12.5px] leading-snug text-[var(--text2)] sm:items-center sm:text-[13px]">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 shrink-0 sm:mt-0"
            checked={strained}
            onChange={e => { setStrained(e.target.checked); run(text, e.target.checked); }}
          />
          <span>Include structures that cannot be isolated (small-ring alkynes and allenes, bridgehead double bonds)</span>
        </label>
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {set && rec ? (
        <>
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
            <div className="min-w-0">
              <h2 className="text-lg font-bold sm:text-xl">
                <span className="lab-mono">{set.formula}</span> — {set.total} constitutional isomer{set.total === 1 ? "" : "s"}
                {sc && sc.total !== set.total ? <span className="text-sm font-semibold text-[var(--text2)] sm:text-base"> · {sc.total} counting stereoisomers</span> : null}
              </h2>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--text2)] sm:text-[13px]">
                {set.inputKind === "structure"
                  ? `Input read as ${rec.display}${set.resolvedAs && set.resolvedAs !== rec.display ? ` (${set.resolvedAs})` : ""}; it is the selected molecule.`
                  : `Molecular formula${set.resolvedAs ? `; ${set.resolvedAs} is preselected` : ""}. Tap a structure to select it.`}
                {set.hiddenStrained ? ` ${set.hiddenStrained} non-isolable structure${set.hiddenStrained === 1 ? " is" : "s are"} hidden.` : ""}
                {set.note ? ` Name parser: ${set.note}.` : ""}
              </p>
            </div>
            <label className="flex items-center justify-between gap-2 text-[13px] font-semibold sm:justify-start">
              <span className="shrink-0">Group by</span>
              <select aria-label="Group by" value={mode} onChange={e => setMode(e.target.value as GroupMode)} className="min-h-[40px] flex-1 sm:flex-initial">
                <option value="type">Isomer type (vs. selected)</option>
                <option value="group">Principal group</option>
                <option value="rings">Ring count</option>
                <option value="skeleton">Carbon skeleton</option>
                <option value="none">None</option>
              </select>
            </label>
          </div>
          {set.limit ? <Notice tone="warn"><b>Search limit reached.</b> {set.limit}</Notice> : null}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
            <aside ref={inspectorRef} className={`${card} order-first h-fit space-y-3 p-3.5 sm:p-4 lg:order-last lg:sticky lg:top-24`}>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text3)]">Selected molecule</div>
                <h3 className="mt-0.5 break-words text-base font-bold leading-tight sm:text-lg">
                  {stereo && iso && stereo.isomers.length > 1 ? stereo.names[si] : rec.display}
                </h3>
                <p className="mt-1 break-words text-[12.5px] text-[var(--text2)]">
                  {rec.common && rec.common !== rec.name ? `${rec.common} · ` : ""}
                  {rec.principal.label} · {rec.rings} ring{rec.rings === 1 ? "" : "s"} · <span className="lab-mono break-all">{rec.smiles}</span>
                </p>
                {!rec.name ? <p className="mt-1 text-[12px] text-[var(--text3)]">No systematic name is generated for this ring system or functional class; it is identified by its structure.</p> : null}
              </div>
              <div className="flex gap-1.5" role="tablist" aria-label="View">
                {(["2d", "3d"] as const).map(v => (
                  <button
                    key={v}
                    role="tab"
                    aria-selected={view === v}
                    onClick={() => { setView(v); setNoGL(false); }}
                    className={`${chip} flex-1 sm:flex-initial ${view === v ? "!border-[var(--acc)] !bg-[var(--acc)] !text-white font-semibold" : ""}`}
                  >
                    {v === "2d" ? "2D wedges" : "3D conformer"}
                  </button>
                ))}
              </div>
              {view === "3d" && conf && !noGL
                ? <Mol3D conf={conf} height={220} onFail={() => setNoGL(true)} />
                : pic
                  ? <div className="rounded-xl bg-[var(--bg2)] p-2"><MolSvg d={pic} height={195} title={rec.display} /></div>
                  : null}
              {view === "3d" && (!conf || noGL) ? (
                <Notice tone="info">{noGL ? "WebGL is not available here" : "No 3D conformer could be built with this configuration"} — showing the 2D drawing instead.</Notice>
              ) : null}
              {stereo ? (
                <div>
                  <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text3)]">
                    Stereoisomers · {stereo.isomers.length || "—"}
                  </div>
                  {stereo.limit ? (
                    <Notice tone="warn">{stereo.limit}</Notice>
                  ) : stereo.isomers.length <= 1 ? (
                    <p className="text-[13px] text-[var(--text2)]">No stereocentre or stereogenic double bond: this constitution is a single compound.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {stereo.isomers.map((s, k) => (
                        <button
                          key={k}
                          onClick={() => setStereoIdx(k)}
                          aria-pressed={k === si}
                          className={`block min-h-[40px] w-full rounded-xl border px-3 py-2 text-left text-[13px] ${k === si ? "border-[var(--acc)] bg-[var(--bg2)] font-semibold" : "border-[var(--border)]"}`}
                        >
                          <span className="break-words">{stereo.names[k]}</span>
                          <span className="ml-2 inline-flex gap-1 align-middle">
                            <Tag color={s.chiral ? "#8B5CF6" : "#4DB89E"}>{s.chiral ? "chiral" : "achiral"}</Tag>
                          </span>
                        </button>
                      ))}
                      <p className="pt-1 text-[12px] leading-relaxed text-[var(--text3)]">
                        {stereo.units.filter(u => u.kind === "center").length} stereocentre(s), {stereo.units.filter(u => u.kind === "bond").length} stereogenic double bond(s)
                        {stereo.units.some(u => u.kind === "axis") ? `, ${stereo.units.filter(u => u.kind === "axis").length} chiral axis (Ra/Sa)` : ""}. Symmetry-equivalent assignments are merged, so meso forms appear once.
                      </p>
                    </div>
                  )}
                  {stereo.notes.map(n => <p key={n} className="mt-1 text-[12px] text-[var(--text3)]">{n}</p>)}
                </div>
              ) : null}
            </aside>

            <div className="min-w-0 space-y-4">
              {groups.map(g => {
                const all = open[g.id] || g.items.length <= 24, items = all ? g.items : g.items.slice(0, 24);
                return (
                  <section key={g.id}>
                    <div className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <h3 className="text-[15px] font-bold">{g.label}</h3>
                      <span className="text-xs text-[var(--text3)]">{g.items.length}{g.description ? ` · ${g.description}` : ""}</span>
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-4">
                      {items.map(r => (
                        <button
                          key={r.id}
                          onClick={() => handleSelectIsomer(r.id)}
                          aria-pressed={r.id === sel}
                          className={`${card} p-2.5 text-left transition-colors ${r.id === sel ? "!border-[var(--acc)] ring-2 ring-[var(--acc)]" : "hover:border-[var(--acc)]"}`}
                        >
                          <MolSvg d={pics.get(r.id)!} height={84} title={r.display} />
                          <div className="mt-1 break-words text-[12.5px] font-semibold leading-snug">{r.name || r.common || r.principal.label}</div>
                          {r.common && r.name && r.common !== r.name ? <div className="break-words text-[11px] text-[var(--text3)]">{r.common}</div> : null}
                          {!r.name ? <div className="lab-mono break-all text-[10.5px] text-[var(--text3)]">{r.smiles}</div> : null}
                          {r.tags.length || (sc && (sc.perIsomer.get(r.id) || 1) > 1) ? (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {sc && (sc.perIsomer.get(r.id) || 1) > 1 ? <Tag color="#8B5CF6">{sc.perIsomer.get(r.id)} stereoisomers</Tag> : null}
                              {r.tags.map(t => <Tag key={t} color="#d97706">{t}</Tag>)}
                            </div>
                          ) : null}
                        </button>
                      ))}
                    </div>
                    {!all ? <button className={`${chip} mt-2`} onClick={() => setOpen(o => ({ ...o, [g.id]: true }))}>Show all {g.items.length}</button> : null}
                  </section>
                );
              })}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

/* ═══ Resonance ═══ */
const WEIGHT: Record<string, string> = { major: "#2f9e6e", significant: "#d97706", minor: "#8A867E" };
function ResonanceLab({ launch }: { launch: LabLaunch }) {
  const [text, setText] = useState(launch.input ? launch.label || launch.input : "benzyl cation");
  const [resMode, setResMode] = useState<ResonanceMode>("standard");
  const [res, setRes] = useState<ResonanceResult | null>(null);
  const [error, setError] = useState("");
  const [minor, setMinor] = useState(false);
  const [pick, setPick] = useState(0);
  const run = useCallback((q: string, m: ResonanceMode = "standard") => {
    if (!q.trim()) return;
    try { setRes(resonanceLab(q, m)); setError(""); setPick(0); }
    catch (e) { setRes(null); setError((e as Error).message); }
  }, []);
  useEffect(() => { run(launch.input || "benzyl cation", resMode); }, [launch.nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  const pos = useMemo(() => (res ? layout2D(res.contributors[0].mol) : []), [res]);
  const pics = useMemo(() => (res ? res.contributors.map(c => depict(c.mol, [], [], pos)) : []), [res, pos]);
  const shown = res ? res.contributors.filter(c => minor || c.weight !== "minor" || c.isInput) : [];
  const hiddenMinor = res ? res.contributors.length - res.contributors.filter(c => c.weight !== "minor" || c.isInput).length : 0;
  const cur = res ? res.contributors[pick] || res.contributors[0] : null;
  return (
    <div className="space-y-4">
      <div className={`${card} p-3.5 sm:p-4`}>
        <Query
          label="Name, charged formula or SMILES"
          value={text}
          onChange={setText}
          onRun={() => run(text, resMode)}
          placeholder="o-nitrophenol · phenol · nitrobenzene · NO3- · allyl cation"
          action="Draw contributors"
        />
        <Examples
          items={["o-nitrophenol", "p-nitrophenol", "m-nitrophenol", "phenol", "nitrobenzene", "aniline", "benzene", "acetate", "NO3-", "CO3 2-", "allyl cation", "benzyl cation", "phenoxide", "benzaldehyde", "naphthalene", "pyrrole"]}
          onPick={s => { setText(s); run(s, resMode); }}
        />
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[12px] text-[var(--text2)]">
          <span className="font-semibold text-[var(--text3)]">Mode:</span>
          {(["standard", "exhaustive"] as const).map(m => (
            <button
              key={m}
              type="button"
              onClick={() => { setResMode(m); run(text, m); }}
              className={`min-h-[32px] rounded-lg border px-2.5 py-1 text-[12px] font-semibold transition-colors ${
                resMode === m
                  ? "border-[var(--acc)] bg-[var(--acc)] text-white"
                  : "border-[var(--border)] bg-[var(--bg)] text-[var(--text2)] hover:border-[var(--acc)]"
              }`}
            >
              {m === "standard" ? "Standard (canonical)" : "Exhaustive (all formal)"}
            </button>
          ))}
        </div>
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {res && cur ? (
        <>
          <div>
            <h2 className="break-words text-lg font-bold sm:text-xl">
              {res.name || res.input} <span className="lab-mono text-base font-medium text-[var(--text2)]">{res.formula}</span>
            </h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--text2)] sm:text-[13px]">
              {res.message}. Net charge {res.netCharge > 0 ? "+" : ""}{res.netCharge}. Every contributor has the same atoms, attached hydrogens and σ-bonds; only π bonds, lone pairs and unpaired electrons move.{res.note ? ` ${res.note}` : ""}
            </p>
            {res.relatedIsomers && res.relatedIsomers.length ? (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[12px] font-semibold text-[var(--text3)]">Isomers:</span>
                {res.relatedIsomers.map(iso => (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => { setText(iso); run(iso, resMode); }}
                    className={`${chip} lab-mono !min-h-[32px] !py-1 !text-[12px]`}
                  >
                    {iso}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          {res.limit ? <Notice tone="warn"><b>Search limit reached.</b> {res.limit}</Notice> : null}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="min-w-0">
              <div className="grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2 sm:grid-cols-3">
                {shown.map(c => (
                  <button
                    key={c.id}
                    onClick={() => setPick(c.id)}
                    aria-pressed={c.id === cur.id}
                    className={`${card} p-2.5 text-left ${c.id === cur.id ? "!border-[var(--acc)] ring-2 ring-[var(--acc)]" : "hover:border-[var(--acc)]"}`}
                  >
                    <MolSvg d={pics[c.id]} height={104} title={c.smiles} />
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <Tag color={WEIGHT[c.weight]}>{c.weight}</Tag>
                      {c.isInput ? <Tag>as entered</Tag> : null}
                      <span className="text-[11px] text-[var(--text3)]">#{c.id + 1}</span>
                    </div>
                  </button>
                ))}
              </div>
              {hiddenMinor ? (
                <button className={`${chip} mt-3`} onClick={() => setMinor(m => !m)}>
                  {minor ? "Hide" : "Show"} {hiddenMinor} minor contributor{hiddenMinor === 1 ? "" : "s"}
                </button>
              ) : null}
            </div>
            <aside className="min-w-0 space-y-3">
              <div className={`${card} p-3.5 sm:p-4`}>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text3)]">
                  Resonance hybrid (average of the major contributors)
                </div>
                <div className="mt-2 rounded-xl bg-[var(--bg2)] p-2">
                  <MolSvg d={pics[0]} height={150} fractional={res.hybrid} title="resonance hybrid" />
                </div>
                <p className="mt-2 text-[12px] text-[var(--text3)]">Dashed lines are partial π bonds; δ marks a fractional formal charge.</p>
                {(() => {
                  const hmo = solveHuckel(res.contributors[0].mol);
                  return hmo.totalPiElectrons > 0 ? (
                    <div className="lab-mono mt-2 border-t border-[var(--border)] pt-2 text-[11.5px] text-[var(--text2)]">
                      Hückel MO: {hmo.totalPiElectrons} πe⁻ · DE_π = {hmo.delocalizationEnergy} |β|{hmo.homoLumoGap !== null ? ` · Gap = ${hmo.homoLumoGap} |β|` : ""}
                    </div>
                  ) : null;
                })()}
              </div>
              <div className={`${card} p-3.5 sm:p-4`}>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[15px] font-bold">Contributor #{cur.id + 1}</h3>
                  <Tag color={WEIGHT[cur.weight]}>{cur.weight}</Tag>
                </div>
                <p className="lab-mono mt-1 break-all text-[12px] text-[var(--text2)]">{cur.smiles}</p>
                <p className="mt-2 text-[13px] leading-relaxed">
                  {cur.via ? <>Reached from #{(cur.from ?? 0) + 1} by: <b>{cur.via}</b>.</> : "This is the structure as it was entered."}
                </p>
                <table className="mt-2 !text-[12.5px]">
                  <thead><tr><th>Criterion (most important first)</th><th className="!text-right">Value</th></tr></thead>
                  <tbody>
                    {cur.criteria.map(c => (
                      <tr key={c.label}>
                        <td>{c.label}</td>
                        <td className="lab-mono whitespace-nowrap !text-right">{Math.round(c.value * 100) / 100}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <ul className="mt-2 list-disc space-y-0.5 pl-5 text-[12.5px] text-[var(--text2)]">
                  {cur.reasons.map(r => <li key={r}>{r}</li>)}
                </ul>
                <p className="mt-2 text-[12px] text-[var(--text3)]">
                  Ranking is qualitative: complete shells, then fewer charges, ring conjugation, charge placement by electronegativity, and substitution.
                </p>
              </div>
            </aside>
          </div>
        </>
      ) : null}
    </div>
  );
}

/* ═══ Electron effects ═══ */
const FX: Record<EffectKind, string> = { resonance: "#8B5CF6", inductive: "#2f6fed", hyperconjugation: "#0f9d8a", hybridization: "#d97706", branching: "#d6409f", steric: "#64748b", other: "#8A867E" };
const SETS: [string, string[]][] = [
  ["Alkyl carbocations", ["methyl cation", "ethyl cation", "isopropyl cation", "tert-butyl cation"]],
  ["Delocalised cations", ["allyl cation", "benzyl cation", "tropylium", "vinyl cation", "methoxymethyl cation"]],
  ["Haloacetic acids", ["acetic acid", "chloroacetic acid", "dichloroacetic acid", "trichloroacetic acid", "trifluoroacetic acid"]],
  ["O–H acids", ["ethanol", "tert-butanol", "phenol", "p-nitrophenol", "acetic acid", "water"]],
  ["C–H acidity", ["ethane", "ethylene", "acetylene"]],
  ["Nitrogen bases", ["ammonia", "methylamine", "trimethylamine", "aniline", "pyridine", "pyrrole"]],
  ["Substituted benzenes", ["anisole", "toluene", "benzene", "chlorobenzene", "nitrobenzene", "tert-butylbenzene"]],
  ["Mismatch (rejected)", ["ethanol", "tert-butyl cation"]],
];
function EffectsLab({ launch }: { launch: LabLaunch }) {
  const [items, setItems] = useState<string[]>(launch.input ? [launch.label || launch.input, ""] : SETS[0][1]);
  const [ctx, setCtx] = useState("auto");
  const [res, setRes] = useState<EffectsResult | null>(null);
  const [error, setError] = useState("");
  const contexts = useMemo(() => effectsContexts(), []);
  const run = useCallback((list: string[], c: string) => {
    try { setRes(effectsLab(list, c)); setError(""); }
    catch (e) { setRes(null); setError((e as Error).message); }
  }, []);
  useEffect(() => { if (!launch.input) run(SETS[0][1], "auto"); }, [launch.nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  const filled = items.filter(s => s.trim()).length;
  const word = res ? ({ carbocations: "stability", acids: "acidity", bases: "basicity", arenes: "ring electron density" } as Record<string, string>)[res.context.id] || "the property" : "";
  return (
    <div className="space-y-4">
      <div className={`${card} p-3.5 sm:p-4`}>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {items.map((v, i) => (
            <div key={i} className="flex gap-1.5">
              <input
                type="text"
                aria-label={`Species ${i + 1}`}
                value={v}
                placeholder={`Species ${i + 1}: name, formula or SMILES`}
                spellCheck={false}
                autoCapitalize="off"
                onChange={e => setItems(a => a.map((x, k) => (k === i ? e.target.value : x)))}
                onKeyDown={e => { if (e.key === "Enter") run(items, ctx); }}
                className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-[var(--text)]"
              />
              <button
                aria-label={`Remove species ${i + 1}`}
                disabled={items.length <= 2}
                onClick={() => setItems(a => a.filter((_, k) => k !== i))}
                className="min-h-[42px] min-w-[42px] shrink-0 rounded-xl border border-[var(--border)] px-3 text-[var(--text2)]"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="flex flex-wrap items-center gap-2">
            <button className={chip} disabled={items.length >= 8} onClick={() => setItems(a => [...a, ""])}>
              + Add species ({items.length}/8)
            </button>
            <label className="flex flex-1 items-center gap-2 text-[13px] font-semibold sm:flex-initial">
              <span className="shrink-0">Context</span>
              <select
                aria-label="Comparison context"
                value={ctx}
                onChange={e => { setCtx(e.target.value); if (filled >= 2) run(items, e.target.value); }}
                className="min-h-[40px] min-w-0 flex-1 sm:flex-initial"
              >
                <option value="auto">Auto-detect</option>
                {contexts.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            </label>
          </div>
          <button className={`${btn} w-full sm:ml-auto sm:w-auto`} onClick={() => run(items, ctx)} disabled={filled < 1}>
            Compare
          </button>
        </div>
        <div className="lab-scroll flex gap-1.5 overflow-x-auto pb-1 pt-3">
          {SETS.map(([name, list]) => (
            <button key={name} className={chip} onClick={() => { setItems(list); setCtx("auto"); run(list, "auto"); }}>
              {name}
            </button>
          ))}
        </div>
      </div>
      {error ? <Notice tone="error"><b>Comparison not possible.</b> {error}</Notice> : null}
      {res ? (
        <>
          <div>
            <h2 className="text-lg font-bold sm:text-xl">{res.context.title}</h2>
            <p className="mt-1 break-words text-[13.5px] font-semibold sm:text-[14px]">{res.summary}</p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--text2)] sm:text-[13px]">
              Scale: {res.context.scale}. {res.caution}{res.alternatives.length ? ` These species could also be compared as: ${res.alternatives.join(", ")}.` : ""}
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {res.ranking.map((r, i) => (
              <article key={r.input} className={`${card} p-3.5 sm:p-4`}>
                <div className="flex items-start gap-2.5 sm:gap-3">
                  <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--acc)] text-sm font-bold text-white" aria-label={`Rank ${i + 1}`}>
                    {i + 1}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="break-words text-[15px] font-bold leading-tight sm:text-[16px]">{r.label}</h3>
                    <p className="lab-mono break-all text-[11.5px] text-[var(--text3)] sm:text-[12px]">{r.formula} · {r.smiles}</p>
                    {r.note ? <p className="text-[12px] text-[var(--text3)]">Name parser: {r.note}</p> : null}
                  </div>
                  <div className="lab-mono shrink-0 rounded-lg bg-[var(--bg2)] px-2 py-1 text-[12.5px] font-bold sm:text-[13px]">
                    {r.valueText}
                  </div>
                </div>
                <div className="mx-auto mt-2 max-w-[260px]"><MolSvg d={depict(r.mol)} height={96} title={r.label} /></div>
                <ul className="mt-2.5 space-y-2 sm:space-y-1.5">
                  {r.effects.map((e, k) => (
                    <li key={k} className="flex flex-col gap-1 rounded-lg bg-[var(--bg)]/60 p-2 text-[12.5px] leading-snug sm:flex-row sm:items-start sm:gap-2 sm:bg-transparent sm:p-0 sm:text-[13px]">
                      <div className="flex items-center justify-between sm:w-[118px] sm:shrink-0">
                        <Tag color={FX[e.effect]}>{e.effect}</Tag>
                        <span
                          className="text-[12px] font-bold sm:hidden"
                          style={{ color: e.direction === "raises" ? "#2f9e6e" : e.direction === "lowers" ? "#e5484d" : "var(--text3)" }}
                        >
                          {e.direction === "raises" ? "▲" : e.direction === "lowers" ? "▼" : "•"}
                        </span>
                      </div>
                      <span className="min-w-0 flex-1 break-words">
                        {e.text}{e.value !== undefined ? <span className="lab-mono text-[var(--text3)]"> ({e.value > 0 ? "+" : ""}{e.value})</span> : null}
                      </span>
                      <span
                        className="hidden shrink-0 text-[12px] font-bold sm:inline"
                        style={{ color: e.direction === "raises" ? "#2f9e6e" : e.direction === "lowers" ? "#e5484d" : "var(--text3)" }}
                        title={e.direction === "neutral" ? "no net effect" : `${e.direction} ${word}`}
                      >
                        {e.direction === "raises" ? "▲" : e.direction === "lowers" ? "▼" : "•"}
                      </span>
                    </li>
                  ))}
                </ul>
                {r.reference ? <p className="mt-2 border-t border-[var(--border)] pt-2 text-[12px] text-[var(--text3)]">Reference: {r.reference}</p> : null}
              </article>
            ))}
          </div>
          <p className="text-[12px] text-[var(--text3)]">▲ raises {word} · ▼ lowers {word} · • no net effect</p>
        </>
      ) : null}
    </div>
  );
}

/* ═══ diagnostics: the C3L v2.2 self-tests & formal conservation verifier, run live ═══ */
function Diagnostics({ onClose }: { onClose: () => void }) {
  const results = useMemo(() => lang.runTests(), []);
  const ver = useMemo(() => lang.verify(
    sm => { try { parseSmiles(sm); return null; } catch (e) { return (e as Error).message; } },
    pat => { try { compileSmarts(pat); return null; } catch (e) { return (e as Error).message; } },
  ), []);
  const pass = results.filter(r => r.ok).length;
  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/45 p-0 sm:place-items-center sm:p-4" role="dialog" aria-modal="true" aria-label="C3L diagnostics" onClick={onClose}>
      <div
        className={`${card} max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-b-none p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:rounded-2xl sm:p-5`}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold sm:text-lg">C3L {C3L_VERSION} runtime</h2>
          <button className={chip} onClick={onClose}>Close</button>
        </div>
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--text2)] sm:text-[13px]">
          {lang.modules.size} modules · {lang.compoundList.length} curated compounds ({lang.compounds.size} names) · {lang.rules.length} resonance rules · {lang.reactions.length} reaction rules · {lang.substructures.length} SMARTS substructures · {lang.kind("spectrum").length} IR modes · {lang.kind("retrosyn").length} retrosyn transforms
        </p>
        <p className="mt-2.5 text-[13px] font-semibold" style={{ color: ver.ok ? "#2f9e6e" : "#e5484d" }}>
          {ver.ok ? "✓ Formal verifier: 0 electron, charge or SMARTS violations" : `✗ ${ver.issues.length} verification issue(s)`}
        </p>
        <p className="mt-2 text-[14px] font-semibold" style={{ color: pass === results.length ? "#2f9e6e" : "#e5484d" }}>
          {pass}/{results.length} language self-tests pass
        </p>
        <ul className="mt-2 space-y-1.5 text-[13px]">
          {results.map(r => (
            <li key={r.name}>
              <span style={{ color: r.ok ? "#2f9e6e" : "#e5484d" }}>{r.ok ? "✓" : "✗"}</span> {r.name}
              {r.failures.map(f => <div key={f} className="lab-mono pl-5 text-[11.5px] text-[#e5484d]">{f}</div>)}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function LabApp({ launch, onClose, onSwitch }: { launch: LabLaunch; onClose: () => void; onSwitch: (lab: LabId) => void }) {
  const [diag, setDiag] = useState(false);
  const [teach, setTeach] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  const meta = LABS.find(l => l.id === launch.lab) || LABS[0];

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { if (teach) setTeach(false); else if (diag) setDiag(false); else onClose(); } };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [diag, teach, onClose]);

  useEffect(() => {
    const activeBtn = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    activeBtn?.scrollIntoView?.({ behavior: "smooth", block: "nearest", inline: "center" });
  }, [launch.lab]);

  return (
    <div className="lab-root fixed inset-0 z-30 overflow-y-auto bg-[var(--bg)]" style={{ ["--acc" as string]: meta.color }}>
      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--surface)]/95 px-3 pb-2 pt-[max(0.45rem,env(safe-area-inset-top))] backdrop-blur-xs">
        <div className="mx-auto flex max-w-6xl flex-col gap-1.5 xl:flex-row xl:items-center xl:gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="min-h-[38px] shrink-0 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-[var(--text2)] hover:bg-[var(--bg2)] active:scale-95"
            >
              ← Back
            </button>
            <div className="mr-auto flex min-w-0 items-center gap-2 text-[14.5px] font-bold sm:text-[15px]">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--acc)]" />
              <span className="truncate">Organic Chemistry Lab</span>
            </div>
            <button
              type="button"
              onClick={() => setTeach(true)}
              className={`${chip} !min-h-[34px] !px-2.5 !py-1 !text-[12px] xl:hidden`}
              title="Teaching mode (Kitsune guide)"
              aria-label="Teaching mode"
            >
              📚
            </button>
            <button
              onClick={() => setDiag(true)}
              className={`${chip} !min-h-[34px] !px-2.5 !py-1 !text-[12px] xl:hidden`}
              title="Run the C3L v2.2 self-tests & verifier"
            >
              C3L ✓
            </button>
          </div>
          <div className="relative md:hidden">
            <button
              type="button"
              aria-haspopup="listbox"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(o => !o)}
              className="flex min-h-[42px] w-full items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-left text-[14px] font-semibold text-[var(--text)]"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: meta.color }} />
                <span className="truncate">{meta.icon} {meta.title}</span>
              </span>
              <span className="shrink-0 text-[12px] text-[var(--text2)]">{menuOpen ? "▲" : "▼"}</span>
            </button>
            {menuOpen ? (
              <div
                role="listbox"
                aria-label="Choose chemistry lab"
                className="absolute left-0 right-0 top-[calc(100%+6px)] z-40 max-h-[65vh] overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-[var(--shl)]"
              >
                {LABS.map(l => (
                  <button
                    key={l.id}
                    type="button"
                    role="option"
                    aria-selected={l.id === launch.lab}
                    onClick={() => { setMenuOpen(false); onSwitch(l.id); }}
                    className={`flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors ${l.id === launch.lab ? "bg-[var(--bg2)] font-semibold" : "hover:bg-[var(--bg)]"}`}
                  >
                    <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: l.color }} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13.5px] text-[var(--text)]">{l.icon} {l.title}</span>
                      <span className="block text-[11.5px] font-normal text-[var(--text2)]">{l.blurb}</span>
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <nav
            ref={navRef}
            className="lab-scroll hidden flex-nowrap gap-1.5 overflow-x-auto py-0.5 md:flex xl:ml-auto"
            aria-label="Labs"
          >
            {LABS.map(l => (
              <button
                key={l.id}
                onClick={() => onSwitch(l.id)}
                aria-current={l.id === launch.lab ? "page" : undefined}
                className={`${chip} !min-h-[34px] !px-3 !py-1 text-[12.5px] sm:!text-[13px] ${l.id === launch.lab ? "!border-[var(--acc)] !bg-[var(--acc)] !text-white font-semibold" : ""}`}
              >
                {l.title}
              </button>
            ))}
          </nav>
          <div className="hidden items-center gap-1.5 xl:inline-flex">
            <button
              type="button"
              onClick={() => setTeach(true)}
              className={chip}
              title="Teaching mode (Kitsune guide)"
              aria-label="Teaching mode"
            >
              📚 Teach
            </button>
            <button
              onClick={() => setDiag(true)}
              className={chip}
              title="Run the C3L v2.2 self-tests & verifier"
            >
              C3L v2.2 ✓
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-3 pb-[max(4.5rem,calc(env(safe-area-inset-bottom)+3rem))] pt-3.5 sm:px-4 sm:pt-4">
        <Boundary key={launch.nonce}>
          {launch.lab === "isomerism" ? <IsomerismLab launch={launch} />
            : launch.lab === "resonance" ? <ResonanceLab launch={launch} />
            : launch.lab === "effects" ? <EffectsLab launch={launch} />
            : launch.lab === "reactions" ? <ReactionsLab launch={launch} />
            : launch.lab === "spectroscopy" ? <SpectroscopyLab launch={launch} />
            : launch.lab === "ai" ? <HybridAiLab launch={launch} />
            : <C3LStudioLab launch={launch} />}
        </Boundary>
      </main>
      {diag ? <Diagnostics onClose={() => setDiag(false)} /> : null}
      {teach ? <KitsuneTeach lab={launch.lab} onClose={() => setTeach(false)} /> : null}
    </div>
  );
}
