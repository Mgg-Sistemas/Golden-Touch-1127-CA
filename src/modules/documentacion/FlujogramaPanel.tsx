/* ============================================================
   Golden Touch · Documentación · Flujograma del Proceso de la Actividad
   Explotación, beneficio y comercialización de Óxido de Estaño
   (Casiterita - SnO₂). Con vista previa y descarga en Imagen (PNG) y PDF.
   ============================================================ */
import { useRef, useState } from 'react';
import { toast } from '@/shared/ui/Toast';
import { previewPdf } from '@/shared/lib/reportePreview';

type TipoPaso = 'inicio' | 'proceso' | 'decision' | 'documento' | 'fin';

interface PasoFlujograma {
  etiqueta: string;
  titulo: string;
  tipo: TipoPaso;
  puntos: string[];
  ramas?: {
    ramaA: { titulo: string; detalle: string };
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

const PASOS: PasoFlujograma[] = [
  {
    etiqueta: 'INICIO · FASES 1 Y 2',
    titulo: 'EXPLORACIÓN GEOLÓGICA-GEOFÍSICA, TOPOGRAFÍA Y PERMISOLOGÍA AMBIENTAL',
    tipo: 'inicio',
    puntos: [
      'Levantamiento topográfico (GNSS diferencial / Fotogrametría VANT en 249,72 ha) y red de 24 picas (25,11 km).',
      'Prospección geoquímica por calicatas (1x1x1 m, malla 100x100 m) y 82 perfiles de Tomografía Eléctrica Dipolo-Dipolo (ERT/IP).',
      'Tramitación y cumplimiento de Autorizaciones Ambientales (AOT / AARN) ante el MINEC y Alianza Estratégica con la CVM.',
    ],
  },
  {
    etiqueta: 'PROCESO 1 · FASE 3',
    titulo: 'ACONDICIONAMIENTO DEL ÁREA, VIALIDAD Y REMOCIÓN DE CAPA VEGETAL',
    tipo: 'proceso',
    puntos: [
      'Deforestación controlada y remoción de capa vegetal o episuelo (espesor de 20 a 50 cm) con resguardo en el Patio de Disposición de Episuelo y Restos Vegetales para posterior restauración ambiental.',
      'Acondicionamiento y patroleo de 2 vías de acceso y acarreo interno (3,5 km y 1,4 km; ancho 6 m) y cunetas de drenaje.',
      'Instalación de infraestructura de apoyo: área de transformadores, tráiler oficina, dormitorios, comedor, depósito y tanques.',
    ],
  },
  {
    etiqueta: 'PROCESO 2 · FASES 4 Y 5',
    titulo: 'EXPLOTACIÓN (EXTRACCIÓN) Y ACARREO DE MATERIAL PRIMARIO DE CASITERITA',
    tipo: 'proceso',
    puntos: [
      'Explotación de Óxido de Estaño (Casiterita de aluvión y veta en pegmatitas/cuarzo-monzonita) mediante método de Mediana Minería a Cielo Abierto y Subterránea.',
      'Remoción y disposición de material estéril hacia el Área de Escombrera autorizada.',
      'Carga y acarreo interno del material primario mineralizado (con Payloader Volvo 220, Excavadoras Jumbo Volvo 240 / Komatsu 220 CL, Tractor D9R y Camión Articulado Volvo) hacia el Patio de Acopio de Material Primario.',
    ],
  },
  {
    etiqueta: 'PROCESO 3 · FASE 6',
    titulo: 'ALIMENTACIÓN, TRITURACIÓN Y MOLIENDA PRIMARIA (ÁREA DE PLANTA: 1.600 m²)',
    tipo: 'proceso',
    puntos: [
      'Ingreso del material mineralizado en roca y piedras (>= 50 mm) al sector de Trituración y Molienda (540 m²).',
      'Reducción granulométrica en Trituradora y Molino de Mandíbula / Varillas para liberar los cristales de Casiterita (SnO₂), controlando la friabilidad del mineral para evitar el exceso de finos.',
    ],
  },
  {
    etiqueta: 'PROCESO 4 · FASE 6',
    titulo: 'CRIBADO Y CLASIFICACIÓN GRANULOMÉTRICA',
    tipo: 'proceso',
    puntos: [
      'Paso del material triturado (o material aluvional directo) por cribadores con mallas de distinta abertura.',
      'Separación de partículas en fracciones de tamaño homogéneo (gruesos y finos) para optimizar la recuperación gravimétrica.',
    ],
  },
  {
    etiqueta: 'PROCESO 5 · FASE 6',
    titulo: 'CONCENTRACIÓN GRAVIMÉTRICA (SEPARADORES JIGS / LAVADORAS JIM Y MESAS VIBRADORAS)',
    tipo: 'proceso',
    puntos: [
      'Separación física por diferencia de densidad (alta densidad de la Casiterita SnO₂ frente a la ganga), libre de sustancias químicas prohibidas.',
      'Lavadoras Jigs equipadas con mallas de 2 mm de abertura: producción de concentrado inferior (+1 mm a -2 mm) y lechos de cama (+2 a 6 mm, +6 a 12 mm, +12 a 18 mm y +18 a 25 mm).',
      'Repaso y afinación gravimétrica en Mesas Vibradoras para capturar las partículas pesadas finas de Óxido de Estaño.',
    ],
  },
  {
    etiqueta: 'DECISIÓN · CONTROL DE FLUJO',
    titulo: '¿CLASIFICACIÓN DE CORRIENTES SALIENTES DEL CIRCUITO GRAVIMÉTRICO?',
    tipo: 'decision',
    puntos: [],
    ramas: {
      ramaA: {
        titulo: 'RAMA A — Lodos y fluidos (< 1 mm / -1 mm) / Colas',
        detalle:
          'Se bombean directamente a la Tanquilla de Sedimentación y Drenaje 1 (369.650 E / 834.291 N) y a las Lagunas de Colas 1, 2 y 3 (369.452 E / 834.163 N) para decantación de sólidos y reciclaje/recirculación de agua hacia la planta.',
      },
      ramaB: {
        titulo: 'RAMA B — Pre-concentrado de minerales pesados (Casiterita + minerales asociados)',
        detalle: 'Continúa a la etapa de Secado y Separación Magnética / Electrostática de Alta Tensión.',
        conector: 'Pre-concentrado de Casiterita',
      },
    },
  },
  {
    etiqueta: 'PROCESO 6 · FASE 6',
    titulo: 'SECADO Y SEPARACIÓN MAGNÉTICA / ELECTROSTÁTICA DE ALTA TENSIÓN',
    tipo: 'proceso',
    puntos: [
      'Secado del pre-concentrado y alimentación al Separador Magnético y Electrostático por Bombardeo de Iones (tambor a 150-300 rpm, voltaje de 24 a 26 kV).',
      'Separación de minerales asociados presentes en el sector Peramanal (ilmenita, magnetita, hematita, óxidos de hierro-titanio y rutilo).',
      'Obtención de producto final: Concentrado de Casiterita (SnO₂) con pureza / ley comercial superior al 60% de Estaño.',
    ],
  },
  {
    etiqueta: 'DOCUMENTO · CONTROL CVM',
    titulo: 'CUANTIFICACIÓN, PESAJE, RESGUARDO Y COMERCIALIZACIÓN',
    tipo: 'documento',
    puntos: [
      'Pesaje, muestreo de ley, envasado e identificación por lotes del concentrado de Óxido de Estaño.',
      'Asiento obligatorio en el Libro de Control de Producción CVM, liquidación de alícuotas/regalías y emisión de Guía de Movilización.',
      'Traslado y resguardo en sede administrativa (Urb. Villa Granada, Puerto Ordaz) para comercialización/exportación bajo Alianza Estratégica CVM.',
    ],
  },
  {
    etiqueta: 'FIN · FASE 7',
    titulo: 'CIERRE DE MINA, DESMANTELAMIENTO Y RECUPERACIÓN AMBIENTAL PROGRESIVA',
    tipo: 'fin',
    puntos: [
      'Reconformación geomorfológica de frentes intervenidos, reposición del episuelo almacenado y reforestación con especies autóctonas producidas en el Vivero del Proyecto (Coord. UTM: 369.546 E / 834.183 N).',
    ],
  },
];

const LINEAS_SINTESIS = [
  {
    nombre: 'Línea 1 (Material Aluvional)',
    etapas: ['Cribado', 'Jigging (Lavadoras Jim)', 'Mesas Vibradoras', 'Concentración Magnética'],
  },
  {
    nombre: 'Línea 2 (Material de Veta / Roca Primaria)',
    etapas: ['Trituración y Molienda', 'Cribado', 'Jigging (Lavadoras Jim)', 'Mesas Vibradoras', 'Concentración Magnética'],
  },
];

const ESTILO_TIPO: Record<TipoPaso, { border: string; headerBg: string; badgeBg: string; text: string }> = {
  inicio: {
    border: 'rgba(245, 158, 11, 0.72)',
    headerBg: 'linear-gradient(135deg, rgba(245, 158, 11, 0.25), rgba(217, 119, 6, 0.14))',
    badgeBg: 'rgba(245, 158, 11, 0.2)',
    text: '#fbbf24',
  },
  proceso: {
    border: 'rgba(59, 130, 246, 0.5)',
    headerBg: 'linear-gradient(135deg, rgba(59, 130, 246, 0.2), rgba(37, 99, 235, 0.1))',
    badgeBg: 'rgba(59, 130, 246, 0.18)',
    text: '#60a5fa',
  },
  decision: {
    border: 'rgba(168, 85, 247, 0.65)',
    headerBg: 'linear-gradient(135deg, rgba(168, 85, 247, 0.24), rgba(126, 34, 206, 0.12))',
    badgeBg: 'rgba(168, 85, 247, 0.2)',
    text: '#c084fc',
  },
  documento: {
    border: 'rgba(16, 185, 129, 0.55)',
    headerBg: 'linear-gradient(135deg, rgba(16, 185, 129, 0.22), rgba(5, 150, 105, 0.1))',
    badgeBg: 'rgba(16, 185, 129, 0.18)',
    text: '#34d399',
  },
  fin: {
    border: 'rgba(20, 184, 166, 0.65)',
    headerBg: 'linear-gradient(135deg, rgba(20, 184, 166, 0.24), rgba(13, 148, 136, 0.12))',
    badgeBg: 'rgba(20, 184, 166, 0.2)',
    text: '#2dd4bf',
  },
};

export function FlujogramaPanel() {
  const lienzoRef = useRef<HTMLDivElement | null>(null);
  const [exportando, setExportando] = useState<'png' | 'pdf' | 'preview' | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const capturarCanvas = async () => {
    const el = lienzoRef.current;
    if (!el) throw new Error('Lienzo del flujograma no disponible.');
    const html2canvas = (await import('html2canvas')).default;
    const ancho = Math.max(el.scrollWidth, el.offsetWidth, 900);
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

  const handleVistaPrevia = async () => {
    setExportando('preview');
    try {
      const canvas = await capturarCanvas();
      setPreviewUrl(canvas.toDataURL('image/png'));
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar la vista previa', 'error');
    } finally {
      setExportando(null);
    }
  };

  const handleDescargarImagen = async () => {
    setExportando('png');
    try {
      const canvas = await capturarCanvas();
      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `${nombreBase}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo descargar la imagen', 'error');
    } finally {
      setExportando(null);
    }
  };

  const handleDescargarPdf = async () => {
    setExportando('pdf');
    try {
      const canvas = await capturarCanvas();
      const { jsPDF } = await import('jspdf');

      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      const margen = 6;
      const dispW = pageW - margen * 2;
      const dispH = pageH - margen * 2;

      // Dividir en páginas A4 respetando los límites de cada bloque (sin cortar tarjetas)
      const pxPorMm = canvas.width / dispW;
      const altoPaginaPx = Math.floor(dispH * pxPorMm);
      const el = lienzoRef.current!;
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Barra de acciones */}
      <div className="card" style={{ padding: '.85rem 1.1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.75rem', flexWrap: 'wrap' }}>
        <div className="muted" style={{ fontSize: '.86rem' }}>
          Documento oficial de proceso productivo y minero · <strong>GOLDEN TOUCH 1127, C.A.</strong>
        </div>
        <div style={{ display: 'flex', gap: '.45rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => void handleVistaPrevia()} disabled={exportando !== null}>
            {exportando === 'preview' ? '⏳ Generando…' : '👁 Vista previa'}
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => void handleDescargarImagen()} disabled={exportando !== null}>
            {exportando === 'png' ? '⏳ PNG…' : '🖼 Descargar Imagen (PNG)'}
          </button>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleDescargarPdf()} disabled={exportando !== null}>
            {exportando === 'pdf' ? '⏳ PDF…' : '📄 Descargar / Imprimir PDF'}
          </button>
        </div>
      </div>

      {/* Lienzo del flujograma */}
      <div className="card" style={{ padding: '1rem', overflowX: 'auto', background: '#0b1220' }}>
        <div
          ref={lienzoRef}
          style={{
            maxWidth: '1040px',
            minWidth: '760px',
            margin: '0 auto',
            padding: '1.5rem 1.75rem',
            background: '#0b1220',
            color: '#f8fafc',
            borderRadius: '12px',
          }}
        >
          {/* Encabezado oficial */}
          <div
            data-flujo-bloque="header"
            style={{
              padding: '1.1rem 1.25rem',
              borderRadius: '12px',
              background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.16), rgba(15, 23, 42, 0.92))',
              border: '1.5px solid rgba(245, 158, 11, 0.6)',
              marginBottom: '1.35rem',
            }}
          >
            <div style={{ textAlign: 'center', marginBottom: '1rem' }}>
              <div style={{ fontSize: '.76rem', fontWeight: 700, letterSpacing: '.12em', color: '#fbbf24', textTransform: 'uppercase' }}>
                SOCIEDAD MERCANTIL GOLDEN TOUCH 1127, C.A. · SISTEMA DE GESTIÓN DOCUMENTAL
              </div>
              <h2 style={{ margin: '.25rem 0 .2rem', fontSize: '1.4rem', fontWeight: 800, color: '#f8fafc' }}>
                FLUJOGRAMA DEL PROCESO DE LA ACTIVIDAD
              </h2>
              <div style={{ fontSize: '.92rem', fontWeight: 600, color: '#e2e8f0' }}>
                EXPLOTACIÓN, BENEFICIO Y COMERCIALIZACIÓN DE ÓXIDO DE ESTAÑO (CASITERITA - SnO₂)
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: '.5rem .85rem',
                paddingTop: '.85rem',
                borderTop: '1px solid rgba(245, 158, 11, 0.35)',
                fontSize: '.8rem',
              }}
            >
              {FICHA_TECNICA.map((item) => (
                <div key={item.label} style={{ background: 'rgba(15, 23, 42, 0.72)', padding: '.45rem .65rem', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.18)' }}>
                  <span style={{ color: '#fbbf24', fontWeight: 700 }}>{item.label}: </span>
                  <span style={{ color: '#f1f5f9' }}>{item.valor}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Secuencia vertical de fases */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0 }}>
            {PASOS.map((paso, idx) => {
              const st = ESTILO_TIPO[paso.tipo];
              const esUltimo = idx === PASOS.length - 1;
              return (
                <div key={paso.etiqueta} data-flujo-bloque={`paso-${idx}`} style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div
                    style={{
                      width: '100%',
                      background: '#111827',
                      border: `1.5px solid ${st.border}`,
                      borderRadius: '12px',
                      overflow: 'hidden',
                      boxShadow: '0 6px 18px rgba(0, 0, 0, 0.28)',
                    }}
                  >
                    <div
                      style={{
                        padding: '.6rem .95rem',
                        background: st.headerBg,
                        borderBottom: `1px solid ${st.border}`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '.6rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span
                        style={{
                          fontSize: '.72rem',
                          fontWeight: 800,
                          letterSpacing: '.06em',
                          padding: '.18rem .55rem',
                          borderRadius: '999px',
                          background: st.badgeBg,
                          color: st.text,
                        }}
                      >
                        {paso.etiqueta}
                      </span>
                      <span style={{ fontWeight: 800, fontSize: '.94rem', color: '#f8fafc', flex: '1 1 320px' }}>
                        {paso.titulo}
                      </span>
                    </div>

                    <div style={{ padding: '.75rem 1rem' }}>
                      {paso.puntos.length > 0 && (
                        <ul style={{ margin: 0, paddingLeft: '1.15rem', display: 'flex', flexDirection: 'column', gap: '.38rem', fontSize: '.84rem', color: '#e2e8f0', lineHeight: 1.42 }}>
                          {paso.puntos.map((pt) => (
                            <li key={pt}>{pt}</li>
                          ))}
                        </ul>
                      )}

                      {paso.ramas && (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '.85rem' }}>
                          <div
                            style={{
                              padding: '.7rem .85rem',
                              borderRadius: '9px',
                              background: 'rgba(244, 63, 94, 0.09)',
                              border: '1px solid rgba(244, 63, 94, 0.45)',
                            }}
                          >
                            <div style={{ fontWeight: 800, fontSize: '.82rem', color: '#fb7185', marginBottom: '.3rem' }}>
                              {paso.ramas.ramaA.titulo}
                            </div>
                            <div style={{ fontSize: '.82rem', color: '#e2e8f0', lineHeight: 1.4 }}>
                              {paso.ramas.ramaA.detalle}
                            </div>
                          </div>

                          <div
                            style={{
                              padding: '.7rem .85rem',
                              borderRadius: '9px',
                              background: 'rgba(16, 185, 129, 0.1)',
                              border: '1px solid rgba(16, 185, 129, 0.45)',
                            }}
                          >
                            <div style={{ fontWeight: 800, fontSize: '.82rem', color: '#34d399', marginBottom: '.3rem' }}>
                              {paso.ramas.ramaB.titulo}
                            </div>
                            <div style={{ fontSize: '.82rem', color: '#e2e8f0', lineHeight: 1.4 }}>
                              {paso.ramas.ramaB.detalle}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {!esUltimo && (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', margin: '.15rem 0' }}>
                      <div style={{ width: '2px', height: '14px', background: 'rgba(245, 158, 11, 0.65)' }} />
                      {paso.ramas && (
                        <span style={{ fontSize: '.72rem', fontWeight: 700, color: '#34d399', padding: '.1rem .55rem', borderRadius: '999px', background: 'rgba(16, 185, 129, 0.14)', border: '1px solid rgba(16, 185, 129, 0.35)', margin: '.15rem 0' }}>
                          ▼ {paso.ramas.ramaB.conector} ▼
                        </span>
                      )}
                      <div style={{ color: '#fbbf24', fontSize: '.9rem', lineHeight: 1 }}>▼</div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Síntesis de líneas de procesamiento */}
          <div
            data-flujo-bloque="sintesis"
            style={{
              marginTop: '1.35rem',
              padding: '1rem 1.15rem',
              borderRadius: '12px',
              background: '#111827',
              border: '1.5px solid rgba(245, 158, 11, 0.48)',
            }}
          >
            <div style={{ fontSize: '.86rem', fontWeight: 800, color: '#fbbf24', marginBottom: '.75rem', letterSpacing: '.04em' }}>
              SÍNTESIS DE LÍNEAS DE PROCESAMIENTO
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '.65rem' }}>
              {LINEAS_SINTESIS.map((linea) => (
                <div key={linea.nombre} style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap', fontSize: '.8rem' }}>
                  <strong style={{ minWidth: '235px', color: '#f8fafc' }}>{linea.nombre}:</strong>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '.35rem', flexWrap: 'wrap' }}>
                    {linea.etapas.map((etapa, i) => (
                      <span key={etapa} style={{ display: 'inline-flex', alignItems: 'center', gap: '.35rem' }}>
                        <span
                          style={{
                            padding: '.22rem .55rem',
                            borderRadius: '6px',
                            background: 'rgba(59, 130, 246, 0.16)',
                            border: '1px solid rgba(59, 130, 246, 0.4)',
                            color: '#e2e8f0',
                            fontWeight: 600,
                          }}
                        >
                          {etapa}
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
              marginTop: '1.35rem',
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: '1.25rem',
            }}
          >
            <div style={{ padding: '1rem', borderRadius: '10px', background: '#111827', border: '1px solid rgba(148,163,184,0.28)', textAlign: 'center' }}>
              <div style={{ fontSize: '.74rem', fontWeight: 700, color: '#94a3b8', letterSpacing: '.05em', marginBottom: '2.1rem' }}>
                ELABORADO POR:
              </div>
              <div style={{ borderTop: '1px solid rgba(148,163,184,0.45)', paddingTop: '.45rem', fontSize: '.82rem', fontWeight: 700, color: '#f8fafc' }}>
                Sociedad Mercantil GOLDEN TOUCH 1127, C.A.
              </div>
              <div style={{ fontSize: '.76rem', color: '#94a3b8', marginTop: '.15rem' }}>RIF: J-50129993-5</div>
            </div>

            <div style={{ padding: '1rem', borderRadius: '10px', background: '#111827', border: '1px solid rgba(148,163,184,0.28)', textAlign: 'center' }}>
              <div style={{ fontSize: '.74rem', fontWeight: 700, color: '#94a3b8', letterSpacing: '.05em', marginBottom: '2.1rem' }}>
                REVISADO Y APROBADO POR (REPRESENTANTE LEGAL):
              </div>
              <div style={{ borderTop: '1px solid rgba(148,163,184,0.45)', paddingTop: '.45rem', fontSize: '.82rem', fontWeight: 700, color: '#f8fafc' }}>
                Orlando Simón Molina Chacón
              </div>
              <div style={{ fontSize: '.76rem', color: '#94a3b8', marginTop: '.15rem' }}>
                C.I. N° V-13.847.053 | Director / Representante Legal
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Modal de vista previa */}
      {previewUrl && (
        <div className="modal-backdrop" onClick={() => setPreviewUrl(null)}>
          <div className="modal" style={{ maxWidth: '94vw', width: '1080px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.75rem', flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0 }}>👁 Vista previa · Flujograma del Proceso de la Actividad</h3>
              <div style={{ display: 'flex', gap: '.45rem', flexWrap: 'wrap' }}>
                <a href={previewUrl} download={`${nombreBase}.png`} className="btn btn-sm btn-primary" style={{ textDecoration: 'none' }}>
                  ⬇ Descargar Imagen (PNG)
                </a>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setPreviewUrl(null); void handleDescargarPdf(); }}>
                  📄 Descargar / Imprimir PDF
                </button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setPreviewUrl(null)}>✕</button>
              </div>
            </div>
            <div style={{ padding: '1rem', maxHeight: '78vh', overflow: 'auto', background: '#070b14', textAlign: 'center' }}>
              <img
                src={previewUrl}
                alt="Vista previa flujograma del proceso"
                style={{ maxWidth: '100%', height: 'auto', borderRadius: '8px', border: '1px solid var(--border)' }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
