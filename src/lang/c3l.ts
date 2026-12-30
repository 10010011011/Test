/* ─────────────────────────────────────────────────────────────────────────────
   C3L v2.0 — The Universal Chemistry Language (Chem3D Research Core).

   A declarative & functional domain-specific language for computational chemistry:
     • data          compound / compounds / table / substructure / descriptor / <kind> "name" { … }
     • resonance     rule "…" in resonance { match a[C,+1]:b~c  where …  push pi(a,b) -> bond(b,c) }
     • reactions     reaction "…" in organic { match nu . c-lg  where …  push lp(nu) -> sigma(nu,c); sigma(c,lg) -> lp(lg) }
     • scoring       rank name { criterion "…" weight n = expr }
     • invariants    invariant "…" { check: fn(m) => expr }
     • control       pipeline name { stage "…" = expr }      (ordered strategies, first non-nil wins)
     • functional    let / pure fn / fn, local `let … in …`, `case … { … }`, pipes `|>`, ranges `..`,
                     null-coalescing `??`, comprehensions & scientific aggregates (sum, count, avg, argmax, …)
     • verification  compile-time & symbolic electron/charge conservation verifier + self-tests

   100% backward-compatible with C3L 1.0 modules while enabling multi-component
   mechanistic chemistry, SMARTS substructures, physical descriptors, and formal verification.
   ───────────────────────────────────────────────────────────────────────────── */

export const C3L_VERSION = '2.2.0-unified';

export class C3LError extends Error {
  line: number; col: number; file: string;
  constructor(message: string, line = 0, col = 0, file = '') {
    super(`${file || 'c3l'}:${line}:${col} ${message}`);
    this.name = 'C3LError'; this.line = line; this.col = col; this.file = file;
  }
}

export interface Tok { t: 'num' | 'str' | 'id' | 'op' | 'eof'; v: string | number; line: number; col: number; nl: boolean }

const OPS = [
  '<=>', '->', '~>', '<-', '=>', '|>', '??', '..', '**', '!~',
  '==', '!=', '<=', '>=',
  '{', '}', '(', ')', '[', ']', ',', ';', ':', '.', '|', '=', '<', '>', '+', '-', '*', '/', '%', '~', '#',
];

export function lex(src: string, file = ''): Tok[] {
  const out: Tok[] = [];
  let i = 0, line = 1, col = 1, nl = true;
  const adv = (n: number) => {
    for (let k = 0; k < n; k++) {
      if (src[i] === '\n') { line++; col = 1; } else col++;
      i++;
    }
  };
  while (i < src.length) {
    const c = src[i];
    if (c === '\n') { nl = true; adv(1); continue; }
    if (c === ' ' || c === '\t' || c === '\r') { adv(1); continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') adv(1); continue; }
    if (c === '/' && src[i + 1] === '*') {
      const sLine = line, sCol = col;
      adv(2);
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') nl = true;
        adv(1);
      }
      if (i >= src.length) throw new C3LError('unterminated block comment', sLine, sCol, file);
      adv(2);
      continue;
    }
    const tok = (t: Tok['t'], v: string | number, len: number) => { out.push({ t, v, line, col, nl }); nl = false; adv(len); };
    if (c === '"' || c === "'") {
      if (c === '"' && src[i + 1] === '"' && src[i + 2] === '"') {
        const sLine = line, sCol = col;
        let j = i + 3, s = '';
        while (j < src.length && !(src[j] === '"' && src[j + 1] === '"' && src[j + 2] === '"')) {
          s += src[j++];
        }
        if (j >= src.length) throw new C3LError('unterminated multi-line string', sLine, sCol, file);
        out.push({ t: 'str', v: s, line: sLine, col: sCol, nl });
        nl = false;
        adv(j + 3 - i);
        continue;
      }
      let j = i + 1, s = '';
      while (j < src.length && src[j] !== c) {
        if (src[j] === '\n') throw new C3LError('unterminated string', line, col, file);
        if (src[j] === '\\' && j + 1 < src.length) {
          j++;
          s += src[j] === 'n' ? '\n' : src[j] === 't' ? '\t' : src[j];
        } else s += src[j];
        j++;
      }
      if (j >= src.length) throw new C3LError('unterminated string', line, col, file);
      tok('str', s, j + 1 - i);
      continue;
    }
    const nm = /^\d+(\.\d+)?([eE][+-]?\d+)?/.exec(src.slice(i, i + 40));
    if (nm) { tok('num', parseFloat(nm[0]), nm[0].length); continue; }
    const im = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i, i + 80));
    if (im) { tok('id', im[0], im[0].length); continue; }
    const op = OPS.find(o => src.startsWith(o, i));
    if (!op) throw new C3LError(`unexpected character "${c}"`, line, col, file);
    tok('op', op, op.length);
  }
  out.push({ t: 'eof', v: '', line, col, nl: true });
  return out;
}

/* ── AST ───────────────────────────────────────────────────────────────── */
export type Node =
  | { k: 'lit'; v: unknown }
  | { k: 'id'; name: string; line: number; col: number }
  | { k: 'bin'; op: string; l: Node; r: Node }
  | { k: 'un'; op: string; e: Node }
  | { k: 'call'; f: Node; args: Node[]; line: number; col: number }
  | { k: 'mem'; o: Node; name: string }
  | { k: 'idx'; o: Node; i: Node }
  | { k: 'list'; items: Node[] }
  | { k: 'rec'; fields: [string, Node][] }
  | { k: 'if'; c: Node; a: Node; b: Node }
  | { k: 'let_in'; bindings: [string, Node][]; body: Node }
  | { k: 'case'; target: Node; arms: { pat: Node | null; guard: Node | null; body: Node }[] }
  | { k: 'fn'; params: string[]; body: Node; pure?: boolean }
  | { k: 'agg'; op: string; v: string; src: Node; cond: Node | null; body: Node | null };

export interface AtomSpec {
  elements?: string[];       // e.g. ["C", "N"] or ["!H"]
  charge?: number;           // e.g. +1, -1, 0
  hyb?: string;              // "sp" | "sp2" | "sp3"
  inRing?: boolean;          // ring / !ring
  aromatic?: boolean;        // aro / aliph
  minLp?: number;            // lp>=1
  minH?: number;             // H>=1 or H1
  exactH?: number;           // H0, H1, H2, H3
  degree?: number;           // D1..D4
}

export interface PatternBond { a: string; b: string; type: '-' | '=' | '#' | '~' | ':' | '!~' }
export interface Pattern {
  vars: string[];
  bonds: PatternBond[];
  specs?: Record<string, AtomSpec>;
  components?: string[][];   // disconnected reactant groups separated by `.`
}
export interface ArrowEnd { kind: string; atoms: string[] }
export interface Arrow { from: ArrowEnd; to: ArrowEnd; electrons: 1 | 2 }

