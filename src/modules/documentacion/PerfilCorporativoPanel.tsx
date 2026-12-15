/* ============================================================
   Golden Touch · Documentación · Perfil Corporativo Ejecutivo
   Diseño ejecutivo de dossier institucional basado exclusivamente
   en la información corporativa recopilada (SIN info de contacto).
   Permite seleccionar y exportar todo el perfil o secciones
   puntuales (ej. solo Visión) con vista previa fiel en PNG y PDF.
   ============================================================ */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { EMPRESA_NOMBRE, EMPRESA_RIF } from '@/shared/lib/empresa';
import { loadLogoDataUrl } from '@/shared/lib/pdfLogo';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import {
  ALIANZAS_ESTRATEGICAS,
  CADENA_PURETRACER,
  CUMPLIMIENTO_RESUMEN,
  ETAPAS_MINERIA,
  INDICADORES_TRAYECTORIA,
  LINEAS_NEGOCIO,
  PILARES_CORPORATIVOS,
  SECCIONES_PERFIL_META,
  TEXTO_QUIENES_SOMOS,
  TEXTO_VISION,
  exportarElementoImagen,
  exportarPerfilCorporativoPdf,
  generarPreviewElementoImagen,
  type SeccionPerfilId,
} from './perfilCorporativoExport';

type TemaFicha = 'claro' | 'oscuro';

const TODAS_LAS_SECCIONES: SeccionPerfilId[] = SECCIONES_PERFIL_META.map((s) => s.id);

