/* ==========================================================================
   LaTeX Math Display Engine for Casio fx-580VN X (Natural-V.P.A.M.)
   Converts Casio linear expressions & calculation results into standard LaTeX
   and renders them using KaTeX with authentic textbook formatting.
   ========================================================================== */
import katex from 'katex';

export const CURSOR_CHAR = '\uE000';
export const CURSOR_LATEX = '\\htmlClass{lcd-cursor}{\\rule{1.5pt}{1.05em}}';
export const EMPTY_BOX = '\\square';

// Tokenizer for Casio expressions
function tokenize(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === ' ' || ch === '\t') {
      i++;
      continue;
    }
    if (ch === CURSOR_CHAR) {
      tokens.push({ type: 'cursor', val: ch });
      i++;
      continue;
    }
    // Numbers (integer or decimal)
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      let num = '';
      while (i < src.length && (/[0-9.]/.test(src[i]) || src[i] === CURSOR_CHAR)) {
        num += src[i];
        i++;
      }
      tokens.push({ type: 'num', val: num });
      continue;
    }
    // Multi-char operators or constants
    if (src.slice(i, i + 3) === 'nCr' || src.slice(i, i + 3) === 'nPr' || src.slice(i, i + 3) === 'Ans') {
      tokens.push({ type: 'ident', val: src.slice(i, i + 3) });
      i += 3;
      continue;
    }
    if (src.slice(i, i + 2) === '³√') {
      tokens.push({ type: 'cbrt_sym', val: '³√' });
      i += 2;
      continue;
    }
    if (src.slice(i, i + 2) === '<=' || src.slice(i, i + 2) === '>=' || src.slice(i, i + 2) === '!=') {
      tokens.push({ type: 'rel', val: src.slice(i, i + 2) });
      i += 2;
      continue;
    }
    // Identifiers (function names, variables, constants, π)
    if (/[a-zA-Z_π]/.test(ch) || ch === '√') {
      if (ch === '√') {
        tokens.push({ type: 'sqrt_sym', val: '√' });
        i++;
        continue;
      }
      let id = '';
      while (i < src.length && (/[a-zA-Z0-9_#]/.test(src[i]) || src[i] === CURSOR_CHAR)) {
        id += src[i];
        i++;
      }
      tokens.push({ type: 'ident', val: id });
      continue;
    }
    // Single-character operators/symbols
    tokens.push({ type: 'op', val: ch });
    i++;
  }
  return tokens;
}

const isPrimaryStarter = tok => {
  if (!tok) return false;
  if (tok.type === 'num' || tok.type === 'ident' || tok.type === 'cursor' || tok.type === 'sqrt_sym' || tok.type === 'cbrt_sym') return true;
  if (tok.val === '(') return true;
  return false;
};

// Tolerant Parser that converts AST to LaTeX without throwing syntax errors
class LatexParser {
  constructor(tokens, inProgress = true) {
    this.tokens = tokens;
    this.pos = 0;
    this.inProgress = inProgress;
  }

  peek(offset = 0) {
    return this.tokens[this.pos + offset] || null;
  }

  next() {
    return this.tokens[this.pos++] || null;
  }

  match(val, type = null) {
    const tok = this.peek();
    if (!tok) return false;
    if (type && tok.type !== type) return false;
    if (val !== undefined && tok.val !== val) return false;
    this.pos++;
    return tok;
  }

  parseAll() {
    if (this.pos >= this.tokens.length) {
      return '';
    }
    const parts = [];
    while (this.pos < this.tokens.length) {
      const expr = this.parseEquality();
      parts.push(expr);
      if (this.match(':')) {
        parts.push(' : ');
      } else {
        break;
      }
    }
    return parts.join('');
  }

  parseEquality() {
    let left = this.parseAdd();
    while (this.peek()) {
      const tok = this.peek();
      if (tok.val === '=' || tok.val === '==' || tok.type === 'rel' || tok.val === '≤' || tok.val === '≥' || tok.val === '<' || tok.val === '>') {
        this.next();
        let relTex = tok.val;
        if (tok.val === '=' || tok.val === '==') relTex = '=';
        else if (tok.val === '<=' || tok.val === '≤') relTex = '\\le ';
        else if (tok.val === '>=' || tok.val === '≥') relTex = '\\ge ';
        else if (tok.val === '!=') relTex = '\\ne ';
        const right = this.parseAdd();
        left = `${left} ${relTex} ${right}`;
      } else {
        break;
      }
    }
    return left;
  }