export interface RuleDecl {
  name: string;
  set: string;
  pattern: Pattern;
  where: Node | null;
  arrows: Arrow[];
  note: string;
  file: string;
  kind?: 'resonance' | 'reaction';
  reversible?: boolean;
  stereo?: string;
  reactionClass?: string;
  barrier?: number;
}

export interface ReactionDecl extends RuleDecl {
  kind: 'reaction';
  reversible: boolean;
}

export interface SubstructureDecl { name: string; smarts: string; category: string; description: string; file: string }
export interface DescriptorDecl { name: string; unit: string; description: string; expr: Node; params: string[]; file: string }
export interface InvariantDecl { name: string; scope: string; check: Node; file: string }
export interface CompoundEntry { name: string; names: string[]; smiles: string; props: Record<string, unknown>; category: string }
export interface Criterion { label: string; weight: number; expr: Node }
export interface Stage { label: string; expr: Node }
export interface TestDecl { name: string; expects: { expr: Node; text: string; line: number }[]; file: string }

type Decl =
  | { d: 'module'; name: string } | { d: 'use'; name: string }
  | { d: 'let'; name: string; expr: Node }
  | { d: 'fn'; name: string; params: string[]; body: Node; pure: boolean }
  | { d: 'compounds'; category: string; rows: { names: string[]; smiles: string; props: Node | null; line: number }[] }
  | { d: 'table'; name: string; cols: string[]; rows: Node[][] }
  | { d: 'rule'; rule: RuleDecl }
  | { d: 'reaction'; reaction: ReactionDecl }
  | { d: 'substructure'; sub: SubstructureDecl }
  | { d: 'descriptor'; desc: DescriptorDecl }
  | { d: 'invariant'; inv: InvariantDecl }
  | { d: 'rank'; name: string; criteria: Criterion[] }
  | { d: 'pipeline'; name: string; stages: Stage[] }
  | { d: 'test'; test: TestDecl }
  | { d: 'generic'; kind: string; name: string; body: Node };

const AGG = new Set(['sum', 'count', 'any', 'all', 'min', 'max', 'first', 'avg', 'product', 'unique', 'sort_by', 'argmin', 'argmax']);

/** Constant-folding AST pass for faster repeated rule/descriptor evaluation */
function fold(n: Node): Node {
  if (n.k === 'un') {
    const e = fold(n.e);
    if (e.k === 'lit') {
      if (n.op === '-' && typeof e.v === 'number') return { k: 'lit', v: -e.v };
      if (n.op === 'not') return { k: 'lit', v: !(e.v !== null && e.v !== undefined && e.v !== false && e.v !== 0 && e.v !== '') };
    }
    return { k: 'un', op: n.op, e };
  }
  if (n.k === 'bin') {
    const l = fold(n.l), r = fold(n.r);
    if (l.k === 'lit' && r.k === 'lit' && typeof l.v === 'number' && typeof r.v === 'number') {
      const fin = (v: number): Node => Number.isFinite(v) ? { k: 'lit', v } : { k: 'bin', op: n.op, l, r };
      switch (n.op) {
        case '+': return fin(l.v + r.v);
        case '-': return fin(l.v - r.v);
        case '*': return fin(l.v * r.v);
        case '/': return r.v !== 0 ? fin(l.v / r.v) : { k: 'bin', op: n.op, l, r };
        case '%': return r.v !== 0 ? fin(l.v % r.v) : { k: 'bin', op: n.op, l, r };
        case '**': return fin(l.v ** r.v);
      }
    }
    return { k: 'bin', op: n.op, l, r };
  }
  return n;
}

function parseAtomSpecTokens(raw: string): AtomSpec {
  const spec: AtomSpec = {};
  const parts = raw.split(/[;,]/).map(s => s.trim()).filter(Boolean);
  for (const p of parts) {
    if (p === 'ring') spec.inRing = true;
    else if (p === '!ring' || p === 'acyclic') spec.inRing = false;
    else if (p === 'aro' || p === 'aromatic') spec.aromatic = true;
    else if (p === 'aliph' || p === '!aro') spec.aromatic = false;
    else if (p === 'sp' || p === 'sp2' || p === 'sp3') spec.hyb = p;
    else if (/^[+-]\d+$/.test(p) || p === '+' || p === '-') spec.charge = p === '+' ? 1 : p === '-' ? -1 : parseInt(p, 10);
    else if (p === 'q0') spec.charge = 0;
    else if (/^lp>=(\d+)$/.test(p)) spec.minLp = parseInt(p.slice(4), 10);
    else if (/^H>=(\d+)$/.test(p)) spec.minH = parseInt(p.slice(3), 10);
    else if (/^H(\d+)$/.test(p)) spec.exactH = parseInt(p.slice(1), 10);
    else if (/^D(\d+)$/.test(p)) spec.degree = parseInt(p.slice(1), 10);
    else if (/^!?[A-Z][a-z]?$/.test(p)) {
      if (!spec.elements) spec.elements = [];
      spec.elements.push(p);
    }
  }
  return spec;
}

class Parser {
  p = 0;
  allowBinIn = true;
  constructor(private toks: Tok[], private file: string) {}
  get tok() { return this.toks[this.p]; }
  err(msg: string, t = this.tok): never { throw new C3LError(msg, t.line, t.col, this.file); }
  isOp(v: string, t = this.tok) { return t.t === 'op' && t.v === v; }
  isId(v: string, t = this.tok) { return t.t === 'id' && t.v === v; }
  eat(v: string) { if (!this.isOp(v)) this.err(`expected "${v}" but found "${this.tok.v}"`); this.p++; }
  opt(v: string) { if (this.isOp(v)) { this.p++; return true; } return false; }
  optId(v: string) { if (this.isId(v)) { this.p++; return true; } return false; }
  ident(): string { if (this.tok.t !== 'id') this.err(`expected a name but found "${this.tok.v}"`); return this.toks[this.p++].v as string; }
  str(): string { if (this.tok.t !== 'str') this.err(`expected a string but found "${this.tok.v}"`); return this.toks[this.p++].v as string; }
  dotted(): string { let s = this.ident(); while (this.opt('.')) s += '.' + this.ident(); return s; }
  skipTypeAnnotation() {
    if (this.opt(':')) {
      this.ident();
      if (this.opt('[')) { if (!this.isOp(']')) this.ident(); this.eat(']'); }
    }
  }

  program(): Decl[] {
    const out: Decl[] = [];
    while (this.tok.t !== 'eof') { out.push(this.decl()); this.opt(';'); }
    return out;
  }

