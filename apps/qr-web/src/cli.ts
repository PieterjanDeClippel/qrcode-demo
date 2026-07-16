// Node CLI over the generated TypeScript output (runs via Node's built-in
// type stripping; no build step). Used by tools/consistency/compare.mjs.
import { qrGenerate } from './generated/qrcode.ts';

let text = 'Hello, Polyglot!';
let ecl = 1;
let matrixMode = false;
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--text' && i + 1 < args.length) text = args[++i];
  else if (args[i] === '--ecl' && i + 1 < args.length) {
    const idx = 'LMQH'.indexOf((args[++i] ?? 'M').charAt(0).toUpperCase());
    ecl = idx >= 0 ? idx : 1;
  } else if (args[i] === '--matrix') matrixMode = true;
}

const data = Array.from(new TextEncoder().encode(text));
const matrix = qrGenerate(data, ecl);
if (matrix.length === 0) {
  console.error(`error: payload does not fit in a QR code at error correction level ${'LMQH'[ecl]}`);
  process.exit(1);
}

let out = '';
if (matrixMode) {
  for (const row of matrix) out += row.join('') + '\n';
} else {
  const size = matrix.length;
  for (let r = -4; r < size + 4; r++) {
    for (let c = -4; c < size + 4; c++) {
      const dark = r >= 0 && r < size && c >= 0 && c < size && matrix[r][c] === 1;
      out += dark ? '██' : '  ';
    }
    out += '\n';
  }
}
process.stdout.write(out);
