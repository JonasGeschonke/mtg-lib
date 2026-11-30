import { encode } from 'uqr';
import { LabelSize, LocationLabel } from './label';

const A4 = { widthMm: 210, heightMm: 297 } as const;
const LETTER = { widthMm: 215.9, heightMm: 279.4 } as const;
const MM_TO_PT = 72 / 25.4;

export type LabelPageSizeId = 'a4' | 'letter';

export const LABEL_PAGE_SIZES = [
  { id: 'a4', label: 'A4', ...A4 },
  { id: 'letter', label: 'US Letter', ...LETTER },
] as const;

export function labelPageSize(pageSizeId: LabelPageSizeId): { widthMm: number; heightMm: number } {
  return pageSizeId === 'letter' ? LETTER : A4;
}

interface LabelLayout {
  readonly qr: { readonly xMm: number; readonly yMm: number; readonly sizeMm: number };
  readonly name: readonly string[];
  readonly nameFontMm: number;
  readonly nameLineHeightMm: number;
  readonly nameBaselinesMm: readonly number[];
  readonly shortIdBaselineMm: number;
  readonly shortIdFontMm: number;
  readonly textXmm: number;
}

interface PositionedLabel {
  readonly label: LocationLabel;
  readonly xMm: number;
  readonly yMm: number;
}

interface SheetLayout {
  readonly widthMm: number;
  readonly heightMm: number;
  readonly labels: readonly PositionedLabel[];
}

/** Computes the label's internal geometry once so SVG and PDF print the same layout. */
function layoutLabel(label: LocationLabel, size: LabelSize): LabelLayout {
  const inset = clamp(size.heightMm * 0.09, 2, 4);
  const qrSize = Math.min(size.heightMm - inset * 2, size.widthMm * 0.46);
  const gap = clamp(size.widthMm * 0.04, 2, 4);
  const textXmm = inset + qrSize + gap;
  const textWidth = size.widthMm - textXmm - inset;
  const nameFontMm = clamp(size.heightMm * 0.12, 2.8, 5.4);
  const nameLineHeightMm = nameFontMm * 1.16;
  const shortIdFontMm = clamp(size.heightMm * 0.075, 2.1, 3.6);
  const maxChars = Math.max(4, Math.floor(textWidth / (nameFontMm * 0.58)));
  const name = wrapText(label.name, maxChars, 3);
  const nameBlock = name.length * nameLineHeightMm;
  const idGap = shortIdFontMm * 0.7;
  const textHeight = nameBlock + idGap + shortIdFontMm;
  const textTop = Math.max(inset, (size.heightMm - textHeight) / 2);

  return {
    qr: {
      xMm: inset,
      yMm: (size.heightMm - qrSize) / 2,
      sizeMm: qrSize,
    },
    name,
    nameFontMm,
    nameLineHeightMm,
    nameBaselinesMm: name.map((_line, index) => textTop + nameFontMm + index * nameLineHeightMm),
    shortIdBaselineMm: textTop + nameBlock + idGap + shortIdFontMm,
    shortIdFontMm,
    textXmm,
  };
}

function wrapText(value: string, maxChars: number, maxLines: number): string[] {
  const words = value
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (word.length > maxChars) {
      if (current.length > 0) {
        lines.push(current);
      }

      let remaining = word;
      while (remaining.length > maxChars) {
        lines.push(`${remaining.slice(0, maxChars - 1)}…`);
        if (lines.length >= maxLines) return finishLines(lines, maxLines);
        remaining = remaining.slice(maxChars - 1);
      }
      current = remaining;
      continue;
    }

    const candidate = current.length === 0 ? word : `${current} ${word}`;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      lines.push(current);
      if (lines.length >= maxLines) return finishLines(lines, maxLines);
      current = word;
    }
  }

  if (current.length > 0) {
    lines.push(current);
  }

  return finishLines(lines, maxLines);
}

function finishLines(lines: string[], maxLines: number): string[] {
  if (lines.length <= maxLines) return lines;

  const clipped = lines.slice(0, maxLines);
  const last = clipped[maxLines - 1];
  clipped[maxLines - 1] = last.length > 1 ? `${last.slice(0, -1)}…` : '…';
  return clipped;
}

