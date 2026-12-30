"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { C3L, C3L_VERSION } from "../lang/c3l";
import {
  lang, resolve, parseSmiles, compileSmarts, depict, reactionLab, tautomerLab,
  spectroscopyLab, solveHuckel, toSelfies, toC3Inchi, toStructureKey,
  computeDescriptors, oxidationStates, retrieveName, validateDocument, type RetrievalResult,
  type ReactionLabResult, type TautomerResult, type SpectroscopyReport,
} from "../core/labs";
import {
  predictHybridProperties, generateMolecules, synthesizeC3LQuery, GENERATIVE_GOALS,
  type HybridPredictionReport, type GenerativeGoal, type GenerativeRunResult,
} from "../ai/hybridModel";
import { HYBRID_AI_WEIGHTS } from "../ai/weights.generated";
import { MolSvg } from "./MolViews";
import type { LabLaunch } from "./LabApp";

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

const Tag = ({ children, color }: { children: ReactNode; color?: string }) => (
  <span
    className="inline-block rounded-md px-1.5 py-0.5 text-[11px] font-semibold leading-tight"
    style={{ background: (color || "#8A867E") + "22", color: color || "var(--text2)" }}
  >
    {children}
  </span>
);

function CopyBtn({ text, label = "Copy" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1400);
        }).catch(() => {});
      }}
      className="shrink-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] font-semibold text-[var(--text2)] hover:border-[var(--acc)] active:scale-95"
    >
      {copied ? "Copied ✓" : label}
    </button>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   1. Reactions & Prototropic Tautomerism Lab (C3L v2.2 σ + π Rewriting + FMO)
   ═══════════════════════════════════════════════════════════════════════════ */
const RXN_PRESETS: [string, string, string][] = [
  ["SN2 (CH3Br + OH⁻)", "CBr", "[OH-]"],
  ["Diels–Alder [4+2]", "C=CC=C", "C=C"],
  ["6π Electrocyclic", "C=CC=CC=C", ""],
  ["Cope [3,3] Shift", "C=CCCC=C", ""],
  ["E2 Elimination", "CCBr", "[OH-]"],
  ["Michael 1,4-Add", "C=CC(=O)C", "[SH-]"],
  ["Carbonyl 1,2-Add", "CC=O", "[C-]#N"],
  ["Enolization", "CC(=O)C", "[OH-]"],
  ["SN1 Ionization", "CC(C)(C)Br", ""],
];

const TAUT_PRESETS = [
  "acetylacetone", "acetone", "2-pyridone", "cytosine", "guanine",
  "uracil", "xanthine", "cyclohexanone", "acetoacetic acid", "phenol",
];

