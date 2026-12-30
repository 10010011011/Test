/* ─────────────────────────────────────────────────────────────────────────────
   Strict Chemical Document Validator for C3L v2.2 Unified.
   Validates `language`, `source`, `molecule`, `reaction`, `measurement`,
   `mixture`, and `test` declarations in strict mode with source-linked
   diagnostics: exact formula/charge/isotope conservation, unit & dimension
   checks, mixture basis normalization, and provenance enforcement.
   ───────────────────────────────────────────────────────────────────────────── */

import { C3L, C3LError } from '../lang/c3l';
import {
  Mol, parseSmiles, molFormula, exactMass, toSmiles,
} from './chem';
import { quantity, isQuantity, convert, addQuantities, type Quantity } from './units';

export interface ValidationDiagnostic {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  line?: number;
  decl?: string;
}

export interface ValidatedMolecule {
  id: string;
  smiles: string;
  formula: string;
  charge: number;
  exactMass: number;
  isotopeComposition: Record<string, number>;
  components: number;
  radicalElectrons: number;
  source?: string;
}

export interface ValidatedReaction {
  id: string;
  balanced: boolean;
  reactants: { molecule: string; coefficient: number }[];
  products: { molecule: string; coefficient: number }[];
  source?: string;
}

export interface ValidatedMeasurement {
  id: string;
  molecule: string;
  property: string;
  value: Quantity;
  source?: string;
}

export interface DocumentValidationReport {
  ok: boolean;
  diagnostics: ValidationDiagnostic[];
  molecules: ValidatedMolecule[];
  reactions: ValidatedReaction[];
  measurements: ValidatedMeasurement[];
  sources: string[];
  tests: { name: string; ok: boolean; failures: string[] }[];
}

const PROPERTY_DIMENSIONS: Record<string, string[]> = {
  temperature: ['temperature'],
  melting_point: ['temperature'],
  boiling_point: ['temperature'],
  mass: ['mass'],
  molar_mass: ['molar_mass'],
  amount: ['amount'],
  volume: ['volume'],
  concentration: ['concentration'],
  pressure: ['pressure'],
  time: ['time'],
  enthalpy: ['molar_energy'],
  free_energy: ['molar_energy'],
  activation_energy: ['molar_energy'],
  bond_length: ['length'],
  wavelength: ['length'],
  wavenumber: ['wavenumber'],
  potential: ['potential'],
  pH: ['pH'],
  pKa: ['pKa', 'dimensionless'],
  chemical_shift: ['chemical_shift'],
};

const ALLOWED_MOLECULE_FIELDS = new Set(['name', 'smiles', 'formula', 'charge', 'source', 'stereo', 'phase', 'description', 'tags']);
const ALLOWED_REACTION_FIELDS = new Set(['name', 'reactants', 'products', 'agents', 'source', 'description', 'conditions']);
const ALLOWED_MEASUREMENT_FIELDS = new Set(['name', 'molecule', 'property', 'value', 'source', 'conditions', 'note']);
const ALLOWED_MIXTURE_FIELDS = new Set(['name', 'components', 'basis', 'source', 'description']);
const ALLOWED_SOURCE_FIELDS = new Set(['name', 'title', 'url', 'doi', 'accessed', 'citation', 'note']);
const KNOWN_DECL_KINDS = new Set(['language', 'source', 'molecule', 'reaction', 'measurement', 'mixture', 'study', 'settings', 'element', 'context', 'spectrum', 'retrosynth', 'constraint']);

function elementFormulaNoCharge(mol: Mol): string {
  // ASCII Hill formula without trailing charge suffix
  const subs = '₀₁₂₃₄₅₆₇₈₉';
  return molFormula(mol)
    .replace(/[₀-₉]/g, ch => String(subs.indexOf(ch)))
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻+-]+$/, '');
}

function isotopeCounts(mol: Mol): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const a of mol.atoms) {
    const key = a.isotope ? `[${a.isotope}${a.el}]` : a.el;
    counts[key] = (counts[key] || 0) + 1;
    if (a.h > 0) counts.H = (counts.H || 0) + a.h;
  }
  return counts;
}

function componentCount(mol: Mol): number {
  const n = mol.atoms.length;
  if (n === 0) return 0;
  const seen = new Uint8Array(n);
  let comps = 0;
  for (let i = 0; i < n; i++) {
    if (seen[i]) continue;
    comps++;
    const stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const u = stack.pop()!;
      for (const b of mol.bonds) {
        const v = b.a === u ? b.b : b.b === u ? b.a : -1;
        if (v >= 0 && !seen[v]) { seen[v] = 1; stack.push(v); }
      }
    }
  }
  return comps;
}

function validIsoDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export function validateDocument(sourceCode: string, filename = 'document.c3l'): DocumentValidationReport {
  const diagnostics: ValidationDiagnostic[] = [];
  const molecules: ValidatedMolecule[] = [];
  const reactions: ValidatedReaction[] = [];
  const measurements: ValidatedMeasurement[] = [];
  const sources: string[] = [];
  const molMap = new Map<string, { mol: Mol; meta: ValidatedMolecule }>();
  const sourceSet = new Set<string>();

  const env = new C3L({ strict: true, maxSteps: 50000, maxCallDepth: 64 });
  env.define('quantity', (v, u, unc) => quantity(v, u, unc));
  env.define('convert', (q, u) => convert(q, u));
  env.define('add_quantity', (a, b) => addQuantities(a, b));
  env.define('formula', id => {
    const entry = typeof id === 'string' ? molMap.get(id) : null;
    if (!entry) throw new Error(`Unknown molecule "${String(id)}"`);
    return entry.meta.formula;
  });
  env.define('charge', id => {
    const entry = typeof id === 'string' ? molMap.get(id) : null;
    if (!entry) throw new Error(`Unknown molecule "${String(id)}"`);
    return entry.meta.charge;
  });

  try {
    env.load(sourceCode, filename);
  } catch (e) {
    const err = e as C3LError;
    diagnostics.push({
      severity: 'error',
      code: 'SYNTAX_OR_STRICT_ERROR',
      message: err.message,
      line: err.line || 1,
    });
    return { ok: false, diagnostics, molecules, reactions, measurements, sources, tests: [] };
  }

  // Flag unknown declaration kinds
  for (const [kind, map] of env.decls.entries()) {
    if (!KNOWN_DECL_KINDS.has(kind)) {
      for (const name of map.keys()) {
        diagnostics.push({ severity: 'error', code: 'UNKNOWN_DECLARATION', decl: `${kind} "${name}"`, message: `Unsupported declaration kind "${kind}"` });
      }
    }
  }

  // 1. Validate sources
  for (const [id, raw] of (env.decls.get('source')?.entries() || [])) {
    const rec = raw as Record<string, unknown>;
    for (const key of Object.keys(rec)) {
      if (!ALLOWED_SOURCE_FIELDS.has(key)) {
        diagnostics.push({ severity: 'error', code: 'UNKNOWN_FIELD', decl: `source "${id}"`, message: `Unknown field "${key}" in source "${id}"` });
      }
    }
    if (typeof rec.accessed === 'string' && !validIsoDate(rec.accessed)) {
      diagnostics.push({ severity: 'error', code: 'SOURCE_DATE', decl: `source "${id}"`, message: `Invalid calendar date "${rec.accessed}"` });
    }
    sourceSet.add(id);
    sources.push(id);
  }

  // 2. Validate molecules
  for (const [id, raw] of (env.decls.get('molecule')?.entries() || [])) {
    const rec = raw as Record<string, unknown>;
    for (const key of Object.keys(rec)) {
      if (!ALLOWED_MOLECULE_FIELDS.has(key)) {
        diagnostics.push({ severity: 'error', code: 'UNKNOWN_FIELD', decl: `molecule "${id}"`, message: `Unknown field "${key}" in molecule "${id}"` });
      }
    }
    if (typeof rec.source === 'string' && !sourceSet.has(rec.source)) {
      diagnostics.push({ severity: 'error', code: 'UNKNOWN_SOURCE', decl: `molecule "${id}"`, message: `Undeclared source "${rec.source}"` });
    }
    if (typeof rec.smiles !== 'string' || !rec.smiles.trim()) {
      diagnostics.push({ severity: 'error', code: 'STRUCTURE_REQUIRED', decl: `molecule "${id}"`, message: `Molecule "${id}" requires an explicit smiles string (formula-only identity is ambiguous)` });
      continue;
    }
    if (/\s/.test(rec.smiles.trim()) || rec.smiles.includes('*') || rec.smiles.includes('~')) {
      diagnostics.push({ severity: 'error', code: 'INVALID_STRUCTURE', decl: `molecule "${id}"`, message: `SMILES "${rec.smiles}" contains whitespace or wildcard/query tokens` });
      continue;
    }
    let mol: Mol;
    try {
      mol = parseSmiles(rec.smiles.trim());
    } catch (e) {
      diagnostics.push({ severity: 'error', code: 'INVALID_STRUCTURE', decl: `molecule "${id}"`, message: (e as Error).message });
      continue;
    }
    const calcFormula = elementFormulaNoCharge(mol);
    const calcCharge = mol.atoms.reduce((s, a) => s + a.charge, 0);
    if (typeof rec.formula === 'string' && rec.formula !== calcFormula) {
      diagnostics.push({ severity: 'error', code: 'FORMULA_MISMATCH', decl: `molecule "${id}"`, message: `Declared formula "${rec.formula}" does not match graph formula "${calcFormula}"` });
    }
    if (typeof rec.charge === 'number' && rec.charge !== calcCharge) {
      diagnostics.push({ severity: 'error', code: 'CHARGE_MISMATCH', decl: `molecule "${id}"`, message: `Declared charge ${rec.charge} does not match graph charge ${calcCharge}` });
    }
    const rads = mol.atoms.reduce((s, _, idx) => s + mol.radicals(idx), 0);
    if (rads > 0) {
      diagnostics.push({ severity: 'warning', code: 'OPEN_SHELL_UNVALIDATED', decl: `molecule "${id}"`, message: `Open-shell species (${rads} unpaired electron${rads > 1 ? 's' : ''}): verify spin state independently` });
    }
    const meta: ValidatedMolecule = {
      id,
      smiles: toSmiles(mol),
      formula: calcFormula,
      charge: calcCharge,
      exactMass: Math.round(exactMass(mol) * 100000) / 100000,
      isotopeComposition: isotopeCounts(mol),
      components: componentCount(mol),
      radicalElectrons: rads,
      source: typeof rec.source === 'string' ? rec.source : undefined,
    };
    molMap.set(id, { mol, meta });
    molecules.push(meta);
  }

  // 3. Validate reactions (atom, isotope, and net-charge stoichiometry balance)
  for (const [id, raw] of (env.decls.get('reaction')?.entries() || [])) {
    const rec = raw as Record<string, unknown>;
    for (const key of Object.keys(rec)) {
      if (!ALLOWED_REACTION_FIELDS.has(key)) {
        diagnostics.push({ severity: 'error', code: 'UNKNOWN_FIELD', decl: `reaction "${id}"`, message: `Unknown field "${key}" in reaction "${id}"` });
      }
    }
    if (typeof rec.source === 'string' && !sourceSet.has(rec.source)) {
      diagnostics.push({ severity: 'error', code: 'UNKNOWN_SOURCE', decl: `reaction "${id}"`, message: `Undeclared source "${rec.source}"` });
    }
    if (rec.agents !== undefined && !Array.isArray(rec.agents)) {
      diagnostics.push({ severity: 'error', code: 'INVALID_AGENTS', decl: `reaction "${id}"`, message: 'agents must be a list of molecule identifiers' });
    }
    const parseSide = (side: unknown, label: string) => {
      const out: { molecule: string; coefficient: number }[] = [];
      if (!Array.isArray(side)) {
        diagnostics.push({ severity: 'error', code: 'INVALID_REACTION_SIDE', decl: `reaction "${id}"`, message: `${label} must be a list` });
        return out;
      }
      for (const item of side) {
        if (typeof item === 'string') {
          if (!molMap.has(item)) diagnostics.push({ severity: 'error', code: 'UNKNOWN_MOLECULE', decl: `reaction "${id}"`, message: `Unknown molecule "${item}" in ${label}` });
          else out.push({ molecule: item, coefficient: 1 });
        } else if (item && typeof item === 'object') {
          const obj = item as { molecule?: unknown; coefficient?: unknown };
          const molId = typeof obj.molecule === 'string' ? obj.molecule : '';
          const coeff = obj.coefficient === undefined ? 1 : Number(obj.coefficient);
          if (!Number.isFinite(coeff) || coeff <= 0) {
            diagnostics.push({ severity: 'error', code: 'INVALID_COEFFICIENT', decl: `reaction "${id}"`, message: `Invalid stoichiometric coefficient ${String(obj.coefficient)}` });
          } else if (!molMap.has(molId)) {
            diagnostics.push({ severity: 'error', code: 'UNKNOWN_MOLECULE', decl: `reaction "${id}"`, message: `Unknown molecule "${molId}" in ${label}` });
          } else {
            out.push({ molecule: molId, coefficient: coeff });
          }
        }
      }
      return out;
    };

    const lhs = parseSide(rec.reactants, 'reactants');
    const rhs = parseSide(rec.products, 'products');
    const tally = (side: { molecule: string; coefficient: number }[]) => {
      const atoms: Record<string, number> = {};
      let q = 0;
      for (const { molecule: mid, coefficient } of side) {
        const entry = molMap.get(mid)!;
        q += entry.meta.charge * coefficient;
        for (const [iso, count] of Object.entries(entry.meta.isotopeComposition)) {
          atoms[iso] = (atoms[iso] || 0) + count * coefficient;
        }
      }
      return { atoms, charge: q };
    };
    const tL = tally(lhs), tR = tally(rhs);
    const allKeys = new Set([...Object.keys(tL.atoms), ...Object.keys(tR.atoms)]);
    let balanced = Math.abs(tL.charge - tR.charge) < 1e-9;
    for (const k of allKeys) {
      if (Math.abs((tL.atoms[k] || 0) - (tR.atoms[k] || 0)) > 1e-9) balanced = false;
    }
    if (!balanced && lhs.length && rhs.length) {
      diagnostics.push({
        severity: 'error',
        code: 'UNBALANCED_REACTION',
        decl: `reaction "${id}"`,
        message: `Reaction "${id}" does not conserve isotopes/atoms or net charge (LHS q=${tL.charge}, RHS q=${tR.charge})`,
      });
    }
    reactions.push({ id, balanced, reactants: lhs, products: rhs, source: typeof rec.source === 'string' ? rec.source : undefined });
  }

  // 4. Validate measurements (explicit units & dimensional consistency)
  for (const [id, raw] of (env.decls.get('measurement')?.entries() || [])) {
    const rec = raw as Record<string, unknown>;
    for (const key of Object.keys(rec)) {
      if (!ALLOWED_MEASUREMENT_FIELDS.has(key)) {
        diagnostics.push({ severity: 'error', code: 'UNKNOWN_FIELD', decl: `measurement "${id}"`, message: `Unknown field "${key}" in measurement "${id}"` });
      }
    }
    if (typeof rec.source === 'string' && !sourceSet.has(rec.source)) {
      diagnostics.push({ severity: 'error', code: 'UNKNOWN_SOURCE', decl: `measurement "${id}"`, message: `Undeclared source "${rec.source}"` });
    }
    if (!isQuantity(rec.value)) {
      diagnostics.push({ severity: 'error', code: 'UNIT_REQUIRED', decl: `measurement "${id}"`, message: `Measurement "${id}" value must use quantity(value, "unit")` });
      continue;
    }
    const prop = typeof rec.property === 'string' ? rec.property : '';
    const allowedDims = PROPERTY_DIMENSIONS[prop];
    if (allowedDims && !allowedDims.includes(rec.value.dimension)) {
      diagnostics.push({
        severity: 'error',
        code: 'DIMENSION_MISMATCH',
        decl: `measurement "${id}"`,
        message: `Property "${prop}" expects ${allowedDims.join(' or ')}, got ${rec.value.dimension} (${rec.value.unit})`,
      });
      continue;
    }
    measurements.push({
      id,
      molecule: String(rec.molecule || ''),
      property: prop,
      value: rec.value,
      source: typeof rec.source === 'string' ? rec.source : undefined,
    });
  }

  // 5. Validate mixtures (explicit basis & fraction sum check)
  for (const [id, raw] of (env.decls.get('mixture')?.entries() || [])) {
    const rec = raw as Record<string, unknown>;
    for (const key of Object.keys(rec)) {
      if (!ALLOWED_MIXTURE_FIELDS.has(key)) {
        diagnostics.push({ severity: 'error', code: 'UNKNOWN_FIELD', decl: `mixture "${id}"`, message: `Unknown field "${key}" in mixture "${id}"` });
      }
    }
    const basis = rec.basis;
    if (basis !== 'mole_fraction' && basis !== 'mass_fraction' && basis !== 'volume_fraction') {
      diagnostics.push({ severity: 'error', code: 'INVALID_MIXTURE_BASIS', decl: `mixture "${id}"`, message: `Mixture "${id}" must specify basis: "mole_fraction" | "mass_fraction" | "volume_fraction"` });
    }
    if (Array.isArray(rec.components)) {
      let sum = 0;
      for (const c of rec.components as { molecule?: string; fraction?: number }[]) {
        if (c.molecule && !molMap.has(c.molecule)) {
          diagnostics.push({ severity: 'error', code: 'UNKNOWN_MOLECULE', decl: `mixture "${id}"`, message: `Unknown mixture component "${c.molecule}"` });
        }
        if (typeof c.fraction !== 'number' || c.fraction < 0 || c.fraction > 1) {
          diagnostics.push({ severity: 'error', code: 'INVALID_FRACTION', decl: `mixture "${id}"`, message: `Mixture component fraction must be between 0 and 1` });
        } else {
          sum += c.fraction;
        }
      }
      if (Math.abs(sum - 1) > 1e-4) {
        diagnostics.push({ severity: 'error', code: 'MIXTURE_SUM', decl: `mixture "${id}"`, message: `Mixture "${id}" component fractions sum to ${sum.toFixed(4)} (expected 1.0)` });
      }
    }
  }

  // 6. Run executable test blocks inside the document
  const testResults = env.runTests();
  for (const t of testResults) {
    if (!t.ok) {
      diagnostics.push({
        severity: 'error',
        code: 'ASSERTION_FAILED',
        decl: `test "${t.name}"`,
        message: t.failures.join('; '),
      });
    }
  }

  return {
    ok: diagnostics.every(d => d.severity !== 'error'),
    diagnostics,
    molecules,
    reactions,
    measurements,
    sources,
    tests: testResults,
  };
}
