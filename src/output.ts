import { PAGE, type PaperSize } from './template';

const POINTS_PER_UNIT = 0.72; // template units are 1/100 inch; PDF points are 1/72 inch

function pageStyle(): HTMLStyleElement {
  let style = document.getElementById('page-style') as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = 'page-style';
    document.head.append(style);
  }
  return style;
}

export function printTemplate(svg: string, paper: PaperSize): void {
  const sheet = document.getElementById('print-sheet')!;
  sheet.innerHTML = svg;
  // The template already includes its own margins, so print edge to edge (this also hides browser headers).
  pageStyle().textContent = `@page { size: ${paper === 'a4' ? 'A4' : 'letter'} portrait; margin: 0; }`;
  window.print();
}

export async function downloadPdf(svg: string, paper: PaperSize, fileName: string): Promise<void> {
  const [{ jsPDF }, { svg2pdf }] = await Promise.all([import('jspdf'), import('svg2pdf.js')]);
  const { width, height } = PAGE[paper];
  const doc = new jsPDF({ unit: 'pt', format: paper, orientation: 'portrait', compress: true });
  doc.setProperties({ title: 'Paper Snowflake Template', creator: 'Snowflake Maker' });

  // svg2pdf reads computed styles, so the SVG must be in the document while it converts.
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-10000px;top:0;width:0;height:0;overflow:hidden';
  host.innerHTML = svg;
  document.body.append(host);
  try {
    await svg2pdf(host.querySelector('svg')!, doc, {
      x: 0,
      y: 0,
      width: width * POINTS_PER_UNIT,
      height: height * POINTS_PER_UNIT,
    });
  } finally {
    host.remove();
  }
  doc.save(fileName);
}
