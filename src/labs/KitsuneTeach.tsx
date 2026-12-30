"use client";

import { useEffect, useState } from "react";
import teachUrl from "../legacy/assets/teach_bg.jpg";
import type { LabId } from "./LabApp";

export interface TeachSlide {
  title: string;
  body: string;
  formula?: string;
}

export const LAB_TEACH: Record<LabId, TeachSlide[]> = {
  isomerism: [
    {
      title: "Constitutional Isomers",
      body: "Same molecular formula, different atom connectivity — chain, position, functional, metamer, and ring-chain isomers.",
      formula: "C₄H₁₀O → 4 alcohols + 3 ethers = 7",
    },
    {
      title: "Positional Aromatic Isomers",
      body: "Disubstituted benzenes form ortho (1,2), meta (1,3), and para (1,4) isomers with distinct polarity and boiling points.",
      formula: "C₆H₅NO₃ → o-, m-, p-nitrophenol",
    },
    {
      title: "Optical & Meso Forms",
      body: "A chiral carbon bears 4 different groups (R/S). Symmetric molecules with an internal mirror plane give optically inactive meso forms.",
      formula: "2,3-dichlorobutane → 2 chiral + 1 meso = 3",
    },
    {
      title: "E/Z & Axial Chirality",
      body: "Restricted C=C rotation gives E/Z isomers; unsymmetrical allenes (abC=C=Cab) have perpendicular π planes and Ra/Sa chirality.",
      formula: "n independent unsymmetrical sites → 2ⁿ",
    },
    {
      title: "2D Wedges & 3D Conformers",
      body: "Switch between CIP-assigned 2D wedges and interactive 3D conformers to inspect stereocenters and mirror planes directly.",
      formula: "CIP rule: higher atomic number gets priority",
    },
  ],
  resonance: [
    {
      title: "What Moves in Resonance",
      body: "Only π bonds, lone pairs, and unpaired electrons delocalise. Nuclei, attached hydrogens, σ-bonds, and net charge never change.",
      formula: "Same σ-skeleton · same net charge",
    },
    {
      title: "Ranking Contributors",
      body: "Complete octets rank first, then fewer formal charges, aromatic sextets preserved, negative charge on electronegative atoms, and substitution.",
      formula: "Full octet > fewer charges > EN match",
    },
    {
      title: "+M vs −M on Benzene",
      body: "+M donors (−OH, −NH₂, −OR) push negative charge to ortho/para (5 forms). −M acceptors (−NO₂, −CHO, −CN) leave + charge at o/p (5 forms).",
      formula: "Phenol = 5 · Nitrobenzene = 5",
    },
    {
      title: "Push–Pull Aromatics",
      body: "When +M and −M sit ortho or para (o/p-nitrophenol), one extra contributor extends straight into −NO₂. At meta, −NO₂ cannot conjugate directly.",
      formula: "o-/p-nitrophenol = 6 · m-nitrophenol = 5",
    },
    {
      title: "Hückel 4n+2 & Hybrid",
      body: "The real molecule is a weighted hybrid of its major contributors. Planar cyclic rings with (4n+2) π electrons gain aromatic delocalisation energy.",
      formula: "Aromatic: 2, 6, 10, 14 πe⁻ (DE_π > 0)",
    },
  ],
  effects: [
    {
      title: "Inductive vs Mesomeric",
      body: "Inductive (−I/+I) acts through σ-bonds and fades after ~3 bonds. Mesomeric (−M/+M) acts through conjugated π systems at ortho and para sites.",
      formula: "−I: −NO₂ > −CN > −F > −Cl > −Br > −I",
    },
    {
      title: "Acidity & Conjugate Base",
      body: "Stronger acids form more stable conjugate bases. −M and −I groups stabilise anions; internal H-bonding slightly weakens o-nitrophenol vs para.",
      formula: "p-NO₂ > o-NO₂ > m-NO₂ > phenol (lower pKa)",
    },
    {
      title: "Ortho Effect & SIP",
      body: "Ortho substituents twist −COOH out of plane, boosting benzoic acid acidity (o-toluic > benzoic). In anilines, ortho bulk hinders protonation (SIP).",
      formula: "p-toluidine > m- > aniline > o-toluidine",
    },
    {
      title: "Aqueous Amine Basicity",
      body: "Solvation, +I, and sterics compete in water: secondary amines lead, while 1° and 3° swap order between methyl and ethyl series.",
      formula: "Me: 2°>1°>3°>NH₃ · Et: 2°>3°>1°>NH₃",
    },
    {
      title: "Carbocations & EAS",
      body: "Resonance (aromaticity, +M, benzylic/allylic) beats hyperconjugation (3° > 2° > 1° > CH₃⁺). Bridgehead and antiaromatic cations are destabilised.",
      formula: "Tropylium⁺ ≫ 3° > 2° > 1° > CH₃⁺",
    },
  ],
  reactions: [
    {
      title: "Elementary σ/π Steps",
      body: "Every step conserves atoms and charge. Frontier Molecular Orbital (FMO) theory predicts attack where nucleophile HOMO meets electrophile LUMO.",
      formula: "HOMO(nucleophile) → LUMO(electrophile)",
    },
    {
      title: "SN2 vs E2 Competition",
      body: "Concerted SN2 attacks backside with Walden inversion on unhindered substrates; bulky bases or hindered carbons favour anti-periplanar E2.",
      formula: "SN2 rate: 1° > 2° ≫ 3° (Walden inversion)",
    },
    {
      title: "Diels–Alder [4+2]",
      body: "A 4π conjugated diene and a 2π dienophile react in one concerted pericyclic step to form a 6-membered cyclohexene ring.",
      formula: "4πs + 2πs → cyclohexene (endo favoured)",
    },
    {
      title: "Keto–Enol Tautomerism",
      body: "Unlike resonance, tautomerism shifts an H atom and a π bond. Simple ketones stay >99% keto, while aromaticity locks phenol ~100% enol.",
      formula: "Keto ⇌ Enol (Boltzmann % from ΔG)",
    },
  ],
  spectroscopy: [
    {
      title: "¹³C NMR & Symmetry",
      body: "Chemically equivalent carbons share one ¹³C signal. Higher molecular symmetry collapses carbons into fewer distinct peaks.",
      formula: "Xylenes: p = 3 · o = 4 · m = 5 signals",
    },
    {
      title: "¹H NMR Splitting (n+1)",
      body: "n equivalent neighbouring protons split a signal into n+1 lines (e.g., ethyl −CH₃ gives a triplet and −CH₂− gives a quartet).",
      formula: "Multiplicity = n + 1 (Pascal's triangle)",
    },
    {
      title: "FT-IR & HRMS Isotopes",
      body: "IR bands fingerprint functional groups (C=O ~1715 cm⁻¹, broad O−H ~3350 cm⁻¹). Mass spec M+2 peaks reveal Cl (3:1) and Br (1:1).",
      formula: "Cl → M:M+2 = 3:1 · Br → 1:1",
    },
    {
      title: "Retrosynthesis",
      body: "Work backward from a target molecule by disconnecting strategic C−C or C−X bonds into synthons and simple starting reagents.",
      formula: "Target ⇒ Synthons → Starting materials",
    },
  ],
  ai: [
    {
      title: "QSAR & ADMET Ensemble",
      body: "Predicts aqueous solubility (logS), lipophilicity (logP), QED drug-likeness, and polar surface area offline from molecular descriptors.",
      formula: "Lipinski: MW≤500, logP≤5, HBD≤5, HBA≤10",
    },
    {
      title: "90% Conformal Intervals",
      body: "Instead of overconfident point guesses, conformal calibration wraps every prediction in a calibrated uncertainty interval.",
      formula: "True value ∈ [ŷ − q, ŷ + q] (90%)",
    },
    {
      title: "Applicability Domain",
      body: "Leverage measures how close your molecule is to the training corpus. Out-of-domain molecules are flagged transparently.",
      formula: "In-domain when leverage h ≤ h*",
    },
    {
      title: "SELFIES Designer",
      body: "Every SELFIES string decodes to a 100% valence-valid molecule, allowing safe local analog generation without syntax crashes.",
      formula: "OpenSMILES ⇄ SELFIES (100% valid)",
    },
  ],
  c3l: [
    {
      title: "Declarative Chemistry DSL",
      body: "C3L expresses molecules, curved-arrow rules, reactions, spectra, units, and formal tests in one auditable language compiled in-browser.",
      formula: "molecule · rule · reaction · test",
    },
    {
      title: "Strict Dimensional Units",
      body: "Quantities carry units and uncertainties. Incompatible conversions or physically impossible values like sub-zero Kelvin are rejected.",
      formula: "convert(quantity(25, \"degC\"), \"K\") → 298.15",
    },
    {
      title: "Stoichiometry Verifier",
      body: "Checks mass, isotope, and charge balance across every declared reaction alongside source citations before validating a module.",
      formula: "Σ atoms(reactants) == Σ atoms(products)",
    },
    {
      title: "SMILES, SMARTS & InChI",
      body: "Test Daylight SMARTS substructure patterns, convert between OpenSMILES, SELFIES, and C3InChI, and save verified modules locally.",
      formula: "OpenSMILES ⇄ SELFIES ⇄ C3InChI",
    },
  ],
};

