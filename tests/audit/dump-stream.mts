/**
 * Prints a PDF's text in content-stream order (lines end at pdf.js `hasEOL`), keeping superscripts and
 * subscripts next to the word they belong to — unlike dump-text.mts, which regroups items by height.
 *
 *   npx tsx tests/audit/dump-stream.mts file.pdf > out.txt
 */
import fs from "node:fs";

const [file] = process.argv.slice(2);
const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), useSystemFonts: true, verbosity: 0 }).promise;
const out: string[] = [];
for (let n = 1; n <= doc.numPages; n++) {
  const page = await doc.getPage(n);
  const content = await page.getTextContent();
  let line = "";
  let lastY: number | null = null;
  let lastH = 0;
  for (const it of content.items as { str: string; transform: number[]; hasEOL: boolean; height: number }[]) {
    const y = it.transform[5];
    const small = it.height > 0 && lastH > 0 && it.height < lastH * 0.8;
    if (lastY !== null && Math.abs(y - lastY) > Math.max(lastH, it.height) * 0.9 && !small && line.trim()) {
      out.push(line);
      line = "";
    }
    line += it.str;
    if (!small) {
      lastY = y;
      lastH = it.height || lastH;
    }
    if (it.hasEOL && !small) {
      out.push(line);
      line = "";
    }
  }
  if (line.trim()) out.push(line);
  out.push(`@@PAGE ${n}`);
  page.cleanup();
}
console.log(out.filter((l) => l.trim()).join("\n"));
