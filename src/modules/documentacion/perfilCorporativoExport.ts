/* ============================================================
   Golden Touch · Documentación · Exportación Ejecutiva del Perfil Corporativo
   - Fuente exclusiva: datos corporativos recopilados de goldentouch1127.com
     (SIN información de contacto del scraping).
   - PNG: captura fiel mediante clon offscreen a ancho fijo sin cortes.
   - PDF: generación vectorial nativa con jsPDF (membrete oficial con logo
     horizontal GT, tipografía ejecutiva, paginación automática sin cortes
     de bloques y soporte para exportar todo o secciones puntuales).
   ============================================================ */
import { EMPRESA_DOMICILIO, EMPRESA_NOMBRE, EMPRESA_RIF } from '@/shared/lib/empresa';
import { anchoLogoPdf, dibujarLogoPdf, loadLogoPdfEmpresa } from '@/shared/lib/pdfLogo';
import { MARGEN_PDF } from '@/shared/lib/pdfMargen';
import { previewPdf } from '@/shared/lib/reportePreview';

export type SeccionPerfilId =
  | 'quienes_somos'
  | 'que_hacemos'
  | 'vision'
  | 'pilares'
  | 'proceso_cumplimiento'
  | 'trayectoria';

export const SECCIONES_PERFIL_META: Array<{ id: SeccionPerfilId; numero: string; label: string }> = [
  { id: 'quienes_somos', numero: '01', label: 'Quiénes Somos' },
  { id: 'que_hacemos', numero: '02', label: 'Qué Hacemos y Líneas de Negocio' },
  { id: 'vision', numero: '03', label: 'Visión' },
  { id: 'pilares', numero: '04', label: 'Pilares Corporativos' },
  { id: 'proceso_cumplimiento', numero: '05', label: 'Proceso, Trazabilidad y Cumplimiento' },
  { id: 'trayectoria', numero: '06', label: 'Trayectoria e Indicadores' },
];

export const TEXTO_QUIENES_SOMOS = {
  intro:
    'GOLDEN TOUCH 1127, C.A. es una empresa venezolana fundada en 2021 dedicada a la exploración, extracción, beneficio, comercialización y exportación de minerales estratégicos y metales críticos, complementada con capacidades integrales en movimiento de tierras, ingeniería civil y pavimentación.',
  objeto:
    'Operamos bajo el marco legal de la Corporación Venezolana de Minería (CVM), integrando disciplina técnica, trazabilidad de cadena de custodia y gestión ambiental responsable para posicionar a Venezuela como socio confiable de las industrias globales.',
  cita:
    '«Transformamos la industria minera de Venezuela a través de la innovación, la excelencia operativa y el cuidado ambiental, impulsando el progreso regional y posicionando al país como aliado estratégico para las industrias del mundo.»',
  domicilio: EMPRESA_DOMICILIO,
};

export const TEXTO_VISION =
  'Ser líderes en minería sostenible e innovación en Venezuela, redefiniendo el futuro del sector mediante prácticas responsables, desarrollo tecnológico continuo y una contribución activa al crecimiento económico y social del país.';

export const LINEAS_NEGOCIO = [
  {
    titulo: 'Minería de Minerales Estratégicos',
    subtitulo: 'Casiterita (SnO₂) · Coltán · Oro (Au)',
    detalle:
      'Exploración, extracción responsable y beneficio gravimétrico sin mercurio ni químicos tóxicos. Producción de concentrado de casiterita (>60 % Sn) y estaño metálico refinado de hasta 99,9 % de pureza para semiconductores, electrónica avanzada, energía limpia y aplicaciones aeroespaciales.',
  },
  {
    titulo: 'Movimiento de Tierras y Construcción Civil',
    subtitulo: 'Maquinaria propia · Monitoreo con drones',
    detalle:
      'Excavación, nivelación, acarreo, deconstrucción y logística de escombros con flota móvil multi-frente. Ejecución integral de obras civiles desde el diseño hasta la entrega final, respaldada por herramientas digitales y control operativo con drones en tiempo real.',
  },
  {
    titulo: 'Pavimentación Integral',
    subtitulo: 'Asfalto en caliente/frío · Losas de concreto',
    detalle:
      'Ecosistema completo de pavimentación rígida y flexible que unifica ingeniería de suelos, civil y minera. Trazabilidad total desde la cantera hasta la carpeta asfáltica o losa de concreto de alta durabilidad para vías principales, patios de maniobra y accesos mineros.',
  },
];

