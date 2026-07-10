/**
 * Dependency-free .docx reader: unzips word/document.xml and flattens it into
 * a stream of blocks — styled paragraphs and tables — which is all a document
 * parser needs from EMAPS-generated reports.
 *
 * This is not a general OOXML parser. It assumes Word's well-formed output and
 * documents without nested tables (true of EMAPS SPP/APR exports).
 */

import { readZipEntry } from "./zip.ts";

export type DocxBlock =
  | { type: "p"; style: string | null; text: string }
  | { type: "table"; rows: string[][] };

/** Decode the XML entities Word emits (named + numeric). */
function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/**
 * Text of one <w:p> element: concatenated <w:t> runs, with <w:br/> and
 * <w:tab/> rendered as newline/tab. Superscript/subscript runs are dropped —
 * in EMAPS reports they are footnote markers, which would otherwise glue onto
 * data values ("54.4%" + marker "2" → "54.4%2"). Tag-name boundaries matter —
 * `<w:t` must not match `<w:tbl`, `<w:tab`, or `<w:tcPr`.
 */
function paragraphText(p: string): string {
  let out = "";
  const runRe = /<w:r(?: [^>]*)?>([\s\S]*?)<\/w:r>/g;
  let r: RegExpExecArray | null;
  while ((r = runRe.exec(p))) {
    const run = r[1]!;
    if (/<w:vertAlign w:val="(superscript|subscript)"/.test(run)) continue;
    const re = /<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>|<w:br(?: [^>]*)?\/>|<w:tab(?: [^>]*)?\/>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(run))) {
      if (m[1] != null) out += decodeEntities(m[1]);
      else if (m[0].startsWith("<w:br")) out += "\n";
      else out += "\t";
    }
  }
  return out;
}

function paragraphStyle(p: string): string | null {
  const m = /<w:pStyle w:val="([^"]+)"/.exec(p);
  return m ? m[1]! : null;
}

/** Rows × cells of one <w:tbl>; cell paragraphs joined with newlines. */
function tableRows(tbl: string): string[][] {
  const rows: string[][] = [];
  const trRe = /<w:tr(?: [^>]*)?>([\s\S]*?)<\/w:tr>/g;
  let tr: RegExpExecArray | null;
  while ((tr = trRe.exec(tbl))) {
    const cells: string[] = [];
    const tcRe = /<w:tc(?: [^>]*)?>([\s\S]*?)<\/w:tc>/g;
    let tc: RegExpExecArray | null;
    while ((tc = tcRe.exec(tr[1]!))) {
      const paras: string[] = [];
      const pRe = /<w:p(?: [^>]*)?>[\s\S]*?<\/w:p>|<w:p(?: [^>]*)?\/>/g;
      let p: RegExpExecArray | null;
      while ((p = pRe.exec(tc[1]!))) paras.push(paragraphText(p[0]));
      cells.push(paras.join("\n").trim());
    }
    rows.push(cells);
  }
  return rows;
}

/** Flatten a .docx buffer into top-level paragraph and table blocks. */
export function docxBlocks(docx: Buffer): DocxBlock[] {
  const xml = readZipEntry(docx, "word/document.xml").toString("utf8");
  const body = xml.slice(xml.indexOf("<w:body>"));
  const blocks: DocxBlock[] = [];

  // Walk top-level <w:tbl> and <w:p> elements in document order. Paragraphs
  // inside tables are consumed by the table match, so they aren't re-emitted.
  const re = /<w:tbl(?: [^>]*)?>|<w:p(?: [^>]*)?\/?>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    if (m[0].startsWith("<w:tbl")) {
      const end = body.indexOf("</w:tbl>", m.index);
      if (end < 0) break;
      blocks.push({ type: "table", rows: tableRows(body.slice(m.index, end + 8)) });
      re.lastIndex = end + 8;
    } else if (m[0].endsWith("/>")) {
      blocks.push({ type: "p", style: null, text: "" });
    } else {
      const end = body.indexOf("</w:p>", m.index);
      if (end < 0) break;
      const p = body.slice(m.index, end + 6);
      blocks.push({ type: "p", style: paragraphStyle(p), text: paragraphText(p).trim() });
      re.lastIndex = end + 6;
    }
  }
  return blocks;
}
