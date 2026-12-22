/* ============================================================
   Golden Touch · Control de Maquinaria · Modal de Cargas y Archivos
   Reporte dinámico para auditar qué archivos, documentos y
   mantenimientos cargó cada usuario por máquina (nombre, placa,
   serial) en un rango de fechas, con exportación a PDF, Excel y CSV.
   ============================================================ */

import { CargaModulo } from '@/shared/ui/CargaModulo';
import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { SearchMultiSelect } from '@/shared/ui/SearchMultiSelect';
import { toast } from '@/shared/ui/Toast';
import {
  ORIGENES_CARGA,
  agruparCargasPorMaquina,
  exportarCargasCsv,
  filtrarCargasMaquinaria,
  type CargaMaquinariaRow,
  type OrigenCargaMaquinaria,
} from './cargasMaquinaria';
import { cargarTodasLasCargasMaquinaria } from './cargasMaquinaria.repository';
import { descargarCargasMaquinariaPdf } from './cargasMaquinariaPdf';

interface Props {
  onClose: () => void;
  headerTabs?: React.ReactNode;
}

type RangoPreset = 'hoy' | '7d' | 'mes' | 'todo' | 'custom';

function hoyCaracas(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());
}

function restarDias(iso: string, dias: number): string {
  const dt = new Date(`${iso}T12:00:00-04:00`);
  dt.setDate(dt.getDate() - dias);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(dt);
}

function fmtFechaCorta(iso: string): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

const MAX_PREVIEW_FILAS = 300;