export const PILARES_CORPORATIVOS = [
  {
    titulo: 'Eficiencia Operativa',
    detalle: 'Optimización de cada etapa del proceso productivo con equipos modernos y metodologías avanzadas.',
  },
  {
    titulo: 'Seguridad y Bienestar',
    detalle: 'Condiciones de trabajo seguras, prevención activa de riesgos y protección integral de nuestro talento humano.',
  },
  {
    titulo: 'Compromiso con la Comunidad',
    detalle: 'Generación de empleo local, programas educativos y apoyo solidario en contingencias nacionales.',
  },
  {
    titulo: 'Innovación y Tecnología',
    detalle: 'Uso de drones, analítica operativa y sistema PureTracer para elevar la eficiencia y la sostenibilidad.',
  },
  {
    titulo: 'Comercialización Estratégica',
    detalle: 'Estándares internacionales de calidad, ética comercial y transparencia en mercados globales.',
  },
];

export const ETAPAS_MINERIA = [
  { paso: '01', titulo: 'Planificación y Permisología', detalle: 'Evaluación geológica, estudios ambientales y autorizaciones legales.' },
  { paso: '02', titulo: 'Remoción de Capa Vegetal', detalle: 'Descapote controlado y resguardo de suelo fértil para restauración.' },
  { paso: '03', titulo: 'Extracción de Material', detalle: 'Operación selectiva en frentes mineros con maquinaria especializada.' },
  { paso: '04', titulo: 'Beneficio Gravimétrico', detalle: 'Separación física libre de mercurio con 85 % de recirculación de agua.' },
  { paso: '05', titulo: 'Reforestación y Restauración', detalle: 'Recuperación progresiva de suelos y cobertura vegetal en áreas intervenidas.' },
  { paso: '06', titulo: 'Comercialización y Exportación', detalle: 'Certificación internacional, despacho seguro y cumplimiento aduanero.' },
];

export const CADENA_PURETRACER = [
  'Identificación de origen del lote mineral',
  'Registro digital en sistema PureTracer',
  'Validación analítica en laboratorio',
  'Trazabilidad continua en tránsito',
  'Exportación certificada bajo estándar OCDE / RMAP',
];

export const ALIANZAS_ESTRATEGICAS = [
  { nombre: 'CVM', rol: 'Marco legal y alianza estratégica nacional' },
  { nombre: 'SGS', rol: 'Inspección, muestreo y certificación global' },
  { nombre: 'IC Global', rol: 'Logística internacional y proyección comercial' },
  { nombre: 'Comunidades Locales', rol: 'Licencia social y desarrollo regional' },
];

export const CUMPLIMIENTO_RESUMEN =
  'Adhesión formal a la Guía de Debida Diligencia de la OCDE (Anexo II) para cadenas de suministro responsables, verificación KYC obligatoria de proveedores, auditorías independientes de terceros y alineación con el estándar RMAP (Responsible Minerals Assurance Process).';

export const INDICADORES_TRAYECTORIA = [
  { valor: '5+ años', etiqueta: 'Experiencia (Desde 2021)' },
  { valor: '720+ t', etiqueta: 'Capacidad Anual (t/año)' },
  { valor: '99,9 %', etiqueta: 'Pureza Estaño Refinado' },
  { valor: '>60 % Sn', etiqueta: 'Ley de Casiterita' },
  { valor: '85 %', etiqueta: 'Agua Reciclada en Planta' },
];

/* ───────── Captura PNG fiel (clon offscreen sin desplazamiento) ───────── */

