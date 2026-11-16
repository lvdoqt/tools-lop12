import { resultToLatex, renderLatex } from '../src/lib/casio/latex.js';

const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) { [a, b] = [b, a % b]; } return a || 1; };
const squareFree = n => {
  let out = 1, rest = n;
  for (let p = 2; p * p <= rest; p++) {
    while (rest % (p * p) === 0) {
      out *= p;
      rest /= p * p;
    }
  }
  return [out, rest];
};

function toRational(x) {
  if (Number.isInteger(x)) return { n: x, d: 1 };
  const neg = x < 0;
  const a = Math.abs(x);
  let h1 = 1, h0 = 0, k1 = 0, k0 = 1, b = a;
  for (let i = 0; i < 30; i++) {
    const ai = Math.floor(b);
    const h2 = ai * h1 + h0, k2 = ai * k1 + k0;
    if (k2 > 10000) break;
    h0 = h1; h1 = h2; k0 = k1; k1 = k2;
    if (Math.abs(a - h1 / k1) < 1e-9) {
      const g = gcd(h1, k1);
      return { n: (neg ? -h1 : h1) / g, d: k1 / g };
    }
    b = 1 / (b - ai);
    if (!Number.isFinite(b)) break;
  }
  return null;
}

export function solveQuadraticExact(aNum, bNum, cNum) {
  if (aNum === 0) throw new Error('Math ERROR');
  const ra = toRational(aNum), rb = toRational(bNum), rc = toRational(cNum);
  if (!ra || !rb || !rc) return null;

  const lcm = (x, y) => (x * y) / gcd(x, y);
  const L = lcm(lcm(ra.d, rb.d), rc.d);
  let A = ra.n * (L / ra.d);
  let B = rb.n * (L / rb.d);
  let C = rc.n * (L / rc.d);

  if (A < 0) { A = -A; B = -B; C = -C; }

  const D = B * B - 4 * A * C;
  if (D === 0) {
    const g = gcd(B, 2 * A);
    const num = -B / g;
    const den = (2 * A) / g;
    const str = den === 1 ? `${num}` : `${num}/${den}`;
    return [`x = ${str}`];
  }

  const [u, r] = squareFree(Math.abs(D));

  if (D > 0) {
    if (r === 1) {
      const n1 = -B + u, n2 = -B - u;
      const den = 2 * A;
      const g1 = gcd(n1, den), g2 = gcd(n2, den);
      const s1 = den / g1 === 1 ? `${n1 / g1}` : `${n1 / g1}/${den / g1}`;
      const s2 = den / g2 === 1 ? `${n2 / g2}` : `${n2 / g2}/${den / g2}`;
      return [`x1 = ${s1}`, `x2 = ${s2}`];
    } else {
      const g = gcd(gcd(Math.abs(B), u), 2 * A);
      const B_ = -B / g;
      const u_ = u / g;
      const den = (2 * A) / g;

      const surd = u_ === 1 ? `√${r}` : `${u_}√${r}`;
      const fmtRoot = (isPlus) => {
        const op = isPlus ? '+' : '-';
        if (den === 1) {
          if (B_ === 0) return isPlus ? surd : `-${surd}`;
          return `${B_}${op}${surd}`;
        }
        if (B_ === 0) {
          return isPlus ? `${surd}/${den}` : `-${surd}/${den}`;
        }
        return `(${B_}${op}${surd})/${den}`;
      };
      return [`x1 = ${fmtRoot(true)}`, `x2 = ${fmtRoot(false)}`];
    }
  } else {
    const g = gcd(gcd(Math.abs(B), u), 2 * A);
    const B_ = -B / g;
    const u_ = u / g;
    const den = (2 * A) / g;

    const surd = r === 1 ? (u_ === 1 ? 'i' : `${u_}i`) : (u_ === 1 ? `√${r}i` : `${u_}√${r}i`);
    const fmtRoot = (isPlus) => {
      const op = isPlus ? '+' : '-';
      if (den === 1) {
        if (B_ === 0) return isPlus ? surd : `-${surd}`;
        return `${B_}${op}${surd}`;
      }
      if (B_ === 0) {
        return isPlus ? `${surd}/${den}` : `-${surd}/${den}`;
      }
      return `(${B_}${op}${surd})/${den}`;
    };
    return [`x1 = ${fmtRoot(true)}`, `x2 = ${fmtRoot(false)}`];
  }
}

const testQuads = [
  [1, -1, -1],     // x^2 - x - 1 = 0
  [1, -2, -2],     // x^2 - 2x - 2 = 0
  [2, -4, 1],      // 2x^2 - 4x + 1 = 0
  [1, 0, -2],      // x^2 - 2 = 0
  [1, 0, -3],      // x^2 - 3 = 0
  [1, -5, 6],      // x^2 - 5x + 6 = 0
  [1, -2, 1],      // x^2 - 2x + 1 = 0
  [1, 1, 1],       // x^2 + x + 1 = 0
  [1, -1, -3],     // x^2 - x - 3 = 0 (Delta = 13)
  [2, 3, -5],      // 2x^2 + 3x - 5 = 0
  [0.5, -1, -0.5], // fractional
];

for (const [a, b, c] of testQuads) {
  const lines = solveQuadraticExact(a, b, c);
  console.log(`${a}x^2 + ${b}x + ${c} = 0 =>`, lines);
  for (const l of lines) {
    const tex = resultToLatex(l);
    const html = renderLatex(tex);
    console.log('   LaTeX:', tex);
  }
}
