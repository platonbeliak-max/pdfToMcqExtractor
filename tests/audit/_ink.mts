/**
 * npx tsx tests/audit/_ink.mts file.pdf out.json
 * Collects hand-drawn ink strokes (large stroked paths, any colour) per page and the
 * text line each one sits on, so drawn ticks can be matched to answer options.
 */
import fs from "node:fs";
const [file, out] = process.argv.slice(2);
const pdfjs: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
const { OPS } = pdfjs;
const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), useSystemFonts: true, verbosity: 0 }).promise;
type M = number[];
const mul = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const res: any[] = [];
for (let pn = 1; pn <= doc.numPages; pn++) {
  const page = await doc.getPage(pn);
  const H = page.view[3] - page.view[1];
  const ops = await page.getOperatorList();
  const stack: { ctm: M; col: string; lw: number }[] = [];
  let ctm: M = [1, 0, 0, 1, 0, 0], col = "#000000", lw = 1, fcol = "#000000";
  const inks: any[] = [];
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i], a = ops.argsArray[i];
    if (fn === OPS.save) stack.push({ ctm, col, lw });
    else if (fn === OPS.restore) ({ ctm, col, lw } = stack.pop() ?? { ctm: [1, 0, 0, 1, 0, 0], col: "#000000", lw: 1 });
    else if (fn === OPS.transform) ctm = mul(ctm, a);
    else if (fn === OPS.setLineWidth) lw = a[0];
    else if (fn === OPS.setFillRGBColor) fcol = typeof a[0] === "string" ? a[0] : "#" + [...a].map((v: number) => Math.round(v).toString(16).padStart(2, "0")).join("");
    else if (fn === OPS.setStrokeRGBColor) col = typeof a[0] === "string" ? a[0] : "#" + [...a].map((v: number) => Math.round(v).toString(16).padStart(2, "0")).join("");
    else if (fn === OPS.paintFormXObjectBegin) { stack.push({ ctm, col, lw }); const m = a?.[0]; if (m?.length === 6) ctm = mul(ctm, m); }
    else if (fn === OPS.paintFormXObjectEnd) ({ ctm, col, lw } = stack.pop() ?? { ctm: [1, 0, 0, 1, 0, 0], col: "#000000", lw: 1 });
    else if (fn === OPS.constructPath) {
      const nx = ops.fnArray[i + 1];
      const stroked = nx === OPS.stroke || nx === OPS.closeStroke;
      const filled = nx === OPS.fill || nx === OPS.eoFill;
      if (!stroked && !filled) continue;
      const coords: number[] = Array.from(a[1] ?? []);
      if (coords.length < 8) continue;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let k = 0; k + 1 < coords.length; k += 2) {
        const X = ctm[0] * coords[k] + ctm[2] * coords[k + 1] + ctm[4], Y = ctm[1] * coords[k] + ctm[3] * coords[k + 1] + ctm[5];
        if (!Number.isFinite(X) || !Number.isFinite(Y)) continue;
        x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y);
      }
      const w = x1 - x0, h = y1 - y0, scaleW = lw * Math.hypot(ctm[0], ctm[1]);
      if (Math.max(w, h) < 6 || Math.max(w, h) > 400) continue;
      if (filled && coords.length < 24) continue;
      inks.push({ x: +x0.toFixed(1), y: +(H - y1).toFixed(1), w: +w.toFixed(1), h: +h.toFixed(1), col: filled ? fcol : col, lw: filled ? 0 : +scaleW.toFixed(2), f: filled ? 1 : 0, pts: coords.length / 2 });
    }
  }
  if (inks.length) {
    const tc = await page.getTextContent();
    const text = tc.items.filter((t: any) => t.str?.trim()).map((t: any) => ({ s: t.str, x: t.transform[4], y: H - t.transform[5] - (t.height || 10), h: t.height || 10 }));
    for (const k of inks) {
      const cy = k.y + k.h * 0.6;
      const row = text.filter((t: any) => t.x > k.x - 2 && t.x - (k.x + k.w) < 60 && cy >= t.y - 4 && cy <= t.y + t.h + 6).sort((p: any, q: any) => p.x - q.x);
      k.text = row.map((t: any) => t.s).join(" ").slice(0, 90);
    }
    res.push({ page: pn, inks });
  }
  page.cleanup();
}
fs.writeFileSync(out, JSON.stringify(res));
const all = res.flatMap((p) => p.inks);
const byCol: Record<string, number> = {};
for (const k of all) { const key = `${k.f ? "fill" : "stroke"} ${k.col} lw${Math.round(k.lw)}`; byCol[key] = (byCol[key] || 0) + 1; }
console.log(file, "pages", res.length, "inks", all.length, byCol);