async function capturarElementoFiel(
  elemento: HTMLElement,
  fondoHex: string,
  anchoFijo = 960,
): Promise<HTMLCanvasElement> {
  const html2canvas = (await import('html2canvas')).default;

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-100000px';
  host.style.top = '0';
  host.style.width = `${anchoFijo}px`;
  host.style.margin = '0';
  host.style.padding = '28px';
  host.style.background = fondoHex;
  host.style.boxSizing = 'border-box';
  host.style.zIndex = '-1';

  const clon = elemento.cloneNode(true) as HTMLElement;
  clon.style.margin = '0';
  clon.style.width = '100%';
  clon.style.maxWidth = '100%';
  clon.style.boxSizing = 'border-box';
  clon.style.boxShadow = 'none';

  clon.querySelectorAll('[data-export-ignore="true"]').forEach((el) => {
    (el as HTMLElement).style.display = 'none';
  });

  host.appendChild(clon);
  document.body.appendChild(host);

  try {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return await html2canvas(host, {
      backgroundColor: fondoHex,
      scale: 2,
      useCORS: true,
      logging: false,
      scrollX: 0,
      scrollY: 0,
    });
  } finally {
    document.body.removeChild(host);
  }
}

export async function generarPreviewElementoImagen(
  elemento: HTMLElement,
  fondoHex: string,
  anchoFijo = 960,
): Promise<string> {
  const canvas = await capturarElementoFiel(elemento, fondoHex, anchoFijo);
  return canvas.toDataURL('image/png');
}

