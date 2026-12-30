/* ─────────────────────────────────────────────────────────────────────────────
   Universal Chemical Representations (SELFIES, Layered C3InChI, Structure Keys)
   & Quantitative Physico-Chemical / Medicinal Chemistry Descriptors (Crippen, Ertl, QED).
   ───────────────────────────────────────────────────────────────────────────── */
import {
  Mol, ChemError, canonical, allowedValences, implicitH, ringBondFlags,
  aromaticRings, hybridization, molecularWeight, exactMass, unsaturation, wienerIndex,
  formulaCounts, hillOrder, ELEMENTS,
} from './chem';

/* ═══ 1. SELFIES (Self-Referencing Embedded Strings — 100% Valid Grammar) ═══ */
const INDEX_ALPHABET = [
  '[C]', '[Ring1]', '[Ring2]', '[Branch1]', '[=Branch1]', '[#Branch1]',
  '[Branch2]', '[=Branch2]', '[#Branch2]', '[O]', '[N]', '[=N]', '[=C]', '[#C]', '[S]', '[P]',
];

function encodeIndexTokens(num: number, count: number): string[] {
  const base = INDEX_ALPHABET.length;
  const out = new Array<string>(count);
  let v = Math.max(0, num);
  for (let k = count - 1; k >= 0; k--) {
    out[k] = INDEX_ALPHABET[v % base];
    v = Math.floor(v / base);
  }
  return out;
}

function decodeIndexTokens(toks: string[]): number {
  const base = INDEX_ALPHABET.length;
  let v = 0;
  for (const t of toks) {
    const idx = INDEX_ALPHABET.indexOf(t);
    v = v * base + (idx >= 0 ? idx : 0);
  }
  return v;
}

function atomSelfiesToken(mol: Mol, i: number, bondOrder: number): string {
  const bPrefix = bondOrder === 2 ? '=' : bondOrder === 3 ? '#' : '';
  const a = mol.atoms[i];
  const stdH = a.charge === 0 && !a.isotope ? implicitH(a.el, 0, mol.bondSum(i)) : -1;
  if (stdH === a.h && !a.isotope && a.charge === 0) return `[${bPrefix}${a.el}]`;
  const iso = a.isotope ? String(a.isotope) : '';
  const hStr = a.h > 0 ? `H${a.h > 1 ? a.h : ''}` : 'H0';
  const qStr = a.charge === 0 ? '' : (a.charge > 0 ? `+${a.charge}` : `${a.charge}`);
  return `[${bPrefix}${iso}${a.el}${hStr}${qStr}]`;
}

/** Encode a connected or multi-component Mol into SELFIES */
export function toSelfies(mol: Mol): string {
  if (mol.atoms.length === 0) return '';
  const rank = canonical(mol).rank;
  const n = mol.atoms.length, adj = mol.adj;
  const sorted = (i: number) => [...adj[i]].sort((x, y) => rank[x.to] - rank[y.to]);
  const seen = new Array<boolean>(n).fill(false);
  const parent = new Array<number>(n).fill(-1);
  const tree = new Set<number>();
  const roots = mol.atoms.map((_, i) => i).sort((x, y) => rank[x] - rank[y]);

  const compTokens: string[] = [];
  for (const root of roots) {
    if (seen[root]) continue;
    if (compTokens.length > 0) compTokens.push('[.]');

    const walk = (u: number) => {
      seen[u] = true;
      for (const e of sorted(u)) if (!seen[e.to]) { tree.add(e.bond); parent[e.to] = u; walk(e.to); }
    };
    walk(root);

    const emittedOrder: number[] = [];
    const emitPos = new Map<number, number>();
    const closedBonds = new Set<number>();

    const emitSubtree = (u: number, inBondOrder: number): string[] => {
      const toks: string[] = [atomSelfiesToken(mol, u, inBondOrder)];
      emitPos.set(u, emittedOrder.length);
      emittedOrder.push(u);

      // Ring closures back to already-emitted ancestors
      for (const e of sorted(u)) {
        if (tree.has(e.bond) || closedBonds.has(e.bond)) continue;
        if (emitPos.has(e.to)) {
          closedBonds.add(e.bond);
          const dist = emittedOrder.length - 1 - emitPos.get(e.to)! - 1;
          const bo = mol.bonds[e.bond].order;
          const rTag = bo === 2 ? '[=Ring2]' : bo === 3 ? '[#Ring2]' : dist < 16 ? '[Ring1]' : '[Ring2]';
          const nIdx = rTag === '[Ring1]' ? 1 : 2;
          toks.push(rTag, ...encodeIndexTokens(dist, nIdx));
        }
      }

      const kids = sorted(u).filter(e => tree.has(e.bond) && parent[e.to] === u);
      kids.forEach((e, idx) => {
        const bo = mol.bonds[e.bond].order;
        if (idx < kids.length - 1) {
          const sub = emitSubtree(e.to, 1);
          const lenCode = sub.length - 1;
          const bPrefix = bo === 2 ? '=' : bo === 3 ? '#' : '';
          if (lenCode < 16) toks.push(`[${bPrefix}Branch1]`, ...encodeIndexTokens(lenCode, 1), ...sub);
          else toks.push(`[${bPrefix}Branch2]`, ...encodeIndexTokens(lenCode, 2), ...sub);
        } else {
          toks.push(...emitSubtree(e.to, bo));
        }
      });
      return toks;
    };
    compTokens.push(...emitSubtree(root, 1));
  }
  return compTokens.join('');
}