  parseAdd() {
    let left = this.parseMul();
    while (this.peek()) {
      const tok = this.peek();
      if (tok.val === '+' || tok.val === '-') {
        this.next();
        const right = this.parseMul();
        left = `${left} ${tok.val} ${right}`;
      } else {
        break;
      }
    }
    return left;
  }

  parseMul() {
    let left = this.parseFraction();
    while (this.peek()) {
      const tok = this.peek();
      if (tok.val === '*' || tok.val === '×') {
        this.next();
        const right = this.parseFraction();
        left = `${left} \\times ${right}`;
      } else if (tok.val === '÷') {
        this.next();
        const right = this.parseFraction();
        left = `${left} \\div ${right}`;
      } else if (tok.val === 'nCr') {
        this.next();
        const right = this.parseFraction();
        left = `{}^{${left}}\\mathrm{C}_{${right}}`;
      } else if (tok.val === 'nPr') {
        this.next();
        const right = this.parseFraction();
        left = `{}^{${left}}\\mathrm{P}_{${right}}`;
      } else if (tok.val === '∠') {
        this.next();
        const right = this.parseFraction();
        left = `${left} \\angle ${right}^\\circ`;
      } else if (isPrimaryStarter(tok)) {
        // Implicit multiplication! e.g. 2x, 2(x+1), x y
        const right = this.parseFraction();
        left = `${left}${right}`;
      } else {
        break;
      }
    }
    return left;
  }

  parseFraction() {
    let left = this.parsePower();
    while (this.peek() && this.peek().val === '/') {
      this.next(); // consume '/'
      let numTex = left.rawContent !== undefined ? left.rawContent : left.tex;
      if (!numTex || numTex === '') numTex = EMPTY_BOX;

      let right = this.parsePower();
      let denTex = right.rawContent !== undefined ? right.rawContent : right.tex;
      if (!denTex || denTex === '') denTex = EMPTY_BOX;

      left = {
        tex: `\\frac{${numTex}}{${denTex}}`,
        rawContent: undefined
      };
    }
    return left.tex !== undefined ? left.tex : left;
  }

  parsePower() {
    let left = this.parsePrimary();
    while (this.peek()) {
      const tok = this.peek();
      if (tok.val === '^') {
        this.next();
        let pwr = this.parsePrimary();
        let pwrTex = pwr.rawContent !== undefined ? pwr.rawContent : (pwr.tex !== undefined ? pwr.tex : pwr);
        if (!pwrTex || pwrTex === '') pwrTex = EMPTY_BOX;
        left = {
          tex: `${left.tex !== undefined ? left.tex : left}^{${pwrTex}}`,
          rawContent: undefined
        };
      } else if (tok.val === '!') {
        this.next();
        left = {
          tex: `${left.tex !== undefined ? left.tex : left}!`,
          rawContent: undefined
        };
      } else if (tok.val === '%') {
        this.next();
        left = {
          tex: `${left.tex !== undefined ? left.tex : left}\\%`,
          rawContent: undefined
        };
      } else if (tok.val === '°') {
        this.next();
        left = {
          tex: `${left.tex !== undefined ? left.tex : left}^\\circ`,
          rawContent: undefined
        };
      } else if (tok.val === "'") {
        this.next();
        left = {
          tex: `${left.tex !== undefined ? left.tex : left}^\\prime`,
          rawContent: undefined
        };
      } else if (tok.val === '"') {
        this.next();
        left = {
          tex: `${left.tex !== undefined ? left.tex : left}^{\\prime\\prime}`,
          rawContent: undefined
        };
      } else {
        break;
      }
    }
    return left;
  }

