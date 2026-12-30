/* Condensed structural formulas → Mol.
   CH3CH(CH3)CH3 · (CH3)3COH · CH3COOH · CH3CO2CH3 · CH2=CH-CH2+ · C6H5NO2 · CH3(CH2)4CH3 · (CH3CO)2O …
   Valence-driven: every decision (C=O vs C–O–, where a branch attaches) is made from free valences,
   and the result is rejected (null) unless every atom ends with a normal valence. */
import { Mol, allowedValences, normalizeFormula } from './chem';

interface Seq { atoms: number[]; first: number; cur: number; pendO: number[]; order: number }

export function parseCondensed(text: string): Mol | null {
  let s = normalizeFormula(text).replace(/ /g, '').replace(/\^/g, '');
  if (!s || !/^[A-Za-z0-9()=#+\-•]+$/.test(s)) return null;
  if (s === 'EtOAc' || s === 'AcOEt') s = 'CH3COOC2H5';
  else if (s === 'MeOAc' || s === 'AcOMe') s = 'CH3COOCH3';
  else if (s === 'AcOH' || s === 'HOAc') s = 'CH3COOH';
  else if (s === 'Ac2O') s = '(CH3CO)2O';
  s = s
    .replace(/t-?Bu(?=\d)/g, '((CH3)3C)')
    .replace(/t-?Bu/g, '(CH3)3C')
    .replace(/i-?Pr(?=\d)/g, '((CH3)2CH)')
    .replace(/i-?Pr/g, '(CH3)2CH')
    .replace(/Ph(?=\d)/g, '(C6H5)')
    .replace(/Ph/g, 'C6H5')
    .replace(/Bn/g, 'C6H5CH2')
    .replace(/^Bz/, 'C6H5C(=O)')
    .replace(/(?<![a-z])Et(?=\d)/g, '(C2H5)')
    .replace(/(?<![a-z])Et/g, 'C2H5')
    .replace(/(?<![a-z])Me(?=\d)/g, '(CH3)')
    .replace(/(?<![a-z])Me/g, 'CH3')
    .replace(/^HO2C|^HOOC/, 'C(=O)(OH)')
    .replace(/^OHC/, 'CH(=O)')
    .replace(/^O2N/, '(NO2)')
    .replace(/^NC(?=C)/, 'N#C');
  const mol = new Mol(), rad = new Set<number>();
  let i = 0;
  const num = () => { const d = /^\d+/.exec(s.slice(i)); if (!d) return 1; i += d[0].length; return +d[0]; };
  const used = (a: number) => mol.bondSum(a) + mol.atoms[a].h + (rad.has(a) ? 1 : 0);
  /** exact free valence (smallest normal valence that fits); -1 when over-bonded */
  const free = (a: number) => { const u = used(a), v = allowedValences(mol.atoms[a].el, mol.atoms[a].charge).find(x => x >= u); return v === undefined ? -1 : v - u; };
  /** room for more bonds: S and P may expand their valence, everything else may not */
  const cap = (a: number) => { const at = mol.atoms[a]; if ((at.el === 'S' || at.el === 'P') && at.charge === 0) { const vs = allowedValences(at.el, 0); return vs[vs.length - 1] - used(a); } return free(a); };
  const bondOf = (a: number, b: number) => mol.bonds[mol.bondBetween(a, b)];
  const copy = (atoms: number[]) => {
    const map = new Map<number, number>();
    atoms.forEach(a => map.set(a, mol.addAtom(mol.atoms[a].el, mol.atoms[a].charge, mol.atoms[a].h)));
    mol.bonds.filter(b => map.has(b.a) && map.has(b.b)).map(b => ({ ...b })).forEach(b => mol.addBond(map.get(b.a)!, map.get(b.b)!, b.order));
    return map;
  };
  /** turn pending terminal oxygens on c into C=O while keeping `need` valences free for upcoming bonds */
  const settle = (pendO: number[], c: number, need: number) => {
    const a = mol.atoms[c];
    if (a.el === 'N' && pendO.length === 2 && a.charge === 0 && a.h === 0) { a.charge = 1; bondOf(c, pendO[0]).order = 2; mol.atoms[pendO[1]].charge = -1; mol.touch(); return; }   // nitro
    for (const o of pendO) if (cap(c) - need >= 1 && mol.atoms[o].charge === 0 && mol.atoms[o].h === 0 && mol.degree(o) === 1) { bondOf(c, o).order = 2; mol.touch(); }
  };

  const parseSeq = (close: boolean): Seq | null => {
    const atoms: number[] = [], lead: { at: number; order: number }[] = [];
    let cur = -1, first = -1, pend = 0, attachOrder = 1, pendO: number[] = [], leadH = 0;
    const newAtom = (el: string, h: number) => { const id = mol.addAtom(el, 0, h); atoms.push(id); return id; };
    /** bond a new chain atom to the current atom — or through the last pending oxygen (ether / ester oxygen) */
    const attach = (id: number): boolean => {
      if (cur >= 0) {
        const order = pend || 1, k = pendO.length, c = cap(cur), el = mol.atoms[cur].el;
        const viaO = k > 0 && !pend && el !== 'S' && el !== 'P' && (c === k - 1 || (c - 1 !== k && c === 0));
        if (viaO) { const o = pendO[k - 1]; settle(pendO.slice(0, -1), cur, 0); mol.addBond(o, id, 1); }
        else { settle(pendO, cur, order); if (cap(cur) < order) return false; mol.addBond(cur, id, order); }
      } else if (first < 0) attachOrder = pend || 1;
      pend = 0; cur = id; pendO = [];
      if (first < 0) first = id;
      for (const g of lead.splice(0)) mol.addBond(id, g.at, g.order);
      if (leadH) { mol.atoms[id].h += leadH; leadH = 0; }
      return true;
    };
    while (i < s.length) {
      const ch = s[i];
      if (ch === ')') { if (!close) return null; break; }
      if (ch === '=' || ch === '#') { pend = ch === '=' ? 2 : 3; i++; continue; }
      if (ch === '-') {
        const rest = s.slice(i + 1);
        if (rest === '' || rest[0] === ')') {            // trailing "-" is a negative charge
          i++; const t = pendO.length ? pendO[pendO.length - 1] : cur; if (t < 0) return null;
          mol.atoms[t].charge -= 1; if (pendO.length) pendO = pendO.slice(0, -1); continue;
        }
        pend = 1; i++; continue;
      }
      if (ch === '+') { i++; if (cur < 0) return null; mol.atoms[cur].charge += 1; continue; }
      if (ch === '•') { i++; if (cur < 0) return null; rad.add(cur); continue; }
      if (ch === '(') {
        i++;
        const g = parseSeq(true); if (!g || s[i] !== ')') return null; i++;
        const rep = num();
        settle(g.pendO, g.cur, 1);
        const open = g.atoms.filter(a => cap(a) > 0), T = open.reduce((t, a) => t + cap(a), 0);
        if (T < 1) return null;
        if (T % 2 === 0 && g.order === 1) {                 // repeating chain unit –(CH2)n–
          const head = g.first, tail = open[open.length - 1];
          for (let r = 0; r < rep; r++) {
            let h = head, t = tail;
            if (r === 0) atoms.push(...g.atoms); else { const map = copy(g.atoms); h = map.get(head)!; t = map.get(tail)!; atoms.push(...map.values()); }
            if (cur >= 0) { settle(pendO, cur, 1); if (cap(cur) < 1) return null; mol.addBond(cur, h, pend || 1); pend = 0; } else if (first < 0) first = h;
            cur = t; pendO = [];
          }
          continue;
        }
        const at = g.order > 1 ? g.first : open[0];       // branch: attaches through its open valence
        const ats = [at]; atoms.push(...g.atoms);
        for (let r = 1; r < rep; r++) { const map = copy(g.atoms); ats.push(map.get(at)!); atoms.push(...map.values()); }
        if (cur >= 0 && cap(cur) >= rep * g.order) ats.forEach(a => mol.addBond(cur, a, g.order));
        else ats.forEach(a => lead.push({ at: a, order: g.order }));
        continue;
      }
      const em = /^(Cl|Br|Si|Se|[BCNOFPSIH])/.exec(s.slice(i));
      if (!em) return null;
      const el = em[1]; i += el.length;
      if (el === 'H') {
        const k = num(), t = pendO.length ? pendO[pendO.length - 1] : -1;
        if (t >= 0 && k === 1) { mol.atoms[t].h += 1; pendO = pendO.slice(0, -1); }       // …COOH, …CO2H
        else if (cur >= 0 && pend === 0 && !pendO.length && cap(cur) >= k) mol.atoms[cur].h += k;
        else if (cur < 0) leadH += k;                                                    // HO…, H2N…, HC≡…
        else return null;
        continue;
      }
      const save = i;
      let cnt = 1, h = 0;
      const d = /^\d+/.exec(s.slice(i));
      if (d) { cnt = +d[0]; i += d[0].length; }
      if (s[i] === 'H' && (cnt === 1 || el === 'C')) { i++; h = num(); }
      if (el === 'C' && cnt > 1) {
        // CnHm blocks: phenyl C6H5, cyclohexyl C6H11, n-alkyl CnH2n+1, –(CH2)n– CnH2n, n-alkane CnH2n+2
        let head: number, tail: number;
        const ring = (hs: (k: number) => number, dbl: boolean) => { const ids = [0, 1, 2, 3, 4, 5].map(k => newAtom('C', hs(k))); ids.forEach((a, k) => mol.addBond(a, ids[(k + 1) % 6], dbl && k % 2 === 0 ? 2 : 1)); return ids[0]; };
        if (cnt === 6 && h === 5) head = tail = ring(k => (k ? 1 : 0), true);
        else if (cnt === 6 && h === 11) head = tail = ring(k => (k ? 2 : 1), false);
        else if (h >= 2 * cnt && h <= 2 * cnt + 2) {
          const ids: number[] = []; for (let k = 0; k < cnt; k++) { ids.push(newAtom('C', 2)); if (k) mol.addBond(ids[k - 1], ids[k], 1); }
          head = ids[0]; tail = ids[cnt - 1];
          if (h === 2 * cnt + 2) { mol.atoms[head].h = 3; mol.atoms[tail].h = 3; }
          else if (h === 2 * cnt + 1) { if (cur < 0 && !lead.length) mol.atoms[head].h = 3; else { mol.atoms[tail].h = 3; tail = head; } }
        } else return null;
        if (!attach(head)) return null;
        cur = tail;
        continue;
      }
      if (cnt > 1) {
        // X2, X3 … several identical terminal atoms on the current atom (CCl4, CO2, CF3, SO3H)
        if (cur < 0 || h) { i = save; return null; }
        for (let k = 0; k < cnt; k++) { if (cap(cur) < 1) return null; const id = newAtom(el, 0); mol.addBond(cur, id, 1); if (el === 'O') pendO.push(id); }
        continue;
      }
      const id = newAtom(el, h);
      if (el === 'O' && h === 0 && cur >= 0 && pend === 0 && cap(cur) >= 1 && !lead.length && !leadH) { mol.addBond(cur, id, 1); pendO.push(id); continue; }   // maybe C=O, maybe –O–: decided later
      if (!attach(id)) return null;
    }
    if (leadH || lead.length || cur < 0) return null;
    return { atoms, first, cur, pendO, order: attachOrder };
  };

  const top = parseSeq(false);
  if (!top || i < s.length) return null;
  settle(top.pendO, top.cur, 0);
  // remaining unsaturation → raise bond orders between neighbouring atoms that both still have free valence
  for (const b of mol.bonds) while (b.order < 3 && free(b.a) >= 1 && free(b.b) >= 1) { b.order++; mol.touch(); }
  for (let k = 0; k < mol.atoms.length; k++) if (free(k) !== 0) return null;
  if (mol.components().length !== 1) return null;
  return mol;
}
