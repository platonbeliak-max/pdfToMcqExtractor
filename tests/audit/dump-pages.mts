/** Dumps text lines, highlight annotations and page renders: npx tsx tests/audit/dump-pages.mts in.pdf outDir [scale] */
import fs from "node:fs";
import { createCanvas } from "@napi-rs/canvas";

const [file, outDir, scaleArg = "1.6"] = process.argv.slice(2);
const scale = Number(scaleArg);
fs.mkdirSync(outDir, { recursive: true });
const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), useSystemFonts: true, verbosity: 0 }).promise;
let txt = "";
const annots: unknown[] = [];
for (let p = 1; p <= doc.numPages; p++) {
  const page = await doc.getPage(p);
  const tc = await page.getTextContent();
  const rows = new Map<number, { x: number; s: string }[]>();
  for (const it of tc.items as { str: string; transform: number[] }[]) {
    if (!it.str.trim()) continue;
    const y = Math.round(it.transform[5] / 3) * 3;
    (rows.get(y) ?? rows.set(y, []).get(y)!).push({ x: it.transform[4], s: it.str });
  }
  txt += `\n===== PAGE ${p} =====\n`;
  for (const y of [...rows.keys()].sort((a, b) => b - a)) txt += rows.get(y)!.sort((a, b) => a.x - b.x).map((r) => r.s).join(" ") + "\n";
  for (const a of await page.getAnnotations()) annots.push({ p, sub: a.subtype, rect: a.rect, color: a.color, contents: a.contentsObj?.str });
  const vp = page.getViewport({ scale });
  const c = createCanvas(Math.ceil(vp.width), Math.ceil(vp.height));
  await page.render({ canvasContext: c.getContext("2d") as never, viewport: vp }).promise;
  fs.writeFileSync(`${outDir}/p${String(p).padStart(2, "0")}.png`, await c.encode("png"));
  page.cleanup();
}
fs.writeFileSync(`${outDir}/text.txt`, txt);
fs.writeFileSync(`${outDir}/annots.json`, JSON.stringify(annots, null, 1));
console.log("pages", doc.numPages, "chars", txt.length, "annots", annots.length);