function singleLabelSheet(label: LocationLabel, size: LabelSize): SheetLayout {
  return {
    widthMm: size.widthMm,
    heightMm: size.heightMm,
    labels: [{ label, xMm: 0, yMm: 0 }],
  };
}

function sheetGrid(
  labels: readonly LocationLabel[],
  size: LabelSize,
  widthMm: number,
  heightMm: number,
): SheetLayout {
  const margin = 10;
  const gap = 4;
  const columns = Math.max(1, Math.floor((widthMm - margin * 2 + gap) / (size.widthMm + gap)));
  const rows = Math.max(1, Math.floor((heightMm - margin * 2 + gap) / (size.heightMm + gap)));
  const perPage = Math.max(1, columns * rows);
  const rowCount = Math.ceil(labels.length / columns);
  const pageCount = Math.max(1, Math.ceil(labels.length / perPage));

  return {
    widthMm,
    heightMm:
      pageCount === 1
        ? heightMm
        : margin * 2 + rowCount * size.heightMm + Math.max(0, rowCount - 1) * gap,
    labels: labels.map((label, index) => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      const gridWidth = columns * size.widthMm + (columns - 1) * gap;
      return {
        label,
        xMm: (widthMm - gridWidth) / 2 + column * (size.widthMm + gap),
        yMm: margin + row * (size.heightMm + gap),
      };
    }),
  };
}

function layoutSheet(
  labels: readonly LocationLabel[],
  size: LabelSize,
  pageSizeId: LabelPageSizeId,
): SheetLayout {
  if (labels.length === 1) {
    return singleLabelSheet(labels[0], size);
  }

  const page = labelPageSize(pageSizeId);
  return sheetGrid(labels, size, page.widthMm, page.heightMm);
}

export function buildLabelSvg(
  labels: readonly LocationLabel[],
  size: LabelSize,
  pageSizeId: LabelPageSizeId = 'a4',
): string {
  if (labels.length === 0) {
    return emptyLabelSvg(size);
  }

  const sheet = layoutSheet(labels, size, pageSizeId);
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${mm(sheet.widthMm)}mm" height="${mm(
      sheet.heightMm,
    )}mm" viewBox="0 0 ${mm(sheet.widthMm)} ${mm(sheet.heightMm)}">`,
    `<rect width="${mm(sheet.widthMm)}" height="${mm(sheet.heightMm)}" fill="#ffffff"/>`,
  ];

  for (const positioned of sheet.labels) {
    parts.push(svgLabel(positioned, size));
  }

  parts.push('</svg>');
  return parts.join('');
}

function emptyLabelSvg(size: LabelSize): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${mm(size.widthMm)}mm" height="${mm(
    size.heightMm,
  )}mm" viewBox="0 0 ${mm(size.widthMm)} ${mm(size.heightMm)}"><rect width="${mm(
    size.widthMm,
  )}" height="${mm(size.heightMm)}" fill="#ffffff"/></svg>`;
}

function svgLabel(positioned: PositionedLabel, size: LabelSize): string {
  const { label } = positioned;
  const layout = layoutLabel(label, size);
  const qr = encode(label.url, { ecc: 'M', border: 4 });
  const moduleMm = layout.qr.sizeMm / qr.size;
  const modules: string[] = [];

  for (let row = 0; row < qr.size; row += 1) {
    for (let column = 0; column < qr.size; column += 1) {
      if (!qr.data[row][column]) continue;
      modules.push(
        `<rect x="${mm(positioned.xMm + layout.qr.xMm + column * moduleMm)}" y="${mm(
          positioned.yMm + layout.qr.yMm + row * moduleMm,
        )}" width="${mm(moduleMm)}" height="${mm(moduleMm)}"/>`,
      );
    }
  }

  const nameLines = layout.name
    .map(
      (line, index) =>
        `<tspan x="${mm(positioned.xMm + layout.textXmm)}" y="${mm(
          positioned.yMm + layout.nameBaselinesMm[index],
        )}">${xmlText(line)}</tspan>`,
    )
    .join('');

  return [
    `<g transform="translate(0 0)">`,
    `<rect x="${mm(positioned.xMm + 0.3)}" y="${mm(positioned.yMm + 0.3)}" width="${mm(
      size.widthMm - 0.6,
    )}" height="${mm(size.heightMm - 0.6)}" fill="none" stroke="#000000" stroke-width="0.3"/>`,
    `<g fill="#000000">${modules.join('')}</g>`,
    `<text font-family="Helvetica, Arial, sans-serif" font-weight="600" font-size="${mm(
      layout.nameFontMm,
    )}" fill="#000000">${nameLines}</text>`,
    `<text x="${mm(positioned.xMm + layout.textXmm)}" y="${mm(
      positioned.yMm + layout.shortIdBaselineMm,
    )}" font-family="Helvetica, Arial, sans-serif" font-size="${mm(
      layout.shortIdFontMm,
    )}" fill="#000000">ID ${xmlText(label.shortId)}</text>`,
    `</g>`,
  ].join('');
}

