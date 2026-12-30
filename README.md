# Chem3D · C3L v2.2 Unified (100% Offline)

Unified, offline single-file chemistry platform merging:
- **Base Chem3D + C3L v1** (`build-chemistry-dsl-and-modules.zip`): original Project Kitsune landing screen, all 7 native 3D modules, intact fonts & assets, and single-file Vite offline packaging.
- **Universal C3L v2.1+ & Chemistry Engines** (`upgrade-c3l-and-chemistry-ai.zip`): σ-bond mechanistic `reaction` rules (`SN2`, `E2`, Diels–Alder, `6π` electrocyclic), prototropic tautomerism, FT-IR / ¹³C & ¹H NMR / HRMS isotopic spectroscopy, retrosynthesis, 118-element kernel, Daylight SMARTS, SELFIES, Hückel MO, and Chem3D-HybridNet QSAR/ADMET.
- **Strict Language Rigor & Non-Generative Retrieval** (`upgrade-c3l-and-ai-integration.zip`): hardened C3L v2.2 strict mode (prototype blocking, finite math/division-by-zero checks, duplicate-key/param/builtin guards, step & call-depth bounds), first-class dimensional units (`quantity`, `convert`, `add_quantity`), strict stoichiometric/isotope/charge/measurement/mixture document validator (`validateDocument`), and a non-generative character TF-IDF name retriever fitted from the 517-structure RDKit-validated C3 + PubChem corpus.

## Quick Start

```sh
npm install
npm run typecheck   # tsc --noEmit
npm test            # 81 Vitest tests (kernel, C3L v2.2, names, labs, units, validator, retrieval, E2E)
npm run verify:c3l  # 16 formal chemistry & AI verification suites
npm run build       # builds single self-contained offline dist/index.html
```

Everything runs 100% offline in the browser (no PostgreSQL, no backend server, no API keys). Custom C3L modules and AI history persist in `localStorage`.
