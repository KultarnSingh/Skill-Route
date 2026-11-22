// Minimal Markdown -> DOCX converter with real Word tables.
// Usage: node md2docx.js <input.md> <output.docx> "<Document title>"
const fs = require("fs");
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell,
  WidthType, ShadingType, BorderStyle, AlignmentType, LevelFormat, ExternalHyperlink,
  Footer, Header, PageNumber, ImageRun,
} = require("docx");
const path = require("path");

const [, , inPath, outPath, title] = process.argv;
const md = fs.readFileSync(inPath, "utf8").replace(/\r\n/g, "\n");
// HTML logo blocks (<p>, <picture>, <source>, <img>) are for GitHub; Word gets the logo in its page header instead
const lines = md.split("\n").filter((l) => !/^\s*<\/?(p|picture|source|img)\b/i.test(l));
const LOGO = path.join(__dirname, "..", "static", "brand", "skillroute-lockup.png");   // 1360 x 320 px
const NAVY = "24443A", NAVY_2 = "34503F", BRAND_FONT = "Georgia";

const CONTENT_W = 9026; // A4 width 11906 - 2 x 1440 margins
const FONT = "Arial";
const MONO = "Consolas";
const border = { style: BorderStyle.SINGLE, size: 4, color: "C9D6CF" };
const cellBorders = { top: border, bottom: border, left: border, right: border };

// ---------- inline formatting: **bold**, `code`, [text](url) ----------
function inline(text, base = {}) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let last = 0, m;
  const push = (t, extra = {}) => { if (t) out.push(new TextRun({ text: t, font: FONT, ...base, ...extra })); };
  while ((m = re.exec(text))) {
    push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith("**")) push(tok.slice(2, -2), { bold: true });
    else if (tok.startsWith("`")) out.push(new TextRun({ text: tok.slice(1, -1), font: MONO, ...base, shading: { type: ShadingType.CLEAR, fill: "EEF0F4", color: "auto" } }));
    else {
      const lm = tok.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (/^https?:/.test(lm[2])) {
        out.push(new ExternalHyperlink({ link: lm[2], children: [new TextRun({ text: lm[1], font: FONT, ...base, style: "Hyperlink", color: "24443A", underline: {} })] }));
      } else push(lm[1], { bold: base.bold });
    }
    last = m.index + tok.length;
  }
  push(text.slice(last));
  return out.length ? out : [new TextRun({ text: "", font: FONT })];
}