export function KitsuneTeach({ lab, onClose }: { lab: LabId; onClose: () => void }) {
  const slides = LAB_TEACH[lab] || LAB_TEACH.isomerism;
  const [idx, setIdx] = useState(0);
  const [imgErr, setImgErr] = useState(false);

  useEffect(() => {
    setIdx(0);
  }, [lab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); onClose(); }
      else if (e.key === "ArrowRight") setIdx(i => (i < slides.length - 1 ? i + 1 : i));
      else if (e.key === "ArrowLeft") setIdx(i => (i > 0 ? i - 1 : i));
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [slides.length, onClose]);

  const s = slides[idx] || slides[0];
  const n = slides.length;

  return (
    <div
      className="tov on"
      role="dialog"
      aria-modal="true"
      aria-label="Kitsune teaching board"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="tpanel">
        <div className="timg">
          {!imgErr ? (
            <img
              src={teachUrl}
              className="tbg"
              alt="Kitsune teaching"
              onError={() => setImgErr(true)}
            />
          ) : (
            <div className="tfall">🦊</div>
          )}
          <div className="tboard" style={{ overflowY: "auto" }}>
            <div className="tstep">
              <div className="btitle">{s.title}</div>
              <div className="bbody">{s.body}</div>
              {s.formula ? <code className="bform">{s.formula}</code> : null}
            </div>
          </div>
          <button type="button" className="tcls" aria-label="Close teaching board" onClick={onClose}>✕</button>
        </div>
        <div className="tfoot">
          <div className="tind">Step {idx + 1} of {n}</div>
          <div className="tdots">
            {slides.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={`Step ${i + 1}`}
                onClick={() => setIdx(i)}
                className={`tdot${i === idx ? " on" : ""}`}
                style={{ border: 0, padding: 0, cursor: "pointer" }}
              />
            ))}
          </div>
          <div className="tnav">
            <button
              type="button"
              className="tns"
              disabled={idx === 0}
              onClick={() => setIdx(i => Math.max(0, i - 1))}
            >
              ← Back
            </button>
            <button
              type="button"
              className="tnp"
              onClick={() => { if (idx < n - 1) setIdx(i => i + 1); else onClose(); }}
            >
              {idx < n - 1 ? "Next →" : "Done ✓"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
