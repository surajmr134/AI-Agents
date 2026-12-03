import { marked, type Token, type Tokens } from "marked";
import {
  Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell,
  WidthType, ExternalHyperlink, PageBreak, BorderStyle, ShadingType,
} from "docx";
import { STEPS } from "./pipeline.js";
import type { Project } from "./store.js";

/** The whole foundation (or selected steps) as one Markdown document. */
export function projectToMarkdown(p: Project, only?: string[]): string {
  const parts = STEPS
    .filter((s) => (!only || only.includes(s.id)) && p.steps[s.id]?.output?.trim())
    .map((s) => {
      const st = p.steps[s.id]!;
      // Demote headings one level so each step sits under the document title.
      const body = st.output.trim().replace(/^(#{1,5}) /gm, "#$1 ");
      return body;
    });
  return `# Foundation: ${p.name}\n\n_Generated ${new Date().toISOString().slice(0, 10)}_\n\n${parts.join("\n\n---\n\n")}\n`;
}

type Inline = TextRun | ExternalHyperlink;

function inlineRuns(tokens: Token[] | undefined, style: { bold?: boolean; italics?: boolean } = {}): Inline[] {
  const out: Inline[] = [];
  for (const t of tokens ?? []) {
    switch (t.type) {
      case "strong": out.push(...inlineRuns((t as Tokens.Strong).tokens, { ...style, bold: true })); break;
      case "em": out.push(...inlineRuns((t as Tokens.Em).tokens, { ...style, italics: true })); break;
      case "codespan": out.push(new TextRun({ text: decode((t as Tokens.Codespan).text), font: "Consolas", ...style })); break;
      case "br": out.push(new TextRun({ text: "", break: 1 })); break;
      case "link": {
        const l = t as Tokens.Link;
        out.push(new ExternalHyperlink({ link: l.href, children: [new TextRun({ text: decode(l.text), style: "Hyperlink", ...style })] }));
        break;
      }
      case "text": {
        const tt = t as Tokens.Text;
        if (tt.tokens?.length) out.push(...inlineRuns(tt.tokens, style));
        else out.push(new TextRun({ text: decode(tt.text), ...style }));
        break;
      }
      default:
        if ("text" in t && typeof t.text === "string") out.push(new TextRun({ text: decode(t.text), ...style }));
    }
  }
  return out;
}

const decode = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

const HEADINGS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6];
const border = { style: BorderStyle.SINGLE, size: 4, color: "BBBBBB" };

function blocks(tokens: Token[], listLevel = 0): (Paragraph | Table)[] {
  const out: (Paragraph | Table)[] = [];
  for (const t of tokens) {
    switch (t.type) {
      case "heading": {
        const h = t as Tokens.Heading;
        out.push(new Paragraph({ heading: HEADINGS[Math.min(h.depth, 6) - 1], children: inlineRuns(h.tokens) }));
        break;
      }
      case "paragraph":
        out.push(new Paragraph({ children: inlineRuns((t as Tokens.Paragraph).tokens), spacing: { after: 120 } }));
        break;
      case "list": {
        const l = t as Tokens.List;
        l.items.forEach((item, i) => {
          const [firstTok, ...rest] = item.tokens;
          const firstInline = firstTok && (firstTok.type === "text" || firstTok.type === "paragraph")
            ? inlineRuns((firstTok as Tokens.Text).tokens ?? [firstTok]) : [];
          const prefix = l.ordered ? `${(Number(l.start) || 1) + i}. ` : "";
          out.push(new Paragraph({
            children: [new TextRun(prefix), ...firstInline],
            ...(l.ordered ? { indent: { left: 360 * (listLevel + 1) } } : { bullet: { level: Math.min(listLevel, 8) } }),
          }));
          const others = firstInline.length ? rest : item.tokens;
          out.push(...blocks(others, listLevel + 1));
        });
        break;
      }
      case "table": {
        const tb = t as Tokens.Table;
        const cell = (c: Tokens.TableCell, head: boolean) => new TableCell({
          children: [new Paragraph({ children: inlineRuns(c.tokens, head ? { bold: true } : {}) })],
          borders: { top: border, bottom: border, left: border, right: border },
          ...(head ? { shading: { type: ShadingType.CLEAR, color: "auto", fill: "EEF1F6" } } : {}),
        });
        out.push(new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({ tableHeader: true, children: tb.header.map((c) => cell(c, true)) }),
            ...tb.rows.map((r) => new TableRow({ children: r.map((c) => cell(c, false)) })),
          ],
        }));
        out.push(new Paragraph(""));
        break;
      }
      case "blockquote":
        for (const b of blocks((t as Tokens.Blockquote).tokens, listLevel)) {
          if (b instanceof Paragraph) out.push(b); else out.push(b);
        }
        break;
      case "code":
        for (const line of (t as Tokens.Code).text.split("\n")) {
          out.push(new Paragraph({ children: [new TextRun({ text: line, font: "Consolas", size: 20 })] }));
        }
        break;
      case "hr":
        out.push(new Paragraph({ children: [new PageBreak()] }));
        break;
      case "space":
        break;
      default:
        if ("text" in t && typeof t.text === "string" && t.text.trim()) out.push(new Paragraph(decode(t.text)));
    }
  }
  return out;
}

export async function markdownToDocx(md: string): Promise<Buffer> {
  const doc = new Document({
    styles: { default: { document: { run: { font: "Calibri", size: 22 } } } },
    sections: [{ children: blocks(marked.lexer(md)) }],
  });
  return Packer.toBuffer(doc);
}