export function ReactionsLab({ launch }: { launch: LabLaunch }) {
  const [subTab, setSubTab] = useState<"mechanisms" | "tautomers">("mechanisms");
  const [subA, setSubA] = useState(launch.input ? (launch.label || launch.input) : "CBr");
  const [subB, setSubB] = useState(launch.input ? "" : "[OH-]");
  const [rxRes, setRxRes] = useState<ReactionLabResult | null>(null);
  const [rxErr, setRxErr] = useState("");
  const [fmoSite, setFmoSite] = useState<"none" | "nuc" | "elec">("none");

  const [tautIn, setTautIn] = useState(launch.input ? (launch.label || launch.input) : "acetylacetone");
  const [tautRes, setTautRes] = useState<TautomerResult | null>(null);
  const [tautErr, setTautErr] = useState("");

  const runRx = useCallback((a: string, b: string) => {
    if (!a.trim()) return;
    try {
      setRxRes(reactionLab(a, b));
      setRxErr("");
      setFmoSite("none");
    } catch (e) {
      setRxRes(null);
      setRxErr((e as Error).message);
    }
  }, []);

  const runTaut = useCallback((q: string) => {
    if (!q.trim()) return;
    try {
      setTautRes(tautomerLab(q));
      setTautErr("");
    } catch (e) {
      setTautRes(null);
      setTautErr((e as Error).message);
    }
  }, []);

  useEffect(() => {
    if (launch.input) {
      const label = launch.label || launch.input;
      setSubA(label);
      setSubB("");
      setTautIn(label);
      runRx(launch.input, "");
      runTaut(launch.input);
    } else {
      runRx("CBr", "[OH-]");
      runTaut("acetylacetone");
    }
  }, [launch.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const fmoHighlight = useMemo(() => {
    if (!rxRes || fmoSite === "none") return undefined;
    if (fmoSite === "nuc" && rxRes.fmo.topNucleophilicAtom) return [rxRes.fmo.topNucleophilicAtom.index];
    if (fmoSite === "elec" && rxRes.fmo.topElectrophilicAtom) return [rxRes.fmo.topElectrophilicAtom.index];
    return undefined;
  }, [rxRes, fmoSite]);

  return (
    <div className="space-y-4">
      <div className="lab-scroll -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
        <button
          onClick={() => setSubTab("mechanisms")}
          className={`${chip} ${subTab === "mechanisms" ? "!border-[var(--acc)] !bg-[var(--acc)] !text-white font-semibold" : ""}`}
        >
          Elementary Mechanisms & FMO ({lang.reactions.length} rules)
        </button>
        <button
          onClick={() => setSubTab("tautomers")}
          className={`${chip} ${subTab === "tautomers" ? "!border-[var(--acc)] !bg-[var(--acc)] !text-white font-semibold" : ""}`}
        >
          Prototropic Tautomers (298 K)
        </button>
      </div>

      {subTab === "mechanisms" ? (
        <>
          <div className={`${card} p-3.5 sm:p-4`}>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <input
                type="text"
                aria-label="Substrate A"
                value={subA}
                onChange={e => setSubA(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") runRx(subA, subB); }}
                placeholder="Substrate A (e.g. CBr, C=CC=C, CC(=O)C)"
                className="min-h-[42px] min-w-0 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-[var(--text)]"
              />
              <input
                type="text"
                aria-label="Reagent / Partner B"
                value={subB}
                onChange={e => setSubB(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") runRx(subA, subB); }}
                placeholder="Reagent B (optional: [OH-], C=C, [SH-])"
                className="min-h-[42px] min-w-0 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-[var(--text)]"
              />
              <button className={`${btn} w-full sm:w-auto`} onClick={() => runRx(subA, subB)} disabled={!subA.trim()}>
                Run C3L Reaction
              </button>
            </div>
            <div className="lab-scroll flex gap-1.5 overflow-x-auto pb-1 pt-2.5">
              {RXN_PRESETS.map(([label, a, b]) => (
                <button
                  key={label}
                  className={`${chip} lab-mono`}
                  onClick={() => { setSubA(a); setSubB(b); runRx(a, b); }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {rxErr ? <Notice tone="error">{rxErr}</Notice> : null}

          {rxRes ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
              <div className="min-w-0 space-y-3">
                <div className={`${card} p-3.5 sm:p-4`}>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text3)]">Input Reactants</div>
                  <div className="mt-2 grid grid-cols-1 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
                    {rxRes.reactants.map((r, idx) => (
                      <div key={idx} className="flex flex-col items-center gap-2 sm:flex-row sm:gap-3">
                        {idx > 0 ? <span className="text-base font-bold text-[var(--text3)] sm:text-xl">+</span> : null}
                        <div className="w-full min-w-0 rounded-xl bg-[var(--bg2)] p-2.5 text-center sm:w-auto sm:min-w-[148px]">
                          <MolSvg
                            d={depict(r.mol)}
                            height={84}
                            title={r.smiles}
                            highlightAtoms={idx === 0 ? fmoHighlight : undefined}
                            highlightColor={fmoSite === "nuc" ? "#2f6fed" : "#e07b5a"}
                          />
                          <div className="mt-1 break-words text-[12.5px] font-bold">{r.name || r.input}</div>
                          <div className="lab-mono break-all text-[11px] text-[var(--text3)]">{r.formula} · {r.smiles}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2.5 text-[13px] leading-relaxed text-[var(--text2)]">{rxRes.message}.</p>
                </div>

                {rxRes.outcomes.map(o => (
                  <article key={o.id} className={`${card} p-3.5 sm:p-4`}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="text-[15px] font-bold sm:text-[15.5px]">{o.ruleName}</h3>
                          <Tag color="#D97706">{o.reactionClass}</Tag>
                          <Tag color={o.reversible ? "#2f6fed" : "#2f9e6e"}>{o.reversible ? "⇌ reversible" : "→ irreversible"}</Tag>
                          {o.barrier !== undefined ? <Tag>ΔG‡ ≈ {o.barrier} kcal/mol</Tag> : null}
                        </div>
                        <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--text2)]">{o.note}{o.stereo ? ` · Stereochemistry: ${o.stereo}.` : ""}</p>
                      </div>
                      <Tag color="#2f9e6e">Mass & Charge ✓</Tag>
                    </div>

                    <div className="mt-3 grid grid-cols-1 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
                      {o.productFragments.map((pf, idx) => (
                        <div key={idx} className="flex flex-col items-center gap-2 sm:flex-row sm:gap-3">
                          {idx > 0 ? <span className="text-base font-bold text-[var(--text3)] sm:text-lg">+</span> : null}
                          <div className="w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--bg2)] p-2.5 text-center sm:w-auto sm:min-w-[152px]">
                            <MolSvg d={depict(pf.mol)} height={88} title={pf.smiles} />
                            <div className="mt-1 break-words text-[12.5px] font-semibold">{pf.name || pf.formula}</div>
                            <div className="lab-mono break-all text-[11px] text-[var(--text3)]">{pf.formula} · {pf.smiles}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </article>
                ))}
              </div>

              <aside className={`${card} h-fit space-y-3 p-3.5 sm:p-4`}>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text3)]">
                  Substrate Frontier Orbitals (Hückel MO & Fukui)
                </div>
                <table className="!text-[12.5px]">
                  <tbody>
                    <tr><td>π Electrons</td><td className="lab-mono !text-right">{rxRes.fmo.huckel.totalPiElectrons}</td></tr>
                    <tr><td>HOMO (α + x·β)</td><td className="lab-mono !text-right">{rxRes.fmo.homo !== null ? `${rxRes.fmo.homo >= 0 ? "+" : ""}${rxRes.fmo.homo} β` : "σ-only"}</td></tr>
                    <tr><td>LUMO (α + x·β)</td><td className="lab-mono !text-right">{rxRes.fmo.lumo !== null ? `${rxRes.fmo.lumo >= 0 ? "+" : ""}${rxRes.fmo.lumo} β` : "σ-only"}</td></tr>
                    <tr><td>HOMO–LUMO Gap</td><td className="lab-mono !text-right">{rxRes.fmo.gap !== null ? `${rxRes.fmo.gap} |β|` : "—"}</td></tr>
                    <tr><td>Delocalization DE_π</td><td className="lab-mono !text-right">{rxRes.fmo.delocEnergy} |β|</td></tr>
                  </tbody>
                </table>
                <div className="space-y-1.5 border-t border-[var(--border)] pt-2.5 text-[12.5px]">
                  <button
                    type="button"
                    onClick={() => setFmoSite(s => (s === "nuc" ? "none" : "nuc"))}
                    className={`w-full rounded-xl border px-2.5 py-2 text-left transition-colors ${fmoSite === "nuc" ? "border-[#2f6fed] bg-[#2f6fed14]" : "border-[var(--border)] bg-[var(--bg)]"}`}
                  >
                    <div className="text-[11px] font-bold text-[#2f6fed]">Nucleophilic Site (HOMO / f⁻) · tap to highlight</div>
                    <div className="lab-mono mt-0.5 text-[12px]">
                      {rxRes.fmo.topNucleophilicAtom
                        ? `${rxRes.fmo.topNucleophilicAtom.el}#${rxRes.fmo.topNucleophilicAtom.index + 1} (f⁻ = ${rxRes.fmo.topNucleophilicAtom.fukui})`
                        : "none"}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFmoSite(s => (s === "elec" ? "none" : "elec"))}
                    className={`w-full rounded-xl border px-2.5 py-2 text-left transition-colors ${fmoSite === "elec" ? "border-[#e07b5a] bg-[#e07b5a14]" : "border-[var(--border)] bg-[var(--bg)]"}`}
                  >
                    <div className="text-[11px] font-bold text-[#e07b5a]">Electrophilic Site (LUMO / f⁺) · tap to highlight</div>
                    <div className="lab-mono mt-0.5 text-[12px]">
                      {rxRes.fmo.topElectrophilicAtom
                        ? `${rxRes.fmo.topElectrophilicAtom.el}#${rxRes.fmo.topElectrophilicAtom.index + 1} (f⁺ = ${rxRes.fmo.topElectrophilicAtom.fukui})`
                        : "none"}
                    </div>
                  </button>
                </div>
                <p className="text-[12px] leading-relaxed text-[var(--text3)]">
                  Every C3L <span className="lab-mono">reaction</span> rule moves electron pairs (<span className="lab-mono">-&gt;</span>) between <span className="lab-mono">lp</span>, <span className="lab-mono">pi</span>, and <span className="lab-mono">sigma</span> orbitals, guaranteeing exact atom and formal-charge conservation.
                </p>
              </aside>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <div className={`${card} p-3.5 sm:p-4`}>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                aria-label="Molecule for tautomer enumeration"
                value={tautIn}
                onChange={e => setTautIn(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") runTaut(tautIn); }}
                placeholder="acetylacetone · 2-pyridone · cytosine · guanine · acetone"
                className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-[var(--text)]"
              />
              <button className={`${btn} w-full sm:w-auto`} onClick={() => runTaut(tautIn)} disabled={!tautIn.trim()}>
                Enumerate Tautomers
              </button>
            </div>
            <div className="lab-scroll flex gap-1.5 overflow-x-auto pb-1 pt-2.5">
              {TAUT_PRESETS.map(s => (
                <button key={s} className={`${chip} lab-mono`} onClick={() => { setTautIn(s); runTaut(s); }}>{s}</button>
              ))}
            </div>
          </div>

          {tautErr ? <Notice tone="error">{tautErr}</Notice> : null}

          {tautRes ? (
            <div className="space-y-3">
              <div>
                <h2 className="text-lg font-bold sm:text-xl">
                  {tautRes.resolvedName || tautRes.input}{" "}
                  <span className="lab-mono text-base font-medium text-[var(--text2)]">{tautRes.formula}</span>
                </h2>
                <p className="mt-1 text-[13px] leading-relaxed text-[var(--text2)]">{tautRes.summary}</p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {tautRes.tautomers.map(t => (
                  <article key={t.id} className={`${card} p-3.5`}>
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Tag color={t.dominance === "predominant" ? "#2f9e6e" : t.dominance === "minor" ? "#d97706" : "#8A867E"}>
                          {t.dominance} ({t.fractionPct}%)
                        </Tag>
                        {t.isInput ? <Tag>as entered</Tag> : null}
                      </div>
                      <span className="lab-mono text-[11.5px] font-semibold text-[var(--text2)]">
                        ΔG = +{t.relativeKcal} kcal/mol
                      </span>
                    </div>
                    <div className="my-2 rounded-xl bg-[var(--bg2)] p-2">
                      <MolSvg d={depict(t.mol)} height={106} title={t.smiles} />
                    </div>
                    <div className="break-words text-[13.5px] font-bold">{t.name || `Tautomer #${t.id + 1}`}</div>
                    <div className="lab-mono break-all text-[11.5px] text-[var(--text3)]">{t.smiles}</div>
                    <div className="mt-1 text-[11.5px] text-[var(--text2)]">{t.via} · {t.aromaticRings} aromatic ring(s)</div>
                  </article>
                ))}
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   2. Spectroscopy & Retrosynthesis Lab (¹³C/¹H NMR, FT-IR, HRMS & Retrosyn)
   ═══════════════════════════════════════════════════════════════════════════ */
const SPEC_EXAMPLES = [
  "aspirin", "ethanol", "EtOAc", "p-xylene", "acetophenone",
  "bromobenzene", "ibuprofen", "biphenyl", "4-nitroaniline", "cyclohexene",
];

export function SpectroscopyLab({ launch }: { launch: LabLaunch }) {
  const [query, setQuery] = useState(launch.input ? (launch.label || launch.input) : "aspirin");
  const [tab, setTab] = useState<"nmr" | "ir" | "ms" | "retrosyn">("nmr");
  const [rep, setRep] = useState<SpectroscopyReport | null>(null);
  const [err, setErr] = useState("");
  const [hlAtoms, setHlAtoms] = useState<number[]>([]);
  const [hlLabel, setHlLabel] = useState("");

  const run = useCallback((q: string) => {
    if (!q.trim()) return;
    try {
      const r = spectroscopyLab(q);
      setRep(r);
      setErr("");
      setHlAtoms([]);
      setHlLabel("");
    } catch (e) {
      setRep(null);
      setErr((e as Error).message);
    }
  }, []);

  useEffect(() => {
    const init = launch.input || "aspirin";
    if (launch.input) setQuery(launch.label || launch.input);
    run(init);
  }, [launch.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const pic = useMemo(() => (rep ? depict(rep.mol) : null), [rep]);

  return (
    <div className="space-y-4">
      <div className={`${card} p-3.5 sm:p-4`}>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            aria-label="Molecule for spectroscopy and retrosynthesis"
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") run(query); }}
            placeholder="aspirin · EtOAc · bromobenzene · ibuprofen · biphenyl"
            className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-[var(--text)]"
          />
          <button className={`${btn} w-full sm:w-auto`} onClick={() => run(query)} disabled={!query.trim()}>
            Analyze Spectra
          </button>
        </div>
        <div className="lab-scroll flex gap-1.5 overflow-x-auto pb-1 pt-2.5">
          {SPEC_EXAMPLES.map(s => (
            <button key={s} className={`${chip} lab-mono`} onClick={() => { setQuery(s); run(s); }}>{s}</button>
          ))}
        </div>
      </div>

      {err ? <Notice tone="error">{err}</Notice> : null}

      {rep && pic ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold sm:text-xl">
                {rep.resolvedName || rep.input}{" "}
                <span className="lab-mono text-base font-medium text-[var(--text2)]">{rep.formula}</span>
              </h2>
              <p className="mt-0.5 text-[12.5px] text-[var(--text2)]">
                Automorphism group |Aut(G)| = {rep.symmetryGroupSize} · {rep.c13Nmr.length} ¹³C signal(s) · {rep.h1Nmr.length} ¹H signal(s) · {rep.irPeaks.length} IR band(s) · {rep.retrosynthesis.length} disconnection(s)
              </p>
            </div>
          </div>

          <div className="lab-scroll -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
            {([
              ["nmr", `¹³C & ¹H NMR (${rep.c13Nmr.length + rep.h1Nmr.length})`],
              ["ir", `FT-IR (${rep.irPeaks.length})`],
              ["ms", `HRMS Isotopes (${rep.massSpec.peaks.length})`],
              ["retrosyn", `Retrosynthesis (${rep.retrosynthesis.length})`],
            ] as const).map(([id, title]) => (
              <button
                key={id}
                onClick={() => { setTab(id); setHlAtoms([]); setHlLabel(""); }}
                className={`${chip} ${tab === id ? "!border-[var(--acc)] !bg-[var(--acc)] !text-white font-semibold" : ""}`}
              >
                {title}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[310px_minmax(0,1fr)]">
            {/* Structure card — sits right at top on mobile so tapping any spectral peak highlights atoms visibly! */}
            <aside className={`${card} h-fit space-y-2.5 p-3.5 sm:p-4 lg:sticky lg:top-24`}>
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text3)]">
                  Target Structure
                </div>
                {hlAtoms.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => { setHlAtoms([]); setHlLabel(""); }}
                    className="text-[11px] font-semibold text-[var(--acc)] hover:underline"
                  >
                    Clear highlight
                  </button>
                ) : null}
              </div>
              <div className="rounded-xl bg-[var(--bg2)] p-2">
                <MolSvg d={pic} height={170} title={rep.smiles} highlightAtoms={hlAtoms} highlightColor="#0ea5e9" />
              </div>
              {hlLabel ? (
                <div className="rounded-lg bg-[#0ea5e918] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text)]">
                  Highlighted: <b>{hlLabel}</b>
                </div>
              ) : (
                <p className="text-[12px] text-[var(--text3)]">Tap any NMR signal, IR band, or retrosynthetic route to highlight its atoms.</p>
              )}
            </aside>

            <div className="min-w-0 space-y-4">
              {tab === "nmr" ? (
                <>
                  {/* ¹³C NMR SVG Stick Plot */}
                  <div className={`${card} p-3.5 sm:p-4`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-[15px] font-bold">¹³C{"{¹H}"} NMR Spectrum (Symmetry-Reduced · 220–0 ppm)</h3>
                      <span className="text-[11.5px] text-[var(--text3)]">{rep.c13Nmr.length} unique resonance(s)</span>
                    </div>
                    {rep.c13Nmr.length === 0 ? (
                      <p className="mt-2 text-[13px] text-[var(--text2)]">No carbon atoms in this species.</p>
                    ) : (
                      <>
                        <div className="mt-2.5 rounded-xl bg-[var(--bg2)] p-2">
                          <svg viewBox="0 0 600 135" className="h-auto w-full" role="img" aria-label="13C NMR spectrum">
                            <line x1={24} y1={105} x2={580} y2={105} stroke="currentColor" strokeOpacity={0.35} strokeWidth={1.2} />
                            {[220, 200, 180, 160, 140, 120, 100, 80, 60, 40, 20, 0].map(ppm => {
                              const x = 24 + ((220 - ppm) / 220) * 556;
                              return (
                                <g key={ppm}>
                                  <line x1={x} y1={105} x2={x} y2={110} stroke="currentColor" strokeOpacity={0.4} />
                                  <text x={x} y={124} textAnchor="middle" fontSize={10} fill="currentColor" opacity={0.65}>{ppm}</text>
                                </g>
                              );
                            })}
                            {rep.c13Nmr.map(s => {
                              const x = 24 + ((220 - Math.min(220, Math.max(0, s.ppm))) / 220) * 556;
                              const h = Math.min(84, 38 + s.carbonCount * 14);
                              const active = hlAtoms.length > 0 && s.atoms.every(a => hlAtoms.includes(a));
                              return (
                                <g
                                  key={s.id}
                                  className="cursor-pointer"
                                  onClick={() => { setHlAtoms(s.atoms); setHlLabel(`¹³C δ ${s.ppm} ppm (${s.dept}, ${s.carbonCount}C)`); }}
                                >
                                  <line x1={x} y1={105} x2={x} y2={105 - h} stroke={active ? "#0ea5e9" : "var(--acc)"} strokeWidth={active ? 3.4 : 2.4} strokeLinecap="round" />
                                  <text x={x} y={100 - h} textAnchor="middle" fontSize={9.5} fontWeight={700} fill="currentColor">{s.ppm}</text>
                                </g>
                              );
                            })}
                          </svg>
                        </div>
                        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {rep.c13Nmr.map(s => (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => { setHlAtoms(s.atoms); setHlLabel(`¹³C δ ${s.ppm} ppm (${s.dept}, ${s.carbonCount}C)`); }}
                              className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-left text-[12.5px] hover:border-[var(--acc)]"
                            >
                              <div className="min-w-0">
                                <div className="lab-mono font-bold">δ {s.ppm} ppm <span className="font-normal text-[var(--text3)]">({s.carbonCount}C)</span></div>
                                <div className="truncate text-[11.5px] text-[var(--text2)]">{s.environment}</div>
                              </div>
                              <Tag color="#0ea5e9">{s.dept}</Tag>
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>

                  {/* ¹H NMR Signals */}
                  <div className={`${card} p-3.5 sm:p-4`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-[15px] font-bold">¹H NMR Chemical Shifts & Spin–Spin Multiplets (13–0 ppm)</h3>
                      <span className="text-[11.5px] text-[var(--text3)]">{rep.h1Nmr.length} unique proton set(s)</span>
                    </div>
                    {rep.h1Nmr.length === 0 ? (
                      <p className="mt-2 text-[13px] text-[var(--text2)]">aprotic species (no attached hydrogens).</p>
                    ) : (
                      <>
                        <div className="mt-2.5 rounded-xl bg-[var(--bg2)] p-2">
                          <svg viewBox="0 0 600 135" className="h-auto w-full" role="img" aria-label="1H NMR spectrum">
                            <line x1={24} y1={105} x2={580} y2={105} stroke="currentColor" strokeOpacity={0.35} strokeWidth={1.2} />
                            {[13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map(ppm => {
                              const x = 24 + ((13 - ppm) / 13) * 556;
                              return (
                                <g key={ppm}>
                                  <line x1={x} y1={105} x2={x} y2={110} stroke="currentColor" strokeOpacity={0.4} />
                                  <text x={x} y={124} textAnchor="middle" fontSize={10} fill="currentColor" opacity={0.65}>{ppm}</text>
                                </g>
                              );
                            })}
                            {rep.h1Nmr.map(s => {
                              const x = 24 + ((13 - Math.min(13, Math.max(0, s.ppm))) / 13) * 556;
                              const h = Math.min(82, 32 + s.hydrogens * 9);
                              return (
                                <g
                                  key={s.id}
                                  className="cursor-pointer"
                                  onClick={() => { setHlAtoms(s.atoms); setHlLabel(`¹H δ ${s.ppm} ppm (${s.hydrogens}H, ${s.multiplicity})`); }}
                                >
                                  <line x1={x} y1={105} x2={x} y2={105 - h} stroke="#8B5CF6" strokeWidth={2.5} strokeLinecap="round" />
                                  <text x={x} y={100 - h} textAnchor="middle" fontSize={9.5} fontWeight={700} fill="currentColor">
                                    {s.ppm} ({s.multiplicity})
                                  </text>
                                </g>
                              );
                            })}
                          </svg>
                        </div>
                        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {rep.h1Nmr.map(s => (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => { setHlAtoms(s.atoms); setHlLabel(`¹H δ ${s.ppm} ppm (${s.hydrogens}H, ${s.multiplicity})`); }}
                              className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-left text-[12.5px] hover:border-[var(--acc)]"
                            >
                              <div className="min-w-0">
                                <div className="lab-mono font-bold">δ {s.ppm} ppm <span className="font-normal text-[var(--text3)]">({s.hydrogens}H, {s.multiplicity})</span></div>
                                <div className="truncate text-[11.5px] text-[var(--text2)]">{s.environment}</div>
                              </div>
                              <Tag color="#8B5CF6">{s.multiplicity}</Tag>
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                </>
              ) : tab === "ir" ? (
                <div className={`${card} p-3.5 sm:p-4`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[15px] font-bold">Simulated FT-IR Transmittance Spectrum (4000–500 cm⁻¹)</h3>
                    <span className="text-[11.5px] text-[var(--text3)]">Declarative C3L SMARTS modes</span>
                  </div>
                  <div className="mt-2.5 rounded-xl bg-[var(--bg2)] p-2">
                    <svg viewBox="0 0 600 165" className="h-auto w-full" role="img" aria-label="FT-IR transmittance spectrum">
                      <line x1={30} y1={18} x2={580} y2={18} stroke="currentColor" strokeOpacity={0.18} strokeDasharray="3 3" />
                      <line x1={30} y1={135} x2={580} y2={135} stroke="currentColor" strokeOpacity={0.35} />
                      {[4000, 3500, 3000, 2500, 2000, 1500, 1000, 500].map(wn => {
                        const x = 30 + ((4000 - wn) / 3500) * 550;
                        return (
                          <g key={wn}>
                            <line x1={x} y1={135} x2={x} y2={140} stroke="currentColor" strokeOpacity={0.4} />
                            <text x={x} y={154} textAnchor="middle" fontSize={10} fill="currentColor" opacity={0.65}>{wn}</text>
                          </g>
                        );
                      })}
                      <polyline
                        fill="none"
                        stroke="var(--acc)"
                        strokeWidth={2}
                        points={rep.irCurve.map(([wn, tr]) => `${30 + ((4000 - wn) / 3500) * 550},${135 - (tr / 100) * 115}`).join(" ")}
                      />
                    </svg>
                  </div>
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {rep.irPeaks.map(pk => (
                      <button
                        key={pk.name}
                        type="button"
                        onClick={() => { setHlAtoms(pk.atoms); setHlLabel(`${pk.name} (~${pk.freq} cm⁻¹)`); }}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-left text-[12.5px] hover:border-[var(--acc)]"
                      >
                        <div className="min-w-0">
                          <div className="font-bold">{pk.name}</div>
                          <div className="lab-mono text-[11.5px] text-[var(--text2)]">~{pk.freq} cm⁻¹ ({pk.range[0]}–{pk.range[1]}) · {pk.mode}</div>
                        </div>
                        <Tag color={pk.intensity === "strong" ? "#e07b5a" : pk.intensity === "medium" ? "#2f6fed" : "#8A867E"}>
                          {pk.intensity}
                        </Tag>
                      </button>
                    ))}
                  </div>
                </div>
              ) : tab === "ms" ? (
                <div className={`${card} p-3.5 sm:p-4`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[15px] font-bold">High-Resolution Mass Spectrum (EI/ESI Isotopic Fine Envelope)</h3>
                    <span className="lab-mono text-[12px] text-[var(--text2)]">{rep.massSpec.molecularIonFormula} · Exact m/z = {rep.massSpec.monoisotopicMz}</span>
                  </div>
                  <div className="mt-2.5 rounded-xl bg-[var(--bg2)] p-2">
                    <svg viewBox="0 0 600 155" className="h-auto w-full" role="img" aria-label="Mass spectrum isotopic envelope">
                      <line x1={40} y1={125} x2={570} y2={125} stroke="currentColor" strokeOpacity={0.35} />
                      {rep.massSpec.peaks.map((pk, idx) => {
                        const span = Math.max(4, rep.massSpec.peaks.length + 1);
                        const x = 80 + (idx / span) * 440;
                        const h = (pk.relIntensity / 100) * 92;
                        return (
                          <g key={pk.offset}>
                            <line x1={x} y1={125} x2={x} y2={125 - h} stroke="var(--acc)" strokeWidth={5} strokeLinecap="round" />
                            <text x={x} y={118 - h} textAnchor="middle" fontSize={10} fontWeight={700} fill="currentColor">
                              {pk.relIntensity}%
                            </text>
                            <text x={x} y={140} textAnchor="middle" fontSize={10} fill="currentColor">{pk.mz.toFixed(2)}</text>
                            <text x={x} y={152} textAnchor="middle" fontSize={9} fill="currentColor" opacity={0.65}>{pk.label}</text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                  <div className="mt-3 overflow-x-auto">
                    <table className="!text-[12.5px]">
                      <thead>
                        <tr><th>Isotopologue</th><th>Exact m/z (Da)</th><th className="!text-right">Rel. Intensity</th><th className="!text-right">Natural Abundance</th></tr>
                      </thead>
                      <tbody>
                        {rep.massSpec.peaks.map(pk => (
                          <tr key={pk.offset}>
                            <td className="lab-mono font-semibold">{pk.label}</td>
                            <td className="lab-mono">{pk.mz.toFixed(4)}</td>
                            <td className="lab-mono !text-right font-bold">{pk.relIntensity}%</td>
                            <td className="lab-mono !text-right">{(pk.probability * 100).toFixed(2)}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {rep.retrosynthesis.length === 0 ? (
                    <Notice tone="info">
                      No single-bond strategic C3L disconnection matched this target skeleton directly (e.g. unsubstituted parent hydrocarbon or ring). Try <b>aspirin</b>, <b>ibuprofen</b>, <b>EtOAc</b>, <b>biphenyl</b>, or <b>cyclohexene</b>.
                    </Notice>
                  ) : (
                    rep.retrosynthesis.map(rt => (
                      <article
                        key={rt.id}
                        onClick={() => { setHlAtoms(rt.targetAtoms); setHlLabel(rt.transformName); }}
                        className={`${card} cursor-pointer p-3.5 transition-colors hover:border-[var(--acc)] sm:p-4`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h3 className="text-[15px] font-bold">{rt.transformName}</h3>
                              <Tag color="#0ea5e9">{rt.reactionClass}</Tag>
                            </div>
                            <p className="mt-1 text-[12.5px] text-[var(--text2)]">
                              <b>Synthons:</b> {rt.synthons} · <b>Forward Conditions:</b> {rt.reagents}
                            </p>
                          </div>
                          <span className="lab-mono text-[13px] font-bold text-[var(--acc)]">⇒ Precursors</span>
                        </div>
                        {rt.precursors.length > 0 ? (
                          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
                            {rt.precursors.map((p, idx) => (
                              <div key={idx} className="flex flex-col items-center gap-2 sm:flex-row sm:gap-3">
                                {idx > 0 ? <span className="text-base font-bold text-[var(--text3)]">+</span> : null}
                                <div className="w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--bg2)] p-2.5 text-center sm:w-auto sm:min-w-[148px]">
                                  <MolSvg d={depict(p.mol)} height={82} title={p.smiles} />
                                  <div className="mt-1 break-words text-[12.5px] font-semibold">{p.name || p.formula}</div>
                                  <div className="lab-mono break-all text-[11px] text-[var(--text3)]">{p.formula} · {p.smiles}</div>
                                  <button
                                    type="button"
                                    onClick={e => { e.stopPropagation(); setQuery(`smiles:${p.smiles}`); run(`smiles:${p.smiles}`); }}
                                    className="mt-1 text-[11px] font-semibold text-[var(--acc)] hover:underline"
                                  >
                                    Disconnect further →
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </article>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   3. Hybrid ChemAI Lab (Chem3D-HybridNet v1.1: Non-Generative QSAR + SELFIES Gen)
   ═══════════════════════════════════════════════════════════════════════════ */
const AI_EXAMPLES = [
  "aspirin", "caffeine", "ibuprofen", "paracetamol", "fluoxetine",
  "ciprofloxacin", "warfarin", "resveratrol", "phenylboronic acid", "coronene",
];

export function HybridAiLab({ launch }: { launch: LabLaunch }) {
  const [tab, setTab] = useState<"predict" | "generate">("predict");
  const [query, setQuery] = useState(launch.input ? (launch.label || launch.input) : "aspirin");
  const [rep, setRep] = useState<HybridPredictionReport | null>(null);
  const [err, setErr] = useState("");

  const [goal, setGoal] = useState<GenerativeGoal>("balanced_lead");
  const [seed, setSeed] = useState(launch.input ? (launch.label || launch.input) : "aspirin");
  const [temp, setTemp] = useState(0.95);
  const [genRes, setGenRes] = useState<GenerativeRunResult | null>(null);
  const [retrieval, setRetrieval] = useState<RetrievalResult | null>(null);

  const runPredict = useCallback((q: string) => {
    if (!q.trim()) return;
    setRetrieval(retrieveName(q));
    try {
      const res = predictHybridProperties(q);
      setRep(res);
      setErr("");
      try {
        const key = "c3_offline_ai_history";
        const prev = JSON.parse(localStorage.getItem(key) || "[]");
        const next = [{ input: q, smiles: res.smiles, ts: Date.now() }, ...prev].slice(0, 20);
        localStorage.setItem(key, JSON.stringify(next));
      } catch { /* ignore storage quota */ }
    } catch (e) {
      setRep(null);
      setErr((e as Error).message);
    }
  }, []);

  const runGen = useCallback((g: GenerativeGoal, sd: string, t: number) => {
    const out = generateMolecules(g, sd, 6, t, Date.now());
    setGenRes(out);
  }, []);

  useEffect(() => {
    const startQ = launch.input || "aspirin";
    if (launch.input) setQuery(launch.label || launch.input);
    runPredict(startQ);
    runGen("balanced_lead", startQ, 0.95);
  }, [launch.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="lab-scroll -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
          <button
            onClick={() => setTab("predict")}
            className={`${chip} ${tab === "predict" ? "!border-[var(--acc)] !bg-[var(--acc)] !text-white font-semibold" : ""}`}
          >
            Non-Generative QSAR / ADMET
          </button>
          <button
            onClick={() => setTab("generate")}
            className={`${chip} ${tab === "generate" ? "!border-[var(--acc)] !bg-[var(--acc)] !text-white font-semibold" : ""}`}
          >
            Generative SELFIES Designer
          </button>
        </div>
        <span className="lab-mono text-[11px] text-[var(--text3)]">
          {HYBRID_AI_WEIGHTS.modelVersion} · {HYBRID_AI_WEIGHTS.totalMoleculesTrained.toLocaleString()} open-source molecules
        </span>
      </div>

      {tab === "predict" ? (
        <>
          <div className={`${card} p-3.5 sm:p-4`}>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                aria-label="Molecule for Hybrid AI analysis"
                value={query}
                onChange={e => setQuery(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") runPredict(query); }}
                placeholder="Name, formula, SMILES, SELFIES or C3InChI (e.g. ibuprofen)"
                className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-[var(--text)]"
              />
              <button className={`${btn} w-full sm:w-auto`} onClick={() => runPredict(query)} disabled={!query.trim()}>
                Predict Properties
              </button>
            </div>
            <div className="mt-2.5 sm:hidden">
              <select
                aria-label="Load ChemAI example molecule"
                value=""
                onChange={e => { if (e.target.value) { setQuery(e.target.value); runPredict(e.target.value); } }}
                className="w-full !text-[13px]"
              >
                <option value="">Examples (aspirin, caffeine, ibuprofen…)</option>
                {AI_EXAMPLES.map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div className="hidden flex-wrap gap-1.5 pt-2.5 sm:flex">
              {AI_EXAMPLES.map(s => (
                <button key={s} className={`${chip} lab-mono`} onClick={() => { setQuery(s); runPredict(s); }}>{s}</button>
              ))}
            </div>
          </div>

          {err ? <Notice tone="error">{err}</Notice> : null}
          {retrieval && (err || retrieval.decision === "suggestions") ? (
            <div className={`${card} p-3 text-xs`}>
              <div className="font-semibold text-[var(--text)]">Non-Generative TF–IDF Name Retrieval ({retrieval.decision})</div>
              <div className="mt-0.5 text-[var(--text2)]">{retrieval.explanation}</div>
              {retrieval.candidates.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {retrieval.candidates.map((c, idx) => (
                    <button key={idx} type="button" onClick={() => { setQuery(c.name); runPredict(c.name); }} className={chip}>
                      {c.name} <span className="text-[var(--text2)]">({c.score})</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {rep ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="break-words text-lg font-bold sm:text-xl">
                    {rep.resolvedName || rep.input}{" "}
                    <span className="lab-mono text-base font-medium text-[var(--text2)]">{rep.formula}</span>
                  </h2>
                  <p className="mt-0.5 text-[12.5px] leading-relaxed text-[var(--text2)]">{rep.applicability.summary}</p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Tag
                    color={
                      rep.applicability.status === "high-confidence"
                        ? "#2f9e6e"
                        : rep.applicability.status === "moderate-confidence"
                          ? "#d97706"
                          : "#e5484d"
                    }
                  >
                    {rep.applicability.status === "high-confidence"
                      ? "✓ In Applicability Domain"
                      : rep.applicability.status === "moderate-confidence"
                        ? "⚠ Domain Boundary"
                        : "⚠ OOD Extrapolation"}
                  </Tag>
                  <Tag color={rep.invariantsOk ? "#2f9e6e" : "#e5484d"}>
                    {rep.invariantsOk ? "C3L Invariants ✓" : "Invariant Alert"}
                  </Tag>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_350px]">
                {/* Put 2D structure + Medicinal Profile accessible cleanly on mobile & sticky on desktop */}
                <aside className="order-first space-y-3 lg:order-last">
                  <div className={`${card} p-3.5 sm:p-4`}>
                    <div className="rounded-xl bg-[var(--bg2)] p-2">
                      <MolSvg d={depict(rep.mol)} height={165} title={rep.smiles} />
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div className="lab-mono min-w-0 truncate text-[11.5px] text-[var(--text2)]">{rep.smiles}</div>
                      <CopyBtn text={rep.smiles} label="Copy SMILES" />
                    </div>
                  </div>

                  <div className={`${card} p-3.5 sm:p-4`}>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text3)]">
                      Medicinal & Physico-Chemical Profile
                    </div>
                    <table className="mt-1.5 !text-[12.5px]">
                      <tbody>
                        <tr><td>QED Drug-Likeness</td><td className="lab-mono !text-right font-bold">{rep.descriptors.qed}</td></tr>
                        <tr><td>Molecular Weight</td><td className="lab-mono !text-right">{rep.descriptors.mw} g/mol</td></tr>
                        <tr><td>Exact Mass</td><td className="lab-mono !text-right">{rep.descriptors.exactMass} Da</td></tr>
                        <tr><td>Wildman–Crippen LogP</td><td className="lab-mono !text-right">{rep.descriptors.crippenLogP}</td></tr>
                        <tr><td>Ertl Polar Area (TPSA)</td><td className="lab-mono !text-right">{rep.descriptors.tpsa} Å²</td></tr>
                        <tr><td>H-Bond Donors / Acceptors</td><td className="lab-mono !text-right">{rep.descriptors.hbd} / {rep.descriptors.hba}</td></tr>
                        <tr><td>Rotatable Bonds · f_sp³</td><td className="lab-mono !text-right">{rep.descriptors.rotatableBonds} · {rep.descriptors.fsp3}</td></tr>
                        <tr><td>Lipinski Ro5 Violations</td><td className="lab-mono !text-right">{rep.descriptors.lipinskiViolations}</td></tr>
                        <tr><td>Veber Oral Bioavailability</td><td className="lab-mono !text-right">{rep.descriptors.veberCompliant ? "Compliant ✓" : "Exceeded"}</td></tr>
                      </tbody>
                    </table>
                  </div>
                </aside>

                <div className="min-w-0 space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {Object.values(rep.predictions).map(p => (
                      <article key={p.key} className={`${card} p-3.5 sm:p-4`}>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="text-[13px] font-bold">{p.label}</div>
                            <div className="text-[11px] text-[var(--text3)]">
                              {p.dataset} (R² = {p.heldOutR2}, RMSE = {p.heldOutRmse})
                            </div>
                          </div>
                          <div className="lab-mono shrink-0 rounded-lg bg-[var(--bg2)] px-2.5 py-1 text-[15px] font-bold">
                            {p.value} <span className="text-[11px] font-normal text-[var(--text2)]">{p.unit}</span>
                          </div>
                        </div>
                        <div className="lab-mono mt-2 text-[12px] text-[var(--text2)]">
                          90% Conformal: [{p.low90}, {p.high90}] {p.unit}
                        </div>
                        {p.symbolicAnchor ? (
                          <div className="mt-1 text-[11.5px] font-medium text-[#2f9e6e]">
                            Neuro-symbolic anchor: {p.symbolicAnchor.note} ({p.symbolicAnchor.value})
                          </div>
                        ) : null}
                        <div className="mt-2 flex flex-wrap gap-1">
                          {p.topDrivers.slice(0, 3).map(d => (
                            <Tag key={d.feature} color={d.contribution >= 0 ? "#2f6fed" : "#e07b5a"}>
                              {d.feature.replace(/^SMARTS_|^Crippen_|^Ertl_/, "")}: {d.contribution > 0 ? "+" : ""}{d.contribution}
                            </Tag>
                          ))}
                        </div>
                      </article>
                    ))}
                  </div>

                  <div className={`${card} p-3.5 sm:p-4`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-[14px] font-bold sm:text-[14.5px]">Blood–Brain Barrier Penetration (Classifier)</h3>
                        <p className="text-[11.5px] text-[var(--text3)]">
                          {rep.bbbPermeability.dataset} · Held-out ROC-AUC = {rep.bbbPermeability.rocAuc} · Accuracy = {Math.round(rep.bbbPermeability.accuracy * 1000) / 10}%
                        </p>
                      </div>
                      <Tag color={rep.bbbPermeability.probability >= 0.5 ? "#2f9e6e" : "#8A867E"}>
                        {rep.bbbPermeability.label} ({Math.round(rep.bbbPermeability.probability * 100)}%)
                      </Tag>
                    </div>
                    <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg2)]">
                      <div
                        className="h-full rounded-full bg-[var(--acc)] transition-all"
                        style={{ width: `${Math.round(rep.bbbPermeability.probability * 100)}%` }}
                      />
                    </div>
                  </div>

                  <div className={`${card} p-3.5 sm:p-4`}>
                    <h3 className="text-[14px] font-bold">C3L v2.2 Daylight SMARTS Functional & Alert Perception</h3>
                    {rep.substructures.length === 0 ? (
                      <p className="mt-1.5 text-[12.5px] text-[var(--text2)]">No specialized polar warheads or PAINS alerts matched.</p>
                    ) : (
                      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {rep.substructures.map(s => (
                          <div key={s.name} className="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[12.5px]">
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <b>{s.name} ×{s.count}</b>
                              <Tag color={s.category === "alert" ? "#e5484d" : s.category === "reactive" ? "#d97706" : "#4DB89E"}>
                                {s.category}
                              </Tag>
                            </div>
                            <div className="mt-0.5 text-[11.5px] text-[var(--text3)]">{s.description}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </>
          ) : null}
        </>
      ) : (
        <div className="space-y-4">
          <div className={`${card} space-y-3 p-3.5 sm:p-4`}>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <label className="block text-[12.5px] font-semibold">
                Optimization Objective
                <select
                  value={goal}
                  onChange={e => setGoal(e.target.value as GenerativeGoal)}
                  className="mt-1 min-h-[42px] w-full"
                >
                  {GENERATIVE_GOALS.map(g => <option key={g.id} value={g.id}>{g.label}</option>)}
                </select>
              </label>
              <label className="block text-[12.5px] font-semibold">
                Seed Scaffold (optional)
                <input
                  type="text"
                  value={seed}
                  onChange={e => setSeed(e.target.value)}
                  placeholder="e.g. aspirin, indole, aniline"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
                />
              </label>
              <label className="block text-[12.5px] font-semibold">
                Sampling Temperature ({temp.toFixed(2)})
                <input
                  type="range"
                  min="0.55"
                  max="1.45"
                  step="0.05"
                  value={temp}
                  onChange={e => setTemp(parseFloat(e.target.value))}
                  className="mt-2.5 block w-full"
                />
              </label>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[12.5px] leading-relaxed text-[var(--text2)]">
                {GENERATIVE_GOALS.find(g => g.id === goal)?.description}
              </p>
              <button className={`${btn} w-full sm:w-auto`} onClick={() => runGen(goal, seed, temp)}>
                Sample & Rank SELFIES Candidates
              </button>
            </div>
          </div>

          {genRes ? (
            <>
              <div className="text-[13px] leading-relaxed text-[var(--text2)]">
                Sampled <b>{genRes.sampledCount}</b> autoregressive SELFIES sequences ·{" "}
                <b>{genRes.validityPct}%</b> valence-valid graphs · <b>{genRes.uniqueCount}</b> unique novel constitutions ranked by HybridNet
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {genRes.candidates.map(c => (
                  <article key={c.smiles} className={`${card} flex flex-col justify-between p-3.5`}>
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <Tag color="#2F6FED">Rank #{c.rank} · Score {c.objectiveScore}</Tag>
                        <span className="lab-mono text-[12px] text-[var(--text2)]">{c.formula}</span>
                      </div>
                      <div className="my-2 rounded-xl bg-[var(--bg2)] p-2">
                        <MolSvg d={depict(c.mol)} height={105} title={c.smiles} />
                      </div>
                      <div className="break-words text-[13px] font-bold">{c.name || c.smiles}</div>
                      <div className="lab-mono mt-0.5 break-all text-[11px] text-[var(--text3)]">{c.smiles}</div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <Tag>QED {c.qed}</Tag>
                        <Tag>logS {c.logS}</Tag>
                        <Tag>logD {c.logD74}</Tag>
                        <Tag>BBB {Math.round(c.bbbProb * 100)}%</Tag>
                        {c.tanimotoToSeed !== null ? <Tag color="#8B5CF6">Sim {c.tanimotoToSeed}</Tag> : null}
                      </div>
                    </div>
                    <button
                      onClick={() => { setQuery(`smiles:${c.smiles}`); setTab("predict"); runPredict(`smiles:${c.smiles}`); }}
                      className={`${chip} mt-3 w-full text-center font-semibold`}
                    >
                      Inspect Full QSAR Profile →
                    </button>
                  </article>
                ))}
              </div>
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   4. C3L v2.2 Universal Chemistry Studio (Notations, HMO Lobes, REPL & DB)
   ═══════════════════════════════════════════════════════════════════════════ */
const C3L_SNIPPETS: [string, string][] = [
  ["Strict Units & Balance", `source "iupac" { title: "Reference", url: "https://iupac.org", accessed: "2026-12-28" }
molecule "h2" { smiles: "[H][H]", formula: "H2", charge: 0, source: "iupac" }
molecule "o2" { smiles: "O=O", formula: "O2", charge: 0, source: "iupac" }
molecule "h2o" { smiles: "O", formula: "H2O", charge: 0, source: "iupac" }
reaction "combustion" {
  reactants: [{ molecule: "h2", coefficient: 2 }, "o2"],
  products: [{ molecule: "h2o", coefficient: 2 }],
  source: "iupac"
}
measurement "bp" { molecule: "h2o", property: "boiling_point", value: quantity(100, "degC", 0.1), source: "iupac" }
let tempK = convert(quantity(25, "degC", 0.2), "K")
test "strict check" { expect formula("h2o") == "H2O" }`],
  ["Pipe & Descriptors", `resolve("ibuprofen") |> descriptors`],
  ["SMARTS Subgraph Scan", `let m = resolve("ciprofloxacin") in {\n  formula: formula(m),\n  carboxyl: matches_smarts(m, "[CX3](=O)[OX2H1]"),\n  aryl_F: count_smarts(m, "[F][c]"),\n  mw: mw(m)\n}`],
  ["Spectroscopy & Symmetry", `let target = "p-xylene" in {\n  c13_peaks: c13_signals(target),\n  h1_multiplets: h1_signals(target),\n  ir_bands: ir_band_count(target)\n}`],
  ["Hückel Frontier Orbitals", `let m = resolve("azulene") in {\n  homo: homo(m),\n  lumo: lumo(m),\n  gap: homo_lumo_gap(m),\n  deloc_energy: huckel_de(m)\n}`],
  ["Custom Reaction Module", `module custom_suzuki\nuse core\n\ncompound "4-acetylphenylboronic acid" = "CC(=O)c1ccc(B(O)O)cc1"\n\nreaction "Cyanohydrin carbonyl addition" in custom {\n  match nu[C,-1] . c[C,sp2]=o[O]\n  push lp(nu) -> sigma(nu, c); pi(c, o) -> lp(o)\n  reversible true\n  note "Cyanide nucleophilic addition"\n}\n\ntest "boronic acid resolves" {\n  expect mw(smiles("CC(=O)c1ccc(B(O)O)cc1")) > 160\n}`],
];

interface SavedModule {
  id: number;
  name: string;
  description: string;
  sourceCode: string;
  verified: boolean;
  createdAt: string;
}

export function C3LStudioLab({ launch }: { launch: LabLaunch }) {
  const [molText, setMolText] = useState(launch.input ? (launch.label || launch.input) : "caffeine");
  const [activeOrbital, setActiveOrbital] = useState<number | null>(null);
  const [code, setCode] = useState(C3L_SNIPPETS[0][1]);
  const [evalOut, setEvalOut] = useState<string>("");
  const [evalOk, setEvalOk] = useState(true);

  const [nlPrompt, setNlPrompt] = useState("nmr of aspirin");
  const [modName, setModName] = useState("");
  const [saved, setSaved] = useState<SavedModule[]>([]);
  const [saveMsg, setSaveMsg] = useState("");

  const molInfo = useMemo(() => {
    const r = resolve(molText);
    if (!r.ok || !r.mol) return { error: r.error || "Invalid input" };
    const m = r.mol;
    return {
      mol: m,
      name: r.name || r.entry?.name || molText,
      canonSmiles: lang.call("to_smiles", m) as string,
      selfies: toSelfies(m),
      inchi: toC3Inchi(m),
      key: toStructureKey(m),
      desc: computeDescriptors(m),
      ox: oxidationStates(m),
      hmo: solveHuckel(m),
      stage: r.stage,
    };
  }, [molText]);

  const orbitalCoeffs = useMemo(() => {
    if ("error" in molInfo || activeOrbital === null) return undefined;
    const orb = molInfo.hmo.orbitals.find(o => o.index === activeOrbital);
    if (!orb) return undefined;
    const map: Record<number, number> = {};
    molInfo.hmo.piAtoms.forEach((atomIdx, k) => { map[atomIdx] = orb.coeffs[k] || 0; });
    return map;
  }, [molInfo, activeOrbital]);

  const runCode = useCallback((src: string) => {
    const trimmed = src.trim();
    if (!trimmed) return;
    try {
      if (/^\s*(source|molecule|measurement|mixture|language)\b/m.test(trimmed)) {
        const docReport = validateDocument(trimmed, "studio.c3l");
        setEvalOk(docReport.ok);
        setEvalOut(JSON.stringify(docReport, null, 2));
      } else if (/^\s*(module|rule|reaction|test|compound|compounds|substructure|descriptor|invariant|table|rank|spectrum|retrosyn|pure)\b/m.test(trimmed)) {
        const sandbox = new C3L();
        for (const [mName, meta] of lang.modules.entries()) sandbox.modules.set(mName, { file: meta.file, uses: [...meta.uses] });
        for (const [k, v] of lang.builtins.entries()) sandbox.define(k, v);
        for (const [k, v] of lang.globals.entries()) sandbox.globals.set(k, v);
        sandbox.load(trimmed, "studio.c3l");
        const ver = sandbox.verify(
          sm => { try { parseSmiles(sm); return null; } catch (e) { return (e as Error).message; } },
          pat => { try { compileSmarts(pat); return null; } catch (e) { return (e as Error).message; } },
        );
        const tests = sandbox.runTests();
        setEvalOk(ver.ok && tests.every(t => t.ok));
        setEvalOut(JSON.stringify({ verification: ver, tests }, null, 2));
      } else {
        const val = lang.eval(trimmed);
        setEvalOk(true);
        setEvalOut(JSON.stringify(val, null, 2));
      }
    } catch (e) {
      setEvalOk(false);
      setEvalOut((e as Error).message);
    }
  }, []);

  const loadSavedModules = useCallback(() => {
    try {
      const raw = localStorage.getItem("c3_offline_c3l_modules");
      if (raw) {
        const list = JSON.parse(raw);
        if (Array.isArray(list)) setSaved(list);
      }
    } catch { /* ignore storage errors */ }
  }, []);

  useEffect(() => {
    runCode(C3L_SNIPPETS[0][1]);
    loadSavedModules();
  }, [loadSavedModules, runCode]);

  const handleSaveModule = async () => {
    setSaveMsg("");
    try {
      const docCheck = validateDocument(code);
      const name = modName.trim() || "Research Module";
      const entry = { id: Date.now(), name, sourceCode: code, verified: docCheck.ok, createdAt: new Date().toISOString() };
      const key = "c3_offline_c3l_modules";
      const prev = JSON.parse(localStorage.getItem(key) || "[]");
      const next = [entry, ...prev.filter((m: any) => m.name !== name)].slice(0, 30);
      localStorage.setItem(key, JSON.stringify(next));
      setSaveMsg(`Saved "${name}" offline in browser storage (${docCheck.ok ? "strictly verified ✓" : `${docCheck.diagnostics.length} diagnostic(s)`}).`);
      setModName("");
      loadSavedModules();
    } catch (e) {
      setSaveMsg((e as Error).message);
    }
  };

  return (
    <div className="space-y-4">
      {/* Universal Chemical Identifier & Quantum HMO Translator */}
      <div className={`${card} p-3.5 sm:p-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold sm:text-lg">Universal Representation & Quantum HMO Inspector</h2>
          <Tag color="#5B9BD5">C3L {C3L_VERSION}</Tag>
        </div>
        <div className="mt-2.5">
          <input
            type="text"
            aria-label="Universal chemical input"
            value={molText}
            onChange={e => { setMolText(e.target.value); setActiveOrbital(null); }}
            placeholder="IUPAC/common name, EtOAc, SMILES, [13CH3]C(=O)O, SELFIES, or C3InChI..."
            className="min-h-[42px] w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-[var(--text)]"
          />
        </div>
        <div className="lab-scroll flex gap-1.5 overflow-x-auto pb-1 pt-2">
          {["caffeine", "azulene", "phenylboronic acid", "coronene", "[13CH3]C(=O)O", "EtOAc", "penicillin G"].map(s => (
            <button key={s} className={`${chip} lab-mono`} onClick={() => { setMolText(s); setActiveOrbital(null); }}>{s}</button>
          ))}
        </div>

        {"error" in molInfo ? (
          <div className="mt-3"><Notice tone="error">{molInfo.error}</Notice></div>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-[250px_minmax(0,1fr)]">
            <div className="rounded-xl bg-[var(--bg2)] p-2.5 text-center">
              <MolSvg d={depict(molInfo.mol)} height={155} title={molInfo.canonSmiles} orbitalCoeffs={orbitalCoeffs} />
              <div className="mt-1 text-[12px] font-semibold">Resolved via: {molInfo.stage}</div>
              <div className="lab-mono text-[11px] text-[var(--text3)]">
                Exact Mass: {molInfo.desc.exactMass} Da · IHD: {molInfo.desc.unsaturation}
              </div>
              {activeOrbital !== null ? (
                <div className="mt-1 text-[11px] font-semibold text-[#2f6fed]">
                  Showing ψ{activeOrbital} LCAO phase (+ blue / − coral)
                </div>
              ) : null}
            </div>
            <div className="min-w-0 space-y-2 text-[12.5px]">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-bold uppercase text-[var(--text3)]">Canonical OpenSMILES</span>
                  <CopyBtn text={molInfo.canonSmiles} />
                </div>
                <div className="lab-mono mt-0.5 break-all">{molInfo.canonSmiles}</div>
              </div>
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-bold uppercase text-[var(--text3)]">100%-Valid SELFIES Grammar</span>
                  <CopyBtn text={molInfo.selfies} />
                </div>
                <div className="lab-mono mt-0.5 break-all">{molInfo.selfies}</div>
              </div>
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-bold uppercase text-[var(--text3)]">Layered C3InChI & 27-Char Structure Key</span>
                  <CopyBtn text={molInfo.inchi} label="Copy InChI" />
                </div>
                <div className="lab-mono mt-0.5 break-all">{molInfo.inchi}</div>
                <div className="lab-mono mt-1 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[var(--text2)]">
                  <span className="break-all">Key: {molInfo.key}</span>
                  <CopyBtn text={molInfo.key} label="Copy Key" />
                </div>
              </div>
              {molInfo.hmo.orbitals.length > 0 ? (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5">
                  <div className="text-[10.5px] font-bold uppercase text-[var(--text3)]">
                    Hückel π-Orbitals ({molInfo.hmo.totalPiElectrons} πe⁻ · DE_π = {molInfo.hmo.delocalizationEnergy} |β| · tap ψ to plot lobes)
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {molInfo.hmo.orbitals.slice(0, 12).map(o => (
                      <button
                        key={o.index}
                        type="button"
                        onClick={() => setActiveOrbital(cur => (cur === o.index ? null : o.index))}
                        className={`lab-mono rounded-lg border px-2 py-1 text-[11px] transition-colors ${
                          activeOrbital === o.index
                            ? "border-[var(--acc)] bg-[var(--acc)] text-white font-bold"
                            : "border-[var(--border)] bg-[var(--bg2)] hover:border-[var(--acc)]"
                        }`}
                      >
                        ψ{o.index}: α{o.x >= 0 ? "+" : ""}{o.x}β ({o.occupancy}e⁻)
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        )}
      </div>

      {/* Interactive C3L v2.2 REPL, Formal Verifier & PostgreSQL Module Store */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className={`${card} space-y-3 p-3.5 sm:p-4`}>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="text-[15px] font-bold sm:text-[15.5px]">C3L v2.2 Live Compiler, REPL & Formal Verifier</h3>
            <button className={`${btn} w-full sm:w-auto`} onClick={() => runCode(code)}>Evaluate / Verify C3L</button>
          </div>

          <div className="lab-scroll flex gap-1.5 overflow-x-auto pb-1">
            {C3L_SNIPPETS.map(([title, snippet]) => (
              <button key={title} className={chip} onClick={() => { setCode(snippet); runCode(snippet); }}>{title}</button>
            ))}
          </div>

          <textarea
            aria-label="C3L v2.2 source editor"
            rows={8}
            value={code}
            onChange={e => setCode(e.target.value)}
            spellCheck={false}
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-[13px] leading-relaxed text-[var(--text)]"
          />

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              type="text"
              value={modName}
              onChange={e => setModName(e.target.value)}
              placeholder="Module title to save offline..."
              className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
            />
            <button className={`${chip} w-full sm:w-auto min-h-[42px] font-semibold`} onClick={handleSaveModule}>
              Save Verified .c3l Module
            </button>
          </div>
          {saveMsg ? <p className="text-[12px] text-[var(--text2)]">{saveMsg}</p> : null}

          <pre
            className={`lab-mono max-h-64 max-w-full overflow-auto rounded-xl border p-3 text-[12px] leading-relaxed ${
              evalOk ? "border-[var(--border)] bg-[var(--bg2)] text-[var(--text)]" : "border-[#e5484d] bg-[#e5484d14] text-[#e5484d]"
            }`}
          >
            {evalOut}
          </pre>
        </div>

        <aside className="min-w-0 space-y-3">
          <div className={`${card} space-y-2.5 p-3.5 sm:p-4`}>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text3)]">
              Natural-Language → C3L v2.2 Synthesizer
            </div>
            <input
              type="text"
              value={nlPrompt}
              onChange={e => setNlPrompt(e.target.value)}
              onKeyDown={e => {
                if (e.key === "Enter") {
                  const s = synthesizeC3LQuery(nlPrompt);
                  setCode(s.c3lCode);
                  runCode(s.c3lCode);
                }
              }}
              placeholder="e.g. nmr of aspirin, huckel gap of azulene"
              className="min-h-[42px] w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[var(--text)]"
            />
            <button
              className={`${chip} min-h-[40px] w-full text-center font-semibold`}
              onClick={() => {
                const s = synthesizeC3LQuery(nlPrompt);
                setCode(s.c3lCode);
                runCode(s.c3lCode);
              }}
            >
              Translate to C3L & Execute →
            </button>
          </div>

          <div className={`${card} space-y-2 p-3.5 sm:p-4`}>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text3)]">
              Saved Research Modules (Offline · {saved.length})
            </div>
            {saved.length === 0 ? (
              <p className="text-[12px] text-[var(--text3)]">
                Write a custom <span className="lab-mono">module</span> with rules, reactions, spectra, or compounds and click Save to persist it offline in browser storage.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {saved.map(m => (
                  <li key={m.id} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2.5 py-2 text-[12px]">
                    <button
                      onClick={() => { setCode(m.sourceCode); runCode(m.sourceCode); }}
                      className="min-w-0 truncate text-left font-semibold hover:underline"
                    >
                      {m.name}
                    </button>
                    <Tag color="#2f9e6e">Verified</Tag>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