// ---------- tables ----------
function splitRow(line) {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split("|").map((c) => c.trim());
}
function makeTable(rows) {
  const header = rows[0];
  const body = rows.slice(2); // skip separator
  const n = header.length;
  const all = [header, ...body];
  // width proportional to content length, clamped
  const lens = Array.from({ length: n }, (_, i) =>
    Math.min(60, Math.max(4, ...all.map((r) => (r[i] || "").replace(/[`*]/g, "").length))));
  const total = lens.reduce((a, b) => a + b, 0);
  let widths = lens.map((l) => Math.max(700, Math.round((l / total) * CONTENT_W)));
  const diff = CONTENT_W - widths.reduce((a, b) => a + b, 0);
  widths[widths.indexOf(Math.max(...widths))] += diff;

  const mkCell = (txt, i, isHead) => new TableCell({
    borders: cellBorders,
    width: { size: widths[i], type: WidthType.DXA },
    shading: isHead ? { fill: "24443A", type: ShadingType.CLEAR, color: "auto" } : undefined,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    children: [new Paragraph({ children: inline(txt || "", { size: 18, bold: isHead, color: isHead ? "FFFFFF" : undefined }) })],
  });
  const trs = [new TableRow({ tableHeader: true, children: header.map((c, i) => mkCell(c, i, true)) })];
  body.forEach((r) => trs.push(new TableRow({
    children: Array.from({ length: n }, (_, i) => mkCell(r[i], i, false)),
  })));
  return new Table({ width: { size: CONTENT_W, type: WidthType.DXA }, columnWidths: widths, rows: trs });
}

// ---------- block parsing ----------
const children = [];
let listInstance = 0;
let i = 0;
while (i < lines.length) {
  const line = lines[i];
  const t = line.trim();

  if (!t) { i++; continue; }

  // code block
  if (t.startsWith("```")) {
    i++;
    const code = [];
    while (i < lines.length && !lines[i].trim().startsWith("```")) code.push(lines[i++]);
    i++;
    code.forEach((c, k) => children.push(new Paragraph({
      shading: { type: ShadingType.CLEAR, fill: "F3F4F7", color: "auto" },
      spacing: { before: k === 0 ? 120 : 0, after: k === code.length - 1 ? 160 : 0 },
      indent: { left: 200, right: 200 },
      children: [new TextRun({ text: c.length ? c : " ", font: MONO, size: 17 })],
    })));
    continue;
  }

  // table
  if (t.startsWith("|") && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
    const rows = [];
    while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(splitRow(lines[i++]));
    children.push(makeTable(rows));
    children.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
    continue;
  }

  // headings
  const h = t.match(/^(#{1,4})\s+(.*)$/);
  if (h) {
    const lvl = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3][h[1].length - 1];
    if (h[1].length === 1) {
      children.push(new Paragraph({ heading: HeadingLevel.TITLE, children: inline(h[2].replace(/\.md\b/g, ""), { font: BRAND_FONT }) }));
    } else {
      children.push(new Paragraph({ heading: lvl, children: inline(h[2], { font: BRAND_FONT }) }));
    }
    i++;
    continue;
  }

  // block quote
  if (t.startsWith(">")) {
    const q = [];
    while (i < lines.length && lines[i].trim().startsWith(">")) q.push(lines[i++].trim().replace(/^>\s?/, ""));
    children.push(new Paragraph({
      indent: { left: 400 }, spacing: { after: 160 },
      border: { left: { style: BorderStyle.SINGLE, size: 18, color: "24443A", space: 8 } },
      children: inline(q.join(" "), { italics: true }),
    }));
    continue;
  }

  // bullet / numbered lists
  if (/^(-|\*)\s+/.test(t) || /^\d+\.\s+/.test(t)) {
    const numbered = /^\d+\.\s+/.test(t);
    listInstance++;
    while (i < lines.length) {
      const raw = lines[i];
      const rt = raw.trim();
      const isItem = numbered ? /^\d+\.\s+/.test(rt) : /^(-|\*)\s+/.test(rt);
      if (!isItem) {
        // continuation line of previous item
        if (rt && !/^(#|\||```|>)/.test(rt) && /^\s{2,}/.test(raw)) { i++; continue; }
        break;
      }
      const level = Math.min(2, Math.floor((raw.match(/^\s*/)[0].length) / 2));
      const text = rt.replace(/^(-|\*|\d+\.)\s+/, "");
      children.push(new Paragraph({
        numbering: { reference: numbered ? "nums" : "bullets", level, instance: numbered ? listInstance : undefined },
        spacing: { after: 60 },
        children: inline(text),
      }));
      i++;
    }
    children.push(new Paragraph({ spacing: { after: 60 }, children: [] }));
    continue;
  }

  // paragraph (merge consecutive plain lines)
  const para = [t];
  i++;
  while (i < lines.length) {
    const nt = lines[i].trim();
    if (!nt || /^(#|\||```|>|-\s|\*\s|\d+\.\s)/.test(nt)) break;
    para.push(nt);
    i++;
  }
  children.push(new Paragraph({ spacing: { after: 140 }, children: inline(para.join(" ")) }));
}

const doc = new Document({
  creator: "SkillRoute team",
  title: title || "SkillRoute",
  styles: {
    default: { document: { run: { font: FONT, size: 21 } } },
    paragraphStyles: [
      { id: "Title", name: "Title", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: BRAND_FONT, size: 40, bold: true, color: NAVY },
        paragraph: { spacing: { before: 0, after: 240 }, keepNext: true } },
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: BRAND_FONT, size: 30, bold: true, color: NAVY },
        paragraph: { spacing: { before: 320, after: 140 }, keepNext: true, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: BRAND_FONT, size: 25, bold: true, color: NAVY_2 },
        paragraph: { spacing: { before: 240, after: 100 }, keepNext: true, outlineLevel: 1 } },
      { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: BRAND_FONT, size: 22, bold: true, color: NAVY_2 },
        paragraph: { spacing: { before: 200, after: 80 }, keepNext: true, outlineLevel: 2 } },
    ],
  },
  numbering: {
    config: [
      { reference: "bullets", levels: [0, 1, 2].map((l) => ({ level: l, format: LevelFormat.BULLET, text: ["•", "◦", "▪"][l], alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720 + l * 360, hanging: 300 } } } })) },
      { reference: "nums", levels: [0, 1, 2].map((l) => ({ level: l, format: LevelFormat.DECIMAL, text: `%${l + 1}.`, alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720 + l * 360, hanging: 360 } } } })) },
    ],
  },
  sections: [{
    properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } },
    headers: { default: new Header({ children: [new Paragraph({ spacing: { after: 120 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "B7791F", space: 4 } },
      children: [new ImageRun({ type: "png", data: fs.readFileSync(LOGO), transformation: { width: 170, height: 40 },
        altText: { title: "SkillRoute", description: "SkillRoute crest and name", name: "SkillRoute logo" } })] })] }) },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [
      new TextRun({ text: `${title || "SkillRoute"} — page `, font: FONT, size: 16, color: "4A5F57" }),
      new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 16, color: "4A5F57" }),
    ] })] }) },
    children,
  }],
});

Packer.toBuffer(doc).then((buf) => { fs.writeFileSync(outPath, buf); console.log("wrote", outPath); });