export function PerfilCorporativoPanel() {
  const fichaRef = useRef<HTMLDivElement | null>(null);
  const seccionRefs = useRef<Partial<Record<SeccionPerfilId, HTMLElement | null>>>({});

  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [tema, setTema] = useState<TemaFicha>('claro');
  const [seleccionadas, setSeleccionadas] = useState<SeccionPerfilId[]>(TODAS_LAS_SECCIONES);
  const [exportando, setExportando] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewNombre, setPreviewNombre] = useState<string>('Perfil_Corporativo_GT');

  useEffect(() => {
    let vivo = true;
    loadLogoDataUrl()
      .then((url) => { if (vivo) setLogoUrl(url); })
      .catch(() => { /* logo opcional */ });
    return () => { vivo = false; };
  }, []);

  const esClaro = tema === 'claro';
  const fondoHex = esClaro ? '#ffffff' : '#0b1220';

  const c = esClaro
    ? {
        paper: '#ffffff',
        surface: '#f8fafc',
        surfaceAlt: '#f1f5f9',
        highlight: '#fffbeb',
        text: '#0f172a',
        muted: '#475569',
        border: '#e2e8f0',
        accent: '#b45309',
        accentBar: '#d97706',
        highlightBorder: '#fcd34d',
        badgeBg: '#fef3c7',
      }
    : {
        paper: '#0b1220',
        surface: '#111827',
        surfaceAlt: '#1e293b',
        highlight: 'rgba(245, 158, 11, 0.08)',
        text: '#f8fafc',
        muted: '#94a3b8',
        border: 'rgba(148, 163, 184, 0.22)',
        accent: '#fbbf24',
        accentBar: '#f59e0b',
        highlightBorder: 'rgba(245, 158, 11, 0.42)',
        badgeBg: 'rgba(245, 158, 11, 0.16)',
      };

  const fechaStr = new Date().toISOString().slice(0, 10);
  const baseArchivo = `Perfil_Corporativo_GT_${fechaStr}`;

  const setSeccionRef = (id: SeccionPerfilId) => (el: HTMLElement | null) => {
    seccionRefs.current[id] = el;
  };

  const toggleSeccion = (id: SeccionPerfilId) => {
    setSeleccionadas((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) {
          toast('Debe quedar al menos una sección seleccionada.', 'error');
          return prev;
        }
        return prev.filter((x) => x !== id);
      }
      return TODAS_LAS_SECCIONES.filter((x) => x === id || prev.includes(x));
    });
  };

  const seccionesActivas = useMemo(
    () => TODAS_LAS_SECCIONES.filter((id) => seleccionadas.includes(id)),
    [seleccionadas],
  );

  const estaActiva = (id: SeccionPerfilId) => seleccionadas.includes(id);

  const ejecutar = async (clave: string, fn: () => Promise<void>) => {
    setExportando(clave);
    try {
      await fn();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar la exportación', 'error');
    } finally {
      setExportando(null);
    }
  };

  const abrirPreviewSeccionPng = (id: SeccionPerfilId, tituloSlug: string) => {
    const el = seccionRefs.current[id];
    if (!el) return;
    void ejecutar(`prev-${id}`, async () => {
      const url = await generarPreviewElementoImagen(el, fondoHex, 760);
      setPreviewNombre(`GT_${tituloSlug}_${fechaStr}`);
      setPreviewUrl(url);
    });
  };

  const descargarSeccionPng = (id: SeccionPerfilId, tituloSlug: string) => {
    const el = seccionRefs.current[id];
    if (!el) return;
    void ejecutar(`png-${id}`, () =>
      exportarElementoImagen(el, fondoHex, `GT_${tituloSlug}_${fechaStr}.png`, 760),
    );
  };

  const descargarSeccionPdf = (id: SeccionPerfilId, titulo: string, tituloSlug: string) => {
    void ejecutar(`pdf-${id}`, () =>
      exportarPerfilCorporativoPdf([id], `GT_${tituloSlug}_${fechaStr}.pdf`, titulo.toUpperCase()),
    );
  };

  const renderCabeceraSeccion = (
    id: SeccionPerfilId,
    numero: string,
    titulo: string,
    slug: string,
    etiqueta: string,
  ): ReactNode => (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        gap: '.75rem',
        marginBottom: '.75rem',
        flexWrap: 'wrap',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '.65rem' }}>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '30px',
            height: '30px',
            borderRadius: '8px',
            background: c.badgeBg,
            border: `1px solid ${c.highlightBorder}`,
            color: c.accent,
            fontSize: '.78rem',
            fontWeight: 800,
            flexShrink: 0,
          }}
        >
          {numero}
        </span>
        <div>
          <div
            style={{
              fontSize: '.67rem',
              fontWeight: 800,
              letterSpacing: '.1em',
              textTransform: 'uppercase',
              color: c.accent,
            }}
          >
            {etiqueta}
          </div>
          <h3 style={{ margin: '.1rem 0 0', fontSize: '1.08rem', fontWeight: 800, color: c.text }}>
            {titulo}
          </h3>
        </div>
      </div>

      <div data-export-ignore="true" style={{ display: 'flex', gap: '.3rem', flexShrink: 0 }}>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          style={{ padding: '.2rem .48rem', fontSize: '.73rem' }}
          disabled={exportando !== null}
          onClick={() => abrirPreviewSeccionPng(id, slug)}
          title={`Vista previa PNG de "${titulo}"`}
        >
          {exportando === `prev-${id}` ? '⏳' : '👁'}
        </button>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          style={{ padding: '.2rem .5rem', fontSize: '.73rem' }}
          disabled={exportando !== null}
          onClick={() => descargarSeccionPng(id, slug)}
          title={`Descargar solo "${titulo}" en PNG`}
        >
          {exportando === `png-${id}` ? '⏳' : '🖼 PNG'}
        </button>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          style={{ padding: '.2rem .5rem', fontSize: '.73rem' }}
          disabled={exportando !== null}
          onClick={() => descargarSeccionPdf(id, titulo, slug)}
          title={`Vista previa / PDF solo de "${titulo}"`}
        >
          {exportando === `pdf-${id}` ? '⏳' : '📄 PDF'}
        </button>
      </div>
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Barra de control ejecutiva: tema, filtros por sección y exportación */}
      <div className="card" style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '.85rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '.6rem', flexWrap: 'wrap' }}>
            <span className="muted" style={{ fontSize: '.84rem', fontWeight: 600 }}>Presentación:</span>
            <div className="view-toggle" role="group" aria-label="Tema del documento" style={{ margin: 0 }}>
              <button type="button" className={tema === 'claro' ? 'active' : ''} onClick={() => setTema('claro')}>
                ☀ Ejecutivo Claro
              </button>
              <button type="button" className={tema === 'oscuro' ? 'active' : ''} onClick={() => setTema('oscuro')}>
                🌙 Ejecutivo Oscuro
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '.45rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              disabled={exportando !== null}
              onClick={() => {
                if (!fichaRef.current) return;
                void ejecutar('preview-all', async () => {
                  const url = await generarPreviewElementoImagen(fichaRef.current!, fondoHex, 960);
                  setPreviewNombre(baseArchivo);
                  setPreviewUrl(url);
                });
              }}
            >
              {exportando === 'preview-all' ? '⏳ Generando…' : '👁 Vista previa PNG'}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              disabled={exportando !== null}
              onClick={() => {
                if (!fichaRef.current) return;
                void ejecutar('png-all', () =>
                  exportarElementoImagen(fichaRef.current!, fondoHex, `${baseArchivo}.png`, 960),
                );
              }}
            >
              {exportando === 'png-all' ? '⏳ PNG…' : `🖼 Descargar PNG (${seccionesActivas.length})`}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={exportando !== null}
              onClick={() =>
                void ejecutar('pdf-all', () =>
                  exportarPerfilCorporativoPdf(
                    seccionesActivas,
                    `${baseArchivo}.pdf`,
                    seccionesActivas.length === TODAS_LAS_SECCIONES.length
                      ? 'DOSSIER COMPLETO'
                      : `${seccionesActivas.length} SECCIÓN(ES)`,
                  ),
                )
              }
            >
              {exportando === 'pdf-all' ? '⏳ PDF…' : `📄 Vista previa / PDF (${seccionesActivas.length})`}
            </button>
          </div>
        </div>

        {/* Selector puntual de secciones */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '.4rem', flexWrap: 'wrap', paddingTop: '.65rem', borderTop: '1px solid var(--border)' }}>
          <span className="muted" style={{ fontSize: '.78rem', fontWeight: 600, marginRight: '.2rem' }}>
            Secciones a incluir:
          </span>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            style={{ padding: '.2rem .55rem', fontSize: '.75rem' }}
            onClick={() => setSeleccionadas(TODAS_LAS_SECCIONES)}
          >
            Todo el perfil
          </button>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            style={{ padding: '.2rem .55rem', fontSize: '.75rem' }}
            onClick={() => setSeleccionadas(['vision'])}
          >
            Solo Visión
          </button>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            style={{ padding: '.2rem .55rem', fontSize: '.75rem' }}
            onClick={() => setSeleccionadas(['quienes_somos', 'vision'])}
          >
            Quiénes Somos + Visión
          </button>
          <span className="muted" style={{ margin: '0 .15rem' }}>|</span>
          {SECCIONES_PERFIL_META.map((sec) => {
            const on = estaActiva(sec.id);
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => toggleSeccion(sec.id)}
                style={{
                  padding: '.22rem .6rem',
                  borderRadius: '999px',
                  fontSize: '.74rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  border: `1px solid ${on ? 'rgba(245, 158, 11, 0.55)' : 'var(--border)'}`,
                  background: on ? 'rgba(245, 158, 11, 0.16)' : 'transparent',
                  color: on ? '#fbbf24' : 'var(--muted)',
                }}
              >
                {on ? '✓ ' : ''}{sec.numero}. {sec.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Documento Ejecutivo Exportable (sin margin:auto en fichaRef para captura limpia) */}
      <div style={{ maxWidth: '980px', width: '100%', margin: '0 auto' }}>
        <div
          ref={fichaRef}
          style={{
            width: '100%',
            padding: '2.1rem 2.3rem',
            background: c.paper,
            color: c.text,
            border: `1px solid ${c.border}`,
            borderRadius: '14px',
            boxShadow: '0 14px 36px rgba(0, 0, 0, 0.18)',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
            boxSizing: 'border-box',
          }}
        >
          {/* Membrete Ejecutivo */}
          <header
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '1rem',
              flexWrap: 'wrap',
              paddingBottom: '1.15rem',
              borderBottom: `3px solid ${c.accentBar}`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              {logoUrl && (
                <img
                  src={logoUrl}
                  alt={EMPRESA_NOMBRE}
                  style={{
                    width: '62px',
                    height: '62px',
                    objectFit: 'contain',
                    borderRadius: '10px',
                    border: `1px solid ${c.border}`,
                    background: '#ffffff',
                    padding: '3px',
                  }}
                />
              )}
              <div>
                <div
                  style={{
                    fontSize: '.72rem',
                    fontWeight: 800,
                    letterSpacing: '.14em',
                    textTransform: 'uppercase',
                    color: c.accent,
                  }}
                >
                  PERFIL CORPORATIVO · DOSSIER INSTITUCIONAL
                </div>
                <h2 style={{ margin: '.18rem 0 0', fontSize: '1.55rem', fontWeight: 800, letterSpacing: '-.015em', color: c.text }}>
                  {EMPRESA_NOMBRE}
                </h2>
                <div style={{ fontSize: '.82rem', color: c.muted, marginTop: '.2rem' }}>
                  RIF: <strong style={{ color: c.text }}>{EMPRESA_RIF}</strong> · Ciudad Guayana, Estado Bolívar, Venezuela
                </div>
              </div>
            </div>

            <div
              style={{
                padding: '.6rem .95rem',
                borderRadius: '10px',
                background: c.highlight,
                border: `1px solid ${c.highlightBorder}`,
                textAlign: 'right',
                fontSize: '.78rem',
              }}
            >
              <div style={{ fontWeight: 800, color: c.accent, letterSpacing: '.04em' }}>
                MARCO LEGAL CVM
              </div>
              <div style={{ color: c.text, fontWeight: 700, marginTop: '.12rem' }}>
                Minerales Estratégicos e Ingeniería
              </div>
              <div style={{ color: c.muted, fontSize: '.72rem', marginTop: '.12rem' }}>
                Emisión: {fechaStr}
              </div>
            </div>
          </header>

          {/* 01 · Quiénes Somos */}
          {estaActiva('quienes_somos') && (
            <section
              ref={setSeccionRef('quienes_somos')}
              style={{
                background: c.surface,
                border: `1px solid ${c.border}`,
                borderLeft: `4px solid ${c.accentBar}`,
                borderRadius: '10px',
                padding: '1.15rem 1.3rem',
              }}
            >
              {renderCabeceraSeccion('quienes_somos', '01', '¿Quiénes Somos?', 'Quienes_Somos', 'Identidad y Propósito')}
              <p style={{ margin: '0 0 .65rem', fontSize: '.93rem', lineHeight: 1.62, color: c.text }}>
                {TEXTO_QUIENES_SOMOS.intro}
              </p>
              <p style={{ margin: '0 0 .8rem', fontSize: '.91rem', lineHeight: 1.6, color: c.muted }}>
                {TEXTO_QUIENES_SOMOS.objeto}
              </p>
              <blockquote
                style={{
                  margin: '0 0 .8rem',
                  padding: '.75rem 1rem',
                  borderRadius: '8px',
                  background: c.highlight,
                  border: `1px solid ${c.highlightBorder}`,
                  fontSize: '.89rem',
                  lineHeight: 1.55,
                  fontStyle: 'italic',
                  color: c.text,
                }}
              >
                {TEXTO_QUIENES_SOMOS.cita}
              </blockquote>
              <div
                style={{
                  padding: '.65rem .85rem',
                  borderRadius: '8px',
                  background: c.paper,
                  border: `1px solid ${c.border}`,
                  fontSize: '.81rem',
                  color: c.muted,
                }}
              >
                <strong style={{ color: c.text }}>Domicilio Fiscal:</strong> {TEXTO_QUIENES_SOMOS.domicilio}
              </div>
            </section>
          )}

          {/* 02 · Qué Hacemos y Líneas de Negocio */}
          {estaActiva('que_hacemos') && (
            <section
              ref={setSeccionRef('que_hacemos')}
              style={{
                background: c.surface,
                border: `1px solid ${c.border}`,
                borderLeft: `4px solid ${c.accentBar}`,
                borderRadius: '10px',
                padding: '1.15rem 1.3rem',
              }}
            >
              {renderCabeceraSeccion('que_hacemos', '02', '¿Qué Hacemos? · Líneas de Negocio', 'Que_Hacemos', 'Portafolio Operativo')}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '.85rem' }}>
                {LINEAS_NEGOCIO.map((linea) => (
                  <div
                    key={linea.titulo}
                    style={{
                      background: c.paper,
                      border: `1px solid ${c.border}`,
                      borderRadius: '9px',
                      padding: '.9rem 1rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '.35rem',
                    }}
                  >
                    <div style={{ fontSize: '.71rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', color: c.accent }}>
                      {linea.subtitulo}
                    </div>
                    <div style={{ fontSize: '.95rem', fontWeight: 800, color: c.text }}>
                      {linea.titulo}
                    </div>
                    <p style={{ margin: 0, fontSize: '.84rem', lineHeight: 1.55, color: c.muted }}>
                      {linea.detalle}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 03 · Visión */}
          {estaActiva('vision') && (
            <section
              ref={setSeccionRef('vision')}
              style={{
                background: c.highlight,
                border: `1px solid ${c.highlightBorder}`,
                borderLeft: `4px solid ${c.accentBar}`,
                borderRadius: '10px',
                padding: '1.15rem 1.3rem',
              }}
            >
              {renderCabeceraSeccion('vision', '03', 'Visión Corporativa', 'Vision', 'Proyección Estratégica')}
              <p style={{ margin: 0, fontSize: '.96rem', lineHeight: 1.65, fontWeight: 500, color: c.text }}>
                {TEXTO_VISION}
              </p>
            </section>
          )}

          {/* 04 · Pilares Corporativos */}
          {estaActiva('pilares') && (
            <section
              ref={setSeccionRef('pilares')}
              style={{
                background: c.surface,
                border: `1px solid ${c.border}`,
                borderLeft: `4px solid ${c.accentBar}`,
                borderRadius: '10px',
                padding: '1.15rem 1.3rem',
              }}
            >
              {renderCabeceraSeccion('pilares', '04', 'Pilares Corporativos', 'Pilares_Corporativos', 'Principios de Gestión')}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '.75rem' }}>
                {PILARES_CORPORATIVOS.map((pilar, idx) => (
                  <div
                    key={pilar.titulo}
                    style={{
                      background: c.paper,
                      border: `1px solid ${c.border}`,
                      borderRadius: '9px',
                      padding: '.8rem .95rem',
                    }}
                  >
                    <div style={{ fontSize: '.86rem', fontWeight: 800, color: c.accent, marginBottom: '.25rem' }}>
                      {idx + 1}. {pilar.titulo}
                    </div>
                    <div style={{ fontSize: '.83rem', lineHeight: 1.5, color: c.muted }}>
                      {pilar.detalle}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 05 · Proceso, Trazabilidad y Cumplimiento */}
          {estaActiva('proceso_cumplimiento') && (
            <section
              ref={setSeccionRef('proceso_cumplimiento')}
              style={{
                background: c.surface,
                border: `1px solid ${c.border}`,
                borderLeft: `4px solid ${c.accentBar}`,
                borderRadius: '10px',
                padding: '1.15rem 1.3rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '.9rem',
              }}
            >
              {renderCabeceraSeccion(
                'proceso_cumplimiento',
                '05',
                'Proceso Minero, Trazabilidad y Cumplimiento',
                'Proceso_Trazabilidad_Cumplimiento',
                'Gobernanza y Cadena de Custodia',
              )}

              <div>
                <div style={{ fontSize: '.78rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.07em', color: c.muted, marginBottom: '.45rem' }}>
                  Proceso Minero Sostenible (6 Etapas)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '.6rem' }}>
                  {ETAPAS_MINERIA.map((etapa) => (
                    <div
                      key={etapa.paso}
                      style={{
                        background: c.paper,
                        border: `1px solid ${c.border}`,
                        borderRadius: '8px',
                        padding: '.65rem .8rem',
                      }}
                    >
                      <div style={{ fontSize: '.75rem', fontWeight: 800, color: c.accent }}>
                        ETAPA {etapa.paso}
                      </div>
                      <div style={{ fontSize: '.85rem', fontWeight: 700, color: c.text, marginTop: '.1rem' }}>
                        {etapa.titulo}
                      </div>
                      <div style={{ fontSize: '.79rem', lineHeight: 1.45, color: c.muted, marginTop: '.2rem' }}>
                        {etapa.detalle}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))', gap: '.75rem' }}>
                <div style={{ background: c.paper, border: `1px solid ${c.border}`, borderRadius: '8px', padding: '.8rem .95rem' }}>
                  <div style={{ fontSize: '.78rem', fontWeight: 800, color: c.accent, marginBottom: '.45rem' }}>
                    Cadena de Custodia PureTracer
                  </div>
                  <ol style={{ margin: 0, paddingLeft: '1.15rem', display: 'flex', flexDirection: 'column', gap: '.25rem', fontSize: '.82rem', color: c.text }}>
                    {CADENA_PURETRACER.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ol>
                </div>

                <div style={{ background: c.paper, border: `1px solid ${c.border}`, borderRadius: '8px', padding: '.8rem .95rem', display: 'flex', flexDirection: 'column', gap: '.55rem' }}>
                  <div>
                    <div style={{ fontSize: '.78rem', fontWeight: 800, color: c.accent, marginBottom: '.25rem' }}>
                      Estándares OCDE · KYC · RMAP
                    </div>
                    <p style={{ margin: 0, fontSize: '.81rem', lineHeight: 1.5, color: c.muted }}>
                      {CUMPLIMIENTO_RESUMEN}
                    </p>
                  </div>
                  <div style={{ borderTop: `1px solid ${c.border}`, paddingTop: '.45rem' }}>
                    <div style={{ fontSize: '.75rem', fontWeight: 700, color: c.text, marginBottom: '.25rem' }}>
                      Alianzas Estratégicas
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.35rem' }}>
                      {ALIANZAS_ESTRATEGICAS.map((al) => (
                        <span
                          key={al.nombre}
                          style={{
                            fontSize: '.74rem',
                            padding: '.2rem .5rem',
                            borderRadius: '6px',
                            background: c.surfaceAlt,
                            border: `1px solid ${c.border}`,
                            color: c.text,
                          }}
                          title={al.rol}
                        >
                          <strong>{al.nombre}</strong> · {al.rol}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* 06 · Trayectoria e Indicadores */}
          {estaActiva('trayectoria') && (
            <section
              ref={setSeccionRef('trayectoria')}
              style={{
                background: c.surface,
                border: `1px solid ${c.border}`,
                borderLeft: `4px solid ${c.accentBar}`,
                borderRadius: '10px',
                padding: '1.15rem 1.3rem',
              }}
            >
              {renderCabeceraSeccion('trayectoria', '06', 'Trayectoria e Indicadores Clave', 'Trayectoria_Indicadores', 'Capacidad y Desempeño')}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '.7rem' }}>
                {INDICADORES_TRAYECTORIA.map((kpi) => (
                  <div
                    key={kpi.etiqueta}
                    style={{
                      background: c.paper,
                      border: `1px solid ${c.border}`,
                      borderRadius: '9px',
                      padding: '.85rem .75rem',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: '1.35rem', fontWeight: 800, color: c.accent }}>
                      {kpi.valor}
                    </div>
                    <div style={{ fontSize: '.76rem', color: c.muted, marginTop: '.22rem', fontWeight: 600 }}>
                      {kpi.etiqueta}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Pie institucional */}
          <footer
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '.5rem',
              paddingTop: '.75rem',
              borderTop: `1px solid ${c.border}`,
              fontSize: '.74rem',
              color: c.muted,
            }}
          >
            <span>{EMPRESA_NOMBRE} · RIF {EMPRESA_RIF}</span>
            <span>Documento Institucional · Uso Corporativo</span>
          </footer>
        </div>
      </div>

      {/* Modal de vista previa fiel en PNG */}
      {previewUrl && (
        <Modal
          title={`Vista previa PNG · ${previewNombre}`}
          onClose={() => setPreviewUrl(null)}
          size="xl"
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '.5rem' }}>
              <a
                href={previewUrl}
                download={`${previewNombre}.png`}
                className="btn btn-sm btn-primary"
                style={{ textDecoration: 'none' }}
              >
                ⬇ Descargar PNG
              </a>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => setPreviewUrl(null)}
              >
                Cerrar
              </button>
            </div>
            <div
              style={{
                maxHeight: '72vh',
                overflow: 'auto',
                border: '1px solid var(--border)',
                borderRadius: '10px',
                padding: '.75rem',
                background: 'rgba(0,0,0,.2)',
                textAlign: 'center',
              }}
            >
              <img
                src={previewUrl}
                alt={previewNombre}
                style={{ maxWidth: '100%', height: 'auto', borderRadius: '6px' }}
              />
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