export async function exportarElementoImagen(
  elemento: HTMLElement,
  fondoHex: string,
  nombreArchivo: string,
  anchoFijo = 960,
): Promise<void> {
  const dataUrl = await generarPreviewElementoImagen(elemento, fondoHex, anchoFijo);
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = nombreArchivo.endsWith('.png') ? nombreArchivo : `${nombreArchivo}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/* ───────── PDF Vectorial Ejecutivo (jsPDF) ───────── */

const ORO_ACENTO: [number, number, number] = [202, 138, 4];
const AMBAR_OSCURO: [number, number, number] = [146, 64, 14];
const AMBAR_CLARO: [number, number, number] = [255, 251, 235];
const AMBAR_BORDE: [number, number, number] = [252, 211, 77];
const GRIS_CARD: [number, number, number] = [248, 250, 252];
const GRIS_BORDE: [number, number, number] = [226, 232, 240];
const TEXTO: [number, number, number] = [15, 23, 42];
const MUTED: [number, number, number] = [71, 85, 105];

export async function exportarPerfilCorporativoPdf(
  secciones: SeccionPerfilId[],
  nombreArchivo: string,
  subtitulo?: string,
): Promise<void> {
  const [{ jsPDF }, logo] = await Promise.all([
    import('jspdf'),
    loadLogoPdfEmpresa('GT').catch(() => null),
  ]);

  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = MARGEN_PDF;
  const CW = W - M * 2;
  let y = M;

  const dibujarPie = () => {
    const totalPags = doc.getNumberOfPages();
    for (let p = 1; p <= totalPags; p++) {
      doc.setPage(p);
      doc.setDrawColor(...GRIS_BORDE);
      doc.setLineWidth(0.7);
      doc.line(M, H - M + 10, W - M, H - M + 10);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...MUTED);
      doc.text(`${EMPRESA_NOMBRE} · RIF ${EMPRESA_RIF} · Perfil Corporativo Institucional`, M, H - M + 22);
      doc.text(`Página ${p} de ${totalPags}`, W - M, H - M + 22, { align: 'right' });
    }
  };

  const asegurarEspacio = (alturaNecesaria: number) => {
    if (y + alturaNecesaria > H - M - 8) {
      doc.addPage();
      y = M;
    }
  };

  // ─── Membrete Ejecutivo ───
  const LOGO_CAJA = 46;
  const tx = logo ? M + anchoLogoPdf(LOGO_CAJA) + 14 : M;
  if (logo) {
    dibujarLogoPdf(doc, logo, M, y, LOGO_CAJA);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...AMBAR_OSCURO);
  doc.text('PERFIL CORPORATIVO · DOSSIER INSTITUCIONAL', tx, y + 11);

  doc.setFontSize(14.5);
  doc.setTextColor(...TEXTO);
  doc.text(EMPRESA_NOMBRE, tx, y + 27);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED);
  doc.text(`RIF: ${EMPRESA_RIF} · Marco Legal CVM · Operación desde 2021`, tx, y + 40);

  if (subtitulo) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...AMBAR_OSCURO);
    doc.text(subtitulo, W - M, y + 11, { align: 'right' });
  }

  y += LOGO_CAJA + 10;
  doc.setDrawColor(...ORO_ACENTO);
  doc.setLineWidth(1.8);
  doc.line(M, y, W - M, y);
  y += 16;

  const dibujarBloque = (
    numero: string,
    titulo: string,
    parrafos: string[],
    destacado = false,
  ) => {
    const padX = 14;
    const padY = 12;
    const textW = CW - padX * 2 - 4;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    const lineasPorParrafo = parrafos.map((p) => doc.splitTextToSize(p, textW) as string[]);
    const totalLineas = lineasPorParrafo.reduce((acc, arr) => acc + arr.length, 0);
    const alto = padY * 2 + 18 + totalLineas * 12.8 + Math.max(0, parrafos.length - 1) * 5;

    asegurarEspacio(alto + 10);

    doc.setFillColor(...(destacado ? AMBAR_CLARO : GRIS_CARD));
    doc.setDrawColor(...(destacado ? AMBAR_BORDE : GRIS_BORDE));
    doc.setLineWidth(0.8);
    doc.roundedRect(M, y, CW, alto, 5, 5, 'FD');

    doc.setFillColor(...ORO_ACENTO);
    doc.rect(M, y + 6, 3.5, alto - 12, 'F');

    let cy = y + padY + 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...AMBAR_OSCURO);
    doc.text(`${numero} · ${titulo.toUpperCase()}`, M + padX + 4, cy);
    cy += 16;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(...TEXTO);
    for (const lineas of lineasPorParrafo) {
      doc.text(lineas, M + padX + 4, cy);
      cy += lineas.length * 12.8 + 5;
    }

    y += alto + 11;
  };

  for (const sec of secciones) {
    if (sec === 'quienes_somos') {
      dibujarBloque('01', '¿Quiénes Somos?', [
        TEXTO_QUIENES_SOMOS.intro,
        TEXTO_QUIENES_SOMOS.objeto,
        TEXTO_QUIENES_SOMOS.cita,
        `Domicilio Fiscal: ${TEXTO_QUIENES_SOMOS.domicilio}.`,
      ]);
    } else if (sec === 'que_hacemos') {
      dibujarBloque(
        '02',
        '¿Qué Hacemos? · Líneas de Negocio',
        LINEAS_NEGOCIO.map((l) => `• ${l.titulo} (${l.subtitulo}): ${l.detalle}`),
      );
    } else if (sec === 'vision') {
      dibujarBloque('03', 'Visión Corporativa', [TEXTO_VISION], true);
    } else if (sec === 'pilares') {
      dibujarBloque(
        '04',
        'Pilares Corporativos',
        PILARES_CORPORATIVOS.map((p, idx) => `${idx + 1}. ${p.titulo}: ${p.detalle}`),
      );
    } else if (sec === 'proceso_cumplimiento') {
      dibujarBloque('05', 'Proceso Minero, Trazabilidad y Cumplimiento', [
        `Etapas del Proceso Minero: ${ETAPAS_MINERIA.map((e) => `${e.paso}. ${e.titulo}`).join(' → ')}.`,
        `Cadena de Custodia PureTracer: ${CADENA_PURETRACER.map((c, i) => `${i + 1}) ${c}`).join(' · ')}.`,
        `Cumplimiento Normativo: ${CUMPLIMIENTO_RESUMEN}`,
        `Alianzas Estratégicas: ${ALIANZAS_ESTRATEGICAS.map((a) => `${a.nombre} (${a.rol})`).join(' · ')}.`,
      ]);
    } else if (sec === 'trayectoria') {
      dibujarBloque(
        '06',
        'Trayectoria e Indicadores Clave',
        [
          `Indicadores Consolidados: ${INDICADORES_TRAYECTORIA.map((k) => `${k.etiqueta}: ${k.valor}`).join(' · ')}.`,
        ],
        true,
      );
    }
  }

  dibujarPie();
  previewPdf(doc, nombreArchivo.endsWith('.pdf') ? nombreArchivo : `${nombreArchivo}.pdf`);
}
