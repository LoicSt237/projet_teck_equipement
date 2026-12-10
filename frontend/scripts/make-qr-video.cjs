// Fabrique une courte vidéo Y4M (640x480) dont chaque image montre un QR code : Chrome la diffuse à la place de la caméra
// (--use-file-for-fake-video-capture). Sert aux tests de bout en bout du scanner, sans caméra ni téléphone.
// Usage : node scripts/make-qr-video.cjs "<texte du QR>" <fichier.y4m>
const fs = require("node:fs");
const path = require("node:path");
const QRCode = require("qrcode");

const [text, output] = process.argv.slice(2);
if (!text || !output) {
  console.error('Usage : node scripts/make-qr-video.cjs "<texte>" <fichier.y4m>');
  process.exit(1);
}

const WIDTH = 640;
const HEIGHT = 480;
const FRAMES = 10;
const QUIET = 4;

const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
const size = qr.modules.size;
const total = size + QUIET * 2;
const scale = Math.floor(Math.min(WIDTH, HEIGHT) / total);
const originX = Math.floor((WIDTH - total * scale) / 2);
const originY = Math.floor((HEIGHT - total * scale) / 2);

const luma = Buffer.alloc(WIDTH * HEIGHT, 255);
for (let row = 0; row < size; row++) {
  for (let col = 0; col < size; col++) {
    if (qr.modules.data[row * size + col] !== 1) continue;
    for (let dy = 0; dy < scale; dy++) {
      const y = originY + (row + QUIET) * scale + dy;
      luma.fill(0, y * WIDTH + originX + (col + QUIET) * scale, y * WIDTH + originX + (col + QUIET) * scale + scale);
    }
  }
}
const chroma = Buffer.alloc((WIDTH / 2) * (HEIGHT / 2), 128);

const chunks = [Buffer.from(`YUV4MPEG2 W${WIDTH} H${HEIGHT} F10:1 Ip A1:1 C420jpeg\n`)];
for (let i = 0; i < FRAMES; i++) chunks.push(Buffer.from("FRAME\n"), luma, chroma, chroma);
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, Buffer.concat(chunks));
console.log(`vidéo QR écrite : ${output} (${text})`);
