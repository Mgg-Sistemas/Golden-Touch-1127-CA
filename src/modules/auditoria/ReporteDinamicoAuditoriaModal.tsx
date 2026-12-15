import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { SearchMultiSelect } from '@/shared/ui/SearchMultiSelect';
import { toast } from '@/shared/ui/Toast';
import { fmtDuracion, type SesionRow } from '@/modules/usuarios/actividadUsuarios';
import { moduloDe, type AuditoriaEvento } from './auditoria.repository';
import { descargarAuditoriaDinamicaPdf } from './auditoriaPdf';
import {
  COLUMNAS_DEFECTO_POR_MODO,
  COLUMNAS_POR_MODO,
  MODOS_REPORTE_AUDITORIA,
  construirFilasReporteAuditoria,
  construirTarjetasUsuariosAuditoria,
  exportarAuditoriaCsv,
  exportarAuditoriaExcel,
  filtrarEventosAuditoria,
  filtrarSesionesAuditoria,
  resumirAcciones,
  type AccionAuditoria,
  type ModoReporteAuditoria,
} from './auditoriaReporte';

interface Props {
  eventos: AuditoriaEvento[];
  sesiones: SesionRow[];
  rangoLabel: string;
  usuariosIniciales?: string[];
  modulosIniciales?: string[];
  accionesIniciales?: AccionAuditoria[];
  textoInicial?: string;
  onClose: () => void;
}

const MAX_PREVIEW_FILAS = 300;