  parsePrimary() {
    const tok = this.peek();
    if (!tok) {
      return { tex: EMPTY_BOX, rawContent: '' };
    }

    if (tok.type === 'cursor') {
      this.next();
      return { tex: CURSOR_CHAR, rawContent: CURSOR_CHAR };
    }

    if (tok.type === 'num') {
      this.next();
      return { tex: tok.val, rawContent: tok.val };
    }

    // Unary minus or plus
    if (tok.val === '-' || tok.val === '+') {
      this.next();
      const nextPrim = this.parsePrimary();
      return { tex: `${tok.val}${nextPrim.tex !== undefined ? nextPrim.tex : nextPrim}`, rawContent: undefined };
    }

    // Parentheses: (...)
    if (tok.val === '(') {
      this.next();
      // Check if immediate ')' (empty parens)
      if (this.match(')')) {
        return {
          tex: `\\left( \\right)`,
          rawContent: ''
        };
      }
      // Parse content until ')'
      const inner = this.parseEquality();
      const hasClose = this.match(')');
      return {
        tex: hasClose ? `\\left( ${inner} \\right)` : `\\left( ${inner} \\right.`,
        rawContent: inner
      };
    }

    // Radicals symbols: √ or ³√
    if (tok.type === 'sqrt_sym' || tok.val === '√') {
      this.next();
      let inner = this.parsePrimary();
      let innerTex = inner.rawContent !== undefined ? inner.rawContent : (inner.tex !== undefined ? inner.tex : inner);
      if (!innerTex) innerTex = EMPTY_BOX;
      return { tex: `\\sqrt{${innerTex}}`, rawContent: undefined };
    }
    if (tok.type === 'cbrt_sym' || tok.val === '³√') {
      this.next();
      let inner = this.parsePrimary();
      let innerTex = inner.rawContent !== undefined ? inner.rawContent : (inner.tex !== undefined ? inner.tex : inner);
      if (!innerTex) innerTex = EMPTY_BOX;
      return { tex: `\\sqrt[3]{${innerTex}}`, rawContent: undefined };
    }

    // Function calls or Identifiers
    if (tok.type === 'ident') {
      const name = tok.val;
      this.next();

      // Check if followed by '('
      if (this.peek() && this.peek().val === '(') {
        this.next(); // eat '('
        const args = [];
        if (!this.match(')')) {
          while (this.pos < this.tokens.length) {
            args.push(this.parseEquality());
            if (this.match(',')) {
              continue;
            }
            this.match(')');
            break;
          }
        }
        return { tex: this.formatFunctionCall(name, args), rawContent: undefined };
      }

      // Standalone identifier (variable, pi, Ans, etc.)
      const fmt = this.formatIdentifier(name);
      return { tex: fmt, rawContent: fmt };
    }

    // Any other token
    this.next();
    return { tex: tok.val, rawContent: tok.val };
  }

  formatIdentifier(name) {
    const hasCursor = name.includes(CURSOR_CHAR);
    const clean = name.replaceAll(CURSOR_CHAR, '');
    let res = clean;

    if (clean === 'pi' || clean === 'π') res = '\\pi ';
    else if (clean === 'Ans') res = '\\mathrm{Ans}';
    else if (clean === 'e') res = 'e';
    else if (clean.startsWith('K_')) res = `\\mathrm{${clean}}`;
    else if (clean.startsWith('Mat') || clean.startsWith('Vct')) res = `\\mathbf{${clean}}`;
    else res = clean;

    return hasCursor ? `${res}${CURSOR_CHAR}` : res;
  }