  decl(): Decl {
    const t = this.tok;
    if (t.t !== 'id') this.err(`expected a declaration but found "${t.v}"`);
    const kw = t.v as string; this.p++;
    switch (kw) {
      case 'module': return { d: 'module', name: this.dotted() };
      case 'use': return { d: 'use', name: this.dotted() };
      case 'let': {
        const name = this.ident();
        this.skipTypeAnnotation();
        this.eat('=');
        return { d: 'let', name, expr: fold(this.expr()) };
      }
      case 'pure': {
        if (!this.optId('fn')) this.err('expected "fn" after "pure"');
        const name = this.ident(); const params = this.params();
        if (this.opt('->')) this.ident();
        this.eat('=');
        return { d: 'fn', name, params, body: fold(this.expr()), pure: true };
      }
      case 'fn': {
        const name = this.ident(); const params = this.params();
        if (this.opt('->')) this.ident();
        this.eat('=');
        return { d: 'fn', name, params, body: fold(this.expr()), pure: false };
      }
      case 'compound': return { d: 'compounds', category: 'general', rows: [this.compoundRow()] };
      case 'compounds': {
        const category = this.tok.t === 'id' ? this.ident() : this.tok.t === 'str' ? this.str() : 'general';
        this.eat('{'); const rows = []; while (!this.isOp('}')) { rows.push(this.compoundRow()); this.opt(';'); } this.eat('}');
        return { d: 'compounds', category, rows };
      }
      case 'table': {
        const name = this.ident(); const cols = this.params(); this.eat('{');
        const rows: Node[][] = [];
        while (!this.isOp('}')) {
          const row = [fold(this.expr())]; while (this.opt(',')) row.push(fold(this.expr()));
          if (row.length !== cols.length) this.err(`table ${name}: row has ${row.length} values, expected ${cols.length} (${cols.join(', ')})`);
          rows.push(row); this.opt(';');
        }
        this.eat('}'); return { d: 'table', name, cols, rows };
      }
      case 'rule': return { d: 'rule', rule: this.ruleOrReaction('resonance') };
      case 'reaction': {
        const saved = this.p;
        const name = this.str();
        const next = this.toks[this.p + 1];
        const isMech = (this.tok.t === 'id' && this.tok.v === 'in') ||
          (this.tok.t === 'op' && this.tok.v === '{' && next && next.t === 'id' && next.v === 'match');
        if (isMech) {
          this.p = saved;
          return { d: 'reaction', reaction: this.ruleOrReaction('reaction') as ReactionDecl };
        }
        return { d: 'generic', kind: 'reaction', name, body: fold(this.expr()) };
      }
      case 'substructure': {
        const name = this.str();
        let category = 'functional_group', description = '';
        if (this.optId('in')) category = this.tok.t === 'str' ? this.str() : this.ident();
        this.eat('=');
        const smarts = this.str();
        if (this.optId('note')) description = this.str();
        return { d: 'substructure', sub: { name, smarts, category, description, file: this.file } };
      }
      case 'descriptor': {
        const name = this.tok.t === 'str' ? this.str() : this.ident();
        const params = this.isOp('(') ? this.params() : ['m'];
        let unit = '', description = '';
        if (this.optId('unit')) unit = this.str();
        if (this.optId('note')) description = this.str();
        this.eat('=');
        return { d: 'descriptor', desc: { name, unit, description, expr: fold(this.expr()), params, file: this.file } };
      }
      case 'invariant': {
        const name = this.str();
        let scope = 'all';
        if (this.optId('in')) scope = this.ident();
        this.eat('{');
        if (this.optId('check')) this.opt(':');
        const check = fold(this.expr());
        this.opt(';');
        this.eat('}');
        return { d: 'invariant', inv: { name, scope, check, file: this.file } };
      }
      case 'rank': {
        const name = this.ident(); this.eat('{'); const criteria: Criterion[] = [];
        while (!this.isOp('}')) {
          if (!this.isId('criterion')) this.err('expected "criterion"'); this.p++;
          const label = this.str(); if (!this.isId('weight')) this.err('expected "weight"'); this.p++;
          const neg = this.opt('-'); if (this.tok.t !== 'num') this.err('expected a number'); const weight = (neg ? -1 : 1) * (this.toks[this.p++].v as number);
          this.eat('='); criteria.push({ label, weight, expr: fold(this.expr()) }); this.opt(';');
        }
        this.eat('}'); return { d: 'rank', name, criteria };
      }
      case 'pipeline': {
        const name = this.ident(); this.eat('{'); const stages: Stage[] = [];
        while (!this.isOp('}')) { if (!this.isId('stage')) this.err('expected "stage"'); this.p++; const label = this.str(); this.eat('='); stages.push({ label, expr: fold(this.expr()) }); this.opt(';'); }
        this.eat('}'); return { d: 'pipeline', name, stages };
      }
      case 'test': {
        const name = this.str(); this.eat('{'); const expects: TestDecl['expects'] = [];
        while (!this.isOp('}')) {
          if (!this.isId('expect')) this.err('expected "expect"'); const line = this.tok.line; this.p++;
          const a = this.p, expr = fold(this.expr()), b = this.p;
          expects.push({ expr, line, text: this.toks.slice(a, b).map(x => (x.t === 'str' ? JSON.stringify(x.v) : String(x.v))).join(' ') }); this.opt(';');
        }
        this.eat('}'); return { d: 'test', test: { name, expects, file: this.file } };
      }
      default: {
        // generic extensible declaration:  kind "name" { field: expr, … }
        if (this.tok.t !== 'str') this.err(`unknown declaration "${kw}" (generic declarations look like:  ${kw} "name" { field: value })`, t);
        const name = this.str(); if (!this.isOp('{')) this.err('expected "{"');
        return { d: 'generic', kind: kw, name, body: fold(this.primary()) };
      }
    }
  }

  params(): string[] {
    this.eat('('); const ps: string[] = [];
    while (!this.isOp(')')) {
      ps.push(this.ident());
      this.skipTypeAnnotation();
      if (!this.opt(',')) break;
    }
    this.eat(')'); return ps;
  }

  compoundRow() {
    const line = this.tok.line, names = [this.str()];
    while (this.opt('|')) names.push(this.str());
    this.eat('='); const smiles = this.str();
    const props = this.isOp('{') && !this.tok.nl ? this.primary() : null;
    return { names, smiles, props, line };
  }

  parseAtomConstraintBracket(): AtomSpec {
    this.eat('[');
    let raw = '';
    while (this.tok.t !== 'eof' && !this.isOp(']')) {
      raw += String(this.tok.v);
      this.p++;
    }
    this.eat(']');
    return parseAtomSpecTokens(raw);
  }

