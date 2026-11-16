import { casioToLatex, resultToLatex, renderLatex } from '../src/lib/casio/latex.js';

console.log('Testing frontend/src/lib/casio/latex.js...');

const exprCases = [
  { expr: '1/2', pos: 3 },
  { expr: '()/(' , pos: 1 },
  { expr: '(1)/(' , pos: 2 },
  { expr: '(1)/(2)' , pos: 6 },
  { expr: '(x+1)/(x-1)', pos: 11 },
  { expr: 'sqrt(16)', pos: 7 },
  { expr: 'sqrt(', pos: 5 },
  { expr: 'cbrt(27)', pos: 7 },
  { expr: 'root(3, 8)', pos: 9 },
  { expr: 'int(x^2, 0, 3)', pos: 13 },
  { expr: 'int(2x+1)', pos: 8 },
  { expr: 'int(sin(x))', pos: 10 },
  { expr: 'int(', pos: 4 },
  { expr: 'diff(x^3, 2)', pos: 11 },
  { expr: 'diff(x^3)', pos: 8 },
  { expr: 'sum(1/(k^2), k, 1, 10)', pos: 19 },
  { expr: 'logb(2, 8)', pos: 9 },
  { expr: 'log(100)', pos: 7 },
  { expr: 'ln(e)', pos: 4 },
  { expr: 'sin(30) + cos(60)', pos: 17 },
  { expr: 'asin(0.5)', pos: 8 },
  { expr: 'abs(x-1)', pos: 7 },
  { expr: 'x^2 + y^3', pos: 8 },
  { expr: '10^(x)', pos: 5 },
  { expr: 'e^(2x)', pos: 5 },
  { expr: '5 nCr 2', pos: 6 },
  { expr: '5 nPr 2', pos: 6 },
  { expr: '3∠45', pos: 4 },
  { expr: '2*10^3', pos: 5 },
  { expr: 'sqrt(x^2 + 1)', pos: 12 },
  { expr: '(3+sqrt(5))/(2)', pos: 15 },
  { expr: 'sin(30)^2 + cos(30)^2 = 1', pos: 25 },
];

let failed = 0;
for (const tc of exprCases) {
  const tex = casioToLatex(tc.expr, { cursorPos: tc.pos });
  const html = renderLatex(tex);
  if (!html || html.includes('katex-fallback')) {
    console.error(`[FAIL] ${tc.expr} => ${tex}`);
    failed++;
  } else {
    console.log(`[PASS] ${tc.expr} => ${tex}`);
  }
}

const resultCases = [
  '3/4',
  '-5/7',
  '1⌟2⌟3',
  '(1+√5)/2',
  '(-1-√5)/2',
  '2√3/3',
  '-√2/2',
  '2√3',
  'π/3',
  '-2π/3',
  '1.23×10^4',
  '1.23×10^-5',
  '1+2i',
  '3∠45',
  'x1 = (1+√5)/2',
  'x2 = (1-√5)/2',
  'x = 2.5',
  'L−R = 0',
  'Math ERROR',
  '[1, 2, 3]',
  '[[1, 2], [3, 4]]'
];

console.log('\n--- Testing results ---');
for (const rc of resultCases) {
  const tex = resultToLatex(rc);
  const html = renderLatex(tex);
  if (!html || html.includes('katex-fallback')) {
    console.error(`[FAIL] ${rc} => ${tex}`);
    failed++;
  } else {
    console.log(`[PASS] ${rc} => ${tex}`);
  }
}

if (failed === 0) {
  console.log('\nALL TESTS PASSED SUCCESSFULLY!');
} else {
  console.error(`\n${failed} TESTS FAILED!`);
  process.exit(1);
}