export function CargasMaquinariaModal({ onClose, headerTabs }: Props) {
  const hoy = useMemo(() => hoyCaracas(), []);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [todas, setTodas] = useState<CargaMaquinariaRow[]>([]);

  const [preset, setPreset] = useState<RangoPreset>('7d');
  const [desde, setDesde] = useState<string>(() => restarDias(hoy, 6));
  const [hasta, setHasta] = useState<string>(hoy);
  const [formato, setFormato] = useState<'combinado' | 'tabla' | 'fichas'>('combinado');

  const [usuariosSel, setUsuariosSel] = useState<string[]>([]);
  const [equiposSel, setEquiposSel] = useState<string[]>([]);
  const [origenesSel, setOrigenesSel] = useState<OrigenCargaMaquinaria[]>([]);
  const [soloConArchivo, setSoloConArchivo] = useState(false);
  const [texto, setTexto] = useState('');
  const [exportando, setExportando] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    cargarTodasLasCargasMaquinaria()
      .then((rows) => {
        if (alive) setTodas(rows);
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : 'No se pudieron cargar los registros');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, []);

  const aplicarPreset = (p: RangoPreset) => {
    setPreset(p);
    if (p === 'hoy') {
      setDesde(hoy);
      setHasta(hoy);
    } else if (p === '7d') {
      setDesde(restarDias(hoy, 6));
      setHasta(hoy);
    } else if (p === 'mes') {
      setDesde(`${hoy.slice(0, 8)}01`);
      setHasta(hoy);
    } else if (p === 'todo') {
      setDesde('');
      setHasta('');
    }
  };

  // Opciones de usuarios y máquinas disponibles dentro del rango de fechas
  const enRango = useMemo(
    () => filtrarCargasMaquinaria(todas, { desde: desde || undefined, hasta: hasta || undefined }),
    [todas, desde, hasta],
  );

  const { opcionesUsuarios, labelPorUsuario, usuarioPorLabel } = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of enRango) {
      if (!map.has(r.usuarioId)) map.set(r.usuarioId, r.usuarioNombre);
    }
    const rev = new Map<string, string>();
    for (const [id, lbl] of map.entries()) rev.set(lbl, id);
    return {
      opcionesUsuarios: Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'es')),
      labelPorUsuario: map,
      usuarioPorLabel: rev,
    };
  }, [enRango]);

  const { opcionesEquipos, labelPorEquipo, equipoPorLabel } = useMemo(() => {
    const base = usuariosSel.length
      ? filtrarCargasMaquinaria(enRango, { usuarios: usuariosSel })
      : enRango;
    const map = new Map<string, string>();
    for (const r of base) {
      if (r.equipoId && !map.has(r.equipoId)) map.set(r.equipoId, r.equipoEtiqueta);
    }
    const rev = new Map<string, string>();
    for (const [id, lbl] of map.entries()) rev.set(lbl, id);
    return {
      opcionesEquipos: Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'es')),
      labelPorEquipo: map,
      equipoPorLabel: rev,
    };
  }, [enRango, usuariosSel]);

  const filas = useMemo(
    () =>
      filtrarCargasMaquinaria(todas, {
        desde: desde || undefined,
        hasta: hasta || undefined,
        usuarios: usuariosSel,
        equipos: equiposSel,
        origenes: origenesSel,
        soloConArchivo,
        texto,
      }),
    [todas, desde, hasta, usuariosSel, equiposSel, origenesSel, soloConArchivo, texto],
  );

  const grupos = useMemo(() => agruparCargasPorMaquina(filas), [filas]);
  const totalArchivos = useMemo(
    () => filas.filter((r) => r.tieneArchivo && r.origen !== 'mantenimiento').length,
    [filas],
  );
  const totalUsuarios = useMemo(() => new Set(filas.map((r) => r.usuarioId)).size, [filas]);

  const rangoLabel = useMemo(() => {
    if (!desde && !hasta) return 'Todo el historial';
    if (desde && hasta) return `${fmtFechaCorta(desde)} — ${fmtFechaCorta(hasta)}`;
    if (desde) return `Desde ${fmtFechaCorta(desde)}`;
    return `Hasta ${fmtFechaCorta(hasta)}`;
  }, [desde, hasta]);

  const filtrosResumen = useMemo(() => {
    const parts: string[] = [];
    if (usuariosSel.length) parts.push(`Usuario(s): ${usuariosSel.map((id) => labelPorUsuario.get(id) ?? id).join(', ')}`);
    if (equiposSel.length) parts.push(`Máquina(s): ${equiposSel.map((id) => labelPorEquipo.get(id) ?? id).join(', ')}`);
    if (origenesSel.length) {
      parts.push(`Origen: ${origenesSel.map((o) => ORIGENES_CARGA.find((x) => x.id === o)?.label ?? o).join(', ')}`);
    }
    if (soloConArchivo) parts.push('Solo archivos cargados');
    if (texto.trim()) parts.push(`Búsqueda: "${texto.trim()}"`);
    return parts.join(' · ');
  }, [usuariosSel, equiposSel, origenesSel, soloConArchivo, texto, labelPorUsuario, labelPorEquipo]);

  const toggleOrigen = (id: OrigenCargaMaquinaria) => {
    setOrigenesSel((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const limpiarFiltros = () => {
    setUsuariosSel([]);
    setEquiposSel([]);
    setOrigenesSel([]);
    setSoloConArchivo(false);
    setTexto('');
  };

  const handleCsv = () => {
    if (!filas.length) return;
    const csv = exportarCargasCsv(filas);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `maquinaria-cargas-drive-${hoy}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExcel = async () => {
    if (!filas.length) return;
    setExportando(true);
    try {
      const ExcelJS = (await import('exceljs')).default;
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('Cargas Maquinaria');
      ws.columns = [
        { header: 'Fecha', key: 'fecha', width: 12 },
        { header: 'Hora', key: 'hora', width: 8 },
        { header: 'Máquina', key: 'maquina', width: 26 },
        { header: 'Placa', key: 'placa', width: 14 },
        { header: 'Serial', key: 'serial', width: 20 },
        { header: 'Origen', key: 'origen', width: 16 },
        { header: 'Tipo / Documento', key: 'tipo', width: 24 },
        { header: 'Nombre de Archivo', key: 'archivo', width: 34 },
        { header: 'Cargado por', key: 'usuario', width: 24 },
        { header: 'Detalle', key: 'detalle', width: 36 },
      ];
      ws.getRow(1).font = { bold: true };
      for (const r of filas) {
        ws.addRow({
          fecha: r.fechaDisplay,
          hora: r.horaDisplay,
          maquina: r.equipoNombre,
          placa: r.equipoPlaca,
          serial: r.equipoSerial,
          origen: r.origenLabel,
          tipo: r.tipoRegistro,
          archivo: r.archivoNombre,
          usuario: r.usuarioNombre,
          detalle: r.detalle,
        });
      }
      const buf = await wb.xlsx.writeBuffer();
      const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `maquinaria-cargas-drive-${hoy}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar el Excel', 'error');
    } finally {
      setExportando(false);
    }
  };

  const handlePdf = async () => {
    if (!filas.length) return;
    setExportando(true);
    try {
      await descargarCargasMaquinariaPdf({
        rows: filas,
        rangoLabel,
        filtrosResumen,
        formato,
      });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar el PDF', 'error');
    } finally {
      setExportando(false);
    }
  };

  const previewFilas = filas.slice(0, MAX_PREVIEW_FILAS);

  return (
    <Modal
      title="📁 Reporte de Archivos y Cargas de Maquinaria (Cotejo Drive)"
      size="xl"
      style={{ width: 'min(1120px, 95vw)', maxWidth: 'min(1120px, 95vw)' }}
      onClose={onClose}
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', flexWrap: 'wrap', gap: '.5rem' }}>
          <span className="muted" style={{ fontSize: '.78rem' }}>
            Mostrando {previewFilas.length} de {filas.length} registro(s) · {totalArchivos} archivo(s)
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
      <div style={{ display: 'grid', gap: '.8rem' }}>
        {headerTabs}
        {/* Período + Formato */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '.75rem' }}>
          <div style={{ display: 'grid', gap: '.35rem' }}>
            <div className="aud-periodo-label">Rango de fechas ({rangoLabel})</div>
            <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
              {([
                ['hoy', 'Hoy'],
                ['7d', 'Últimos 7 días'],
                ['mes', 'Este mes'],
                ['todo', 'Todo'],
              ] as const).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  className={`btn btn-sm ${preset === id ? 'btn-primary' : ''}`}
                  onClick={() => aplicarPreset(id)}
                >
                  {lbl}
                </button>
              ))}
              <input
                type="date"
                className="input"
                aria-label="Desde"
                value={desde}
                onChange={(e) => { setPreset('custom'); setDesde(e.target.value); }}
                style={{ width: 'auto' }}
              />
              <span className="muted">→</span>
              <input
                type="date"
                className="input"
                aria-label="Hasta"
                value={hasta}
                onChange={(e) => { setPreset('custom'); setHasta(e.target.value); }}
                style={{ width: 'auto' }}
              />
            </div>
          </div>

          <div>
            <div className="aud-periodo-label" style={{ marginBottom: '.35rem' }}>
              Presentación (Vista y PDF)
            </div>
            <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap' }}>
              {([
                { id: 'combinado', label: '🧩 Ambos' },
                { id: 'fichas', label: '🗂 Por Máquina' },
                { id: 'tabla', label: '📋 Tabla' },
              ] as const).map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  className={`btn btn-sm ${formato === fmt.id ? 'btn-primary' : ''}`}
                  aria-pressed={formato === fmt.id}
                  onClick={() => setFormato(fmt.id)}
                >
                  {fmt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Filtros combinados */}
        <div className="card" style={{ background: 'var(--bg-2)', padding: '.75rem', display: 'grid', gap: '.65rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '.6rem' }}>
            <div className="form-row" style={{ margin: 0 }}>
              <label>Usuario que cargó</label>
              <SearchMultiSelect
                options={opcionesUsuarios}
                selected={usuariosSel.map((id) => labelPorUsuario.get(id) ?? id)}
                onChange={(lbls) => setUsuariosSel(lbls.map((l) => usuarioPorLabel.get(l) ?? l))}
                placeholder="Todos los usuarios…"
              />
            </div>
            <div className="form-row" style={{ margin: 0 }}>
              <label>Máquina (Nombre · Placa / Serial)</label>
              <SearchMultiSelect
                options={opcionesEquipos}
                selected={equiposSel.map((id) => labelPorEquipo.get(id) ?? id)}
                onChange={(lbls) => setEquiposSel(lbls.map((l) => equipoPorLabel.get(l) ?? l))}
                placeholder="Todas las máquinas…"
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="aud-periodo-label">Tipo:</span>
              {ORIGENES_CARGA.map((o) => {
                const on = origenesSel.includes(o.id);
                return (
                  <button
                    key={o.id}
                    type="button"
                    className={`btn btn-sm ${on ? 'btn-primary' : ''}`}
                    aria-pressed={on}
                    onClick={() => toggleOrigen(o.id)}
                  >
                    {o.icon} {o.label}
                  </button>
                );
              })}
              <button
                type="button"
                className={`btn btn-sm ${soloConArchivo ? 'btn-primary' : ''}`}
                aria-pressed={soloConArchivo}
                onClick={() => setSoloConArchivo((v) => !v)}
                title="Mostrar únicamente registros con archivo adjunto (ideal para cotejar contra Drive)"
              >
                📁 Solo archivos
              </button>
            </div>

            <div style={{ display: 'flex', gap: '.35rem', alignItems: 'center', flex: '1 1 220px', maxWidth: 340 }}>
              <input
                type="search"
                className="input"
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                placeholder="Buscar archivo, placa, serial, factura…"
                style={{ flex: 1 }}
              />
              {(usuariosSel.length > 0 || equiposSel.length > 0 || origenesSel.length > 0 || soloConArchivo || texto) && (
                <button type="button" className="btn btn-sm btn-ghost" onClick={limpiarFiltros}>
                  Limpiar
                </button>
              )}
            </div>
          </div>
        </div>

        {/* KPIs */}
        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
          <span className="badge">Total registros: <strong>{filas.length}</strong></span>
          <span className="badge">Archivos subidos: <strong>{totalArchivos}</strong></span>
          <span className="badge">Máquinas: <strong>{grupos.length}</strong></span>
          <span className="badge">Usuarios: <strong>{totalUsuarios}</strong></span>
        </div>

        {/* Contenido */}
        {loading ? (
          <CargaModulo tipo="tabla" etiqueta={"Cargando documentos, bitácora y fotos de órdenes…"} />
        ) : error ? (
          <div className="badge badge-danger" style={{ padding: '.75rem' }}>{error}</div>
        ) : !filas.length ? (
          <div className="muted" style={{ padding: '1.5rem', textAlign: 'center' }}>
            No hay cargas registradas con los filtros seleccionados.
          </div>
        ) : (
          <div style={{ display: 'grid', gap: '.85rem', maxHeight: '46vh', overflowY: 'auto', paddingRight: '.2rem' }}>
            {(formato === 'fichas' || formato === 'combinado') && (
              <div style={{ display: 'grid', gap: '.6rem' }}>
                {grupos.map((g) => (
                  <div key={g.equipoId || g.equipoEtiqueta} className="card" style={{ padding: '.65rem .8rem', borderLeft: '3px solid var(--accent, #ff8a00)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '.4rem', marginBottom: '.45rem' }}>
                      <strong style={{ fontSize: '.9rem' }}>🚜 {g.equipoEtiqueta}</strong>
                      <span className="muted" style={{ fontSize: '.78rem' }}>
                        {g.conArchivo} archivo(s) · {g.total} registro(s)
                      </span>
                    </div>
                    <div style={{ display: 'grid', gap: '.25rem' }}>
                      {g.items.slice(0, 40).map((r) => (
                        <div
                          key={r.id}
                          style={{
                            display: 'grid',
                            gridTemplateColumns: '115px 110px 150px minmax(180px, 1fr) 150px',
                            gap: '.45rem',
                            alignItems: 'center',
                            fontSize: '.78rem',
                            padding: '.25rem .35rem',
                            background: 'var(--bg-2)',
                            borderRadius: 6,
                          }}
                        >
                          <span className="muted">{r.fechaDisplay} {r.horaDisplay !== '—' ? r.horaDisplay : ''}</span>
                          <span>{r.origenLabel}</span>
                          <span>{r.tipoRegistro}</span>
                          <code style={{ fontSize: '.76rem', wordBreak: 'break-all' }}>{r.archivoNombre}</code>
                          <span className="muted" style={{ textAlign: 'right' }}>{r.usuarioNombre}</span>
                        </div>
                      ))}
                      {g.items.length > 40 && (
                        <span className="muted" style={{ fontSize: '.75rem' }}>
                          … y {g.items.length - 40} registro(s) más en esta máquina (exporta PDF/Excel para verlos todos).
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {(formato === 'tabla' || formato === 'combinado') && (
              <div style={{ overflowX: 'auto' }}>
                <table className="table" style={{ fontSize: '.78rem' }}>
                  <thead>
                    <tr>
                      <th>Fecha / Hora</th>
                      <th>Máquina (Placa / Serial)</th>
                      <th>Origen</th>
                      <th>Tipo / Documento</th>
                      <th>Nombre de Archivo</th>
                      <th>Cargado por</th>
                      <th>Detalle</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewFilas.map((r) => (
                      <tr key={r.id}>
                        <td style={{ whiteSpace: 'nowrap' }}>{r.fechaDisplay} {r.horaDisplay !== '—' ? r.horaDisplay : ''}</td>
                        <td>{r.equipoEtiqueta}</td>
                        <td>{r.origenLabel}</td>
                        <td>{r.tipoRegistro}</td>
                        <td><code style={{ fontSize: '.76rem' }}>{r.archivoNombre}</code></td>
                        <td>{r.usuarioNombre}</td>
                        <td className="muted">{r.detalle}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
