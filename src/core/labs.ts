/* Public surface of the C3 v2.0 core: everything the UI, API routes, AI featurizer and
   test-suite need, plus the lab-level builtins that let C3L code drive all labs and verifiers. */
import { lang, resolve } from './runtime';
import { ChemError, parseSmiles } from './chem';
import { isomerLab, stereoFor } from './isomers';
import { resonanceLab } from './resonance';
import { effectsLab } from './effects';
import { tautomerLab, reactionLab } from './reactions';
import { spectroscopyLab } from './spectroscopy';
import { compileSmarts } from './smarts';
import { selftestSrc } from '../c3l/sources.generated';
import { quantity, convert, addQuantities, supportedUnits } from './units';
import { validateDocument } from './validator';
import { retrieveName } from '../ai/retrieval';

lang
  .define('resolve', (text: string) => { const r = resolve(text); if (!r.ok || !r.mol) throw new ChemError(r.error || 'unresolved', 'input'); return r.mol; })
  .define('isomer_count', (text: string) => isomerLab(text).total)
  .define('isomer_names', (text: string) => isomerLab(text).isomers.map(r => r.display))
  .define('stereo_count', (text: string) => { const s = isomerLab(text); return stereoFor(s.isomers[s.selected]).isomers.length; })
  .define('resonance_count', (text: string) => resonanceLab(text).contributors.length)
  .define('contributors', (text: string) => resonanceLab(text).contributors.map(c => c.mol))
  .define('tautomer_count', (text: string) => tautomerLab(text).tautomers.length)
  .define('reaction_count', (a: string, b?: string) => reactionLab(a, b || '').outcomes.length)
  .define('c13_signals', (text: string) => spectroscopyLab(text).c13Nmr.length)
  .define('h1_signals', (text: string) => spectroscopyLab(text).h1Nmr.length)
  .define('ir_band_count', (text: string) => spectroscopyLab(text).irPeaks.length)
  .define('retrosyn_count', (text: string) => spectroscopyLab(text).retrosynthesis.length)
  .define('verify_c3l', () => lang.verify(
    sm => { try { parseSmiles(sm); return null; } catch (e) { return (e as Error).message; } },
    pat => { try { compileSmarts(pat); return null; } catch (e) { return (e as Error).message; } },
  ).ok)
  .define('compare', (items: string[], ctx?: string) => effectsLab(items, ctx || 'auto').ranking.map(r => r.label))
  .define('rejects', (items: string[]) => { try { effectsLab(items); return ''; } catch (e) { return (e as ChemError).code || 'error'; } })
  .define('quantity', (v: unknown, u: unknown, unc?: unknown) => quantity(v, u, unc))
  .define('convert', (q: unknown, u: unknown) => convert(q, u))
  .define('add_quantity', (a: unknown, b: unknown) => addQuantities(a, b))
  .define('supported_units', () => supportedUnits.slice())
  .define('retrieve_name', (q: string) => retrieveName(String(q || '')))
  .define('validate_doc', (code: string) => validateDocument(String(code || '')));

lang.load(selftestSrc, 'selftest.c3l');

export { lang, resolve, resolveForViewer, describe, lookupCompound, namesFor, invalidateCompoundIndexes } from './runtime';
export * from './chem';
export { parseCondensed } from './condensed';
export { iupacName, functionalGroups, principalGroup } from './naming';
export { isomerLab, groupIsomers, isomerType, stereoFor, stereoCounts, describeIsomer, type IsomerSet, type IsomerRecord, type GroupMode, type IsomerGroup } from './isomers';
export { stereoisomers, smilesStereoHint, depict, conformer, layout2D, type Depiction, type Conformer, type StereoUnit, type P2 } from './stereo';
export { resonanceLab, resonanceOf, type ResonanceResult, type ResonanceMode, type Contributor } from './resonance';
export { effectsLab, effectsContexts, type EffectsResult, type SpeciesReport, type EffectNote, type EffectKind } from './effects';
export { tautomerLab, enumerateTautomers, reactionLab, fmoAnalysis, type TautomerResult, type TautomerEntry, type ReactionLabResult, type ReactionOutcome, type FmoSummary } from './reactions';
export { spectroscopyLab, computeMassSpectrum, atomSymmetryOrbits, type SpectroscopyReport, type C13Signal, type H1Signal, type IrPeak, type MsPeak, type RetrosynDisconnection } from './spectroscopy';
export { solveHuckel, type HuckelResult, type HuckelOrbital } from './huckel';
export { compileSmarts, matchSmarts, hasSmarts, countSmarts, type SmartsGraph } from './smarts';
export { toSelfies, parseSelfies, toC3Inchi, parseC3Inchi, toStructureKey, computeDescriptors, type PhysChemDescriptors } from './identifiers';

export { quantity, convert, addQuantities, isQuantity, supportedUnits, unitDimension, type Quantity } from './units';
export { validateDocument, type DocumentValidationReport, type ValidationDiagnostic } from './validator';
export { retrieveName, getRetrievalModel, fitRetrievalModel, normalizeName, type RetrievalResult, type RetrievalCandidate } from '../ai/retrieval';