export function buildLabelPdf(
  labels: readonly LocationLabel[],
  size: LabelSize,
  pageSizeId: LabelPageSizeId = 'a4',
): Uint8Array {
  const pages = pdfPages(labels, size, pageSizeId);
  const objects: string[] = [];
  const pageObjectNumbers: number[] = [];

  // 1 = catalog, 2 = page tree, 3 = shared Helvetica font.
  const firstPageObject = 4;
  for (let index = 0; index < pages.length; index += 1) {
    pageObjectNumbers.push(firstPageObject + index * 2);
  }

  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageObjectNumbers
    .map((number) => `${number} 0 R`)
    .join(' ')}] /Count ${pages.length} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';

  pages.forEach((page, index) => {
    const pageObject = firstPageObject + index * 2;
    const contentObject = pageObject + 1;
    const content = page.content;
    objects[pageObject] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pt(
      page.widthMm,
    )} ${pt(page.heightMm)}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObject} 0 R >>`;
    objects[contentObject] =
      `<< /Length ${latin1Length(content)} >>\nstream\n${content}\nendstream`;
  });

  return writePdf(objects);
}

interface PdfPage {
  readonly widthMm: number;
  readonly heightMm: number;
  readonly content: string;
}

function pdfPages(
  labels: readonly LocationLabel[],
  size: LabelSize,
  pageSizeId: LabelPageSizeId,
): PdfPage[] {
  if (labels.length === 0) {
    return [{ widthMm: size.widthMm, heightMm: size.heightMm, content: '' }];
  }

  if (labels.length === 1) {
    const label = labels[0];
    return [
      {
        widthMm: size.widthMm,
        heightMm: size.heightMm,
        content: pdfLabels([{ label, xMm: 0, yMm: 0 }], size, size.heightMm),
      },
    ];
  }

  const page = labelPageSize(pageSizeId);
  const margin = 10;
  const gap = 4;
  const columns = Math.max(1, Math.floor((page.widthMm - margin * 2 + gap) / (size.widthMm + gap)));
  const rows = Math.max(1, Math.floor((page.heightMm - margin * 2 + gap) / (size.heightMm + gap)));
  const perPage = Math.max(1, columns * rows);
  const pages: PdfPage[] = [];

  for (let start = 0; start < labels.length; start += perPage) {
    const pageLabels = labels.slice(start, start + perPage);
    const positioned = pageLabels.map((label, index) => ({
      label,
      xMm:
        (page.widthMm - (columns * size.widthMm + (columns - 1) * gap)) / 2 +
        (index % columns) * (size.widthMm + gap),
      yMm: margin + Math.floor(index / columns) * (size.heightMm + gap),
    }));

    pages.push({
      widthMm: page.widthMm,
      heightMm: page.heightMm,
      content: pdfLabels(positioned, size, page.heightMm),
    });
  }

  return pages;
}

function pdfLabels(
  labels: readonly PositionedLabel[],
  size: LabelSize,
  pageHeightMm: number,
): string {
  const commands: string[] = [];

  for (const positioned of labels) {
    const layout = layoutLabel(positioned.label, size);
    const qr = encode(positioned.label.url, { ecc: 'M', border: 4 });
    const moduleMm = layout.qr.sizeMm / qr.size;
    const labelBottom = pageHeightMm - positioned.yMm - size.heightMm;

    commands.push('q');
    commands.push('1 1 1 rg');
    commands.push(
      `${pt(positioned.xMm)} ${pt(labelBottom)} ${pt(size.widthMm)} ${pt(size.heightMm)} re f`,
    );
    commands.push('0 0 0 RG 0.85 w');
    commands.push(
      `${pt(positioned.xMm + 0.3)} ${pt(labelBottom + 0.3)} ${pt(size.widthMm - 0.6)} ${pt(
        size.heightMm - 0.6,
      )} re S`,
    );
    commands.push('0 0 0 rg');

    for (let row = 0; row < qr.size; row += 1) {
      for (let column = 0; column < qr.size; column += 1) {
        if (!qr.data[row][column]) continue;
        const xMm = positioned.xMm + layout.qr.xMm + column * moduleMm;
        const yMm = labelBottom + size.heightMm - layout.qr.yMm - (row + 1) * moduleMm;
        commands.push(`${pt(xMm)} ${pt(yMm)} ${pt(moduleMm)} ${pt(moduleMm)} re f`);
      }
    }

    for (let index = 0; index < layout.name.length; index += 1) {
      const baselineFromTop = layout.nameBaselinesMm[index];
      commands.push(
        `BT /F1 ${pt(layout.nameFontMm)} Tf ${pt(positioned.xMm + layout.textXmm)} ${pt(
          labelBottom + size.heightMm - baselineFromTop,
        )} Td (${escapePdfText(layout.name[index])}) Tj ET`,
      );
    }

    commands.push(
      `BT /F1 ${pt(layout.shortIdFontMm)} Tf ${pt(positioned.xMm + layout.textXmm)} ${pt(
        labelBottom + size.heightMm - layout.shortIdBaselineMm,
      )} Td (ID ${escapePdfText(positioned.label.shortId)}) Tj ET`,
    );
    commands.push('Q');
  }

  return commands.join('\n');
}

function writePdf(objects: string[]): Uint8Array {
  let pdf = '%PDF-1.4\n%âãÏÓ\n';
  const offsets: number[] = [];

  for (let index = 1; index < objects.length; index += 1) {
    offsets[index] = latin1Length(pdf);
    pdf += `${index} 0 obj\n${objects[index]}\nendobj\n`;
  }

  const xrefOffset = latin1Length(pdf);
  pdf += `xref\n0 ${objects.length}\n`;
  pdf += '0000000000 65535 f \n';
  for (let index = 1; index < objects.length; index += 1) {
    pdf += `${String(offsets[index]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return latin1Bytes(pdf);
}

function latin1Bytes(value: string): Uint8Array {
  const bytes = new Uint8Array(value.length);
  for (let index = 0; index < value.length; index += 1) {
    bytes[index] = value.charCodeAt(index) & 0xff;
  }
  return bytes;
}

function latin1Length(value: string): number {
  return value.length;
}

function escapePdfText(value: string): string {
  return pdfText(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/** Keeps built-in Helvetica text inside WinAnsi while preserving common accented names. */
function pdfText(value: string): string {
  let output = '';

  for (const character of value) {
    const code = character.codePointAt(0) ?? 63;
    if ((code >= 32 && code <= 126) || (code >= 160 && code <= 255)) {
      output += character;
    } else if (code === 0x2013 || code === 0x2014) {
      output += '-';
    } else if (code === 0x2018 || code === 0x2019) {
      output += "'";
    } else if (code === 0x201c || code === 0x201d) {
      output += '"';
    } else if (code === 0x2026) {
      output += '...';
    } else {
      output += '?';
    }
  }

  return output;
}

function xmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function mm(value: number): string {
  return value.toFixed(3).replace(/\.?0+$/, '');
}

function pt(valueMm: number): string {
  return (valueMm * MM_TO_PT).toFixed(3).replace(/\.?0+$/, '');
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}
