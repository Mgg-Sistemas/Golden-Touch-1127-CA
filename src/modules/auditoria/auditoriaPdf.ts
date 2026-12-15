/* ============================================================
   Golden Touch · Auditoría · PDF (vista previa antes de descargar)
   Dos reportes:
    · Resumen general: tiempo conectado, sesiones y acciones por
      usuario, más las acciones por módulo.
    · Detalle de un usuario: tiempo conectado por día y la línea de
      tiempo de todas sus acciones (con fecha/hora y descripción).
   Reutiliza `previewPdf` (visor embebido, descarga opcional).
   ============================================================ */
import { previewPdf } from '@/shared/lib/reportePreview';
import { pdfSafe } from '@/shared/lib/pdfSafe';
import { dibujarLogoPdf } from '@/shared/lib/pdfLogo';
import type { TarjetaUsuarioAuditoria } from './auditoriaReporte';

export interface AuditoriaResumenPdfInput {
  rango: string;
  conectados: number;
  tiempoTotal: string;
  usuariosActivos: number;
  accionesTotal: number;
  usuarios: { nombre: string; email: string; sesiones: number; tiempo: string; acciones: number; conectado: boolean }[];
  modulos: { modulo: string; icono: string; acciones: number }[];
}

export interface AuditoriaUsuarioPdfInput {
  nombre: string;
  email: string;
  rango: string;
  conectado: boolean;
  tiempoTotal: string;
  sesiones: number;
  acciones: number;
  diasActivos: number;
  porDia: { dia: string; tiempo: string }[];
  timeline: { fecha: string; hora: string; titulo: string; detalle: string }[];
}

async function nuevoDoc(orientacion: 'portrait' | 'landscape', titulo: string, subtitulo: string) {
  const [{ jsPDF }, { default: autoTable }, { loadLogoPdfDataUrl }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
    import('@/shared/lib/pdfLogo'),
  ]);
  const logo = await loadLogoPdfDataUrl().catch(() => null);
  const doc = new jsPDF({ unit: 'pt', format: 'letter', orientation: orientacion });
  const W = doc.internal.pageSize.getWidth();
  const MARGIN = 56.69; // 2 cm por lado
  let y = MARGIN;
  if (logo) { dibujarLogoPdf(doc, logo, MARGIN, y, 44); }
  doc.setTextColor(255, 138, 0); doc.setFont('helvetica', 'bold'); doc.setFontSize(14);
  doc.text(titulo, W / 2 + 28, y + 20, { align: 'center' });
  doc.setTextColor(120, 120, 120); doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
  doc.text(subtitulo, W / 2 + 28, y + 36, { align: 'center' });
  doc.setTextColor(0, 0, 0);
  y += 52;
  return { doc, autoTable, W, MARGIN, y };
}

const HEAD_STYLE: { fillColor: [number, number, number]; textColor: [number, number, number]; fontStyle: 'bold'; halign: 'center' } = {
  fillColor: [210, 210, 210], textColor: [20, 20, 20], fontStyle: 'bold', halign: 'center',
};