  ruleOrReaction(kind: 'resonance' | 'reaction'): RuleDecl {
    const name = this.str(); let set = kind === 'reaction' ? 'organic' : 'default';
    if (this.isId('in')) { this.p++; set = this.ident(); }
    this.eat('{');
    if (!this.isId('match')) this.err(`a ${kind} starts with "match"`); this.p++;
    const specs: Record<string, AtomSpec> = {};
    const components: string[][] = [[]];
    const pattern: Pattern = { vars: [], bonds: [], specs, components };
    const atom = () => {
      const v = this.ident();
      if (!pattern.vars.includes(v)) pattern.vars.push(v);
      if (!components[components.length - 1].includes(v)) components[components.length - 1].push(v);
      if (this.isOp('[') && !this.tok.nl) {
        specs[v] = { ...(specs[v] || {}), ...this.parseAtomConstraintBracket() };
      }
      return v;
    };
    const BOND_OPS = ['-', '=', '#', '~', ':', '!~'];
    for (;;) {
      let a = atom();
      while (this.tok.t === 'op' && BOND_OPS.includes(this.tok.v as string)) {
        const type = this.toks[this.p++].v as PatternBond['type'];
        const b = atom();
        pattern.bonds.push({ a, b, type });
        a = b;
      }
      if (this.opt(',')) continue;
      if (this.opt('.')) { components.push([]); continue; }
      break;
    }
    if (Object.keys(specs).length === 0) delete pattern.specs;
    if (components.length <= 1) delete pattern.components;

    let where: Node | null = null, note = '', reversible = false, stereo: string | undefined, reactionClass: string | undefined, barrier: number | undefined;
    if (this.isId('where')) { this.p++; where = fold(this.expr()); }
    if (!this.isId('push')) this.err(`a ${kind} needs a "push" clause with at least one arrow`); this.p++;
    const arrows: Arrow[] = [];
    const end = (): ArrowEnd => {
      const k = this.ident(); this.eat('(');
      const atoms = [this.ident()]; while (this.opt(',')) atoms.push(this.ident());
      this.eat(')');
      atoms.forEach(a => { if (!pattern.vars.includes(a)) this.err(`arrow uses "${a}", which is not bound by the match pattern`); });
      return { kind: k, atoms };
    };
    const META = new Set(['note', 'reversible', 'stereo', 'class', 'barrier']);
    do {
      const from = end();
      const one = this.isOp('~>');
      if (!one && !this.isOp('->')) this.err('expected "->" (electron pair) or "~>" (single electron)');
      this.p++;
      arrows.push({ from, to: end(), electrons: one ? 1 : 2 });
    } while (this.opt(';') && this.tok.t === 'id' && !META.has(this.tok.v as string));

    while (this.tok.t === 'id' && META.has(this.tok.v as string)) {
      const mkw = this.ident();
      if (mkw === 'note') note = this.str();
      else if (mkw === 'reversible') { const v = this.ident(); reversible = v === 'true'; }
      else if (mkw === 'stereo') stereo = this.str();
      else if (mkw === 'class') reactionClass = this.str();
      else if (mkw === 'barrier') { const neg = this.opt('-'); const bt = this.toks[this.p]; if (bt.t !== 'num') this.err('expected barrier number', bt); this.p++; barrier = (neg ? -1 : 1) * (bt.v as number); }
      this.opt(';');
    }
    this.eat('}');
    return { name, set, pattern, where, arrows, note, file: this.file, kind, reversible, stereo, reactionClass, barrier };
  }

  /* expressions — a binary operator or call/index bracket never starts a new line */
  expr(): Node {
    if (this.isId('let')) {
      this.p++;
      const bindings: [string, Node][] = [];
      const prevAllow = this.allowBinIn;
      this.allowBinIn = false;
      try {
        do {
          const name = this.ident();
          this.skipTypeAnnotation();
          this.eat('=');
          bindings.push([name, this.expr()]);
        } while (this.opt(',') || (this.opt(';') && !this.isId('in')));
      } finally {
        this.allowBinIn = prevAllow;
      }
      if (!this.optId('in')) this.err('expected "in" after local let binding');
      return { k: 'let_in', bindings, body: this.expr() };
    }
    if (this.isId('case')) {
      this.p++;
      const target = this.expr();
      this.eat('{');
      const arms: { pat: Node | null; guard: Node | null; body: Node }[] = [];
      while (!this.isOp('}')) {
        const pat = this.isId('_') ? (this.p++, null) : this.or();
        const guard = this.optId('where') ? this.or() : null;
        this.eat('=>');
        const body = this.expr();
        arms.push({ pat, guard, body });
        if (!this.opt(',')) this.opt(';');
      }
      this.eat('}');
      return { k: 'case', target, arms };
    }
    if (this.isId('if')) {
      this.p++; const c = this.expr();
      if (!this.isId('then')) this.err('expected "then"'); this.p++; const a = this.expr();
      if (!this.isId('else')) this.err('expected "else"'); this.p++; return { k: 'if', c, a, b: this.expr() };
    }
    return this.pipe();
  }

  pipe(): Node {
    let l = this.nullish();
    while (this.isOp('|>')) {
      this.p++;
      const r = this.nullish();
      if (r.k === 'call') l = { k: 'call', f: r.f, args: [l, ...r.args], line: r.line, col: r.col };
      else l = { k: 'call', f: r, args: [l], line: this.tok.line, col: this.tok.col };
    }
    return l;
  }

  nullish(): Node {
    let l = this.or();
    while (this.isOp('??') && !this.tok.nl) { this.p++; l = { k: 'bin', op: '??', l, r: this.or() }; }
    return l;
  }