  formatFunctionCall(name, args) {
    const lower = name.toLowerCase();

    // Integral: int(f, a, b) => \int_{a}^{b} f \, dx
    // Indefinite integral: int(f) => \int f \, dx (Nguyên hàm!)
    if (lower === 'int') {
      if (args.length >= 3) {
        return `\\int_{${args[1]}}^{${args[2]}} {${args[0]}} \\,\\mathrm{d}x`;
      }
      if (args.length === 2) {
        return `\\int_{${args[1]}}^{${EMPTY_BOX}} {${args[0]}} \\,\\mathrm{d}x`;
      }
      if (args.length === 1 && args[0]) {
        return `\\int {${args[0]}} \\,\\mathrm{d}x`;
      }
      return `\\int_{\\square}^{\\square} {\\square} \\,\\mathrm{d}x`;
    }

    // Derivative: diff(f, x0) => \left. \frac{d}{dx}(f) \right|_{x = x0}
    if (lower === 'diff') {
      if (args.length >= 2) {
        return `\\left. \\frac{\\mathrm{d}}{\\mathrm{d}x}\\left( ${args[0]} \\right) \\right|_{x = ${args[1]}}`;
      }
      if (args.length === 1 && args[0]) {
        return `\\frac{\\mathrm{d}}{\\mathrm{d}x}\\left( ${args[0]} \\right)`;
      }
      return `\\left. \\frac{\\mathrm{d}}{\\mathrm{d}x}\\left( ${EMPTY_BOX} \\right) \\right|_{x = ${EMPTY_BOX}}`;
    }

    // Summation: sum(f, k, a, b)
    if (lower === 'sum') {
      if (args.length >= 4) {
        return `\\sum_{${args[1]} = ${args[2]}}^{${args[3]}} \\left( ${args[0]} \\right)`;
      }
      if (args.length === 1 && args[0]) {
        return `\\sum \\left( ${args[0]} \\right)`;
      }
      return `\\sum_{x = \\square}^{\\square} \\left( \\square \\right)`;
    }

    // Radicals
    if (lower === 'sqrt') {
      return `\\sqrt{${args[0] || EMPTY_BOX}}`;
    }
    if (lower === 'cbrt') {
      return `\\sqrt[3]{${args[0] || EMPTY_BOX}}`;
    }
    if (lower === 'root') {
      return `\\sqrt[${args[0] || EMPTY_BOX}]{${args[1] || EMPTY_BOX}}`;
    }

    // Logarithms
    if (lower === 'logb') {
      return `\\log_{${args[0] || EMPTY_BOX}}\\left( ${args[1] || EMPTY_BOX} \\right)`;
    }
    if (lower === 'log') {
      return `\\log\\left( ${args[0] || EMPTY_BOX} \\right)`;
    }
    if (lower === 'ln') {
      return `\\ln\\left( ${args[0] || EMPTY_BOX} \\right)`;
    }

    // Absolute value
    if (lower === 'abs') {
      return `\\left| ${args[0] || EMPTY_BOX} \\right|`;
    }

    // Trigonometric & Hyperbolic
    if (['sin', 'cos', 'tan', 'sinh', 'cosh', 'tanh'].includes(lower)) {
      return `\\${lower}\\left( ${args[0] || EMPTY_BOX} \\right)`;
    }
    if (['asin', 'acos', 'atan', 'asinh', 'acosh', 'atanh'].includes(lower)) {
      const trig = lower.startsWith('a') ? lower.slice(1) : lower;
      return `\\${trig}^{-1}\\left( ${args[0] || EMPTY_BOX} \\right)`;
    }

    // Default
    return `\\mathrm{${name}}\\left( ${args.join(', ')} \\right)`;
  }
}

/**
 * Computes the list of valid cursor stop positions for a Casio expression.
 * 
 * On a real Casio ClassWiz, cursor navigation moves by "semantic units" (tokens),
 * not by individual characters. This means:
 *  - Function names like "sin(", "sqrt(", "int(" are atomic — cursor jumps from
 *    before the whole name to after the opening paren in one step.
 *  - Fraction notation "()/(": only 3 valid positions:
 *      0 = before `(`  (whole fraction token start)
 *      1 = inside numerator (after `(`)
 *      3 = inside denominator (after `/(`)
 *      NOTE: positions 2 (after `)`) and 3 (at `/`) are skipped
 *  - Multi-char sequences like `nCr`, `nPr`, `Ans`, `Ran#`, `MatA` etc. are atomic.
 *  - `^(` for power: 2 stops — before `^` and after `(`
 *
 * @param {string} expr - raw expression string
 * @returns {number[]} sorted array of valid cursor positions (always includes 0 and expr.length)
 */
