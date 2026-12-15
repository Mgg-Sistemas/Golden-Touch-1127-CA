/* ============================================================
   Golden Touch · Documentación · Flujograma del Proceso de la Actividad
   Explotación, beneficio y comercialización de Óxido de Estaño
   (Casiterita - SnO₂). Flujograma visual e interactivo con vista
   previa previa a descarga en Imagen (PNG) y PDF sin cortes.
   ============================================================ */
import { useMemo, useRef, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { previewPdf } from '@/shared/lib/reportePreview';

type TipoPaso = 'inicio' | 'proceso' | 'decision' | 'documento' | 'fin';
type MacroFase = 'todas' | 'exploracion' | 'planta' | 'separacion' | 'cierre';

interface PasoFlujograma {
  id: string;
  numero: string;
  macro: Exclude<MacroFase, 'todas'>;
  icono: string;
  etiqueta: string;
  titulo: string;
  tipo: TipoPaso;
  datosClave: string[];
  puntos: string[];
  entrada?: string;
  salida?: string;
  ramas?: {
    ramaA: { titulo: string; detalle: string; retorno: string };
    ramaB: { titulo: string; detalle: string; conector: string };
  };
}

const FICHA_TECNICA = [
  { label: 'RAZÓN SOCIAL', valor: 'SOCIEDAD MERCANTIL GOLDEN TOUCH 1127, C.A.' },
  { label: 'RIF', valor: 'J-50129993-5' },
  { label: 'DERECHO MINERO', valor: 'ÁREA CASITERITA 002 (249,72 ha) - G.O. N° 456.231 / 42.334' },
  { label: 'CÓDIGO RUM', valor: 'RUM-01-2021-J501299935-6' },
  { label: 'UBICACIÓN', valor: 'Sector Bella Vista - Peramanal, Pq. Moitaco, Mcpio. Sucre, Edo. Bolívar' },
  { label: 'REP. LEGAL', valor: 'Orlando Simón Molina Chacón (V-13.847.053)' },
];

const MACRO_FASES: { id: MacroFase; label: string; icono: string }[] = [
  { id: 'todas', label: 'Proceso completo (10 etapas)', icono: '🗺' },
  { id: 'exploracion', label: 'Exploración y Extracción', icono: '⛏' },
  { id: 'planta', label: 'Planta y Gravimetría', icono: '⚙' },
  { id: 'separacion', label: 'Separación y Control CVM', icono: '⚡' },
  { id: 'cierre', label: 'Cierre Ambiental', icono: '🌱' },
];

const PASOS: PasoFlujograma[] = [
  {
    id: 'p1',
    numero: '01',
    macro: 'exploracion',
    icono: '🧭',
    etiqueta: 'INICIO · FASES 1 Y 2',
    titulo: 'EXPLORACIÓN GEOLÓGICA-GEOFÍSICA, TOPOGRAFÍA Y PERMISOLOGÍA AMBIENTAL',
    tipo: 'inicio',
    datosClave: ['249,72 ha', '24 picas (25,11 km)', '82 perfiles ERT/IP', 'AOT / AARN MINEC'],
    entrada: 'Poligonal Área Casiterita 002',
    salida: 'Área delimitada y autorizada',
    puntos: [
      'Levantamiento topográfico (GNSS diferencial / Fotogrametría VANT en 249,72 ha) y red de 24 picas (25,11 km).',
      'Prospección geoquímica por calicatas (1×1×1 m, malla 100×100 m) y 82 perfiles de Tomografía Eléctrica Dipolo-Dipolo (ERT/IP).',
      'Tramitación y cumplimiento de Autorizaciones Ambientales (AOT / AARN) ante el MINEC y Alianza Estratégica con la CVM.',
    ],
  },
  {
    id: 'p2',
    numero: '02',
    macro: 'exploracion',
    icono: '🚜',
    etiqueta: 'PROCESO 1 · FASE 3',
    titulo: 'ACONDICIONAMIENTO DEL ÁREA, VIALIDAD Y REMOCIÓN DE CAPA VEGETAL',
    tipo: 'proceso',
    datosClave: ['Episuelo 20–50 cm', 'Vías 3,5 km + 1,4 km', 'Ancho 6 m'],
    entrada: 'Terreno autorizado',
    salida: 'Frentes habilitados y episuelo resguardado',
    puntos: [
      'Deforestación controlada y remoción de capa vegetal o episuelo (espesor de 20 a 50 cm) con resguardo en el Patio de Disposición de Episuelo y Restos Vegetales para posterior restauración ambiental.',
      'Acondicionamiento y patroleo de 2 vías de acceso y acarreo interno (3,5 km y 1,4 km; ancho 6 m) y cunetas de drenaje.',
      'Instalación de infraestructura de apoyo: área de transformadores, tráiler oficina, dormitorios, comedor, depósito y tanques.',
    ],
  },
  {
    id: 'p3',
    numero: '03',
    macro: 'exploracion',
    icono: '⛏',
    etiqueta: 'PROCESO 2 · FASES 4 Y 5',
    titulo: 'EXPLOTACIÓN (EXTRACCIÓN) Y ACARREO DE MATERIAL PRIMARIO DE CASITERITA',
    tipo: 'proceso',
    datosClave: ['Cielo Abierto y Subterránea', 'Volvo 220/240 · Komatsu 220 · D9R'],
    entrada: 'Frentes mineros activos',
    salida: 'Material primario en Patio de Acopio',
    puntos: [
      'Explotación de Óxido de Estaño (Casiterita de aluvión y veta en pegmatitas/cuarzo-monzonita) mediante método de Mediana Minería a Cielo Abierto y Subterránea.',
      'Remoción y disposición de material estéril hacia el Área de Escombrera autorizada.',
      'Carga y acarreo interno del material primario mineralizado (con Payloader Volvo 220, Excavadoras Jumbo Volvo 240 / Komatsu 220 CL, Tractor D9R y Camión Articulado Volvo) hacia el Patio de Acopio de Material Primario.',
    ],
  },
  {
    id: 'p4',
    numero: '04',
    macro: 'planta',
    icono: '🪨',
    etiqueta: 'PROCESO 3 · FASE 6',
    titulo: 'ALIMENTACIÓN, TRITURACIÓN Y MOLIENDA PRIMARIA (ÁREA DE PLANTA: 1.600 m²)',
    tipo: 'proceso',
    datosClave: ['Planta 1.600 m²', 'Trituración 540 m²', 'Roca ≥ 50 mm'],
    entrada: 'Material primario (veta / aluvión)',
    salida: 'Mineral liberado sin exceso de finos',
    puntos: [
      'Ingreso del material mineralizado en roca y piedras (>= 50 mm) al sector de Trituración y Molienda (540 m²).',
      'Reducción granulométrica en Trituradora y Molino de Mandíbula / Varillas para liberar los cristales de Casiterita (SnO₂), controlando la friabilidad del mineral para evitar el exceso de finos.',
    ],
  },
  {
    id: 'p5',
    numero: '05',
    macro: 'planta',
    icono: '🔎',
    etiqueta: 'PROCESO 4 · FASE 6',
    titulo: 'CRIBADO Y CLASIFICACIÓN GRANULOMÉTRICA',
    tipo: 'proceso',
    datosClave: ['Mallas graduadas', 'Gruesos y Finos'],
    entrada: 'Material triturado o aluvional directo',
    salida: 'Fracciones homogéneas clasificadas',
    puntos: [
      'Paso del material triturado (o material aluvional directo) por cribadores con mallas de distinta abertura.',
      'Separación de partículas en fracciones de tamaño homogéneo (gruesos y finos) para optimizar la recuperación gravimétrica.',
    ],
  },
  {
    id: 'p6',
    numero: '06',
    macro: 'planta',
    icono: '💎',
    etiqueta: 'PROCESO 5 · FASE 6',
    titulo: 'CONCENTRACIÓN GRAVIMÉTRICA (SEPARADORES JIGS / LAVADORAS JIM Y MESAS VIBRADORAS)',
    tipo: 'proceso',
    datosClave: ['100% Físico (sin químicos)', 'Mallas 2 mm', 'Jigs + Mesas Vibradoras'],
    entrada: 'Fracciones clasificadas',
    salida: 'Corrientes salientes del circuito gravimétrico',
    puntos: [
      'Separación física por diferencia de densidad (alta densidad de la Casiterita SnO₂ frente a la ganga), libre de sustancias químicas prohibidas.',
      'Lavadoras Jigs equipadas con mallas de 2 mm de abertura: producción de concentrado inferior (+1 mm a -2 mm) y lechos de cama (+2 a 6 mm, +6 a 12 mm, +12 a 18 mm y +18 a 25 mm).',
      'Repaso y afinación gravimétrica en Mesas Vibradoras para capturar las partículas pesadas finas de Óxido de Estaño.',
    ],
  },
  {
    id: 'p7',
    numero: '07',
    macro: 'separacion',
    icono: '🔀',
    etiqueta: 'DECISIÓN · CONTROL DE FLUJO',
    titulo: '¿CLASIFICACIÓN DE CORRIENTES SALIENTES DEL CIRCUITO GRAVIMÉTRICO?',
    tipo: 'decision',
    datosClave: ['Bifurcación de flujo', 'Recirculación de agua', 'Pre-concentrado'],
    puntos: [],
    ramas: {
      ramaA: {
        titulo: 'RAMA A — Lodos y fluidos (< 1 mm / -1 mm) / Colas',
        detalle:
          'Se bombean directamente a la Tanquilla de Sedimentación y Drenaje 1 (369.650 E / 834.291 N) y a las Lagunas de Colas 1, 2 y 3 (369.452 E / 834.163 N) para decantación de sólidos.',
        retorno: '♻ Reciclaje / recirculación de agua limpia hacia planta',
      },
      ramaB: {
        titulo: 'RAMA B — Pre-concentrado de minerales pesados',
        detalle: 'Casiterita + minerales asociados pesados continúan hacia Secado y Separación Magnética / Electrostática de Alta Tensión.',
        conector: 'Pre-concentrado de Casiterita',
      },
    },
  },
  {
    id: 'p8',
    numero: '08',
    macro: 'separacion',
    icono: '⚡',
    etiqueta: 'PROCESO 6 · FASE 6',
    titulo: 'SECADO Y SEPARACIÓN MAGNÉTICA / ELECTROSTÁTICA DE ALTA TENSIÓN',
    tipo: 'proceso',
    datosClave: ['150–300 rpm', '24–26 kV', 'Ley > 60% SnO₂'],
    entrada: 'Pre-concentrado gravimétrico',
    salida: 'Concentrado comercial > 60% SnO₂',
    puntos: [
      'Secado del pre-concentrado y alimentación al Separador Magnético y Electrostático por Bombardeo de Iones (tambor a 150-300 rpm, voltaje de 24 a 26 kV).',
      'Separación de minerales asociados presentes en el sector Peramanal (ilmenita, magnetita, hematita, óxidos de hierro-titanio y rutilo).',
      'Obtención de producto final: Concentrado de Casiterita (SnO₂) con pureza / ley comercial superior al 60% de Estaño.',
    ],
  },
  {
    id: 'p9',
    numero: '09',
    macro: 'separacion',
    icono: '📋',
    etiqueta: 'DOCUMENTO · CONTROL CVM',
    titulo: 'CUANTIFICACIÓN, PESAJE, RESGUARDO Y COMERCIALIZACIÓN',
    tipo: 'documento',
    datosClave: ['Libro Control CVM', 'Guía de Movilización', 'Alianza CVM'],
    entrada: 'Concentrado de Casiterita en lotes',
    salida: 'Comercialización / Exportación trazable',
    puntos: [
      'Pesaje, muestreo de ley, envasado e identificación por lotes del concentrado de Óxido de Estaño.',
      'Asiento obligatorio en el Libro de Control de Producción CVM, liquidación de alícuotas/regalías y emisión de Guía de Movilización.',
      'Traslado y resguardo en sede administrativa (Urb. Villa Granada, Puerto Ordaz) para comercialización/exportación bajo Alianza Estratégica CVM.',
    ],
  },
  {
    id: 'p10',
    numero: '10',
    macro: 'cierre',
    icono: '🌱',
    etiqueta: 'FIN · FASE 7',
    titulo: 'CIERRE DE MINA, DESMANTELAMIENTO Y RECUPERACIÓN AMBIENTAL PROGRESIVA',
    tipo: 'fin',
    datosClave: ['Reposición de episuelo', 'Vivero 369.546 E / 834.183 N', 'Reforestación autóctona'],
    entrada: 'Frentes intervenidos culminados',
    salida: 'Área restaurada ambientalmente',
    puntos: [
      'Reconformación geomorfológica de frentes intervenidos, reposición del episuelo almacenado y reforestación con especies autóctonas producidas en el Vivero del Proyecto (Coord. UTM: 369.546 E / 834.183 N).',
    ],
  },
];

const LINEAS_SINTESIS = [
  {
    nombre: 'Línea 1 · Material Aluvional',
    color: '#38bdf8',
    etapas: ['Cribado', 'Jigging (Lavadoras Jim)', 'Mesas Vibradoras', 'Concentración Magnética'],
  },
  {
    nombre: 'Línea 2 · Material de Veta / Roca Primaria',
    color: '#fbbf24',
    etapas: ['Trituración y Molienda', 'Cribado', 'Jigging (Lavadoras Jim)', 'Mesas Vibradoras', 'Concentración Magnética'],
  },
];

const ESTILO_TIPO: Record<TipoPaso, { border: string; headerBg: string; badgeBg: string; text: string; numBg: string }> = {
  inicio: {
    border: 'rgba(245, 158, 11, 0.78)',
    headerBg: 'linear-gradient(135deg, rgba(245, 158, 11, 0.28), rgba(217, 119, 6, 0.12))',
    badgeBg: 'rgba(245, 158, 11, 0.22)',
    text: '#fbbf24',
    numBg: '#f59e0b',
  },
  proceso: {
    border: 'rgba(59, 130, 246, 0.55)',
    headerBg: 'linear-gradient(135deg, rgba(59, 130, 246, 0.22), rgba(37, 99, 235, 0.1))',
    badgeBg: 'rgba(59, 130, 246, 0.2)',
    text: '#60a5fa',
    numBg: '#3b82f6',
  },
  decision: {
    border: 'rgba(168, 85, 247, 0.7)',
    headerBg: 'linear-gradient(135deg, rgba(168, 85, 247, 0.26), rgba(126, 34, 206, 0.12))',
    badgeBg: 'rgba(168, 85, 247, 0.22)',
    text: '#c084fc',
    numBg: '#a855f7',
  },
  documento: {
    border: 'rgba(16, 185, 129, 0.6)',
    headerBg: 'linear-gradient(135deg, rgba(16, 185, 129, 0.24), rgba(5, 150, 105, 0.1))',
    badgeBg: 'rgba(16, 185, 129, 0.2)',
    text: '#34d399',
    numBg: '#10b981',
  },
  fin: {
    border: 'rgba(20, 184, 166, 0.7)',
    headerBg: 'linear-gradient(135deg, rgba(20, 184, 166, 0.26), rgba(13, 148, 136, 0.12))',
    badgeBg: 'rgba(20, 184, 166, 0.22)',
    text: '#2dd4bf',
    numBg: '#14b8a6',
  },
};

export function FlujogramaPanel() {
  const lienzoExportRef = useRef<HTMLDivElement | null>(null);
  const [exportando, setExportando] = useState<'png' | 'pdf' | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Estado interactivo de pantalla (la exportación siempre usa el flujograma completo y expandido)
  const [macroFiltro, setMacroFiltro] = useState<MacroFase>('todas');
  const [vista, setVista] = useState<'diagrama' | 'flujo' | 'tarjetas'>('diagrama');
  const [busqueda, setBusqueda] = useState('');
  const [activoId, setActivoId] = useState<string>('p1');
  const [colapsados, setColapsados] = useState<Record<string, boolean>>({});

  const pasosVisibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return PASOS.filter((p) => {
      if (macroFiltro !== 'todas' && p.macro !== macroFiltro) return false;
      if (!q) return true;
      const texto = [
        p.etiqueta,
        p.titulo,
        ...p.datosClave,
        ...p.puntos,
        p.ramas?.ramaA.titulo ?? '',
        p.ramas?.ramaA.detalle ?? '',
        p.ramas?.ramaB.titulo ?? '',
        p.ramas?.ramaB.detalle ?? '',
      ].join(' ').toLowerCase();
      return texto.includes(q);
    });
  }, [macroFiltro, busqueda]);

  const togglePaso = (id: string) => {
    setActivoId(id);
    setColapsados((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const expandirTodos = (expandir: boolean) => {
    if (expandir) {
      setColapsados({});
    } else {
      const next: Record<string, boolean> = {};
      for (const p of PASOS) next[p.id] = true;
      setColapsados(next);
    }
  };

  const capturarCanvas = async () => {
    const el = lienzoExportRef.current;
    if (!el) throw new Error('Lienzo de exportación no disponible.');
    const html2canvas = (await import('html2canvas')).default;
    const ancho = Math.max(el.scrollWidth, el.offsetWidth, 1020);
    const alto = Math.max(el.scrollHeight, el.offsetHeight, 600);
    return html2canvas(el, {
      backgroundColor: '#0b1220',
      scale: 2,
      useCORS: true,
      logging: false,
      width: ancho,
      height: alto,
      windowWidth: ancho,
      windowHeight: alto,
      scrollX: 0,
      scrollY: 0,
    });
  };

  const nombreBase = `Flujograma_Proceso_GT_${new Date().toISOString().slice(0, 10)}`;

  const handleVistaPreviaImagen = async () => {
    setExportando('png');
    try {
      const canvas = await capturarCanvas();
      setPreviewUrl(canvas.toDataURL('image/png'));
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar la vista previa de imagen', 'error');
    } finally {
      setExportando(null);
    }
  };

  const handleVistaPreviaPdf = async () => {
    setExportando('pdf');
    try {
      const canvas = await capturarCanvas();
      const { jsPDF } = await import('jspdf');

      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      const margen = 7;
      const dispW = pageW - margen * 2;
      const dispH = pageH - margen * 2 - 5;

      // Dividir en páginas A4 respetando estrictamente los límites de cada bloque (sin cortar tarjetas)
      const pxPorMm = canvas.width / dispW;
      const altoPaginaPx = Math.floor(dispH * pxPorMm);
      const el = lienzoExportRef.current!;
      const rootRect = el.getBoundingClientRect();
      const scaleY = canvas.height / Math.max(el.scrollHeight, el.offsetHeight, 1);
      const bloques = Array.from(el.querySelectorAll<HTMLElement>('[data-flujo-bloque]'));
      const cortes = bloques
        .map((b) => Math.round((b.getBoundingClientRect().bottom - rootRect.top) * scaleY))
        .filter((y) => y > 0 && y <= canvas.height)
        .sort((a, b) => a - b);

      let offsetY = 0;
      let pagina = 0;

      while (offsetY < canvas.height - 2) {
        if (pagina > 0) doc.addPage('a4', 'portrait');
        doc.setFillColor(11, 18, 32);
        doc.rect(0, 0, pageW, pageH, 'F');

        const limite = offsetY + altoPaginaPx;
        let siguienteY = Math.min(limite, canvas.height);
        if (siguienteY < canvas.height) {
          const mejorCorte = [...cortes].reverse().find((c) => c > offsetY + 40 && c <= limite);
          if (mejorCorte) siguienteY = mejorCorte;
        }

        const sliceH = Math.max(1, siguienteY - offsetY);
        const sliceCanvas = document.createElement('canvas');
        sliceCanvas.width = canvas.width;
        sliceCanvas.height = sliceH;
        const ctx = sliceCanvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#0b1220';
          ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
          ctx.drawImage(canvas, 0, offsetY, canvas.width, sliceH, 0, 0, canvas.width, sliceH);
        }
        const sliceData = sliceCanvas.toDataURL('image/png');
        const sliceMmH = sliceH / pxPorMm;
        doc.addImage(sliceData, 'PNG', margen, margen, dispW, sliceMmH);

        // Pie de página discreto
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(148, 163, 184);
        doc.text(
          `GOLDEN TOUCH 1127, C.A. · Flujograma del Proceso · Página ${pagina + 1}`,
          pageW / 2,
          pageH - 3.5,
          { align: 'center' },
        );

        offsetY = siguienteY;
        pagina++;
      }

      previewPdf(doc, `${nombreBase}.pdf`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar el PDF', 'error');
    } finally {
      setExportando(null);
    }
  };

  const renderContenido = (modoExportacion: boolean) => {
    const lista = pasosVisibles;
    const macroLabel = MACRO_FASES.find((m) => m.id === macroFiltro)?.label;
    const filtroActivoTxt = [
      macroFiltro !== 'todas' ? macroLabel : '',
      busqueda.trim() ? `Búsqueda: "${busqueda.trim()}"` : '',
    ].filter(Boolean).join(' · ');
    return (
      <div
        style={{
          maxWidth: '1040px',
          minWidth: modoExportacion ? '1020px' : '740px',
          margin: '0 auto',
          padding: '1.35rem 1.6rem',
          background: '#0b1220',
          color: '#f8fafc',
          borderRadius: '14px',
        }}
      >
        {/* Membrete y ficha técnica */}
        <div
          data-flujo-bloque="header"
          style={{
            padding: '1.1rem 1.25rem',
            borderRadius: '12px',
            background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.18), rgba(15, 23, 42, 0.94))',
            border: '1.5px solid rgba(245, 158, 11, 0.65)',
            marginBottom: '1.1rem',
          }}
        >
          <div style={{ textAlign: 'center', marginBottom: '.95rem' }}>
            <div style={{ fontSize: '.74rem', fontWeight: 700, letterSpacing: '.12em', color: '#fbbf24', textTransform: 'uppercase' }}>
              SOCIEDAD MERCANTIL GOLDEN TOUCH 1127, C.A. · SISTEMA DE GESTIÓN DOCUMENTAL
            </div>
            <h2 style={{ margin: '.25rem 0 .2rem', fontSize: '1.38rem', fontWeight: 800, color: '#f8fafc' }}>
              FLUJOGRAMA DEL PROCESO DE LA ACTIVIDAD
            </h2>
            <div style={{ fontSize: '.9rem', fontWeight: 600, color: '#e2e8f0' }}>
              EXPLOTACIÓN, BENEFICIO Y COMERCIALIZACIÓN DE ÓXIDO DE ESTAÑO (CASITERITA - SnO₂)
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: '.45rem .8rem',
              paddingTop: '.8rem',
              borderTop: '1px solid rgba(245, 158, 11, 0.35)',
              fontSize: '.78rem',
            }}
          >
            {FICHA_TECNICA.map((item) => (
              <div key={item.label} style={{ background: 'rgba(15, 23, 42, 0.78)', padding: '.42rem .65rem', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.2)' }}>
                <span style={{ color: '#fbbf24', fontWeight: 700 }}>{item.label}: </span>
                <span style={{ color: '#f1f5f9' }}>{item.valor}</span>
              </div>
            ))}
          </div>

          {/* Leyenda visual de tipos de nodo */}
          <div style={{ display: 'flex', justifyContent: 'center', gap: '.65rem', flexWrap: 'wrap', marginTop: '.75rem', paddingTop: '.65rem', borderTop: '1px dashed rgba(148,163,184,0.22)', fontSize: '.72rem' }}>
            {[
              { lbl: 'Inicio / Exploración', color: '#fbbf24' },
              { lbl: 'Proceso Operativo', color: '#60a5fa' },
              { lbl: 'Decisión / Bifurcación', color: '#c084fc' },
              { lbl: 'Control Documental CVM', color: '#34d399' },
              { lbl: 'Cierre Ambiental', color: '#2dd4bf' },
            ].map((l) => (
              <span key={l.lbl} style={{ display: 'inline-flex', alignItems: 'center', gap: '.3rem', color: '#cbd5e1' }}>
                <span style={{ width: '9px', height: '9px', borderRadius: '999px', background: l.color, display: 'inline-block' }} />
                {l.lbl}
              </span>
            ))}
          </div>
          {filtroActivoTxt && (
            <div style={{ marginTop: '.55rem', textAlign: 'center', fontSize: '.74rem', fontWeight: 700, color: '#fbbf24' }}>
              Vista filtrada: {filtroActivoTxt} ({lista.length} de {PASOS.length} etapas)
            </div>
          )}
        </div>

        {/* Secuencia visual: Diagrama puro, Flujo detallado o Tarjetas */}
        {lista.length === 0 ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8', border: '1px dashed rgba(148,163,184,0.3)', borderRadius: '12px' }}>
            Ninguna fase coincide con la búsqueda o filtro seleccionado.
          </div>
        ) : vista === 'diagrama' ? (
          <div style={{ display: 'grid', gap: '1rem' }}>
            {(() => {
              const idsVisibles = new Set(lista.map((p) => p.id));
              const pasoSeleccionado = lista.find((p) => p.id === activoId) ?? lista[0];
              const renderNodoCompacto = (p: PasoFlujograma, extraStyle?: React.CSSProperties) => {
                const st = ESTILO_TIPO[p.tipo];
                const visible = idsVisibles.has(p.id);
                const sel = !modoExportacion && pasoSeleccionado?.id === p.id;
                const esCapsula = p.tipo === 'inicio' || p.tipo === 'fin';
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={modoExportacion ? undefined : () => setActivoId(p.id)}
                    style={{
                      textAlign: 'left',
                      padding: '.65rem .75rem',
                      borderRadius: esCapsula ? '999px' : '10px',
                      background: sel ? 'rgba(251, 191, 36, 0.12)' : '#111827',
                      border: `1.8px solid ${sel ? '#fbbf24' : st.border}`,
                      opacity: visible ? 1 : 0.25,
                      cursor: modoExportacion ? 'default' : 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '.3rem',
                      boxShadow: sel ? '0 0 0 2px rgba(251, 191, 36, 0.25)' : '0 4px 12px rgba(0,0,0,0.3)',
                      width: '100%',
                      ...extraStyle,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '.4rem' }}>
                      <span style={{ width: '22px', height: '22px', borderRadius: '999px', background: st.numBg, color: '#0b1220', fontWeight: 900, fontSize: '.7rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        {p.numero}
                      </span>
                      <span style={{ fontSize: '.9rem' }}>{p.icono}</span>
                      <span style={{ fontSize: '.64rem', fontWeight: 800, color: st.text, letterSpacing: '.04em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {p.etiqueta}
                      </span>
                    </div>
                    <div style={{ fontSize: '.76rem', fontWeight: 800, color: '#f8fafc', lineHeight: 1.22 }}>
                      {p.titulo.length > 56 ? `${p.titulo.slice(0, 53)}…` : p.titulo}
                    </div>
                    <div style={{ display: 'flex', gap: '.25rem', flexWrap: 'wrap' }}>
                      {p.datosClave.slice(0, 2).map((d) => (
                        <span key={d} style={{ fontSize: '.63rem', fontWeight: 700, padding: '.1rem .38rem', borderRadius: '999px', background: 'rgba(15,23,42,0.85)', border: `1px solid ${st.border}`, color: '#cbd5e1' }}>
                          {d}
                        </span>
                      ))}
                    </div>
                  </button>
                );
              };

              return (
                <>
                  {/* Carril 1: Exploración, Vialidad y Extracción */}
                  <div data-flujo-bloque="diag-c1" style={{ padding: '.85rem', borderRadius: '12px', background: 'rgba(15, 23, 42, 0.72)', border: '1px solid rgba(245, 158, 11, 0.32)' }}>
                    <div style={{ fontSize: '.7rem', fontWeight: 800, color: '#fbbf24', letterSpacing: '.08em', marginBottom: '.6rem' }}>
                      CARRIL 1 · EXPLORACIÓN, VIALIDAD Y EXTRACCIÓN EN MINA
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr auto 1fr', alignItems: 'center', gap: '.5rem' }}>
                      {renderNodoCompacto(PASOS[0])}
                      <span style={{ color: '#fbbf24', fontWeight: 900, fontSize: '1.1rem' }}>➔</span>
                      {renderNodoCompacto(PASOS[1])}
                      <span style={{ color: '#fbbf24', fontWeight: 900, fontSize: '1.1rem' }}>➔</span>
                      {renderNodoCompacto(PASOS[2])}
                    </div>
                  </div>

                  {/* Conector entre carriles */}
                  <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '.5rem', color: '#60a5fa', fontSize: '.74rem', fontWeight: 700 }}>
                    <span>▼ Material primario hacia Planta (1.600 m²) ▼</span>
                  </div>

                  {/* Carril 2: Planta de Beneficio y Gravimetría */}
                  <div data-flujo-bloque="diag-c2" style={{ padding: '.85rem', borderRadius: '12px', background: 'rgba(15, 23, 42, 0.72)', border: '1px solid rgba(59, 130, 246, 0.35)' }}>
                    <div style={{ fontSize: '.7rem', fontWeight: 800, color: '#60a5fa', letterSpacing: '.08em', marginBottom: '.6rem' }}>
                      CARRIL 2 · PLANTA DE BENEFICIO Y CONCENTRACIÓN GRAVIMÉTRICA
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr auto 1fr', alignItems: 'center', gap: '.5rem' }}>
                      {renderNodoCompacto(PASOS[3])}
                      <span style={{ color: '#60a5fa', fontWeight: 900, fontSize: '1.1rem' }}>➔</span>
                      {renderNodoCompacto(PASOS[4])}
                      <span style={{ color: '#60a5fa', fontWeight: 900, fontSize: '1.1rem' }}>➔</span>
                      {renderNodoCompacto(PASOS[5])}
                    </div>
                  </div>

                  {/* Conector hacia Decisión */}
                  <div style={{ display: 'flex', justifyContent: 'center', color: '#c084fc', fontSize: '.85rem', fontWeight: 900 }}>▼</div>

                  {/* Carril 3: Nodo de Decisión y Bifurcación */}
                  <div data-flujo-bloque="diag-c3" style={{ padding: '.85rem', borderRadius: '12px', background: 'rgba(15, 23, 42, 0.72)', border: '1px solid rgba(168, 85, 247, 0.4)' }}>
                    <div style={{ fontSize: '.7rem', fontWeight: 800, color: '#c084fc', letterSpacing: '.08em', marginBottom: '.6rem' }}>
                      CARRIL 3 · BIFURCACIÓN DE CORRIENTES (AGUA / PRE-CONCENTRADO)
                    </div>
                    <div style={{ maxWidth: '520px', margin: '0 auto .7rem' }}>
                      {renderNodoCompacto(PASOS[6])}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '.85rem' }}>
                      <div style={{ padding: '.65rem .8rem', borderRadius: '10px', background: 'rgba(244, 63, 94, 0.1)', border: '1px solid rgba(244, 63, 94, 0.45)', fontSize: '.75rem', color: '#fecdd3' }}>
                        <div style={{ fontWeight: 800, color: '#fb7185', marginBottom: '.2rem' }}>↙ RAMA A · Lodos &lt; 1 mm / Colas</div>
                        <div>Tanquilla 1 + Lagunas de Colas 1, 2 y 3</div>
                        <div style={{ marginTop: '.35rem', fontWeight: 700, color: '#38bdf8' }}>↺ Retorno: Agua recirculada a Carril 2 (Planta)</div>
                      </div>
                      <div style={{ padding: '.65rem .8rem', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.45)', fontSize: '.75rem', color: '#a7f3d0' }}>
                        <div style={{ fontWeight: 800, color: '#34d399', marginBottom: '.2rem' }}>↘ RAMA B · Pre-concentrado Casiterita</div>
                        <div>Minerales pesados hacia separación final</div>
                        <div style={{ marginTop: '.35rem', fontWeight: 700, color: '#34d399' }}>▼ Continúa al Carril 4 (Separación y Control)</div>
                      </div>
                    </div>
                  </div>

                  {/* Conector hacia Carril 4 */}
                  <div style={{ display: 'flex', justifyContent: 'center', color: '#34d399', fontSize: '.85rem', fontWeight: 900 }}>▼</div>

                  {/* Carril 4: Separación, Control CVM y Cierre Ambiental */}
                  <div data-flujo-bloque="diag-c4" style={{ padding: '.85rem', borderRadius: '12px', background: 'rgba(15, 23, 42, 0.72)', border: '1px solid rgba(16, 185, 129, 0.38)' }}>
                    <div style={{ fontSize: '.7rem', fontWeight: 800, color: '#34d399', letterSpacing: '.08em', marginBottom: '.6rem' }}>
                      CARRIL 4 · SEPARACIÓN ALTA TENSIÓN, CONTROL CVM Y CIERRE AMBIENTAL
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr auto 1fr', alignItems: 'center', gap: '.5rem' }}>
                      {renderNodoCompacto(PASOS[7])}
                      <span style={{ color: '#34d399', fontWeight: 900, fontSize: '1.1rem' }}>➔</span>
                      {renderNodoCompacto(PASOS[8])}
                      <span style={{ color: '#2dd4bf', fontWeight: 900, fontSize: '1.1rem' }}>➔</span>
                      {renderNodoCompacto(PASOS[9])}
                    </div>
                  </div>

                  {/* Inspector interactivo de la etapa seleccionada (solo en pantalla) */}
                  {!modoExportacion && pasoSeleccionado && (
                    <div style={{ padding: '.9rem 1.05rem', borderRadius: '12px', background: '#111827', border: `1.5px solid ${ESTILO_TIPO[pasoSeleccionado.tipo].border}` }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap', marginBottom: '.55rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem' }}>
                          <span style={{ fontSize: '1.1rem' }}>{pasoSeleccionado.icono}</span>
                          <div>
                            <div style={{ fontSize: '.68rem', fontWeight: 800, color: ESTILO_TIPO[pasoSeleccionado.tipo].text }}>
                              INSPECTOR DE ETAPA · {pasoSeleccionado.numero} · {pasoSeleccionado.etiqueta}
                            </div>
                            <div style={{ fontSize: '.92rem', fontWeight: 800, color: '#f8fafc' }}>{pasoSeleccionado.titulo}</div>
                          </div>
                        </div>
                        <span style={{ fontSize: '.72rem', color: '#94a3b8' }}>Haz clic en cualquier nodo del diagrama para inspeccionarlo</span>
                      </div>
                      {(pasoSeleccionado.entrada || pasoSeleccionado.salida) && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '.4rem', fontSize: '.75rem', padding: '.35rem .6rem', borderRadius: '7px', background: 'rgba(15, 23, 42, 0.7)', marginBottom: '.5rem' }}>
                          {pasoSeleccionado.entrada && <span><strong style={{ color: '#94a3b8' }}>ENTRADA:</strong> {pasoSeleccionado.entrada}</span>}
                          {pasoSeleccionado.salida && <span><strong style={{ color: ESTILO_TIPO[pasoSeleccionado.tipo].text }}>SALIDA ➔</strong> {pasoSeleccionado.salida}</span>}
                        </div>
                      )}
                      {pasoSeleccionado.puntos.length > 0 && (
                        <ul style={{ margin: 0, paddingLeft: '1.15rem', display: 'grid', gap: '.3rem', fontSize: '.8rem', color: '#e2e8f0', lineHeight: 1.4 }}>
                          {pasoSeleccionado.puntos.map((pt) => <li key={pt}>{pt}</li>)}
                        </ul>
                      )}
                      {pasoSeleccionado.ramas && (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '.7rem', fontSize: '.78rem' }}>
                          <div style={{ padding: '.55rem .7rem', borderRadius: '8px', background: 'rgba(244,63,94,0.1)', border: '1px solid rgba(244,63,94,0.4)' }}>
                            <strong style={{ color: '#fb7185' }}>{pasoSeleccionado.ramas.ramaA.titulo}:</strong> {pasoSeleccionado.ramas.ramaA.detalle}
                          </div>
                          <div style={{ padding: '.55rem .7rem', borderRadius: '8px', background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.4)' }}>
                            <strong style={{ color: '#34d399' }}>{pasoSeleccionado.ramas.ramaB.titulo}:</strong> {pasoSeleccionado.ramas.ramaB.detalle}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        ) : vista === 'tarjetas' ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '.85rem' }}>
            {lista.map((paso, idx) => {
              const st = ESTILO_TIPO[paso.tipo];
              const esActivo = !modoExportacion && activoId === paso.id;
              return (
                <div
                  key={paso.id}
                  data-flujo-bloque={`tarjeta-${idx}`}
                  onClick={modoExportacion ? undefined : () => setActivoId(paso.id)}
                  style={{
                    background: '#111827',
                    border: `1.5px solid ${esActivo ? '#fbbf24' : st.border}`,
                    borderRadius: '12px',
                    padding: '.85rem .95rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '.55rem',
                    cursor: modoExportacion ? 'default' : 'pointer',
                    boxShadow: esActivo ? '0 0 0 2px rgba(251, 191, 36, 0.25)' : '0 4px 14px rgba(0, 0, 0, 0.25)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem' }}>
                    <span
                      style={{
                        width: '26px',
                        height: '26px',
                        borderRadius: '999px',
                        background: st.numBg,
                        color: '#0b1220',
                        fontWeight: 900,
                        fontSize: '.76rem',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {paso.numero}
                    </span>
                    <span style={{ fontSize: '1rem' }}>{paso.icono}</span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '.66rem', fontWeight: 800, color: st.text, letterSpacing: '.05em' }}>{paso.etiqueta}</div>
                      <div style={{ fontSize: '.84rem', fontWeight: 800, color: '#f8fafc', lineHeight: 1.25 }}>{paso.titulo}</div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '.25rem', flexWrap: 'wrap' }}>
                    {paso.datosClave.map((dato) => (
                      <span
                        key={dato}
                        style={{
                          fontSize: '.66rem',
                          fontWeight: 700,
                          padding: '.12rem .42rem',
                          borderRadius: '999px',
                          background: 'rgba(15, 23, 42, 0.78)',
                          border: `1px solid ${st.border}`,
                          color: '#e2e8f0',
                        }}
                      >
                        {dato}
                      </span>
                    ))}
                  </div>

                  {paso.puntos.length > 0 && (
                    <ul style={{ margin: 0, paddingLeft: '1rem', display: 'grid', gap: '.25rem', fontSize: '.76rem', color: '#cbd5e1', lineHeight: 1.35 }}>
                      {paso.puntos.map((pt) => (
                        <li key={pt}>{pt}</li>
                      ))}
                    </ul>
                  )}

                  {paso.ramas && (
                    <div style={{ display: 'grid', gap: '.4rem', fontSize: '.75rem' }}>
                      <div style={{ padding: '.45rem .6rem', borderRadius: '7px', background: 'rgba(244, 63, 94, 0.1)', border: '1px solid rgba(244, 63, 94, 0.4)', color: '#fecdd3' }}>
                        <strong>{paso.ramas.ramaA.titulo}:</strong> {paso.ramas.ramaA.detalle}
                      </div>
                      <div style={{ padding: '.45rem .6rem', borderRadius: '7px', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.4)', color: '#a7f3d0' }}>
                        <strong>{paso.ramas.ramaB.titulo}:</strong> {paso.ramas.ramaB.detalle}
                      </div>
                    </div>
                  )}

                  {(paso.entrada || paso.salida) && (
                    <div style={{ marginTop: 'auto', paddingTop: '.4rem', borderTop: '1px solid rgba(148,163,184,0.16)', fontSize: '.7rem', color: '#94a3b8', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '.3rem' }}>
                      {paso.entrada && <span>⬅ {paso.entrada}</span>}
                      {paso.salida && <span style={{ color: st.text, fontWeight: 700 }}>➔ {paso.salida}</span>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0 }}>
            {lista.map((paso, idx) => {
              const st = ESTILO_TIPO[paso.tipo];
              const esUltimo = idx === lista.length - 1;
              const esActivo = !modoExportacion && activoId === paso.id;
              const colapsado = !modoExportacion && !!colapsados[paso.id];
              const esCapsula = paso.tipo === 'inicio' || paso.tipo === 'fin';

              return (
                <div key={paso.id} data-flujo-bloque={`paso-${idx}`} style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div
                    onClick={modoExportacion ? undefined : () => togglePaso(paso.id)}
                    style={{
                      width: '100%',
                      background: '#111827',
                      border: `1.6px solid ${esActivo ? '#fbbf24' : st.border}`,
                      borderRadius: esCapsula ? '22px' : '12px',
                      overflow: 'hidden',
                      boxShadow: esActivo ? '0 0 0 2px rgba(251, 191, 36, 0.25), 0 8px 22px rgba(0, 0, 0, 0.35)' : '0 6px 18px rgba(0, 0, 0, 0.28)',
                      cursor: modoExportacion ? 'default' : 'pointer',
                      transition: 'border-color .15s, box-shadow .15s',
                    }}
                  >
                    {/* Cabecera del nodo */}
                    <div
                      style={{
                        padding: '.62rem .95rem',
                        background: st.headerBg,
                        borderBottom: colapsado ? 'none' : `1px solid ${st.border}`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '.65rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '.55rem', flex: '1 1 360px', minWidth: 0 }}>
                        <span
                          style={{
                            width: '28px',
                            height: '28px',
                            borderRadius: '999px',
                            background: st.numBg,
                            color: '#0b1220',
                            fontWeight: 900,
                            fontSize: '.78rem',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {paso.numero}
                        </span>
                        <span style={{ fontSize: '1.05rem', flexShrink: 0 }}>{paso.icono}</span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '.68rem', fontWeight: 800, letterSpacing: '.06em', color: st.text }}>
                            {paso.etiqueta}
                          </div>
                          <div style={{ fontWeight: 800, fontSize: '.92rem', color: '#f8fafc', lineHeight: 1.25 }}>
                            {paso.titulo}
                          </div>
                        </div>
                      </div>

                      {/* Chips de datos técnicos clave */}
                      <div style={{ display: 'flex', gap: '.3rem', flexWrap: 'wrap', alignItems: 'center' }}>
                        {paso.datosClave.map((dato) => (
                          <span
                            key={dato}
                            style={{
                              fontSize: '.68rem',
                              fontWeight: 700,
                              padding: '.14rem .48rem',
                              borderRadius: '999px',
                              background: 'rgba(15, 23, 42, 0.78)',
                              border: `1px solid ${st.border}`,
                              color: '#e2e8f0',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {dato}
                          </span>
                        ))}
                        {!modoExportacion && (
                          <span style={{ fontSize: '.72rem', color: '#94a3b8', marginLeft: '.25rem' }}>
                            {colapsado ? '▸ Ver detalle' : '▾'}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Cuerpo del nodo */}
                    {!colapsado && (
                      <div style={{ padding: '.72rem 1rem', display: 'grid', gap: '.55rem' }}>
                        {(paso.entrada || paso.salida) && (
                          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '.4rem', fontSize: '.74rem', padding: '.32rem .6rem', borderRadius: '7px', background: 'rgba(15, 23, 42, 0.65)', border: '1px solid rgba(148,163,184,0.16)' }}>
                            {paso.entrada && <span><strong style={{ color: '#94a3b8' }}>ENTRADA:</strong> <span style={{ color: '#e2e8f0' }}>{paso.entrada}</span></span>}
                            {paso.salida && <span><strong style={{ color: st.text }}>SALIDA ➔</strong> <span style={{ color: '#f8fafc', fontWeight: 600 }}>{paso.salida}</span></span>}
                          </div>
                        )}

                        {paso.puntos.length > 0 && (
                          <div style={{ display: 'grid', gridTemplateColumns: paso.puntos.length >= 2 ? 'repeat(auto-fit, minmax(260px, 1fr))' : '1fr', gap: '.45rem' }}>
                            {paso.puntos.map((pt, pIdx) => (
                              <div
                                key={pt}
                                style={{
                                  padding: '.48rem .65rem',
                                  borderRadius: '8px',
                                  background: 'rgba(15, 23, 42, 0.58)',
                                  border: '1px solid rgba(148, 163, 184, 0.16)',
                                  fontSize: '.8rem',
                                  color: '#e2e8f0',
                                  lineHeight: 1.38,
                                  display: 'flex',
                                  gap: '.45rem',
                                  alignItems: 'flex-start',
                                }}
                              >
                                <span style={{ color: st.text, fontWeight: 800, fontSize: '.74rem', flexShrink: 0, marginTop: '1px' }}>
                                  {paso.numero}.{pIdx + 1}
                                </span>
                                <span>{pt}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {paso.ramas && (
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '.85rem' }}>
                            <div
                              style={{
                                padding: '.7rem .85rem',
                                borderRadius: '9px',
                                background: 'rgba(244, 63, 94, 0.09)',
                                border: '1px solid rgba(244, 63, 94, 0.45)',
                                display: 'flex',
                                flexDirection: 'column',
                                justifyContent: 'space-between',
                                gap: '.45rem',
                              }}
                            >
                              <div>
                                <div style={{ fontWeight: 800, fontSize: '.82rem', color: '#fb7185', marginBottom: '.25rem' }}>
                                  {paso.ramas.ramaA.titulo}
                                </div>
                                <div style={{ fontSize: '.8rem', color: '#e2e8f0', lineHeight: 1.38 }}>
                                  {paso.ramas.ramaA.detalle}
                                </div>
                              </div>
                              <div style={{ fontSize: '.74rem', fontWeight: 700, color: '#38bdf8', background: 'rgba(56, 189, 248, 0.12)', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: '6px', padding: '.28rem .5rem' }}>
                                {paso.ramas.ramaA.retorno}
                              </div>
                            </div>

                            <div
                              style={{
                                padding: '.7rem .85rem',
                                borderRadius: '9px',
                                background: 'rgba(16, 185, 129, 0.1)',
                                border: '1px solid rgba(16, 185, 129, 0.45)',
                                display: 'flex',
                                flexDirection: 'column',
                                justifyContent: 'space-between',
                                gap: '.45rem',
                              }}
                            >
                              <div>
                                <div style={{ fontWeight: 800, fontSize: '.82rem', color: '#34d399', marginBottom: '.25rem' }}>
                                  {paso.ramas.ramaB.titulo}
                                </div>
                                <div style={{ fontSize: '.8rem', color: '#e2e8f0', lineHeight: 1.38 }}>
                                  {paso.ramas.ramaB.detalle}
                                </div>
                              </div>
                              <div style={{ fontSize: '.74rem', fontWeight: 700, color: '#34d399', background: 'rgba(16, 185, 129, 0.14)', border: '1px solid rgba(16, 185, 129, 0.35)', borderRadius: '6px', padding: '.28rem .5rem' }}>
                                ▼ Avanza: {paso.ramas.ramaB.conector}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Conector visual entre nodos */}
                  {!esUltimo && (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', margin: '.12rem 0' }}>
                      <div style={{ width: '2px', height: '12px', background: 'rgba(245, 158, 11, 0.7)' }} />
                      {paso.ramas && (
                        <span style={{ fontSize: '.7rem', fontWeight: 700, color: '#34d399', padding: '.1rem .55rem', borderRadius: '999px', background: 'rgba(16, 185, 129, 0.14)', border: '1px solid rgba(16, 185, 129, 0.35)', margin: '.12rem 0' }}>
                          {paso.ramas.ramaB.conector}
                        </span>
                      )}
                      <div style={{ color: '#fbbf24', fontSize: '.86rem', lineHeight: 1 }}>▼</div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Síntesis visual de líneas de procesamiento */}
        <div
          data-flujo-bloque="sintesis"
          style={{
            marginTop: '1.15rem',
            padding: '.95rem 1.1rem',
            borderRadius: '12px',
            background: '#111827',
            border: '1.5px solid rgba(245, 158, 11, 0.5)',
          }}
        >
          <div style={{ fontSize: '.84rem', fontWeight: 800, color: '#fbbf24', marginBottom: '.7rem', letterSpacing: '.04em' }}>
            SÍNTESIS VISUAL DE LÍNEAS DE PROCESAMIENTO
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '.65rem' }}>
            {LINEAS_SINTESIS.map((linea) => (
              <div key={linea.nombre} style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap', fontSize: '.78rem', padding: '.45rem .6rem', borderRadius: '8px', background: 'rgba(15, 23, 42, 0.65)', border: '1px solid rgba(148,163,184,0.16)' }}>
                <strong style={{ minWidth: '245px', color: linea.color }}>{linea.nombre}:</strong>
                <div style={{ display: 'flex', alignItems: 'center', gap: '.35rem', flexWrap: 'wrap' }}>
                  {linea.etapas.map((etapa, i) => (
                    <span key={etapa} style={{ display: 'inline-flex', alignItems: 'center', gap: '.35rem' }}>
                      <span
                        style={{
                          padding: '.2rem .55rem',
                          borderRadius: '6px',
                          background: 'rgba(59, 130, 246, 0.16)',
                          border: '1px solid rgba(59, 130, 246, 0.4)',
                          color: '#e2e8f0',
                          fontWeight: 600,
                        }}
                      >
                        {i + 1}. {etapa}
                      </span>
                      {i < linea.etapas.length - 1 && <span style={{ color: '#fbbf24', fontWeight: 700 }}>➔</span>}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Bloque de firmas */}
        <div
          data-flujo-bloque="firmas"
          style={{
            marginTop: '1.15rem',
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: '1.1rem',
          }}
        >
          <div style={{ padding: '.9rem', borderRadius: '10px', background: '#111827', border: '1px solid rgba(148,163,184,0.28)', textAlign: 'center' }}>
            <div style={{ fontSize: '.72rem', fontWeight: 700, color: '#94a3b8', letterSpacing: '.05em', marginBottom: '2rem' }}>
              ELABORADO POR:
            </div>
            <div style={{ borderTop: '1px solid rgba(148,163,184,0.45)', paddingTop: '.42rem', fontSize: '.8rem', fontWeight: 700, color: '#f8fafc' }}>
              Sociedad Mercantil GOLDEN TOUCH 1127, C.A.
            </div>
            <div style={{ fontSize: '.74rem', color: '#94a3b8', marginTop: '.15rem' }}>RIF: J-50129993-5</div>
          </div>

          <div style={{ padding: '.9rem', borderRadius: '10px', background: '#111827', border: '1px solid rgba(148,163,184,0.28)', textAlign: 'center' }}>
            <div style={{ fontSize: '.72rem', fontWeight: 700, color: '#94a3b8', letterSpacing: '.05em', marginBottom: '2rem' }}>
              REVISADO Y APROBADO POR (REPRESENTANTE LEGAL):
            </div>
            <div style={{ borderTop: '1px solid rgba(148,163,184,0.45)', paddingTop: '.42rem', fontSize: '.8rem', fontWeight: 700, color: '#f8fafc' }}>
              Orlando Simón Molina Chacón
            </div>
            <div style={{ fontSize: '.74rem', color: '#94a3b8', marginTop: '.15rem' }}>
              C.I. N° V-13.847.053 | Director / Representante Legal
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '.85rem' }}>
      {/* Barra superior: solo 2 botones (ambos pasan por Vista Previa) + controles interactivos */}
      <div className="card" style={{ padding: '.85rem 1.1rem', display: 'grid', gap: '.75rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.75rem', flexWrap: 'wrap' }}>
          <div className="muted" style={{ fontSize: '.86rem' }}>
            Documento oficial de proceso productivo y minero · <strong>GOLDEN TOUCH 1127, C.A.</strong>
          </div>
          <div style={{ display: 'flex', gap: '.45rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm btn-outline" onClick={() => void handleVistaPreviaImagen()} disabled={exportando !== null}>
              {exportando === 'png' ? '⏳ Generando imagen…' : '🖼 Vista previa Imagen (PNG)'}
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleVistaPreviaPdf()} disabled={exportando !== null}>
              {exportando === 'pdf' ? '⏳ Generando PDF…' : '📄 Vista previa / Imprimir PDF'}
            </button>
          </div>
        </div>

        {/* Controles interactivos de exploración */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.6rem', flexWrap: 'wrap', paddingTop: '.6rem', borderTop: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap' }}>
            {MACRO_FASES.map((mf) => (
              <button
                key={mf.id}
                type="button"
                className={`btn btn-xs ${macroFiltro === mf.id ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setMacroFiltro(mf.id)}
              >
                {mf.icono} {mf.label}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: '.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ display: 'inline-flex', gap: '.25rem', marginRight: '.25rem' }}>
              <button
                type="button"
                className={`btn btn-xs ${vista === 'diagrama' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setVista('diagrama')}
                title="Diagrama de flujo por carriles con inspector interactivo"
              >
                📐 Diagrama de Flujo
              </button>
              <button
                type="button"
                className={`btn btn-xs ${vista === 'flujo' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setVista('flujo')}
                title="Flujo secuencial detallado"
              >
                🔀 Flujo detallado
              </button>
              <button
                type="button"
                className={`btn btn-xs ${vista === 'tarjetas' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setVista('tarjetas')}
                title="Resumen ejecutivo en cuadrícula de tarjetas"
              >
                🗂 Tarjetas
              </button>
            </div>
            <input
              type="search"
              className="input input-sm"
              style={{ width: '210px' }}
              placeholder="Buscar fase, equipo o dato…"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
            <button type="button" className="btn btn-xs btn-ghost" onClick={() => expandirTodos(true)}>
              Expandir todo
            </button>
            <button type="button" className="btn btn-xs btn-ghost" onClick={() => expandirTodos(false)}>
              Compactar
            </button>
          </div>
        </div>
      </div>

      {/* Vista interactiva en pantalla */}
      <div className="card" style={{ padding: '1rem', overflowX: 'auto', background: '#0b1220' }}>
        {renderContenido(false)}
      </div>

      {/* Lienzo oculto exclusivo para exportación completa sin filtros ni cortes */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: '-10000px',
          top: 0,
          width: '1040px',
          pointerEvents: 'none',
          opacity: 1,
        }}
      >
        <div ref={lienzoExportRef}>
          {renderContenido(true)}
        </div>
      </div>

      {/* Modal de vista previa de Imagen (PNG) con botón de descarga dentro */}
      {previewUrl && (
        <Modal
          title="🖼 Vista previa · Flujograma del Proceso (PNG)"
          size="xl"
          onClose={() => setPreviewUrl(null)}
          footer={
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '.5rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-ghost" onClick={() => setPreviewUrl(null)}>
                Cerrar
              </button>
              <a href={previewUrl} download={`${nombreBase}.png`} className="btn btn-primary" style={{ textDecoration: 'none' }}>
                ⬇ Descargar Imagen (PNG)
              </a>
            </div>
          }
        >
          <div style={{ padding: '.5rem', background: '#070b14', textAlign: 'center', borderRadius: '8px' }}>
            <img
              src={previewUrl}
              alt="Vista previa flujograma del proceso"
              style={{ maxWidth: '100%', height: 'auto', borderRadius: '8px', border: '1px solid var(--border)' }}
            />
          </div>
        </Modal>
      )}
    </div>
  );
}