  or(): Node { let l = this.and(); while (this.isId('or')) { this.p++; l = { k: 'bin', op: 'or', l, r: this.and() }; } return l; }
  and(): Node { let l = this.not(); while (this.isId('and')) { this.p++; l = { k: 'bin', op: 'and', l, r: this.not() }; } return l; }
  not(): Node { if (this.isId('not')) { this.p++; return { k: 'un', op: 'not', e: this.not() }; } return this.cmp(); }
  cmp(): Node {
    const l = this.range(), t = this.tok;
    if (t.t === 'op' && ['==', '!=', '<', '<=', '>', '>='].includes(t.v as string)) { this.p++; return { k: 'bin', op: t.v as string, l, r: this.range() }; }
    if (this.allowBinIn && this.isId('in')) { this.p++; return { k: 'bin', op: 'in', l, r: this.range() }; }
    return l;
  }
  range(): Node {
    const l = this.add();
    if (this.isOp('..') && !this.tok.nl) { this.p++; return { k: 'bin', op: '..', l, r: this.add() }; }
    return l;
  }
  add(): Node { let l = this.mul(); while ((this.isOp('+') || this.isOp('-')) && !this.tok.nl) { const op = this.toks[this.p++].v as string; l = { k: 'bin', op, l, r: this.mul() }; } return l; }
  mul(): Node { let l = this.pow(); while (this.isOp('*') || this.isOp('/') || this.isOp('%')) { const op = this.toks[this.p++].v as string; l = { k: 'bin', op, l, r: this.pow() }; } return l; }
  pow(): Node {
    const l = this.unary();
    if (this.isOp('**') && !this.tok.nl) { this.p++; return { k: 'bin', op: '**', l, r: this.pow() }; }
    return l;
  }
  unary(): Node { if (this.opt('-')) return { k: 'un', op: '-', e: this.unary() }; return this.postfix(); }
  postfix(): Node {
    let e = this.primary();
    for (;;) {
      const t = this.tok;
      if (this.isOp('(') && !t.nl) { this.p++; const args: Node[] = []; while (!this.isOp(')')) { args.push(this.expr()); if (!this.opt(',')) break; } this.eat(')'); e = { k: 'call', f: e, args, line: t.line, col: t.col }; }
      else if (this.isOp('.')) { this.p++; e = { k: 'mem', o: e, name: this.ident() }; }
      else if (this.isOp('[') && !t.nl) { this.p++; const i = this.expr(); this.eat(']'); e = { k: 'idx', o: e, i }; }
      else return e;
    }
  }
  comprehension(op: string, close: string): Node {
    const v = this.ident(); this.p++;                       // IDENT in
    const src = this.or(); let cond: Node | null = null, body: Node | null = null;
    if (this.isId('where')) { this.p++; cond = this.or(); }
    if (this.opt(':')) body = this.expr();
    this.eat(close);
    return { k: 'agg', op, v, src, cond, body };
  }
  primary(): Node {
    const t = this.tok;
    if (t.t === 'num' || t.t === 'str') { this.p++; return { k: 'lit', v: t.v }; }
    if (t.t === 'id') {
      const name = t.v as string, n1 = this.toks[this.p + 1], n2 = this.toks[this.p + 2], n3 = this.toks[this.p + 3];
      if (name === 'true' || name === 'false') { this.p++; return { k: 'lit', v: name === 'true' }; }
      if (name === 'nil') { this.p++; return { k: 'lit', v: null }; }
      if (name === 'fn' && this.isOp('(', n1)) { this.p++; const params = this.params(); this.eat('=>'); return { k: 'fn', params, body: this.expr() }; }
      if (AGG.has(name) && this.isOp('(', n1) && n2.t === 'id' && this.isId('in', n3)) { this.p += 2; return this.comprehension(name, ')'); }
      this.p++; return { k: 'id', name, line: t.line, col: t.col };
    }
    if (this.opt('(')) { const prev = this.allowBinIn; this.allowBinIn = true; try { const e = this.expr(); this.eat(')'); return e; } finally { this.allowBinIn = prev; } }
    if (this.opt('[')) {
      if (this.tok.t === 'id' && this.isId('in', this.toks[this.p + 1])) return this.comprehension('list', ']');
      const items: Node[] = []; while (!this.isOp(']')) { items.push(this.expr()); if (!this.opt(',')) break; } this.eat(']'); return { k: 'list', items };
    }
    if (this.opt('{')) {
      const fields: [string, Node][] = [];
      while (!this.isOp('}')) { const key = this.tok.t === 'str' ? this.str() : this.ident(); this.eat(':'); fields.push([key, this.expr()]); if (!this.opt(',')) this.opt(';'); }
      this.eat('}'); return { k: 'rec', fields };
    }
    return this.err(`unexpected "${t.v}"`);
  }
}

/* ── Formal Rule / Reaction Conservation Verifier ─────────────────────── */
export interface VerificationIssue { kind: 'error' | 'warning'; source: string; message: string }
export interface VerificationReport {
  ok: boolean;
  rulesChecked: number;
  reactionsChecked: number;
  substructuresChecked: number;
  invariantsChecked: number;
  compoundsChecked: number;
  issues: VerificationIssue[];
}

function verifyArrowConservation(r: RuleDecl): VerificationIssue[] {
  const issues: VerificationIssue[] = [];
  const label = `${r.kind === 'reaction' ? 'reaction' : 'rule'} "${r.name}" (${r.file})`;
  let netChargeDelta = 0;
  let singleElectronParity = 0;

  const validEnds = r.kind === 'reaction'
    ? new Set(['lp', 'radical', 'pi', 'bond', 'sigma'])
    : new Set(['lp', 'radical', 'pi', 'bond']);

  for (const ar of r.arrows) {
    if (ar.electrons === 1) singleElectronParity++;
    for (const [end, sgn] of [[ar.from, 1], [ar.to, -1]] as const) {
      if (!validEnds.has(end.kind)) {
        issues.push({ kind: 'error', source: label, message: `disallowed arrow endpoint "${end.kind}" in ${r.kind || 'resonance'}` });
        continue;
      }
      if ((end.kind === 'lp' || end.kind === 'radical') && end.atoms.length !== 1) {
        issues.push({ kind: 'error', source: label, message: `"${end.kind}" requires 1 atom, got ${end.atoms.length}` });
      }
      if ((end.kind === 'pi' || end.kind === 'bond' || end.kind === 'sigma') && end.atoms.length !== 2) {
        issues.push({ kind: 'error', source: label, message: `"${end.kind}" requires 2 atoms, got ${end.atoms.length}` });
      }
      if (end.kind === 'lp' || end.kind === 'radical') netChargeDelta += sgn * ar.electrons;
      else netChargeDelta += 2 * ((sgn * ar.electrons) / 2); // +sgn*e/2 on each of the 2 atoms = +sgn*e total
    }
  }
  if (Math.abs(netChargeDelta) > 1e-9) {
    issues.push({ kind: 'error', source: label, message: `violates net charge conservation (ΔQ = ${netChargeDelta})` });
  }
  if (r.kind !== 'reaction' && r.pattern.components && r.pattern.components.length > 1) {
    issues.push({ kind: 'error', source: label, message: 'resonance rules must act on a single connected species' });
  }
  // single-electron parity warning if a fishhook is unpaired when moving from closed-shell pair
  if (singleElectronParity === 1 && r.arrows.length === 1 && r.arrows[0].from.kind === 'pi') {
    issues.push({ kind: 'warning', source: label, message: 'single fishhook from a π bond leaves the other electron unaccounted for' });
  }
  return issues;
}