export function computeCursorStops(expr) {
  if (!expr) return [0];
  const s = expr;
  const len = s.length;
  const stops = new Set([0, len]);

  // List of known multi-char function/token prefixes that are inserted atomically
  // Ordered longest-first so we match greedily
  const ATOMIC_TOKENS = [
    // These produce a function call with arguments: cursor stops at pos 0 (start) and pos after `(`
    'RanInt(',
    'asinh(', 'acosh(', 'atanh(', 'asin(', 'acos(', 'atan(',
    'sinh(', 'cosh(', 'tanh(',
    'sqrt(', 'cbrt(', 'root(', 'logb(',
    'diff(', 'sum(',
    'int(',
    'abs(',
    'sin(', 'cos(', 'tan(',
    'log(', 'ln(',
    'Pol(', 'Rec(',
    'GCD(', 'LCM(', 'Rmdr(', 'Quot(', 'Int(', 'Intg(', 'Rnd(',
    'ceil(', 'sign(', 'det(', 'Trn(', 'Inv(', 'Identity(', 'Ref(', 'Rref(',
    'Dot(', 'Cross(', 'Angle(', 'UnitV(',
    // Matrix/vector names (no paren — just identifiers)
    'MatA', 'MatB', 'MatC', 'MatD',
    'VctA', 'VctB', 'VctC', 'VctD',
    // Other atomic multi-char tokens
    'nCr', 'nPr', 'Ans', 'Ran#',
    '*10^(', '10^(',
    // Fraction pattern: ()/(  — the whole pattern is inserted by one button press
    '()/(', // special case handled below
    // Degree-minute-second multi char
    '³√',
    // Hyperbolic toggle produces e.g. sinh(, cosh(, tanh(, asinh( already above
  ];

  let i = 0;
  while (i < len) {
    // Skip whitespace
    if (s[i] === ' ' || s[i] === '\t') { i++; continue; }

    // Check for special fraction pattern ()/(
    if (s.slice(i, i + 4) === '()/(') {
      // Atomic insert by frac button: internal stops are i+0 (start), i+1 (into numer), i+3 (into denom)
      // We skip position i+2 (after `)`) and i+3 (at `/`) from outside, adding:
      stops.add(i);       // before the fraction
      stops.add(i + 1);   // inside numerator (after `(`)
      stops.add(i + 4);   // inside denominator (after `/(`)
      // We also add positions beyond the fraction token's close paren if it exists
      // If denom paren is closed later, those inner stops are added by the loop continuing
      i += 4;
      continue;
    }

    // Check for x^2, x^3 (typed with sq/pow buttons) — treat `^2` and `^3` as 1 stop
    if (s[i] === '^' && (s[i+1] === '2' || s[i+1] === '3') && (i+2 >= len || !/\d/.test(s[i+2]))) {
      stops.add(i + 2);
      i += 2;
      continue;
    }

    // Check for `^(` — power with open paren: cursor before ^ and after (
    if (s[i] === '^' && s[i+1] === '(') {
      stops.add(i);       // before ^
      stops.add(i + 2);   // after (  
      i += 2;
      continue;
    }

    // Check longest-first atomic tokens
    let matched = false;
    for (const tok of ATOMIC_TOKENS) {
      if (tok === '()/(') continue; // handled above
      if (s.slice(i, i + tok.length) === tok) {
        // Cursor stop: before the token start (already added as i)
        stops.add(i);
        // If token ends with `(`, add stop after the `(`
        if (tok.endsWith('(')) {
          stops.add(i + tok.length);
        } else {
          stops.add(i + tok.length);
        }
        i += tok.length;
        matched = true;
        break;
      }
    }
    if (matched) continue;

    // K_ constant (K_xxx): skip to end of name
    if (s[i] === 'K' && s[i+1] === '_') {
      let j = i + 2;
      while (j < len && /[A-Z0-9_]/.test(s[j])) j++;
      stops.add(i);
      stops.add(j);
      i = j;
      continue;
    }

    // Regular identifier/variable (single letter or multi-char not in table): add each char boundary
    if (/[a-zA-Z_π]/.test(s[i]) || s[i] === '√' || s[i] === '³') {
      stops.add(i);
      stops.add(i + 1);
      i++;
      continue;
    }

    // All other chars (digits, operators, parens): every boundary is valid
    stops.add(i);
    stops.add(i + 1);
    i++;
  }

  return [...stops].sort((a, b) => a - b);
}

/**
 * Move cursor by dir (+1 or -1) using semantic cursor stops.
 * @param {string} expr - raw expression
 * @param {number} pos - current cursor position  
 * @param {number} dir - +1 for right, -1 for left
 * @returns {number} new cursor position
 */
export function moveCursorSemantic(expr, pos, dir) {
  const stops = computeCursorStops(expr);
  if (dir > 0) {
    const next = stops.find(s => s > pos);
    return next !== undefined ? next : pos;
  } else {
    const prev = [...stops].reverse().find(s => s < pos);
    return prev !== undefined ? prev : pos;
  }
}

/**
 * Converts a Casio mathematical expression (with optional cursor position) to LaTeX.
 * @param {string} expr - Expression string from Casio calculator
 * @param {object} options - { cursorPos: number | null, inProgress: boolean }
 * @returns {string} LaTeX string
 */
export function casioToLatex(expr, options = {}) {
  const { cursorPos = null, inProgress = true } = options;
  if (!expr && (cursorPos === null || cursorPos === undefined)) {
    return '';
  }

  let s = (expr || '').trim();
  if (typeof cursorPos === 'number' && cursorPos >= 0 && cursorPos <= s.length) {
    s = s.slice(0, cursorPos) + CURSOR_CHAR + s.slice(cursorPos);
  }

  if (!s) return CURSOR_LATEX;

  const tokens = tokenize(s);
  const parser = new LatexParser(tokens, inProgress);
  let latex = parser.parseAll();

  // Replace cursor char with cursor latex
  latex = latex.replaceAll(CURSOR_CHAR, CURSOR_LATEX);

  return latex;
}