export async function descargarAuditoriaResumenPdf(input: AuditoriaResumenPdfInput): Promise<void> {
  const fecha = new Date().toISOString().slice(0, 10);
  const { doc, autoTable, MARGIN, y } = await nuevoDoc(
    'landscape',
    'AUDITORÍA DE USUARIOS',
    `GOLDEN TOUCH 1127 C.A. · ${input.rango} · Generado ${fecha}`,
  );

  doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
  doc.text(
    `Conectados ahora: ${input.conectados}   ·   Tiempo total: ${input.tiempoTotal}   ·   Usuarios: ${input.usuariosActivos}   ·   Acciones: ${input.accionesTotal}`,
    MARGIN, y + 6,
  );

  autoTable(doc, {
    startY: y + 20,
    head: [['USUARIO', 'CORREO', 'SESIONES', 'TIEMPO CONECTADO', 'ACCIONES', 'ESTADO']],
    body: input.usuarios.map((u) => [pdfSafe(u.nombre), pdfSafe(u.email), String(u.sesiones), pdfSafe(u.tiempo), String(u.acciones), u.conectado ? 'Conectado' : '-']),
    styles: { fontSize: 8, cellPadding: 4, valign: 'middle', overflow: 'linebreak' },
    headStyles: HEAD_STYLE,
    columnStyles: {
      0: { cellWidth: 130, fontStyle: 'bold' },
      1: { cellWidth: 'auto' },
      2: { halign: 'right', cellWidth: 60 },
      3: { halign: 'right', cellWidth: 100 },
      4: { halign: 'right', cellWidth: 66 },
      5: { halign: 'center', cellWidth: 74 },
    },
    margin: MARGIN,
  });

  if (input.modulos.length) {
    const afterY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 40;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
    doc.text('Acciones por módulo', MARGIN, afterY + 24);
    autoTable(doc, {
      startY: afterY + 32,
      head: [['MÓDULO', 'ACCIONES']],
      body: input.modulos.map((m) => [pdfSafe(`${m.icono} ${m.modulo}`), String(m.acciones)]),
      styles: { fontSize: 8, cellPadding: 4, valign: 'middle' },
      headStyles: HEAD_STYLE,
      columnStyles: { 0: { cellWidth: 240 }, 1: { halign: 'right', cellWidth: 80 } },
      margin: MARGIN,
      tableWidth: 320,
    });
  }

  previewPdf(doc, `auditoria-usuarios-${fecha}.pdf`);
}

export async function descargarAuditoriaUsuarioPdf(input: AuditoriaUsuarioPdfInput): Promise<void> {
  const fecha = new Date().toISOString().slice(0, 10);
  const slug = input.nombre.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase();
  const { doc, autoTable, MARGIN, y } = await nuevoDoc(
    'portrait',
    `AUDITORÍA · ${input.nombre.toUpperCase()}`,
    `${input.email} · ${input.rango}${input.conectado ? ' · Conectado' : ''} · Generado ${fecha}`,
  );

  doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
  doc.text(
    `Tiempo conectado: ${input.tiempoTotal}   ·   Sesiones: ${input.sesiones}   ·   Acciones: ${input.acciones}   ·   Días activos: ${input.diasActivos}`,
    MARGIN, y + 6,
  );

  let cursorY = y + 20;
  if (input.porDia.length) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
    doc.text('Tiempo conectado por día', MARGIN, cursorY + 8);
    autoTable(doc, {
      startY: cursorY + 14,
      head: [['DÍA', 'TIEMPO']],
      body: input.porDia.map((r) => [pdfSafe(r.dia), pdfSafe(r.tiempo)]),
      styles: { fontSize: 8, cellPadding: 3, valign: 'middle' },
      headStyles: HEAD_STYLE,
      columnStyles: { 0: { cellWidth: 140 }, 1: { halign: 'right', cellWidth: 100 } },
      margin: MARGIN,
      tableWidth: 240,
    });
    cursorY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? cursorY + 40;
  }

  doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
  doc.text(`Detalle de acciones (${input.acciones})`, MARGIN, cursorY + 24);
  autoTable(doc, {
    startY: cursorY + 30,
    head: [['FECHA', 'HORA', 'ACCIÓN', 'DETALLE']],
    body: input.timeline.length
      ? input.timeline.map((e) => [pdfSafe(e.fecha), pdfSafe(e.hora), pdfSafe(e.titulo), pdfSafe(e.detalle)])
      : [['-', '-', 'Sin acciones registradas en el período', '']],
    styles: { fontSize: 7.5, cellPadding: 3, valign: 'top', overflow: 'linebreak' },
    headStyles: HEAD_STYLE,
    columnStyles: {
      0: { cellWidth: 66 },
      1: { cellWidth: 42, halign: 'center' },
      2: { cellWidth: 150 },
      3: { cellWidth: 'auto' },
    },
    margin: MARGIN,
  });

  previewPdf(doc, `auditoria-${slug}-${fecha}.pdf`);
}