/** 100% Valence-Safe SELFIES Finite-State Decoder: every token sequence produces a valid Mol */
export function parseSelfies(input: string): Mol {
  const s = input.trim().replace(/^selfies:\s*/i, '');
  const tokens = s.match(/\[[^\]]+\]/g);
  if (!tokens || tokens.length === 0) throw new ChemError('Empty or invalid SELFIES string', 'selfies');

  const mol = new Mol();
  const explicitHMask: boolean[] = [];
  const maxVal = (i: number) => {
    const a = mol.atoms[i], vs = allowedValences(a.el, a.charge);
    return vs.length ? vs[vs.length - 1] : 4;
  };
  const freeVal = (i: number) => Math.max(0, maxVal(i) - mol.bondSum(i) - (explicitHMask[i] ? mol.atoms[i].h : 0));

  const ringPending: { from: number; dist: number; order: number; posAtEmit: number }[] = [];
  const emittedAtoms: number[] = [];

  const decodeSpan = (start: number, end: number, initPrev: number, initState: number | null): number => {
    let p = start, prev = initPrev, state: number | null = initState;
    while (p < end) {
      const tok = tokens[p++];
      if (tok === '[.]') { prev = -1; state = null; continue; }
      const brMatch = /^\[(=|#)?Branch([12])\]$/.exec(tok);
      if (brMatch) {
        const bOrder = brMatch[1] === '=' ? 2 : brMatch[1] === '#' ? 3 : 1;
        const nIdx = +brMatch[2];
        const idxToks = tokens.slice(p, Math.min(end, p + nIdx));
        p += idxToks.length;
        const subLen = decodeIndexTokens(idxToks) + 1;
        const subEnd = Math.min(end, p + subLen);
        if (prev >= 0 && freeVal(prev) > 0) {
          decodeSpan(p, subEnd, prev, Math.min(bOrder, freeVal(prev)));
        }
        p = subEnd;
        continue;
      }
      const rgMatch = /^\[(=|#)?Ring([12])\]$/.exec(tok);
      if (rgMatch) {
        const rOrder = rgMatch[1] === '=' ? 2 : rgMatch[1] === '#' ? 3 : 1;
        const nIdx = +rgMatch[2];
        const idxToks = tokens.slice(p, Math.min(end, p + nIdx));
        p += idxToks.length;
        const dist = decodeIndexTokens(idxToks);
        if (prev >= 0 && emittedAtoms.length >= 2) {
          ringPending.push({ from: prev, dist, order: rOrder, posAtEmit: emittedAtoms.length - 1 });
        }
        continue;
      }
      // Atom token: [(=|#)?(iso)?El(Hn)?(+/-q)?]
      const inner = tok.slice(1, -1);
      const am = /^(=|#)?(\d+)?([A-Z][a-z]?)(?:H(\d*))?([+-]\d+)?$/.exec(inner);
      if (!am || !ELEMENTS[am[3]]) continue;
      const reqOrder = state !== null ? state : (am[1] === '=' ? 2 : am[1] === '#' ? 3 : 1);
      state = null;
      const iso = am[2] ? +am[2] : undefined;
      const el = am[3];
      const hasExpH = inner.includes('H') && el !== 'H' && el !== 'He';
      const expH = hasExpH ? (am[4] ? +am[4] : 1) : 0;
      const q = am[5] ? parseInt(am[5], 10) : 0;

      // Enforce valence capability before attaching
      if (prev >= 0 && freeVal(prev) === 0) {
        // State reaches X0 (saturated): branch finishes cleanly without invalid valence
        continue;
      }
      const id = mol.addAtom(el, q, expH, iso);
      explicitHMask[id] = hasExpH;
      emittedAtoms.push(id);
      if (prev >= 0) {
        const capNew = maxVal(id) - (hasExpH ? expH : 0);
        const actualOrder = Math.min(reqOrder, freeVal(prev), Math.max(0, capNew));
        if (actualOrder >= 1) {
          mol.addBond(prev, id, actualOrder);
          prev = id;
        } else {
          // Cannot bond without violating valence; drop orphan or start new component only if top-level
          mol.atoms.pop(); explicitHMask.pop(); emittedAtoms.pop();
        }
      } else {
        prev = id;
      }
    }
    return p;
  };

  decodeSpan(0, tokens.length, -1, null);
  for (const rp of ringPending) {
    const targetIdx = Math.max(0, rp.posAtEmit - 1 - rp.dist);
    const targetAtom = emittedAtoms[targetIdx];
    if (targetAtom === undefined || targetAtom === rp.from) continue;
    if (mol.bondBetween(rp.from, targetAtom) >= 0) continue;
    const avail = Math.min(rp.order, freeVal(rp.from), freeVal(targetAtom));
    if (avail >= 1) mol.addBond(rp.from, targetAtom, avail);
  }
  mol.atoms.forEach((a, i) => {
    if (!explicitHMask[i]) a.h = implicitH(a.el, a.charge, mol.bondSum(i));
  });
  mol.touch();
  if (mol.atoms.length === 0) throw new ChemError('SELFIES yielded no valid atoms', 'selfies');
  return mol;
}

/* ═══ 2. Canonical Layered Identifier (C3InChI) & 27-Char Structure Key ═══ */
export function toC3Inchi(mol: Mol): string {
  if (!mol.atoms.length) return 'C3InChI=1S/';
  const c = canonical(mol);
  const n = mol.atoms.length;
  const ord = new Array<number>(n);
  c.rank.forEach((r, i) => { ord[r] = i; }); // canonical index 0..n-1 -> original atom index

  const fc = formulaCounts(mol);
  const fStr = hillOrder(fc).map(el => el + (fc[el] > 1 ? fc[el] : '')).join('');
  const aLayer = ord.map((ai, ci) => `${ci + 1}${mol.atoms[ai].el}`).join(',');
  const bLayer = mol.bonds
    .map(b => {
      const u = c.rank[b.a] + 1, v = c.rank[b.b] + 1;
      const [lo, hi] = u < v ? [u, v] : [v, u];
      return `${lo}-${hi}${b.order > 1 ? ':' + b.order : ''}`;
    })
    .sort()
    .join(';');
  const hLayer = ord
    .map((ai, ci) => (mol.atoms[ai].h > 0 ? `${ci + 1}H${mol.atoms[ai].h > 1 ? mol.atoms[ai].h : ''}` : ''))
    .filter(Boolean)
    .join(',');
  const qLayer = ord
    .map((ai, ci) => (mol.atoms[ai].charge !== 0 ? `${ci + 1}:${mol.atoms[ai].charge > 0 ? '+' : ''}${mol.atoms[ai].charge}` : ''))
    .filter(Boolean)
    .join(',');
  const iLayer = ord
    .map((ai, ci) => (mol.atoms[ai].isotope ? `${ci + 1}:${mol.atoms[ai].isotope}` : ''))
    .filter(Boolean)
    .join(',');

  let out = `C3InChI=1S/${fStr}/a${aLayer}`;
  if (bLayer) out += `/b${bLayer}`;
  if (hLayer) out += `/h${hLayer}`;
  if (qLayer) out += `/q${qLayer}`;
  if (iLayer) out += `/i${iLayer}`;
  return out;
}

export function parseC3Inchi(str: string): Mol {
  const s = str.trim();
  if (!/^C3InChI=1S\//i.test(s)) throw new ChemError('Not a C3InChI string', 'inchi');
  const parts = s.split('/').slice(2);
  const mol = new Mol();
  for (const p of parts) {
    const code = p[0], body = p.slice(1);
    if (code === 'a' && body) {
      for (const item of body.split(',')) {
        const m = /^\d+([A-Z][a-z]?)$/.exec(item);
        if (!m) throw new ChemError(`Invalid atom layer "${item}"`, 'inchi');
        mol.addAtom(m[1], 0, 0);
      }
    } else if (code === 'b' && body) {
      for (const item of body.split(';')) {
        const m = /^(\d+)-(\d+)(?::(\d+))?$/.exec(item);
        if (!m) throw new ChemError(`Invalid bond layer "${item}"`, 'inchi');
        mol.addBond(+m[1] - 1, +m[2] - 1, m[3] ? +m[3] : 1);
      }
    } else if (code === 'h' && body) {
      for (const item of body.split(',')) {
        const m = /^(\d+)H(\d*)$/.exec(item);
        if (m) mol.atoms[+m[1] - 1].h = m[2] ? +m[2] : 1;
      }
    } else if (code === 'q' && body) {
      for (const item of body.split(',')) {
        const m = /^(\d+):([+-]?\d+)$/.exec(item);
        if (m) mol.atoms[+m[1] - 1].charge = parseInt(m[2], 10);
      }
    } else if (code === 'i' && body) {
      for (const item of body.split(',')) {
        const m = /^(\d+):(\d+)$/.exec(item);
        if (m) mol.atoms[+m[1] - 1].isotope = +m[2];
      }
    }
  }
  mol.touch();
  if (!mol.atoms.length) throw new ChemError('C3InChI has no atoms', 'inchi');
  return mol;
}

/** Deterministic 27-character uppercase structure hash key (XXXXXXXXXXXXXX-YYYYYYYYYY-Q) */
export function toStructureKey(mol: Mol): string {
  const c = canonical(mol).key;
  const isoTag = mol.atoms.map(a => a.isotope || 0).join(',') + '|' + mol.netCharge();
  const hashLetters = (seedStr: string, len: number, initA: number, initB: number): string => {
    let h1 = initA >>> 0, h2 = initB >>> 0;
    for (let i = 0; i < seedStr.length; i++) {
      const ch = seedStr.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 0x85ebca6b) >>> 0;
      h2 = Math.imul(h2 ^ (ch + i * 31), 0xc2b2ae35) >>> 0;
    }
    let res = '';
    for (let k = 0; k < len; k++) {
      h1 = (Math.imul(h1, 1664525) + 1013904223 + h2) >>> 0;
      h2 = (Math.imul(h2, 22695477) + 1) >>> 0;
      res += String.fromCharCode(65 + ((h1 ^ (h2 >>> 8)) % 26));
    }
    return res;
  };
  const block1 = hashLetters(c, 14, 0x811c9dc5, 0x9e3779b9);
  const block2 = hashLetters(isoTag + '#' + c, 10, 0x27d4eb2d, 0x165667b1);
  const q = mol.netCharge();
  const protonFlag = q === 0 ? 'N' : q > 0 ? 'P' : 'M';
  return `${block1}-${block2}-${protonFlag}`;
}

/* ═══ 3. Quantitative Physico-Chemical & Medicinal Chemistry Descriptors ═══ */
export interface PhysChemDescriptors {
  mw: number;
  exactMass: number;
  unsaturation: number;
  heavyAtoms: number;
  heteroAtoms: number;
  crippenLogP: number;
  crippenMR: number;
  tpsa: number;
  hbd: number;
  hba: number;
  rotatableBonds: number;
  fsp3: number;
  wienerIndex: number;
  zagrebM1: number;
  zagrebM2: number;
  qed: number;
  lipinskiViolations: number;
  veberCompliant: boolean;
}

/** Compute Wildman–Crippen LogP/MR, Ertl TPSA, Lipinski, Veber & Bickerton QED */
export function computeDescriptors(mol: Mol): PhysChemDescriptors {
  const mw = molecularWeight(mol);
  const em = exactMass(mol);
  const unsat = unsaturation(mol);
  const ringFlags = ringBondFlags(mol);
  const aroSet = new Set(aromaticRings(mol).flat());

  let heavyAtoms = 0, heteroAtoms = 0, hbd = 0, hba = 0, cTotal = 0, cSp3 = 0;
  let tpsa = 0, logP = 0, mr = 0;

  for (let i = 0; i < mol.atoms.length; i++) {
    const a = mol.atoms[i];
    if (a.el === 'H') continue;
    heavyAtoms++;
    if (a.el !== 'C') heteroAtoms++;
    const hyb = hybridization(mol, i);
    const isAro = aroSet.has(i);
    const deg = mol.degree(i);
    const hasHeteroNbr = mol.adj[i].some(e => !['C', 'H'].includes(mol.atoms[e.to].el));

    // HBD / HBA (Lipinski definitions)
    if ((a.el === 'N' || a.el === 'O') && a.h > 0) hbd += a.h;
    if ((a.el === 'N' || a.el === 'O') && mol.lonePairs(i) > 0 && a.charge >= 0) hba++;
    else if (a.el === 'O' && a.charge < 0) hba++;

    // Ertl TPSA atomic fragment contributions (Å²)
    if (a.el === 'N') {
      if (a.charge > 0) tpsa += a.h === 3 ? 27.64 : a.h === 2 ? 25.59 : a.h === 1 ? 16.61 : 3.01;
      else if (isAro) tpsa += a.h > 0 ? 15.79 : 12.89;
      else if (mol.piCount(i) === 2) tpsa += 23.79; // nitrile -C#N
      else if (mol.piCount(i) === 1) tpsa += a.h > 0 ? 23.85 : 12.36; // imine
      else tpsa += a.h === 2 ? 26.02 : a.h === 1 ? 12.03 : 3.24;
    } else if (a.el === 'O') {
      if (a.charge < 0) tpsa += 23.06;
      else if (isAro) tpsa += 13.14;
      else if (a.h > 0) tpsa += 20.23; // hydroxyl
      else if (mol.piCount(i) >= 1) tpsa += 17.07; // carbonyl
      else tpsa += ringFlags.some((rf, bi) => rf && (mol.bonds[bi].a === i || mol.bonds[bi].b === i)) ? 12.53 : 9.23;
    } else if (a.el === 'S') {
      const pi = mol.piCount(i);
      if (a.h > 0) tpsa += 38.80;
      else if (pi === 0) tpsa += 25.30;
      else if (pi === 1) tpsa += 32.09;
      else tpsa += 34.14;
    } else if (a.el === 'P') {
      tpsa += mol.piCount(i) > 0 ? 26.88 : 13.59;
    }

    // Wildman–Crippen atomic LogP & MR contributions (incl. attached H contributions)
    if (a.el === 'C') {
      cTotal++;
      if (hyb === 'sp3' && !isAro) cSp3++;
      if (isAro) {
        logP += hasHeteroNbr ? 0.136 : 0.1581;
        mr += 3.509;
      } else if (hyb === 'sp') {
        logP += 0.133;
        mr += 3.897;
      } else if (hyb === 'sp2') {
        const isCarbonyl = mol.adj[i].some(e => mol.bonds[e.bond].order === 2 && ['O', 'N', 'S'].includes(mol.atoms[e.to].el));
        logP += isCarbonyl ? -0.2783 : 0.1551;
        mr += isCarbonyl ? 2.62 : 3.35;
      } else {
        // sp3 carbon: primary/secondary/tertiary/quaternary & polar-adjacent
        if (hasHeteroNbr) logP += deg <= 1 ? -0.2035 : deg === 2 ? -0.2051 : -0.2677;
        else logP += deg <= 1 ? 0.1441 : deg === 2 ? 0.1441 : deg === 3 ? 0.0845 : 0.0006;
        mr += 2.503;
      }
      // Attached C–H contributions
      logP += a.h * 0.1230;
      mr += a.h * 1.057;
    } else if (a.el === 'O') {
      if (a.charge < 0) { logP += -1.89; mr += 1.75; }
      else if (a.h > 0) {
        const onAroOrAcyl = mol.adj[i].some(e => aroSet.has(e.to) || mol.piCount(e.to) >= 1);
        logP += onAroOrAcyl ? -0.2893 - 0.2677 : -0.2893 - 0.2677;
        if (onAroOrAcyl) logP += 0.38; // phenol/carboxylic OH is less hydrophilic than aliphatic alcohol
        mr += 1.56 + a.h * 1.02;
      } else if (mol.piCount(i) >= 1) {
        logP += -0.3339; mr += 1.795;
      } else {
        logP += isAro ? 0.112 : 0.042; mr += 1.65;
      }
    } else if (a.el === 'N') {
      if (a.charge > 0) { logP += -1.95; mr += 2.1 + a.h * 1.02; }
      else if (mol.piCount(i) === 2) { logP += 0.068; mr += 2.98; } // nitrile
      else if (isAro) { logP += a.h > 0 ? -0.165 : -0.3239; mr += 2.45 + a.h * 1.02; }
      else {
        const isAmide = mol.adj[i].some(e => mol.adj[e.to].some(e2 => mol.bonds[e2.bond].order === 2 && mol.atoms[e2.to].el === 'O'));
        logP += isAmide ? -0.52 - a.h * 0.18 : -0.55 - a.h * 0.21;
        mr += 2.35 + a.h * 1.02;
      }
    } else if (a.el === 'F') { logP += 0.4118; mr += 1.108; }
    else if (a.el === 'Cl') { logP += 0.6895; mr += 5.853; }
    else if (a.el === 'Br') { logP += 0.8456; mr += 8.927; }
    else if (a.el === 'I') { logP += 1.185; mr += 13.94; }
    else if (a.el === 'S') {
      logP += mol.piCount(i) > 0 ? -0.62 : 0.648;
      mr += 7.59 + a.h * 1.1;
    } else if (a.el === 'P') { logP += -0.25; mr += 6.9; }
    else if (a.el === 'B') { logP += -0.38; mr += 3.2; }
    else if (a.el === 'Si') { logP += 0.92; mr += 8.4; }
  }

  // Rotatable bonds: single non-ring bond between two non-terminal heavy atoms, excluding amide C–N
  let rotatableBonds = 0;
  mol.bonds.forEach((b, bi) => {
    if (b.order !== 1 || ringFlags[bi]) return;
    if (mol.degree(b.a) <= 1 || mol.degree(b.b) <= 1) return;
    if (mol.atoms[b.a].el === 'H' || mol.atoms[b.b].el === 'H') return;
    // Exclude C(=O)-N amide bond
    const isAmideBond =
      (mol.atoms[b.a].el === 'C' && mol.atoms[b.b].el === 'N' && mol.adj[b.a].some(e => mol.bonds[e.bond].order === 2 && mol.atoms[e.to].el === 'O')) ||
      (mol.atoms[b.b].el === 'C' && mol.atoms[b.a].el === 'N' && mol.adj[b.b].some(e => mol.bonds[e.bond].order === 2 && mol.atoms[e.to].el === 'O'));
    if (!isAmideBond) rotatableBonds++;
  });

  // Zagreb topological indices M1 = Σ d_i^2, M2 = Σ_{(i,j)∈E} d_i d_j
  let zagrebM1 = 0, zagrebM2 = 0;
  for (let i = 0; i < mol.atoms.length; i++) zagrebM1 += mol.degree(i) ** 2;
  for (const b of mol.bonds) zagrebM2 += mol.degree(b.a) * mol.degree(b.b);

  const fsp3 = cTotal > 0 ? Math.round((cSp3 / cTotal) * 1000) / 1000 : 0;
  const crippenLogP = Math.round(logP * 100) / 100;
  const crippenMR = Math.round(mr * 100) / 100;
  const tpsaRound = Math.round(tpsa * 100) / 100;

  // Lipinski Rule of 5 & Veber
  let lipinskiViolations = 0;
  if (mw > 500) lipinskiViolations++;
  if (crippenLogP > 5) lipinskiViolations++;
  if (hbd > 5) lipinskiViolations++;
  if (hba > 10) lipinskiViolations++;
  const veberCompliant = rotatableBonds <= 10 && tpsaRound <= 140;

  // Bickerton-inspired QED desirability composite (geometric mean of smooth desirability curves)
  const dMW = Math.exp(-(((mw - 310) / 170) ** 2));
  const dLogP = Math.exp(-(((crippenLogP - 2.4) / 2.6) ** 2));
  const dTPSA = Math.exp(-(((tpsaRound - 65) / 65) ** 2));
  const dHBD = hbd <= 2 ? 1 : Math.exp(-(((hbd - 2) / 2.5) ** 2));
  const dHBA = hba <= 6 ? 1 : Math.exp(-(((hba - 6) / 4) ** 2));
  const dRot = rotatableBonds <= 5 ? 1 : Math.exp(-(((rotatableBonds - 5) / 4.5) ** 2));
  const qed = Math.round(((dMW * dLogP * dTPSA * dHBD * dHBA * dRot) ** (1 / 6)) * 1000) / 1000;

  return {
    mw: Math.round(mw * 100) / 100,
    exactMass: em,
    unsaturation: unsat,
    heavyAtoms,
    heteroAtoms,
    crippenLogP,
    crippenMR,
    tpsa: tpsaRound,
    hbd,
    hba,
    rotatableBonds,
    fsp3,
    wienerIndex: wienerIndex(mol),
    zagrebM1,
    zagrebM2,
    qed,
    lipinskiViolations,
    veberCompliant,
  };
}