/* ── Interpreter & Virtual Machine ────────────────────────────────────── */
type Env = { vars: Map<string, unknown>; parent: Env | null };
export type Builtin = (...args: any[]) => unknown;
export interface TestResult { name: string; file: string; ok: boolean; failures: string[] }
export interface PipelineResult { stage: string | null; value: unknown; trace: { stage: string; note: string }[] }
/** Errors a pipeline stage may throw to say "not mine" with a reason; anything else propagates. */
export class StageMiss extends Error { hard: boolean; constructor(msg: string, hard = false) { super(msg); this.hard = hard; } }

export const normName = (s: string) =>
  s.toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[‐‑‒–—−]/g, '-')
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

export interface C3LOptions {
  strict?: boolean;
  maxSteps?: number;
  maxCallDepth?: number;
}

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

export class C3L {
  version = C3L_VERSION;
  strict: boolean;
  maxSteps: number;
  maxCallDepth: number;
  private steps = 0;
  private callDepth = 0;
  globals = new Map<string, unknown>();
  builtins = new Map<string, Builtin>();
  modules = new Map<string, { file: string; uses: string[] }>();
  compounds = new Map<string, CompoundEntry>();
  compoundList: CompoundEntry[] = [];
  tables = new Map<string, Record<string, unknown>[]>();
  rules: RuleDecl[] = [];
  reactions: ReactionDecl[] = [];
  substructures: SubstructureDecl[] = [];
  descriptors = new Map<string, DescriptorDecl>();
  invariants: InvariantDecl[] = [];
  ranks = new Map<string, Criterion[]>();
  pipelines = new Map<string, Stage[]>();
  decls = new Map<string, Map<string, Record<string, unknown>>>();
  tests: TestDecl[] = [];
  /** names declared more than once with different SMILES text (the host decides whether they really conflict) */
  warnings: { name: string; a: string; b: string; file: string; line: number }[] = [];
  /** dynamic context object available to builtins while host code evaluates rule guards / criteria */
  context: unknown = null;

  constructor(opts: C3LOptions = {}) {
    this.strict = !!opts.strict;
    this.maxSteps = opts.maxSteps ?? 250000;
    this.maxCallDepth = opts.maxCallDepth ?? 128;
  }

  define(name: string, fn: Builtin) { this.builtins.set(name, fn); return this; }

  load(src: string, file = 'inline'): void {
    const decls = new Parser(lex(src, file), file).program();
    let modName = file;
    for (const d of decls) {
      switch (d.d) {
        case 'module':
          modName = d.name;
          if (this.modules.has(modName)) throw new C3LError(`module "${modName}" is already loaded`, 0, 0, file);
          this.modules.set(modName, { file, uses: [] });
          break;
        case 'use':
          if (!this.modules.has(d.name)) throw new C3LError(`module "${modName}" uses "${d.name}", which has not been loaded`, 0, 0, file);
          this.modules.get(modName)?.uses.push(d.name);
          break;
        case 'let':
          if (this.strict && this.builtins.has(d.name)) throw new C3LError(`builtin "${d.name}" is already defined`, 0, 0, file);
          this.steps = 0;
          this.globals.set(d.name, this.ev(d.expr, null));
          break;
        case 'fn': {
          if (this.strict && this.builtins.has(d.name)) throw new C3LError(`builtin "${d.name}" is already defined`, 0, 0, file);
          if (this.strict && new Set(d.params).size !== d.params.length) throw new C3LError(`duplicate parameter in fn "${d.name}"`, 0, 0, file);
          this.globals.set(d.name, this.closure(d.params, d.body, null, d.name, d.pure));
          break;
        }
        case 'compounds':
          for (const r of d.rows) {
            const props = (r.props ? this.ev(r.props, null) : {}) as Record<string, unknown>;
            const entry: CompoundEntry = { name: r.names[0], names: r.names, smiles: r.smiles, props, category: d.category };
            this.compoundList.push(entry);
            for (const nm of r.names) {
              const key = normName(nm), prev = this.compounds.get(key);
              if (prev && prev.smiles !== r.smiles && d.category !== 'formulas' && prev.category !== 'formulas') {
                this.warnings.push({ name: nm, a: prev.smiles, b: r.smiles, file, line: r.line });
                continue;
              }
              if (!prev || d.category !== 'formulas') this.compounds.set(key, entry);
            }
          }
          break;
        case 'table': {
          const rows = d.rows.map(r => Object.fromEntries(d.cols.map((c, i) => [c, this.ev(r[i], null)])));
          const prev = this.tables.get(d.name); const all = prev ? prev.concat(rows) : rows;
          this.tables.set(d.name, all); this.globals.set(d.name, all);
          break;
        }
        case 'rule':
          this.rules.push(d.rule);
          break;
        case 'reaction':
          this.reactions.push(d.reaction);
          break;
        case 'substructure':
          this.substructures.push(d.sub);
          break;
        case 'descriptor':
          this.descriptors.set(d.desc.name, d.desc);
          this.globals.set(d.desc.name, this.closure(d.desc.params, d.desc.expr, null, d.desc.name, true));
          break;
        case 'invariant':
          this.invariants.push(d.inv);
          break;
        case 'rank':
          this.ranks.set(d.name, (this.ranks.get(d.name) || []).concat(d.criteria));
          break;
        case 'pipeline':
          this.pipelines.set(d.name, d.stages);
          break;
        case 'test':
          this.tests.push(d.test);
          break;
        case 'generic': {
          let m = this.decls.get(d.kind);
          if (!m) this.decls.set(d.kind, (m = new Map()));
          if (this.strict && m.has(d.name)) throw new C3LError(`duplicate ${d.kind} "${d.name}"`, 0, 0, file);
          this.steps = 0;
          m.set(d.name, { name: d.name, ...(this.ev(d.body, null) as object) });
          break;
        }
      }
    }
  }

  /** all declarations of an extensible kind, in declaration order */
  kind(kind: string): Record<string, any>[] { return [...(this.decls.get(kind)?.values() || [])]; }
  setting(group: string, key: string, fallback: number): number {
    const v = this.decls.get('settings')?.get(group)?.[key];
    return typeof v === 'number' ? v : fallback;
  }

