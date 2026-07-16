import { qrGenerate } from './generated/qrcode.ts';

const textInput = document.querySelector<HTMLInputElement>('#text')!;
const eclSelect = document.querySelector<HTMLSelectElement>('#ecl')!;
const errorDiv = document.querySelector<HTMLDivElement>('#error')!;
const canvas = document.querySelector<HTMLCanvasElement>('#qr')!;

const QUIET = 4;
const SCALE = 8;

function render() {
  const data = Array.from(new TextEncoder().encode(textInput.value));
  const matrix = qrGenerate(data, Number(eclSelect.value));
  if (matrix.length === 0) {
    errorDiv.textContent = 'Payload does not fit in a QR code at this error correction level.';
    canvas.width = canvas.height = 0;
    return;
  }
  errorDiv.textContent = '';
  const size = matrix.length;
  const px = (size + 2 * QUIET) * SCALE;
  canvas.width = canvas.height = px;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, px, px);
  ctx.fillStyle = '#000';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (matrix[r][c] === 1) {
        ctx.fillRect((c + QUIET) * SCALE, (r + QUIET) * SCALE, SCALE, SCALE);
      }
    }
  }
}

textInput.addEventListener('input', render);
eclSelect.addEventListener('change', render);
render();