/**
 * Converts a calculator result string into LaTeX formatted math.
 * @param {string} resText - Result string (numbers, fractions, roots, complex, equations)
 * @returns {string} LaTeX string
 */
export function resultToLatex(resText) {
  if (!resText) return '';
  const s = String(resText).trim();

  // Errors
  if (s.includes('ERROR') || s === 'ERR' || s === 'CIRC' || s === 'No Data') {
    return `\\text{${s}}`;
  }

  // Equation solutions: x1 = ..., x = ..., L−R = ...
  if (s.includes('=')) {
    const parts = s.split('=');
    const rawVar = parts[0].trim();
    let varTex = rawVar;
    if (/^[a-z]\d+$/i.test(rawVar)) {
      varTex = rawVar.replace(/^([a-z])(\d+)$/i, '$1_{$2}');
    } else if (rawVar === 'L−R' || rawVar === 'L-R') {
      varTex = '\\mathrm{L-R}';
    }
    const valTex = resultToLatex(parts.slice(1).join('=').trim());
    return `${varTex} = ${valTex}`;
  }

  // Mixed fraction: e.g. '1⌟2⌟3' or '-1⌟2⌟3'
  const mixedMatch = s.match(/^(-?\d+)[⌟](\d+)[⌟](\d+)$/);
  if (mixedMatch) {
    const [, whole, num, den] = mixedMatch;
    return `${whole}\\frac{${num}}{${den}}`;
  }

  // Scientific notation: e.g. '1.23×10^4' or '1.23×10^-5'
  const sciMatch = s.match(/^([+-]?\d+(?:\.\d+)?)×10\^([+-]?\d+)$/);
  if (sciMatch) {
    return `${sciMatch[1]} \\times 10^{${sciMatch[2]}}`;
  }

  // Fractions: e.g. '3/4', '-5/7', '(1+√5)/2', '(-1-√5)/2', '-√2/2', 'π/3', '2√3/3'
  const fracMatch = s.match(/^([+-]?)\(?([^/()]+)\)?\/([+-]?\d+)$/);
  if (fracMatch) {
    const sign = fracMatch[1] === '-' ? '-' : '';
    let num = fracMatch[2];
    const den = fracMatch[3];
    num = num.replace(/√(\d+)/g, '\\sqrt{$1}').replace(/³√(\d+)/g, '\\sqrt[3]{$1}').replace(/π/g, '\\pi ');
    return `${sign}\\frac{${num}}{${den}}`;
  }

  // Pure surds: e.g. '2√3', '√2', '³√5'
  if (s.includes('√')) {
    return s.replace(/√(\d+)/g, '\\sqrt{$1}').replace(/³√(\d+)/g, '\\sqrt[3]{$1}');
  }

  // Complex angle: '3∠45'
  if (s.includes('∠')) {
    const [r, th] = s.split('∠');
    return `${r} \\angle ${th}^\\circ`;
  }

  // Matrices & vectors
  if (s.startsWith('[[')) {
    try {
      const arr = JSON.parse(s.replace(/Math ERROR/g, '"ERR"'));
      const rows = arr.map(r => r.join(' & ')).join(' \\\\ ');
      return `\\begin{bmatrix} ${rows} \\end{bmatrix}`;
    } catch { /* fallback */ }
  } else if (s.startsWith('[')) {
    try {
      const arr = JSON.parse(s);
      return `\\begin{bmatrix} ${arr.join(' & ')} \\end{bmatrix}`;
    } catch { /* fallback */ }
  }

  return s.replace(/×/g, ' \\times ').replace(/π/g, '\\pi ');
}

/**
 * Safely renders a LaTeX string to HTML using KaTeX.
 * @param {string} latexStr - LaTeX string
 * @param {object} options - KaTeX options (displayMode, etc.)
 * @returns {string} Rendered HTML string
 */
export function renderLatex(latexStr, options = {}) {
  if (!latexStr) return '';
  try {
    return katex.renderToString(latexStr, {
      throwOnError: false,
      trust: true,
      strict: false,
      displayMode: options.displayMode || false,
    });
  } catch (err) {
    console.error('KaTeX rendering error:', err);
    return `<span class="katex-fallback">${latexStr}</span>`;
  }
}
