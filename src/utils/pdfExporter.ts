import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

export interface PdfExportOptions {
  fileName: string;
  pageElements: HTMLElement[];
  onProgress?: (current: number, total: number) => void;
}

/**
 * Replaces Tailwind v4 oklch()/oklab() color functions inside cloned stylesheets
 * so html2canvas can rasterize pages cleanly without crashing on unsupported color syntax.
 */
function sanitizeClonedStylesForHtml2Canvas(clonedDoc: Document): void {
  const styles = clonedDoc.querySelectorAll('style');
  styles.forEach((styleTag) => {
    if (styleTag.textContent && /okl(ch|ab)\(/i.test(styleTag.textContent)) {
      styleTag.textContent = styleTag.textContent
        .replace(/oklch\([^)]*\)/gi, '#0f172a')
        .replace(/oklab\([^)]*\)/gi, '#0f172a');
    }
  });
}

/**
 * Renders each styled report page element via html2canvas and assembles
 * them into a crisp, multi-page A4 executive PDF via jsPDF.
 */
export async function exportMultiPagePdf({
  fileName,
  pageElements,
  onProgress,
}: PdfExportOptions): Promise<void> {
  if (pageElements.length === 0) {
    throw new Error('No report pages available to export.');
  }

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidthMm = pdf.internal.pageSize.getWidth();
  const pageHeightMm = pdf.internal.pageSize.getHeight();
  const marginMm = 10;
  const usableWidthMm = pageWidthMm - marginMm * 2;
  const usableHeightMm = pageHeightMm - marginMm * 2;

  for (let i = 0; i < pageElements.length; i++) {
    onProgress?.(i + 1, pageElements.length);
    const el = pageElements[i];

    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    const canvas = await html2canvas(el, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#FFFFFF',
      logging: false,
      windowWidth: 900,
      onclone: (clonedDoc) => {
        sanitizeClonedStylesForHtml2Canvas(clonedDoc);
      },
    });

    const imgData = canvas.toDataURL('image/png');
    const ratio = Math.min(usableWidthMm / canvas.width, usableHeightMm / canvas.height);
    const drawW = canvas.width * ratio;
    const drawH = canvas.height * ratio;
    const offsetX = marginMm + (usableWidthMm - drawW) / 2;

    if (i > 0) {
      pdf.addPage();
    }

    pdf.addImage(imgData, 'PNG', offsetX, marginMm, drawW, drawH, undefined, 'FAST');

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(100, 116, 139);
    pdf.text('SheetLens AI — Financial Intelligence Report', marginMm, pageHeightMm - 4);
    pdf.text(
      `Page ${i + 1} of ${pageElements.length}`,
      pageWidthMm - marginMm,
      pageHeightMm - 4,
      { align: 'right' }
    );
  }

  const safeBase = fileName.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '_');
  pdf.save(`${safeBase}_Executive_Report.pdf`);
}