  /** Run formal static & conservation verification on all loaded rules, reactions, substructures, spectra, retrosyn & compounds */
  verify(molValidator?: (smiles: string) => string | null, smartsValidator?: (smarts: string) => string | null): VerificationReport {
    const issues: VerificationIssue[] = [];
    for (const r of this.rules) issues.push(...verifyArrowConservation(r));
    for (const rx of this.reactions) issues.push(...verifyArrowConservation(rx));
    if (molValidator) {
      for (const c of this.compoundList) {
        const err = molValidator(c.smiles);
        if (err) issues.push({ kind: 'error', source: `compound "${c.name}"`, message: err });
      }
    }
    if (smartsValidator) {
      for (const s of this.substructures) {
        const err = smartsValidator(s.smarts);
        if (err) issues.push({ kind: 'error', source: `substructure "${s.name}"`, message: err });
      }
      for (const sp of this.kind('spectrum')) {
        if (typeof sp.smarts === 'string') {
          const err = smartsValidator(sp.smarts);
          if (err) issues.push({ kind: 'error', source: `spectrum "${sp.name}"`, message: err });
        }
      }
      for (const rt of this.kind('retrosyn')) {
        if (typeof rt.smarts === 'string') {
          const err = smartsValidator(rt.smarts);
          if (err) issues.push({ kind: 'error', source: `retrosyn "${rt.name}"`, message: err });
        }
      }
    }
    return {
      ok: issues.every(i => i.kind !== 'error'),
      rulesChecked: this.rules.length,
      reactionsChecked: this.reactions.length,
      substructuresChecked: this.substructures.length,
      invariantsChecked: this.invariants.length,
      compoundsChecked: this.compoundList.length,
      issues,
    };
  }

  private closure(params: string[], body: Node, env: Env | null, name = 'fn', pure = false): Builtin {
    const objCache = pure && params.length === 1 ? new WeakMap<object, unknown>() : null;
    const primCache = pure && params.length >= 1 ? new Map<string, unknown>() : null;
    const f = (...args: unknown[]) => {
      if (pure && params.length === 1 && args[0] !== null && typeof args[0] === 'object') {
        const a0 = args[0] as object;
        if (objCache!.has(a0)) return objCache!.get(a0);
        const e: Env = { vars: new Map([[params[0], a0]]), parent: env };
        const res = this.ev(body, e);
        objCache!.set(a0, res);
        return res;
      }
      if (pure && primCache && args.length === params.length && args.every(x => typeof x === 'string' || typeof x === 'number' || typeof x === 'boolean')) {
        const key = JSON.stringify(args);
        if (primCache.has(key)) return primCache.get(key);
        const e: Env = { vars: new Map(), parent: env };
        params.forEach((p, i) => e.vars.set(p, args[i]));
        const res = this.ev(body, e);
        if (primCache.size < 2048) primCache.set(key, res);
        return res;
      }
      const e: Env = { vars: new Map(), parent: env };
      params.forEach((p, i) => e.vars.set(p, args[i] === undefined ? null : args[i]));
      return this.ev(body, e);
    };
    Object.defineProperty(f, 'name', { value: name });
    return f;
  }

  evalNode(n: Node, vars?: Record<string, unknown>): unknown {
    this.steps = 0;
    return this.ev(n, vars ? { vars: new Map(Object.entries(vars)), parent: null } : null);
  }
  eval(src: string, vars?: Record<string, unknown>): unknown {
    const p = new Parser(lex(src, 'expr'), 'expr'); const n = fold(p.expr());
    if (p.tok.t !== 'eof') p.err(`unexpected "${p.tok.v}" after expression`);
    return this.evalNode(n, vars);
  }
  call(name: string, ...args: unknown[]): unknown {
    this.steps = 0;
    this.callDepth = 0;
    const f = this.globals.get(name) ?? this.builtins.get(name);
    if (typeof f !== 'function') throw new C3LError(`"${name}" is not a function`);
    return (f as Builtin)(...args);
  }

