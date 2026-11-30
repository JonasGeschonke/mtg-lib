import { buildLocationLabel, labelSize } from './label';
import { buildLabelPdf, buildLabelSvg } from './label-export';

const LOCATION_ID = '123e4567-e89b-12d3-a456-426614174000';

function label(name = 'Binder A', id = LOCATION_ID) {
  return buildLocationLabel({ id, name }, 'https://mtg.example.com');
}

function pdfText(bytes: Uint8Array): string {
  let text = '';
  for (const byte of bytes) {
    text += String.fromCharCode(byte);
  }
  return text;
}

describe('SVG Label export', () => {
  it('renders one label at its exact physical size with the name and short id', () => {
    const svg = buildLabelSvg([label()], labelSize('standard'));

    expect(svg).toContain('width="70mm"');
    expect(svg).toContain('height="40mm"');
    expect(svg).toContain('Binder A');
    expect(svg).toContain('ID 123E4567');
    expect(svg).toContain('<rect');
  });

  it('escapes names and keeps the QR payload off the printed text', () => {
    const svg = buildLabelSvg([label('A & B (Deck)')], labelSize('compact'));

    expect(svg).toContain('A &amp;');
    expect(svg).toContain('(Deck)');
    expect(svg).not.toContain('https://mtg.example.com/l/');
  });

  it('lays a batch out on an A4-wide sheet', () => {
    const labels = Array.from({ length: 3 }, (_value, index) =>
      label(`Box ${index + 1}`, `0000000${index}-e89b-12d3-a456-426614174000`),
    );
    const svg = buildLabelSvg(labels, labelSize('standard'));

    expect(svg).toContain('width="210mm"');
    expect(svg).toContain('Box 1');
    expect(svg).toContain('Box 3');
  });
});

describe('PDF Label export', () => {
  it('prints one label on a page the size of the chosen label', () => {
    const pdf = pdfText(buildLabelPdf([label()], labelSize('standard')));

    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf).toContain('/Count 1');
    expect(pdf).toContain('(Binder A)');
    expect(pdf).toContain('(ID 123E4567)');
    // 70 mm × 40 mm in PDF points.
    expect(pdf).toContain('/MediaBox [0 0 198.425 113.386]');
  });

  it('paginates a batch onto A4 pages', () => {
    const labels = Array.from({ length: 20 }, (_value, index) =>
      label(`Box ${index + 1}`, `${String(index).padStart(8, '0')}-e89b-12d3-a456-426614174000`),
    );
    const pdf = pdfText(buildLabelPdf(labels, labelSize('standard')));

    expect(pdf).toContain('/Count 2');
    expect(pdf).toContain('(Box 20)');
  });

  it('supports a US Letter batch sheet', () => {
    const labels = Array.from({ length: 20 }, (_value, index) =>
      label(`Box ${index + 1}`, `${String(index).padStart(8, '0')}-e89b-12d3-a456-426614174000`),
    );
    const pdf = pdfText(buildLabelPdf(labels, labelSize('standard'), 'letter'));

    expect(pdf).toContain('/MediaBox [0 0 612 792]');
    expect(pdf).toContain('/Count 2');
  });

  it('escapes Parentheses in printed names', () => {
    const pdf = pdfText(buildLabelPdf([label('A & B (Deck)')], labelSize('compact')));

    expect(pdf).toContain('(A & B)');
    expect(pdf).toContain('\\(Deck\\))');
  });
});
