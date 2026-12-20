/** npx tsx tests/audit/_page.mts file.pdf outDir page [page…] — renders pages to PNG. CROP="y0,y1" (PDF units) + SCALE crop a band. */
import fs from "node:fs";
import { createCanvas } from "@napi-rs/canvas";
const [file, outDir, ...nums] = process.argv.slice(2);
const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), useSystemFonts: true, verbosity: 0 }).promise;
fs.mkdirSync(outDir, { recursive: true });
const scale = Number(process.env.SCALE || 1.4);
const crop = process.env.CROP?.split(",").map(Number);
for (const n of nums.map(Number)) {
  const page = await doc.getPage(n);
  const vp = page.getViewport({ scale });
  const [y0, y1] = crop ?? [0, vp.height / scale];
  const c = createCanvas(Math.ceil(vp.width), Math.ceil((y1 - y0) * scale));
  const ctx = c.getContext("2d") as any;
  ctx.translate(0, -y0 * scale);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  fs.writeFileSync(`${outDir}/p${n}${crop ? `_${y0}` : ""}.png`, await c.encode("png"));
  page.cleanup();
}
