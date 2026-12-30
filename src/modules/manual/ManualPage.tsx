import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { descargarActivoPrivado } from '@/shared/lib/activosPrivados';
import { AREAS_OPERATIVAS_GT, type AreaOperativaGt, type PreguntaFrecuente } from './manualTipos';
import { PREGUNTAS_FRECUENTES_GT } from './preguntasFrecuentesGt';
import { GUIAS_PASO_A_PASO_GT } from './guiasPasoAPasoGt';
import { DiagramasFlujos } from './DiagramasFlujos';
import { toast } from '@/shared/ui/Toast';
import './manual.css';

type VistaManual = 'preguntas_respuestas' | 'diagramas_flujos' | 'paso_a_paso' | 'libro_completo';

const norm = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function ManualPage() {
  const [vista, setVista] = useState<VistaManual>('preguntas_respuestas');
  const [areaFiltro, setAreaFiltro] = useState<AreaOperativaGt>('TODAS');
  const [busqueda, setBusqueda] = useState('');
  const [qaAbierto, setQaAbierto] = useState<string | null>(PREGUNTAS_FRECUENTES_GT[0]?.id ?? null);
  const [guiaAbierta, setGuiaAbierta] = useState<string | null>(GUIAS_PASO_A_PASO_GT[0]?.id ?? null);
  const [descargandoPdf, setDescargandoPdf] = useState(false);

  const [manualSistemaUrl, setManualSistemaUrl] = useState(`${import.meta.env.BASE_URL}manual-sistema.html`);

  useEffect(() => {
    let vivo = true;
    let objUrl: string | null = null;
    void descargarActivoPrivado('manual-sistema.html').then((blob) => {
      if (!vivo || !blob) return;
      objUrl = URL.createObjectURL(new Blob([blob], { type: 'text/html;charset=utf-8' }));
      setManualSistemaUrl(objUrl);
    });
    return () => {
      vivo = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, []);

  const qaFiltradas = useMemo(() => {
    const q = norm(busqueda.trim());
    return PREGUNTAS_FRECUENTES_GT.filter((item) => {
      if (areaFiltro !== 'TODAS' && item.area !== areaFiltro) return false;
      if (!q) return true;
      return (
        norm(item.pregunta).includes(q) ||
        norm(item.respuestaCorta).includes(q) ||
        norm(item.causaRaiz).includes(q) ||
        norm(item.accionSolucion).includes(q) ||
        item.palabrasClave.some((k) => norm(k).includes(q))
      );
    });
  }, [areaFiltro, busqueda]);

  const guiasFiltradas = useMemo(() => {
    const q = norm(busqueda.trim());
    return GUIAS_PASO_A_PASO_GT.filter((g) => {
      if (areaFiltro !== 'TODAS' && g.area !== areaFiltro) return false;
      if (!q) return true;
      return (
        norm(g.titulo).includes(q) ||
        norm(g.resumen).includes(q) ||
        g.palabrasClave.some((k) => norm(k).includes(q)) ||
        g.pasos.some((p) => norm(p.titulo).includes(q) || norm(p.detalle).includes(q))
      );
    });
  }, [areaFiltro, busqueda]);

  const qaActiva = useMemo(
    () => qaFiltradas.find((q) => q.id === qaAbierto) ?? qaFiltradas[0] ?? null,
    [qaFiltradas, qaAbierto],
  );

  const conteosPorArea = useMemo(() => {
    const fuente = vista === 'paso_a_paso' ? GUIAS_PASO_A_PASO_GT : PREGUNTAS_FRECUENTES_GT;
    const mapa = new Map<AreaOperativaGt, number>();
    mapa.set('TODAS', fuente.length);
    for (const item of fuente) {
      mapa.set(item.area, (mapa.get(item.area) ?? 0) + 1);
    }
    return mapa;
  }, [vista]);

  async function descargarPdf() {
    if (descargandoPdf) return;
    setDescargandoPdf(true);
    try {
      const { descargarManualUsuario } = await import('@/shared/lib/manualUsuarioPdf');
      await descargarManualUsuario({});
    } catch {
      toast('No se pudo generar el PDF del manual', 'error');
    } finally {
      setDescargandoPdf(false);
    }
  }

  return (
    <div className="gt-manual">
      <div className="gt-manual-header">
        <div>
          <h1 style={{ margin: 0, fontSize: '1.45rem' }}>📘 Centro de Ayuda y Manual de Usuario</h1>
          <p className="muted" style={{ margin: '.25rem 0 0', fontSize: '.9rem' }}>
            Preguntas frecuentes (Q&A), diagramas visuales de flujo, guías paso a paso y manual oficial de GOLDEN TOUCH 1127 C.A.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
          <a
            href={manualSistemaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-sm btn-ghost"
            title="Abrir manual HTML clásico en nueva pestaña"
          >
            ↗ Abrir manual clásico
          </a>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={descargandoPdf}
            onClick={() => void descargarPdf()}
          >
            {descargandoPdf ? 'Generando PDF…' : '⬇ Descargar PDF'}
          </button>
        </div>
      </div>

      {/* Pestañas principales */}
      <div className="gt-manual-tabs" role="tablist" aria-label="Secciones del manual">
        <button
          type="button"
          role="tab"
          aria-selected={vista === 'preguntas_respuestas'}
          className={`gt-manual-tab ${vista === 'preguntas_respuestas' ? 'activa' : ''}`}
          onClick={() => setVista('preguntas_respuestas')}
        >
          <span>❓ Preguntas Frecuentes (Q&A)</span>
          <span className="gt-manual-pill-count">{PREGUNTAS_FRECUENTES_GT.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={vista === 'diagramas_flujos'}
          className={`gt-manual-tab ${vista === 'diagramas_flujos' ? 'activa' : ''}`}
          onClick={() => setVista('diagramas_flujos')}
        >
          <span>🔀 Diagramas y Flujos</span>
          <span className="gt-manual-pill-count">Visual</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={vista === 'paso_a_paso'}
          className={`gt-manual-tab ${vista === 'paso_a_paso' ? 'activa' : ''}`}
          onClick={() => setVista('paso_a_paso')}
        >
          <span>📋 Guías Paso a Paso</span>
          <span className="gt-manual-pill-count">{GUIAS_PASO_A_PASO_GT.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={vista === 'libro_completo'}
          className={`gt-manual-tab ${vista === 'libro_completo' ? 'activa' : ''}`}
          onClick={() => setVista('libro_completo')}
        >
          <span>📖 Manual Completo</span>
        </button>
      </div>

      {/* Buscador y filtros por área (en Q&A y Guías) */}
      {(vista === 'preguntas_respuestas' || vista === 'paso_a_paso') && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '.75rem' }}>
          <div style={{ maxWidth: 640 }}>
            <input
              type="search"
              className="input"
              aria-label="Buscar en el manual"
              placeholder="🔍 Busca tu duda (ej.: «retención», «ISLR», «16%», «reintegro», «casiterita», «huella»…)"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
          </div>
          <div className="gt-manual-chips" role="group" aria-label="Filtrar por área">
            {AREAS_OPERATIVAS_GT.map((a) => {
              const cant = conteosPorArea.get(a.id) ?? 0;
              if (a.id !== 'TODAS' && cant === 0) return null;
              return (
                <button
                  key={a.id}
                  type="button"
                  title={a.descripcion}
                  className={`gt-manual-chip ${areaFiltro === a.id ? 'activa' : ''}`}
                  onClick={() => setAreaFiltro(a.id)}
                >
                  <span>{a.label}</span>
                  <span className="gt-manual-pill-count">{cant}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 1: Q&A */}
      {vista === 'preguntas_respuestas' && (
        qaFiltradas.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: '2.5rem 1rem' }}>
            <p style={{ fontWeight: 700, margin: '0 0 .35rem' }}>No encontramos preguntas para esa búsqueda</p>
            <small className="muted">Prueba con términos más simples como «ISLR», «caja», «tanque» o selecciona «Todo el sistema».</small>
          </div>
        ) : (
          <>
            {/* Móvil: Acordeón */}
            <div className="gt-qa-mobile">
              {qaFiltradas.map((qa) => {
                const abierta = qaAbierto === qa.id;
                const areaLabel = AREAS_OPERATIVAS_GT.find((a) => a.id === qa.area)?.label;
                return (
                  <div key={qa.id} className="card" style={{ padding: 0, overflow: 'hidden' }}>
                    <button
                      type="button"
                      onClick={() => setQaAbierto(abierta ? null : qa.id)}
                      style={{
                        width: '100%', textAlign: 'left', padding: '.85rem 1rem', background: 'transparent',
                        border: 'none', color: 'var(--text)', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', gap: '.75rem', alignItems: 'center',
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '.25rem' }}>
                        <small style={{ color: 'var(--primary-3)', fontWeight: 700, fontSize: '.7rem' }}>{areaLabel}</small>
                        <strong style={{ fontSize: '.92rem' }}>{qa.pregunta}</strong>
                      </div>
                      <span className="muted">{abierta ? '▲' : '▼'}</span>
                    </button>
                    {abierta && (
                      <div style={{ padding: '0 1rem 1rem', borderTop: '1px solid var(--border)' }}>
                        <DetalleQaGt qa={qa} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Escritorio: Maestro-Detalle */}
            <div className="gt-qa-grid">
              <div className="gt-qa-list">
                <div style={{ padding: '.6rem .9rem', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', fontSize: '.78rem' }}>
                  <strong>Preguntas ({qaFiltradas.length})</strong>
                  <span className="muted">Elige una para ver detalle</span>
                </div>
                <div className="gt-qa-list-scroll">
                  {qaFiltradas.map((qa) => {
                    const sel = qaActiva?.id === qa.id;
                    const areaLabel = AREAS_OPERATIVAS_GT.find((a) => a.id === qa.area)?.label;
                    return (
                      <button
                        key={qa.id}
                        type="button"
                        className={`gt-qa-item-btn ${sel ? 'activa' : ''}`}
                        onClick={() => setQaAbierto(qa.id)}
                      >
                        <small style={{ color: 'var(--primary-3)', fontWeight: 700, fontSize: '.68rem' }}>{areaLabel}</small>
                        <span style={{ fontWeight: sel ? 700 : 500, fontSize: '.86rem', lineHeight: 1.35 }}>{qa.pregunta}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {qaActiva && (
                <div className="gt-qa-detail-panel">
                  <small style={{ color: 'var(--primary-3)', fontWeight: 700, fontSize: '.72rem', display: 'block', marginBottom: '.3rem' }}>
                    {AREAS_OPERATIVAS_GT.find((a) => a.id === qaActiva.area)?.label}
                  </small>
                  <h2 style={{ margin: '0 0 .9rem', fontSize: '1.15rem', borderBottom: '1px solid var(--border)', paddingBottom: '.75rem' }}>
                    {qaActiva.pregunta}
                  </h2>
                  <DetalleQaGt qa={qaActiva} />
                </div>
              )}
            </div>
          </>
        )
      )}

      {/* TAB 2: DIAGRAMAS Y FLUJOS */}
      {vista === 'diagramas_flujos' && <DiagramasFlujos />}

      {/* TAB 3: GUÍAS PASO A PASO */}
      {vista === 'paso_a_paso' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '.75rem' }}>
          {guiasFiltradas.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: '2.5rem 1rem' }}>
              <p style={{ fontWeight: 700, margin: '0 0 .35rem' }}>No se encontraron guías para esa búsqueda</p>
              <small className="muted">Prueba con otro término o selecciona «Todo el sistema».</small>
            </div>
          ) : (
            guiasFiltradas.map((guia) => {
              const abierta = guiaAbierta === guia.id;
              const areaLabel = AREAS_OPERATIVAS_GT.find((a) => a.id === guia.area)?.label;
              return (
                <div key={guia.id} className="card" style={{ padding: 0, overflow: 'hidden' }}>
                  <button
                    type="button"
                    onClick={() => setGuiaAbierta(abierta ? null : guia.id)}
                    style={{
                      width: '100%', textAlign: 'left', padding: '1rem 1.15rem', background: 'transparent',
                      border: 'none', color: 'var(--text)', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem',
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '.25rem' }}>
                      <small style={{ color: 'var(--primary-3)', fontWeight: 700, fontSize: '.72rem' }}>{areaLabel}</small>
                      <strong style={{ fontSize: '1rem' }}>{guia.titulo}</strong>
                      <small className="muted">{guia.resumen}</small>
                    </div>
                    <span className="btn btn-sm btn-ghost">{abierta ? '▲ Ocultar' : '▼ Ver pasos'}</span>
                  </button>

                  {abierta && (
                    <div style={{ padding: '0 1.15rem 1.15rem', borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '.85rem' }}>
                      <div className="gt-diag-reglas-grid" style={{ paddingTop: '.85rem' }}>
                        <div className="gt-diag-nodo">
                          <small className="muted">¿Quién puede hacerlo?</small>
                          <strong style={{ fontSize: '.86rem' }}>{guia.rolRequerido}</strong>
                        </div>
                        <div className="gt-diag-nodo">
                          <small className="muted">¿Dónde se encuentra?</small>
                          <strong className="mono" style={{ fontSize: '.82rem', color: 'var(--primary-3)' }}>{guia.rutaMenu}</strong>
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '.5rem' }}>
                        {guia.pasos.map((p) => (
                          <div key={p.numero} className="gt-diag-nodo" style={{ flexDirection: 'row', gap: '.75rem', alignItems: 'flex-start' }}>
                            <span style={{
                              width: 24, height: 24, borderRadius: 99, background: 'var(--primary)', color: '#111',
                              fontWeight: 800, fontSize: '.78rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                            }}>
                              {p.numero}
                            </span>
                            <div style={{ flex: 1 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                                <strong style={{ fontSize: '.9rem' }}>{p.titulo}</strong>
                                {p.boton && <span className="badge" style={{ fontFamily: 'var(--font-mono)', fontSize: '.7rem' }}>Tocar: {p.boton}</span>}
                              </div>
                              <p className="muted" style={{ margin: '.25rem 0 0', fontSize: '.84rem' }}>{p.detalle}</p>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="gt-diag-reglas-grid">
                        <div className="gt-diag-nodo legal">
                          <strong style={{ color: 'var(--success)', fontSize: '.82rem' }}>✔ Resultado al finalizar</strong>
                          <small className="muted">{guia.resultado}</small>
                        </div>
                        <div className="gt-diag-nodo decision">
                          <strong style={{ color: 'var(--warning)', fontSize: '.82rem' }}>↺ Si necesitas corregir</strong>
                          <small className="muted">{guia.revertir}</small>
                        </div>
                      </div>

                      {guia.rutaDirecta && (
                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                          <Link to={guia.rutaDirecta} className="btn btn-sm btn-primary">
                            ↗ Abrir pantalla correspondiente
                          </Link>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 4: MANUAL COMPLETO */}
      {vista === 'libro_completo' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '.65rem' }}>
          <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '.5rem', padding: '.75rem 1rem' }}>
            <small className="muted">
              Libro completo módulo por módulo de GOLDEN TOUCH 1127 C.A.
            </small>
            <a href={manualSistemaUrl} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-ghost">
              ↗ Ver en pantalla completa
            </a>
          </div>
          <iframe
            src={manualSistemaUrl}
            title="Manual Completo de Usuario GOLDEN TOUCH 1127 C.A."
            className="gt-manual-iframe"
          />
        </div>
      )}
    </div>
  );
}

function DetalleQaGt({ qa }: { qa: PreguntaFrecuente }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '.85rem', paddingTop: '.5rem' }}>
      <div className="gt-diag-nodo regla">
        <strong style={{ color: 'var(--primary-3)', fontSize: '.82rem' }}>💡 Respuesta rápida</strong>
        <p style={{ margin: 0, fontSize: '.9rem', lineHeight: 1.5 }}>{qa.respuestaCorta}</p>
      </div>

      <div className="gt-diag-nodo">
        <strong style={{ fontSize: '.8rem', textTransform: 'uppercase', letterSpacing: '.04em', color: 'var(--text-muted)' }}>
          ℹ️ Causa / Regla del sistema
        </strong>
        <p className="muted" style={{ margin: '.2rem 0 0', fontSize: '.86rem', lineHeight: 1.5 }}>{qa.causaRaiz}</p>
      </div>

      <div className="gt-diag-nodo legal">
        <strong style={{ fontSize: '.8rem', textTransform: 'uppercase', letterSpacing: '.04em', color: 'var(--success)' }}>
          ✅ Pasos exactos para resolverlo
        </strong>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '.45rem', marginTop: '.35rem' }}>
          {qa.accionSolucion.split('\n').map((line, i) => {
            const m = line.match(/^(\d+)\.\s*(.*)$/);
            if (m) {
              return (
                <div key={i} style={{ display: 'flex', gap: '.55rem', alignItems: 'flex-start', fontSize: '.86rem' }}>
                  <span style={{
                    width: 20, height: 20, borderRadius: 99, background: 'var(--primary)', color: '#111',
                    fontWeight: 800, fontSize: '.72rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 2,
                  }}>
                    {m[1]}
                  </span>
                  <span>{m[2]}</span>
                </div>
              );
            }
            return line.trim() ? <p key={i} style={{ margin: 0, fontSize: '.86rem' }}>{line}</p> : null;
          })}
        </div>
      </div>

      {qa.rutaRecomendada && (
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Link to={qa.rutaRecomendada} className="btn btn-sm btn-primary">
            ↗ {qa.textoRuta || 'Ir a la pantalla'}
          </Link>
        </div>
      )}
    </div>
  );
}