export interface AuditoriaDinamicaPdfInput {
  titulo: string;
  rango: string;
  filtrosResumen: string;
  kpisTexto: string;
  formato?: 'combinado' | 'tabla' | 'fichas';
  kpis?: Array<{ titulo: string; valor: string; nota?: string }>;
  resumenModulos?: Array<{ modulo: string; total: number; creaciones: number; ediciones: number; eliminaciones: number }>;
  tarjetasUsuarios?: TarjetaUsuarioAuditoria[];
  columnas: { key: string; label: string; align?: 'left' | 'right' | 'center' }[];
  filas: Record<string, string | number>[];
  nombreArchivo: string;
}

export async function descargarAuditoriaDinamicaPdf(input: AuditoriaDinamicaPdfInput): Promise<void> {
  const fecha = new Date().toISOString().slice(0, 10);
  const formato = input.formato ?? 'combinado';
  const { doc, autoTable, MARGIN, y } = await nuevoDoc(
    'landscape',
    pdfSafe(input.titulo),
    `GOLDEN TOUCH 1127 C.A. · ${pdfSafe(input.rango)} · Generado ${fecha}`,
  );

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const utilW = pageW - MARGIN * 2;
  let curY = y;

  // Línea de filtros bajo el membrete
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
  doc.setTextColor(95, 95, 95);
  const filtrosLines = doc.splitTextToSize(pdfSafe(`Filtros: ${input.filtrosResumen}`), utilW) as string[];
  doc.text(filtrosLines, MARGIN, curY + 4);
  curY += 6 + filtrosLines.length * 10;
  doc.setTextColor(0, 0, 0);

  // Resumen visual inicial (fichas KPI siempre al inicio, estándar reportes dinámicos)
  if (input.kpis?.length) {
    const gap = 8;
    const n = input.kpis.length;
    const cardW = (utilW - gap * (n - 1)) / n;
    const cardH = 42;
    input.kpis.forEach((k, idx) => {
      const x = MARGIN + idx * (cardW + gap);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(214, 220, 228);
      doc.roundedRect(x, curY, cardW, cardH, 4, 4, 'FD');
      // Acento superior naranja institucional en la primera ficha
      if (idx === 0) {
        doc.setFillColor(255, 138, 0);
        doc.rect(x, curY, cardW, 2.5, 'F');
      }
      doc.setFont('helvetica', 'bold'); doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(pdfSafe(k.titulo.toUpperCase()), x + 8, curY + 12, { maxWidth: cardW - 16 });
      doc.setFont('helvetica', 'bold'); doc.setFontSize(13);
      doc.setTextColor(15, 23, 42);
      doc.text(pdfSafe(k.valor), x + 8, curY + 26, { maxWidth: cardW - 16 });
      if (k.nota) {
        doc.setFont('helvetica', 'normal'); doc.setFontSize(6.8);
        doc.setTextColor(100, 116, 139);
        doc.text(pdfSafe(k.nota), x + 8, curY + 36, { maxWidth: cardW - 16 });
      }
    });
    doc.setTextColor(0, 0, 0);
    curY += cardH + 12;
  } else {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5);
    doc.text(pdfSafe(input.kpisTexto), MARGIN, curY + 6);
    curY += 18;
  }

  // En modo Combinado, incluir tabla resumen visual por módulo cuando hay varios módulos
  if (formato === 'combinado' && input.resumenModulos && input.resumenModulos.length > 1) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(pdfSafe('RESUMEN POR MÓDULO'), MARGIN, curY);
    curY += 5;
    autoTable(doc, {
      startY: curY,
      head: [['MÓDULO', 'TOTAL', 'CREÓ', 'EDITÓ', 'ELIMINÓ']],
      body: input.resumenModulos.slice(0, 10).map((m) => [
        pdfSafe(m.modulo), String(m.total), String(m.creaciones), String(m.ediciones), String(m.eliminaciones),
      ]),
      styles: { fontSize: 7.2, cellPadding: 3 },
      headStyles: HEAD_STYLE,
      columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } },
      margin: MARGIN,
    });
    curY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? curY) + 12;
  }

  if (formato === 'fichas' || formato === 'combinado') {
    const tarjetas = input.tarjetasUsuarios ?? [];
    if (tarjetas.length > 0) {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5);
      doc.setTextColor(51, 65, 85);
      doc.text(pdfSafe(`RESUMEN POR USUARIO (${tarjetas.length})`), MARGIN, curY);
      curY += 8;

      const colGap = 10;
      const fichaW = (utilW - colGap) / 2;
      let colIdx = 0;
      let rowMaxH = 0;

      for (const t of tarjetas) {
        const mods = t.modulosDetalle.slice(0, 7);
        const maxMod = mods[0]?.total || 1;
        const h = Math.max(58, 38 + Math.max(1, mods.length) * 12);
        if (colIdx === 0 && curY + h > pageH - MARGIN) {
          doc.addPage();
          curY = MARGIN;
        }
        const x = MARGIN + colIdx * (fichaW + colGap);
        doc.setFillColor(250, 251, 252);
        doc.setDrawColor(218, 223, 230);
        doc.roundedRect(x, curY, fichaW, h, 3, 3, 'FD');
        doc.setFillColor(255, 138, 0);
        doc.rect(x, curY, 3, h, 'F');

        doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(15, 23, 42);
        doc.text(pdfSafe(t.usuario), x + 9, curY + 12, { maxWidth: fichaW - 80 });
        doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(217, 119, 6);
        doc.text(pdfSafe(`${t.acciones} acc.`), x + fichaW - 8, curY + 12, { align: 'right' });

        doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(71, 85, 105);
        doc.text(
          pdfSafe(`Creó: ${t.creaciones}  ·  Editó: ${t.ediciones}  ·  Eliminó: ${t.eliminaciones}  ·  Sesiones: ${t.sesiones} (${t.tiempo})`),
          x + 9,
          curY + 23,
          { maxWidth: fichaW - 16 },
        );

        let ty = curY + 35;
        if (mods.length > 0) {
          const labelW = 105;
          const numW = 24;
          const barX = x + 9 + labelW;
          const barMaxW = Math.max(40, fichaW - 18 - labelW - numW);
          for (const m of mods) {
            doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(30, 41, 59);
            doc.text(pdfSafe(m.modulo).slice(0, 22), x + 9, ty);
            doc.setFillColor(232, 236, 242);
            doc.roundedRect(barX, ty - 5.5, barMaxW, 6, 3, 3, 'F');
            doc.setFillColor(245, 158, 11);
            const wBar = Math.max(6, (m.total / maxMod) * barMaxW);
            doc.roundedRect(barX, ty - 5.5, wBar, 6, 3, 3, 'F');
            doc.setFont('helvetica', 'bold'); doc.setTextColor(15, 23, 42);
            doc.text(String(m.total), x + fichaW - 8, ty, { align: 'right' });
            ty += 12;
          }
        } else {
          doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(100, 116, 139);
          doc.text('Sin acciones registradas en el rango.', x + 9, ty);
        }

        rowMaxH = Math.max(rowMaxH, h);
        colIdx += 1;
        if (colIdx >= 2) {
          colIdx = 0;
          curY += rowMaxH + 8;
          rowMaxH = 0;
        }
      }
      if (colIdx > 0) curY += rowMaxH + 10;
      doc.setTextColor(0, 0, 0);
    } else if (formato === 'fichas') {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
      doc.text('Sin usuarios que coincidan con los filtros aplicados.', MARGIN, curY + 12);
    }
  }

  if (formato === 'tabla' || formato === 'combinado') {
    const columnStyles: Record<number, { halign?: 'left' | 'right' | 'center' }> = {};
    input.columnas.forEach((c, idx) => {
      if (c.align) columnStyles[idx] = { halign: c.align };
    });

    autoTable(doc, {
      startY: curY,
      head: [input.columnas.map((c) => pdfSafe(c.label.toUpperCase()))],
      body: input.filas.length
        ? input.filas.map((f) => input.columnas.map((c) => pdfSafe(String(f[c.key] ?? '—'))))
        : [['Sin registros que coincidan con los filtros aplicados']],
      styles: { fontSize: 7.5, cellPadding: 3.5, valign: 'top', overflow: 'linebreak' },
      headStyles: HEAD_STYLE,
      columnStyles,
      margin: MARGIN,
    });
  }

  previewPdf(doc, input.nombreArchivo.endsWith('.pdf') ? input.nombreArchivo : `${input.nombreArchivo}.pdf`);
}