export function ReporteDinamicoAuditoriaModal({
  eventos,
  sesiones,
  rangoLabel,
  usuariosIniciales = [],
  modulosIniciales = [],
  accionesIniciales = [],
  textoInicial = '',
  onClose,
}: Props) {
  const [modo, setModo] = useState<ModoReporteAuditoria>('detallado');
  const [usuariosSel, setUsuariosSel] = useState<string[]>(usuariosIniciales);
  const [modulosSel, setModulosSel] = useState<string[]>(modulosIniciales);
  const [accionesSel, setAccionesSel] = useState<AccionAuditoria[]>(accionesIniciales);
  const [tablasSel, setTablasSel] = useState<string[]>([]);
  const [texto, setTexto] = useState(textoInicial);
  const [columnasPorModo, setColumnasPorModo] = useState<Record<ModoReporteAuditoria, string[]>>(() => ({
    ...COLUMNAS_DEFECTO_POR_MODO,
  }));
  const [exportando, setExportando] = useState(false);
  const [formatoPdf, setFormatoPdf] = useState<'combinado' | 'tabla' | 'fichas'>('combinado');

  const { opcionesUsuarios, labelPorUsuario, usuarioPorLabel, idsUsuariosValidos } = useMemo(() => {
    const map = new Map<string, string>();
    const sinFiltroOtro = !modulosSel.length && !tablasSel.length && !accionesSel.length && !texto.trim();
    const base = sinFiltroOtro
      ? eventos
      : filtrarEventosAuditoria(eventos, { modulos: modulosSel, acciones: accionesSel, tablas: tablasSel, texto });
    if (sinFiltroOtro) {
      for (const s of sesiones) {
        const lbl = s.email ? `${s.nombre || s.email} (${s.email})` : (s.nombre || 'Usuario');
        map.set(s.user_id, lbl);
      }
    }
    for (const e of base) {
      const k = e.user_id ?? '—sistema—';
      if (!map.has(k)) {
        const nom = e.nombre || e.email || 'Sistema';
        map.set(k, e.email && e.nombre ? `${nom} (${e.email})` : nom);
      }
    }
    const rev = new Map<string, string>();
    for (const [k, lbl] of map.entries()) rev.set(lbl, k);
    return {
      opcionesUsuarios: Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'es')),
      labelPorUsuario: map,
      usuarioPorLabel: rev,
      idsUsuariosValidos: new Set(map.keys()),
    };
  }, [eventos, sesiones, modulosSel, tablasSel, accionesSel, texto]);

  const opcionesModulos = useMemo<string[]>(() => {
    const base = filtrarEventosAuditoria(eventos, { usuarios: usuariosSel, acciones: accionesSel, tablas: tablasSel, texto });
    const set = new Set<string>();
    for (const e of base) set.add(moduloDe(e.tabla).modulo);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [eventos, usuariosSel, accionesSel, tablasSel, texto]);

  const opcionesTablas = useMemo<string[]>(() => {
    const base = filtrarEventosAuditoria(eventos, { usuarios: usuariosSel, modulos: modulosSel, acciones: accionesSel, texto });
    const set = new Set<string>();
    for (const e of base) set.add(e.tabla);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [eventos, usuariosSel, modulosSel, accionesSel, texto]);

  useEffect(() => {
    setUsuariosSel((prev) => {
      const next = prev.filter((id) => idsUsuariosValidos.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [idsUsuariosValidos]);

  useEffect(() => {
    const valid = new Set(opcionesModulos);
    setModulosSel((prev) => {
      const next = prev.filter((m) => valid.has(m));
      return next.length === prev.length ? prev : next;
    });
  }, [opcionesModulos]);

  useEffect(() => {
    const valid = new Set(opcionesTablas);
    setTablasSel((prev) => {
      const next = prev.filter((t) => valid.has(t));
      return next.length === prev.length ? prev : next;
    });
  }, [opcionesTablas]);

  const eventosFiltrados = useMemo(
    () =>
      filtrarEventosAuditoria(eventos, {
        usuarios: usuariosSel,
        modulos: modulosSel,
        acciones: accionesSel,
        tablas: tablasSel,
        texto,
      }),
    [eventos, usuariosSel, modulosSel, accionesSel, tablasSel, texto],
  );

  const sesionesFiltradas = useMemo(
    () => filtrarSesionesAuditoria(sesiones, usuariosSel),
    [sesiones, usuariosSel],
  );

  const resumen = useMemo(() => resumirAcciones(eventosFiltrados), [eventosFiltrados]);
  const tiempoFiltradoMin = useMemo(
    () => sesionesFiltradas.reduce((a, s) => a + s.duracionMin, 0),
    [sesionesFiltradas],
  );

  const columnasDisponibles = COLUMNAS_POR_MODO[modo];
  const columnasActivasKeys = columnasPorModo[modo];
  const columnasVisibles = useMemo(() => {
    const set = new Set(columnasActivasKeys);
    const list = columnasDisponibles.filter((c) => set.has(c.key));
    return list.length ? list : columnasDisponibles;
  }, [columnasDisponibles, columnasActivasKeys]);

  const filas = useMemo(
    () => construirFilasReporteAuditoria(modo, eventosFiltrados, sesionesFiltradas),
    [modo, eventosFiltrados, sesionesFiltradas],
  );

  const tarjetasUsuarios = useMemo(
    () => construirTarjetasUsuariosAuditoria(eventosFiltrados, sesionesFiltradas),
    [eventosFiltrados, sesionesFiltradas],
  );

  const filtrosResumen = useMemo(() => {
    const partes: string[] = [];
    if (usuariosSel.length) {
      const nombres = usuariosSel.map((id) => labelPorUsuario.get(id) ?? id);
      partes.push(`Usuarios: ${nombres.join(', ')}`);
    } else {
      partes.push('Todos los usuarios');
    }
    if (modulosSel.length) partes.push(`Módulos: ${modulosSel.join(', ')}`);
    if (accionesSel.length) {
      const mapAcc: Record<AccionAuditoria, string> = { insert: 'Creó', update: 'Editó', delete: 'Eliminó' };
      partes.push(`Acciones: ${accionesSel.map((a) => mapAcc[a]).join(', ')}`);
    }
    if (tablasSel.length) partes.push(`Tablas: ${tablasSel.join(', ')}`);
    if (texto.trim()) partes.push(`Búsqueda: "${texto.trim()}"`);
    return partes.join(' · ');
  }, [usuariosSel, modulosSel, accionesSel, tablasSel, texto, labelPorUsuario]);

  const toggleAccion = (acc: AccionAuditoria) => {
    setAccionesSel((prev) => (prev.includes(acc) ? prev.filter((x) => x !== acc) : [...prev, acc]));
  };

  const toggleColumna = (key: string) => {
    setColumnasPorModo((prev) => {
      const actual = prev[modo];
      if (actual.includes(key)) {
        if (actual.length <= 1) return prev;
        return { ...prev, [modo]: actual.filter((k) => k !== key) };
      }
      return { ...prev, [modo]: [...actual, key] };
    });
  };

  const limpiarFiltros = () => {
    setUsuariosSel([]);
    setModulosSel([]);
    setAccionesSel([]);
    setTablasSel([]);
    setTexto('');
  };

  const modoObj = MODOS_REPORTE_AUDITORIA.find((m) => m.id === modo)!;
  const fechaArchivo = new Date().toISOString().slice(0, 10);
  const nombreBase = `auditoria-${modo}-${fechaArchivo}`;

  const handleExcel = async () => {
    if (!filas.length) { toast('No hay registros para exportar.', 'warning'); return; }
    setExportando(true);
    try {
      await exportarAuditoriaExcel({
        titulo: `AUDITORÍA DEL SISTEMA · ${modoObj.label.toUpperCase()}`,
        subtitulo: `GOLDEN TOUCH 1127 C.A. · ${rangoLabel}`,
        filtrosResumen,
        columnas: columnasVisibles,
        filas,
        nombreArchivo: `${nombreBase}.xlsx`,
      });
      toast('Excel descargado.', 'success');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar el archivo Excel.', 'error');
    } finally {
      setExportando(false);
    }
  };

  const handleCsv = () => {
    if (!filas.length) { toast('No hay registros para exportar.', 'warning'); return; }
    exportarAuditoriaCsv({
      columnas: columnasVisibles,
      filas,
      nombreArchivo: `${nombreBase}.csv`,
    });
    toast('CSV descargado.', 'success');
  };

  const handlePdf = async () => {
    if (!filas.length) { toast('No hay registros para exportar.', 'warning'); return; }
    setExportando(true);
    try {
      const modMap = new Map<string, { modulo: string; total: number; creaciones: number; ediciones: number; eliminaciones: number }>();
      for (const e of eventosFiltrados) {
        const mod = moduloDe(e.tabla).modulo;
        const cur = modMap.get(mod) ?? { modulo: mod, total: 0, creaciones: 0, ediciones: 0, eliminaciones: 0 };
        cur.total += 1;
        if (e.accion === 'insert') cur.creaciones += 1;
        else if (e.accion === 'update') cur.ediciones += 1;
        else if (e.accion === 'delete') cur.eliminaciones += 1;
        modMap.set(mod, cur);
      }
      const resumenModulos = Array.from(modMap.values()).sort((a, b) => b.total - a.total);
      await descargarAuditoriaDinamicaPdf({
        titulo: `REPORTE DE AUDITORÍA · ${modoObj.label.toUpperCase()}`,
        rango: rangoLabel,
        filtrosResumen,
        formato: formatoPdf,
        kpis: [
          { titulo: 'Acciones', valor: String(resumen.total), nota: `Creó ${resumen.creaciones} · Editó ${resumen.ediciones} · Eliminó ${resumen.eliminaciones}` },
          { titulo: 'Usuarios', valor: String(resumen.usuariosDistintos), nota: `${resumen.modulosDistintos} módulo(s)` },
          { titulo: resumen.usuariosDistintos > 1 ? `Tiempo (${resumen.usuariosDistintos} u.)` : 'Tiempo conectado', valor: fmtDuracion(tiempoFiltradoMin), nota: 'En el rango' },
          { titulo: 'Registros', valor: String(filas.length), nota: modoObj.label },
        ],
        resumenModulos,
        tarjetasUsuarios,
        kpisTexto: `Registros: ${filas.length}  ·  Acciones: ${resumen.total} (Creó ${resumen.creaciones} / Editó ${resumen.ediciones} / Eliminó ${resumen.eliminaciones})  ·  Usuarios: ${resumen.usuariosDistintos}  ·  ${resumen.usuariosDistintos > 1 ? `Tiempo acumulado (${resumen.usuariosDistintos} usuarios)` : 'Tiempo conectado'}: ${fmtDuracion(tiempoFiltradoMin)}`,
        columnas: columnasVisibles,
        filas,
        nombreArchivo: `${nombreBase}.pdf`,
      });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar el PDF.', 'error');
    } finally {
      setExportando(false);
    }
  };

  const previewFilas = filas.slice(0, MAX_PREVIEW_FILAS);

  return (
    <Modal
      title="📊 Reporte dinámico de Auditoría"
      size="xl"
      style={{ width: 'min(1080px, 95vw)', maxWidth: 'min(1080px, 95vw)' }}
      onClose={onClose}
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', flexWrap: 'wrap', gap: '.5rem' }}>
          <span className="muted" style={{ fontSize: '.78rem' }}>
            Mostrando {previewFilas.length} de {filas.length} fila(s) · {resumen.total} acción(es) en el filtro
          </span>
          <div style={{ display: 'flex', gap: '.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={exportando}>
              Cerrar
            </button>
            <button type="button" className="btn btn-outline" onClick={handleCsv} disabled={exportando || !filas.length}>
              📄 CSV
            </button>
            <button type="button" className="btn btn-outline" onClick={() => void handleExcel()} disabled={exportando || !filas.length}>
              📊 Excel (.xlsx)
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void handlePdf()} disabled={exportando || !filas.length}>
              🖨 Vista previa PDF
            </button>
          </div>
        </div>
      }
    >
      <div style={{ display: 'grid', gap: '.85rem' }}>
        {/* Modos de agrupación / consulta y formato de presentación */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '.75rem' }}>
          <div style={{ flex: '1 1 420px', minWidth: 0 }}>
            <div className="aud-periodo-label" style={{ marginBottom: '.35rem' }}>
              Modo de consulta ({rangoLabel})
            </div>
            <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
              {MODOS_REPORTE_AUDITORIA.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`btn btn-sm ${modo === m.id ? 'btn-primary' : ''}`}
                  aria-pressed={modo === m.id}
                  onClick={() => setModo(m.id)}
                  title={m.desc}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <p className="muted" style={{ fontSize: '.76rem', margin: '.3rem 0 0' }}>{modoObj.desc}</p>
          </div>

          <div style={{ flex: '0 1 auto', minWidth: 0 }}>
            <div className="aud-periodo-label" style={{ marginBottom: '.35rem' }}>
              Formato de presentación (Vista e Impresión PDF)
            </div>
            <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
              {([
                { id: 'combinado', label: '🧩 Ambos', desc: 'Tarjetas resumen por usuario + tabla de detalle' },
                { id: 'tabla', label: '📋 Tabla', desc: 'Solo vista y PDF en tabla' },
                { id: 'fichas', label: '🗂 Tarjetas', desc: 'Solo tarjetas resumen por usuario de lo que hizo' },
              ] as const).map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  className={`btn btn-sm ${formatoPdf === fmt.id ? 'btn-primary' : ''}`}
                  aria-pressed={formatoPdf === fmt.id}
                  onClick={() => setFormatoPdf(fmt.id)}
                  title={fmt.desc}
                >
                  {fmt.label}
                </button>
              ))}
            </div>
            <p className="muted" style={{ fontSize: '.76rem', margin: '.3rem 0 0' }}>
              {formatoPdf === 'combinado'
                ? 'Tarjetas resumen por usuario + tabla de detalle.'
                : formatoPdf === 'fichas'
                  ? 'Tarjetas resumen por usuario de lo que hizo.'
                  : 'Solo tabla detallada.'}
            </p>
          </div>
        </div>

        {/* Filtros combinados */}
        <div className="card" style={{ background: 'var(--bg-2)', padding: '.75rem', display: 'grid', gap: '.65rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '.6rem' }}>
            <div className="form-row" style={{ margin: 0 }}>
              <label>Usuarios</label>
              <SearchMultiSelect
                options={opcionesUsuarios}
                selected={usuariosSel.map((id) => labelPorUsuario.get(id) ?? id)}
                onChange={(lbls) => setUsuariosSel(lbls.map((l) => usuarioPorLabel.get(l) ?? l))}
                placeholder="Todos los usuarios…"
              />
            </div>
            <div className="form-row" style={{ margin: 0 }}>
              <label>Módulos</label>
              <SearchMultiSelect
                options={opcionesModulos}
                selected={modulosSel}
                onChange={setModulosSel}
                placeholder="Todos los módulos…"
              />
            </div>
            <div className="form-row" style={{ margin: 0 }}>
              <label>Tablas BD (opcional)</label>
              <SearchMultiSelect
                options={opcionesTablas}
                selected={tablasSel}
                onChange={setTablasSel}
                placeholder="Todas las tablas…"
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="aud-periodo-label">Acciones:</span>
              {([
                ['insert', '🟢 Creó'],
                ['update', '🟡 Editó'],
                ['delete', '🔴 Eliminó'],
              ] as const).map(([acc, lbl]) => {
                const activo = accionesSel.includes(acc);
                return (
                  <button
                    key={acc}
                    type="button"
                    className={`btn btn-sm ${activo ? 'btn-primary' : 'btn-ghost'}`}
                    aria-pressed={activo}
                    onClick={() => toggleAccion(acc)}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
            <div style={{ display: 'flex', gap: '.4rem', flex: '1 1 240px', maxWidth: 360 }}>
              <input
                type="search"
                className="input"
                placeholder="Buscar referencia, código, proveedor, cambio…"
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                style={{ width: '100%' }}
              />
              {(usuariosSel.length > 0 || modulosSel.length > 0 || accionesSel.length > 0 || tablasSel.length > 0 || texto.trim()) && (
                <button type="button" className="btn btn-sm btn-ghost" onClick={limpiarFiltros}>
                  Limpiar
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Selector de columnas */}
        <div>
          <div className="aud-periodo-label" style={{ marginBottom: '.3rem' }}>Columnas del reporte</div>
          <div style={{ display: 'flex', gap: '.45rem', flexWrap: 'wrap' }}>
            {columnasDisponibles.map((c) => {
              const checked = columnasActivasKeys.includes(c.key);
              return (
                <label key={c.key} style={{ display: 'inline-flex', alignItems: 'center', gap: '.28rem', fontSize: '.78rem', cursor: 'pointer' }}>
                  <input type="checkbox" checked={checked} onChange={() => toggleColumna(c.key)} />
                  <span>{c.label}</span>
                </label>
              );
            })}
          </div>
        </div>

        {/* Resumen rápido */}
        <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', fontSize: '.8rem' }}>
          <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="badge">{resumen.total} acciones</span>
            <span className="badge success">Creó: {resumen.creaciones}</span>
            <span className="badge warning">Editó: {resumen.ediciones}</span>
            <span className="badge danger">Eliminó: {resumen.eliminaciones}</span>
            <span className="badge">{resumen.usuariosDistintos} usuario(s)</span>
            <span className="badge">{resumen.modulosDistintos} módulo(s)</span>
            <span className="badge">{resumen.usuariosDistintos > 1 ? `Tiempo acumulado (${resumen.usuariosDistintos} u.):` : 'Tiempo conectado:'} {fmtDuracion(tiempoFiltradoMin)}</span>
          </div>
          {modo !== 'detallado' && resumen.total > 0 && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setModo('detallado')}>
              📋 Ver qué hizo cada usuario y hora ({resumen.total})
            </button>
          )}
        </div>

        {/* Vista previa acorde al formato elegido (Ambos / Tabla / Tarjetas por usuario) */}
        {(formatoPdf === 'fichas' || formatoPdf === 'combinado') && (
          <div style={{ display: 'grid', gap: '.45rem' }}>
            <div className="aud-periodo-label">
              🗂 Resumen por usuario ({tarjetasUsuarios.length})
            </div>
            <div style={{ maxHeight: formatoPdf === 'fichas' ? '360px' : '240px', overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '.6rem', paddingRight: '.2rem' }}>
              {tarjetasUsuarios.length === 0 ? (
                <div className="card muted" style={{ margin: 0, textAlign: 'center', padding: '1rem' }}>
                  Ningún usuario coincide con los filtros actuales.
                </div>
              ) : (
                tarjetasUsuarios.map((t) => (
                  <div key={t.userKey} className="card" style={{ margin: 0, padding: '.75rem .9rem', fontSize: '.78rem', display: 'grid', gap: '.4rem', background: 'var(--bg-2)', borderLeft: '3px solid var(--primary)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem' }}>
                      <div>
                        <strong style={{ fontSize: '.86rem' }}>{t.usuario}</strong>
                        {t.correo && <div className="muted" style={{ fontSize: '.72rem' }}>{t.correo}</div>}
                      </div>
                      <span className="badge">{t.acciones} acc.</span>
                    </div>
                    <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap' }}>
                      <span className="badge success">Creó: {t.creaciones}</span>
                      <span className="badge warning">Editó: {t.ediciones}</span>
                      <span className="badge danger">Eliminó: {t.eliminaciones}</span>
                      <span className="badge">{t.sesiones} ses. · {t.tiempo}</span>
                    </div>
                    {t.modulosDetalle.length > 0 ? (
                      <div style={{ display: 'grid', gap: '.3rem', marginTop: '.15rem' }}>
                        {t.modulosDetalle.slice(0, 8).map((m) => {
                          const maxMod = t.modulosDetalle[0]?.total || 1;
                          const pct = Math.max(8, Math.round((m.total / maxMod) * 100));
                          return (
                            <div key={m.modulo} style={{ display: 'grid', gridTemplateColumns: 'minmax(110px, 1.2fr) 2fr auto', alignItems: 'center', gap: '.5rem', fontSize: '.74rem' }}>
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={m.modulo}>
                                {m.icono} {m.modulo}
                              </span>
                              <div style={{ height: '9px', borderRadius: '999px', background: 'rgba(148,163,184,0.16)', overflow: 'hidden', border: '1px solid rgba(148,163,184,0.2)' }}>
                                <div style={{ width: `${pct}%`, height: '100%', borderRadius: '999px', background: 'linear-gradient(90deg, #f59e0b, #fde047)' }} />
                              </div>
                              <span className="mono" style={{ fontWeight: 700, minWidth: '24px', textAlign: 'right' }}>{m.total}</span>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="muted" style={{ fontSize: '.74rem' }}>Sin acciones registradas en módulos.</div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {(formatoPdf === 'tabla' || formatoPdf === 'combinado') && (
          <div className="table-wrap" style={{ maxHeight: formatoPdf === 'tabla' ? '360px' : '260px', overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--r-md)' }}>
            <table className="table" style={{ fontSize: '.8rem', width: '100%' }}>
              <thead style={{ position: 'sticky', top: 0, background: 'var(--surface-2)', zIndex: 1 }}>
                <tr>
                  {columnasVisibles.map((c) => (
                    <th key={c.key} style={c.align ? { textAlign: c.align } : undefined}>{c.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {previewFilas.length === 0 ? (
                  <tr>
                    <td colSpan={columnasVisibles.length} className="muted" style={{ textAlign: 'center', padding: '1rem' }}>
                      Ningún registro coincide con los filtros actuales.
                    </td>
                  </tr>
                ) : (
                  previewFilas.map((f, idx) => (
                    <tr key={idx}>
                      {columnasVisibles.map((c) => (
                        <td key={c.key} style={c.align ? { textAlign: c.align } : undefined}>
                          {String(f[c.key] ?? '—')}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
}