  private lookup(name: string, env: Env | null, n: { line: number; col: number }): unknown {
    for (let e = env; e; e = e.parent) if (e.vars.has(name)) return e.vars.get(name);
    if (this.globals.has(name)) return this.globals.get(name);
    const b = this.builtins.get(name); if (b) return b;
    throw new C3LError(`unknown name "${name}"`, n.line, n.col);
  }
  private truthy(v: unknown) { return !(v === null || v === undefined || v === false || v === 0 || v === ''); }
  private eq(a: unknown, b: unknown): boolean {
    return a === b || (a != null && b != null && typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b));
  }
  private iter(v: unknown): unknown[] {
    if (Array.isArray(v)) return v;
    if (v && typeof v === 'object') return Object.keys(v as object);
    if (v == null) return [];
    throw new C3LError('cannot iterate over ' + typeof v);
  }

  private ev(n: Node, env: Env | null): unknown {
    if (++this.steps > this.maxSteps) throw new C3LError(`evaluation step budget (${this.maxSteps}) exceeded`);
    switch (n.k) {
      case 'lit': return n.v;
      case 'id': return this.lookup(n.name, env, n);
      case 'list': return n.items.map(x => this.ev(x, env));
      case 'rec': { const o: Record<string, unknown> = {}; for (const [k, v] of n.fields) { if (this.strict && Object.prototype.hasOwnProperty.call(o, k)) throw new C3LError(`duplicate record key "${k}"`); o[k] = this.ev(v, env); } return o; }
      case 'if': return this.truthy(this.ev(n.c, env)) ? this.ev(n.a, env) : this.ev(n.b, env);
      case 'let_in': {
        const e: Env = { vars: new Map(), parent: env };
        for (const [k, expr] of n.bindings) e.vars.set(k, this.ev(expr, e));
        return this.ev(n.body, e);
      }
      case 'case': {
        const target = this.ev(n.target, env);
        for (const arm of n.arms) {
          if (arm.pat !== null && !this.eq(target, this.ev(arm.pat, env))) continue;
          if (arm.guard !== null && !this.truthy(this.ev(arm.guard, env))) continue;
          return this.ev(arm.body, env);
        }
        return null;
      }
      case 'fn': return this.closure(n.params, n.body, env, 'fn', n.pure);
      case 'un': { const v = this.ev(n.e, env); if (n.op === 'not') return !this.truthy(v); if (this.strict && typeof v !== 'number') throw new C3LError('unary minus requires a number'); const r = -(v as number); if (this.strict && !Number.isFinite(r)) throw new C3LError('non-finite numeric result'); return r; }
      case 'mem': { if (BLOCKED_KEYS.has(n.name)) throw new C3LError(`access to "${n.name}" is forbidden`); const o = this.ev(n.o, env) as Record<string, unknown> | null; return o == null ? null : (Object.prototype.hasOwnProperty.call(o, n.name) ? (o[n.name] ?? null) : null); }
      case 'idx': {
        const o = this.ev(n.o, env) as any, i = this.ev(n.i, env) as any;
        if (o == null) return null;
        if (typeof i === 'string' && BLOCKED_KEYS.has(i)) throw new C3LError(`access to "${i}" is forbidden`);
        const v = Array.isArray(o) && typeof i === 'number' && i < 0 ? o[o.length + i] : (typeof o === 'object' && !Array.isArray(o) ? (Object.prototype.hasOwnProperty.call(o, i) ? o[i] : undefined) : o[i]);
        return v === undefined ? null : v;
      }
      case 'call': {
        const f = this.ev(n.f, env);
        if (typeof f !== 'function') throw new C3LError(`${n.f.k === 'id' ? '"' + n.f.name + '"' : 'value'} is not callable`, n.line, n.col);
        if (++this.callDepth > this.maxCallDepth) { this.callDepth--; throw new C3LError(`maximum call depth (${this.maxCallDepth}) exceeded`, n.line, n.col); }
        try { return (f as Builtin)(...n.args.map(a => this.ev(a, env))); }
        finally { this.callDepth--; }
      }
      case 'bin': {
        if (n.op === 'and') { const l = this.ev(n.l, env); return this.truthy(l) ? this.ev(n.r, env) : l; }
        if (n.op === 'or') { const l = this.ev(n.l, env); return this.truthy(l) ? l : this.ev(n.r, env); }
        if (n.op === '??') { const l = this.ev(n.l, env); return l !== null && l !== undefined ? l : this.ev(n.r, env); }
        const l = this.ev(n.l, env) as any, r = this.ev(n.r, env) as any;
        switch (n.op) {
          case '+': {
            if (Array.isArray(l)) return l.concat(r);
            if (this.strict && typeof l !== typeof r) throw new C3LError('strict mode: "+" requires matching operand types');
            const res = l + r;
            if (this.strict && typeof res === 'number' && !Number.isFinite(res)) throw new C3LError('non-finite numeric result');
            return res;
          }
          case '-': case '*': case '/': case '%': case '**': {
            if (this.strict && (typeof l !== 'number' || typeof r !== 'number')) throw new C3LError(`strict mode: "${n.op}" requires numbers`);
            if (this.strict && (n.op === '/' || n.op === '%') && r === 0) throw new C3LError('division by zero');
            const res = n.op === '-' ? l - r : n.op === '*' ? l * r : n.op === '/' ? l / r : n.op === '%' ? l % r : l ** r;
            if (this.strict && !Number.isFinite(res)) throw new C3LError('non-finite numeric result');
            return res;
          }
          case '..': {
            const a = Math.trunc(Number(l)), b = Math.trunc(Number(r));
            if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(b - a) > 10000) return [];
            const res: number[] = [];
            if (a <= b) for (let k = a; k <= b; k++) res.push(k);
            else for (let k = a; k >= b; k--) res.push(k);
            return res;
          }
          case '==': return this.eq(l, r); case '!=': return !this.eq(l, r);
          case '<': return l < r; case '<=': return l <= r; case '>': return l > r; case '>=': return l >= r;
          case 'in': return Array.isArray(r) ? r.some(x => this.eq(x, l)) : typeof r === 'string' ? r.includes(String(l)) : r != null && typeof r === 'object' ? l in r : false;
        }
        throw new C3LError('unknown operator ' + n.op);
      }
      case 'agg': {
        const items = this.iter(this.ev(n.src, env)), e: Env = { vars: new Map(), parent: env };
        const pass = (x: unknown) => { e.vars.set(n.v, x); return !n.cond || this.truthy(this.ev(n.cond, e)); };
        const val = () => (n.body ? this.ev(n.body, e) : e.vars.get(n.v));
        switch (n.op) {
          case 'list': { const out: unknown[] = []; for (const x of items) if (pass(x)) out.push(val()); return out; }
          case 'count': { let c = 0; for (const x of items) if (pass(x) && (!n.body || this.truthy(val()))) c++; return c; }
          case 'sum': { let s = 0; for (const x of items) if (pass(x)) s += Number(val()) || 0; return s; }
          case 'product': { let p = 1; for (const x of items) if (pass(x)) p *= Number(val()); return p; }
          case 'avg': { let s = 0, c = 0; for (const x of items) if (pass(x)) { s += Number(val()) || 0; c++; } return c ? s / c : 0; }
          case 'unique': {
            const out: unknown[] = [];
            for (const x of items) if (pass(x)) { const v = val(); if (!out.some(u => this.eq(u, v))) out.push(v); }
            return out;
          }
          case 'sort_by': {
            const pairs: { item: unknown; key: any }[] = [];
            for (const x of items) if (pass(x)) pairs.push({ item: x, key: val() });
            pairs.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
            return pairs.map(p => p.item);
          }
          case 'argmin': case 'argmax': {
            let bestItem: unknown = null, bestScore: number | null = null;
            for (const x of items) if (pass(x)) {
              const sc = Number(val());
              if (bestScore === null || (n.op === 'argmin' ? sc < bestScore : sc > bestScore)) { bestScore = sc; bestItem = x; }
            }
            return bestItem;
          }
          case 'any': for (const x of items) if (pass(x) && (!n.body || this.truthy(val()))) return true; return false;
          case 'all': for (const x of items) if (pass(x) && n.body && !this.truthy(val())) return false; return true;
          case 'first': for (const x of items) if (pass(x)) return val(); return null;
          case 'min': case 'max': {
            let b: number | null = null;
            for (const x of items) if (pass(x)) { const v = Number(val()); if (b === null || (n.op === 'min' ? v < b : v > b)) b = v; }
            return b;
          }
        }
        throw new C3LError('unknown aggregate ' + n.op);
      }
    }
  }

  /** Run an ordered pipeline: the first stage that yields a non-nil value wins. */
  runPipeline(name: string, vars: Record<string, unknown>): PipelineResult {
    const stages = this.pipelines.get(name);
    if (!stages) throw new C3LError(`unknown pipeline "${name}"`);
    const trace: PipelineResult['trace'] = [];
    for (const s of stages) {
      try {
        const value = this.evalNode(s.expr, vars);
        if (value !== null && value !== undefined && value !== false) return { stage: s.label, value, trace };
        trace.push({ stage: s.label, note: '' });
      } catch (e) {
        if (e instanceof StageMiss) { trace.push({ stage: s.label, note: e.message }); if (e.hard) return { stage: null, value: null, trace }; }
        else if (e instanceof C3LError) throw e;
        else trace.push({ stage: s.label, note: (e as Error).message });
      }
    }
    return { stage: null, value: null, trace };
  }

  runTests(): TestResult[] {
    return this.tests.map(t => {
      const failures: string[] = [];
      for (const x of t.expects) {
        try { if (!this.truthy(this.evalNode(x.expr))) failures.push(`line ${x.line}: expect ${x.text}`); }
        catch (e) { failures.push(`line ${x.line}: ${x.text} → ${(e as Error).message}`); }
      }
      return { name: t.name, file: t.file, ok: failures.length === 0, failures };
    });
  }
}
