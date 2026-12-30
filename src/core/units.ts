/* ─────────────────────────────────────────────────────────────────────────────
   Dimensional Units & Quantities for C3L v2.2 Unified.
   Enforces explicit units, dimensional consistency, uncertainty propagation,
   absolute-zero temperature bounds, and rejects invalid operations (such as
   adding absolute temperatures or mixing incompatible dimensions).
   ───────────────────────────────────────────────────────────────────────────── */

export interface Quantity {
  kind: 'quantity';
  value: number;
  unit: string;
  dimension: string;
  uncertainty?: number;
}

const UNITS: Record<string, { dimension: string; scale: number; offset?: number }> = {
  // Temperature
  K: { dimension: 'temperature', scale: 1 },
  '°C': { dimension: 'temperature', scale: 1, offset: 273.15 },
  degC: { dimension: 'temperature', scale: 1, offset: 273.15 },
  '°F': { dimension: 'temperature', scale: 5 / 9, offset: 273.15 - (32 * 5) / 9 },
  degF: { dimension: 'temperature', scale: 5 / 9, offset: 273.15 - (32 * 5) / 9 },
  // Amount
  mol: { dimension: 'amount', scale: 1 },
  mmol: { dimension: 'amount', scale: 1e-3 },
  umol: { dimension: 'amount', scale: 1e-6 },
  'µmol': { dimension: 'amount', scale: 1e-6 },
  // Mass
  g: { dimension: 'mass', scale: 1 },
  mg: { dimension: 'mass', scale: 1e-3 },
  kg: { dimension: 'mass', scale: 1e3 },
  ug: { dimension: 'mass', scale: 1e-6 },
  'µg': { dimension: 'mass', scale: 1e-6 },
  // Volume
  L: { dimension: 'volume', scale: 1 },
  mL: { dimension: 'volume', scale: 1e-3 },
  uL: { dimension: 'volume', scale: 1e-6 },
  'µL': { dimension: 'volume', scale: 1e-6 },
  // Concentration
  M: { dimension: 'concentration', scale: 1 },
  'mol/L': { dimension: 'concentration', scale: 1 },
  mM: { dimension: 'concentration', scale: 1e-3 },
  uM: { dimension: 'concentration', scale: 1e-6 },
  'µM': { dimension: 'concentration', scale: 1e-6 },
  // Pressure
  Pa: { dimension: 'pressure', scale: 1 },
  kPa: { dimension: 'pressure', scale: 1e3 },
  bar: { dimension: 'pressure', scale: 1e5 },
  atm: { dimension: 'pressure', scale: 101325 },
  // Time
  s: { dimension: 'time', scale: 1 },
  min: { dimension: 'time', scale: 60 },
  h: { dimension: 'time', scale: 3600 },
  // Molar mass
  'g/mol': { dimension: 'molar_mass', scale: 1 },
  'mg/mmol': { dimension: 'molar_mass', scale: 1 },
  // Molar energy
  'J/mol': { dimension: 'molar_energy', scale: 1 },
  'kJ/mol': { dimension: 'molar_energy', scale: 1000 },
  'cal/mol': { dimension: 'molar_energy', scale: 4.184 },
  'kcal/mol': { dimension: 'molar_energy', scale: 4184 },
  eV: { dimension: 'molar_energy', scale: 96485.33212 },
  // Length / bond distance / wavelength
  m: { dimension: 'length', scale: 1 },
  nm: { dimension: 'length', scale: 1e-9 },
  pm: { dimension: 'length', scale: 1e-12 },
  'Å': { dimension: 'length', scale: 1e-10 },
  A: { dimension: 'length', scale: 1e-10 },
  // Spectroscopy wavenumber
  'cm-1': { dimension: 'wavenumber', scale: 1 },
  'cm⁻¹': { dimension: 'wavenumber', scale: 1 },
  // Electrochemical potential
  V: { dimension: 'potential', scale: 1 },
  mV: { dimension: 'potential', scale: 1e-3 },
  // Dimensionless & logarithmic scales
  '1': { dimension: 'dimensionless', scale: 1 },
  pH: { dimension: 'pH', scale: 1 },
  pKa: { dimension: 'pKa', scale: 1 },
  ppm: { dimension: 'chemical_shift', scale: 1 },
};

export const supportedUnits = Object.keys(UNITS);

export function quantity(value: unknown, unit: unknown, uncertainty?: unknown): Quantity {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error('quantity requires a finite numeric value');
  }
  if (typeof unit !== 'string' || !Object.prototype.hasOwnProperty.call(UNITS, unit)) {
    throw new Error(`Unsupported unit "${String(unit)}". Use an explicitly supported unit.`);
  }
  if (uncertainty !== undefined && (typeof uncertainty !== 'number' || !Number.isFinite(uncertainty) || uncertainty < 0)) {
    throw new Error('Uncertainty must be a finite non-negative number in the same unit');
  }
  const def = UNITS[unit];
  if (def.dimension === 'temperature' && value * def.scale + (def.offset || 0) < 0) {
    throw new Error('Temperature cannot be below absolute zero');
  }
  return {
    kind: 'quantity',
    value,
    unit,
    dimension: def.dimension,
    ...(uncertainty === undefined ? {} : { uncertainty }),
  };
}

export function isQuantity(value: unknown): value is Quantity {
  if (!value || typeof value !== 'object' || (value as Quantity).kind !== 'quantity') return false;
  const q = value as Quantity;
  if (Object.keys(q).some(key => !['kind', 'value', 'unit', 'dimension', 'uncertainty'].includes(key))) return false;
  try {
    return quantity(q.value, q.unit, q.uncertainty).dimension === q.dimension;
  } catch {
    return false;
  }
}

export function convert(value: unknown, target: unknown): Quantity {
  if (!isQuantity(value)) throw new Error('convert expects a quantity');
  if (typeof target !== 'string' || !Object.prototype.hasOwnProperty.call(UNITS, target)) {
    throw new Error(`Unsupported unit "${String(target)}"`);
  }
  const from = UNITS[value.unit];
  const to = UNITS[target];
  if (from.dimension !== to.dimension) {
    throw new Error(`Cannot convert ${from.dimension} (${value.unit}) to ${to.dimension} (${target})`);
  }
  const convertedValue = (value.value * from.scale + (from.offset || 0) - (to.offset || 0)) / to.scale;
  const convertedUnc = value.uncertainty === undefined ? undefined : (value.uncertainty * from.scale) / to.scale;
  return quantity(convertedValue, target, convertedUnc);
}

export function addQuantities(a: unknown, b: unknown): Quantity {
  if (!isQuantity(a) || !isQuantity(b)) throw new Error('add_quantity expects two quantities');
  if (a.dimension === 'temperature') {
    throw new Error('Adding absolute temperatures is undefined; use explicit temperature differences');
  }
  const converted = convert(b, a.unit);
  const unc = a.uncertainty === undefined && converted.uncertainty === undefined
    ? undefined
    : Math.hypot(a.uncertainty || 0, converted.uncertainty || 0);
  return quantity(a.value + converted.value, a.unit, unc);
}

export function unitDimension(unit: string): string | null {
  return Object.prototype.hasOwnProperty.call(UNITS, unit) ? UNITS[unit].dimension : null;
}
