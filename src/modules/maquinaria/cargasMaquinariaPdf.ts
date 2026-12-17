/* ============================================================
   Golden Touch · Control de Maquinaria · PDF de Cargas y Archivos
   Permite imprimir en vista previa (`previewPdf`) los archivos y
   mantenimientos cargados por máquina (nombre + placa/serial) y
   por usuario para cotejar contra Google Drive.
   ============================================================ */

import type { jsPDF as JsPDF } from 'jspdf';
import { previewPdf } from '@/shared/lib/reportePreview';
import { pdfSafe } from '@/shared/lib/pdfSafe';
import { dibujarLogoPdf, loadLogoPdfDataUrl } from '@/shared/lib/pdfLogo';
import { identidadEmpresa } from '@/shared/lib/empresa';
import { agruparCargasPorMaquina, type CargaMaquinariaRow } from './cargasMaquinaria';

type AutoTable = (doc: JsPDF, opts: Record<string, unknown>) => void;

export interface CargasMaquinariaPdfInput {
  rows: CargaMaquinariaRow[];
  rangoLabel: string;
  filtrosResumen: string;
  formato: 'combinado' | 'tabla' | 'fichas';
}

export async function descargarCargasMaquinariaPdf(input: CargasMaquinariaPdfInput): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const logo = await loadLogoPdfDataUrl().catch(() => null);
  const emp = identidadEmpresa();
  const doc = new jsPDF({ unit: 'pt', format: 'letter', orientation: 'landscape' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 40;

  let y = 34;
  if (logo) dibujarLogoPdf(doc, logo, M, y - 4, 42);
  const xText = logo ? M + 52 : M;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(255, 138, 0);
  doc.text(pdfSafe('REPORTE DE ARCHIVOS Y CARGAS DE MAQUINARIA'), xText, y + 10);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    pdfSafe(`${emp.nombre} · RIF ${emp.rif} · Período: ${input.rangoLabel}`),
    xText,
    y + 24,
  );
  if (input.filtrosResumen) {
    doc.text(pdfSafe(`Filtros: ${input.filtrosResumen}`), xText, y + 36, { maxWidth: W - xText - M });
  }
  y += 52;

  const grupos = agruparCargasPorMaquina(input.rows);
  const totalArchivos = input.rows.filter((r) => r.tieneArchivo && r.origen !== 'mantenimiento').length;
  const totalUsuarios = new Set(input.rows.map((r) => r.usuarioId)).size;

  // Banda de resumen KPI
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(M, y, W - M * 2, 24, 4, 4, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text(
    pdfSafe(
      `Total cargas: ${input.rows.length}   ·   Archivos subidos: ${totalArchivos}   ·   Máquinas: ${grupos.length}   ·   Usuarios: ${totalUsuarios}`,
    ),
    M + 10,
    y + 15,
  );
  y += 34;

  const at = autoTable as unknown as AutoTable;

  // Modo fichas o combinado: bloque por máquina (ideal para cotejo por carpeta en Drive)
  if (input.formato === 'fichas' || input.formato === 'combinado') {
    for (const g of grupos) {
      if (y > H - 110) {
        doc.addPage();
        y = 36;
      }
      // Encabezado de tarjeta de máquina
      doc.setFillColor(255, 247, 237);
      doc.setDrawColor(251, 146, 60);
      doc.roundedRect(M, y, W - M * 2, 22, 3, 3, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(154, 52, 18);
      doc.text(pdfSafe(g.equipoEtiqueta), M + 8, y + 14, { maxWidth: W - M * 2 - 140 });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      doc.text(
        pdfSafe(`${g.conArchivo} archivo(s) · ${g.total} registro(s)`),
        W - M - 8,
        y + 14,
        { align: 'right' },
      );
      y += 24;

      at(doc, {
        startY: y,
        margin: { left: M, right: M },
        head: [['Fecha / Hora', 'Origen', 'Tipo / Documento', 'Nombre de Archivo', 'Cargado por', 'Detalle']],
        body: g.items.map((r) => [
          pdfSafe(`${r.fechaDisplay} ${r.horaDisplay !== '—' ? r.horaDisplay : ''}`.trim()),
          pdfSafe(r.origenLabel),
          pdfSafe(r.tipoRegistro),
          pdfSafe(r.archivoNombre),
          pdfSafe(r.usuarioNombre),
          pdfSafe(r.detalle),
        ]),
        styles: { fontSize: 7.5, cellPadding: 3.5, textColor: [30, 41, 59], overflow: 'linebreak' },
        headStyles: { fillColor: [241, 245, 249], textColor: [30, 41, 59], fontStyle: 'bold' },
        columnStyles: {
          0: { cellWidth: 74 },
          1: { cellWidth: 76 },
          2: { cellWidth: 115 },
          3: { cellWidth: 185, fontStyle: 'bold' },
          4: { cellWidth: 110 },
          5: { cellWidth: 'auto' },
        },
        theme: 'grid',
      });
      y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 12;
    }
  }

  // Modo tabla o combinado: tabla general consolidada
  if (input.formato === 'tabla' || input.formato === 'combinado') {
    if (input.formato === 'combinado') {
      if (y > H - 120) {
        doc.addPage();
        y = 36;
      } else {
        y += 4;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(30, 41, 59);
      doc.text(pdfSafe('Listado cronológico consolidado'), M, y);
      y += 10;
    }

    at(doc, {
      startY: y,
      margin: { left: M, right: M },
      head: [['Fecha / Hora', 'Máquina (Placa / Serial)', 'Origen', 'Tipo / Documento', 'Nombre de Archivo', 'Cargado por', 'Detalle']],
      body: input.rows.map((r) => [
        pdfSafe(`${r.fechaDisplay} ${r.horaDisplay !== '—' ? r.horaDisplay : ''}`.trim()),
        pdfSafe(r.equipoEtiqueta),
        pdfSafe(r.origenLabel),
        pdfSafe(r.tipoRegistro),
        pdfSafe(r.archivoNombre),
        pdfSafe(r.usuarioNombre),
        pdfSafe(r.detalle),
      ]),
      styles: { fontSize: 7.3, cellPadding: 3.5, textColor: [30, 41, 59], overflow: 'linebreak' },
      headStyles: { fillColor: [255, 138, 0], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 68 },
        1: { cellWidth: 145 },
        2: { cellWidth: 66 },
        3: { cellWidth: 96 },
        4: { cellWidth: 145, fontStyle: 'bold' },
        5: { cellWidth: 92 },
        6: { cellWidth: 'auto' },
      },
      theme: 'striped',
    });
  }

  // Numeración de páginas
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      pdfSafe(`Generado el ${new Date().toLocaleString('es-VE', { timeZone: 'America/Caracas' })} · Página ${p} de ${totalPages}`),
      W - M,
      H - 18,
      { align: 'right' },
    );
  }

  const fechaArchivo = new Date().toISOString().slice(0, 10);
  await previewPdf(doc, `maquinaria-cargas-drive-${fechaArchivo}.pdf`);
}
