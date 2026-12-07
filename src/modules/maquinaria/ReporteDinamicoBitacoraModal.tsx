/* ============================================================
   Control de Maquinaria · Modal de Reporte Dinámico de Bitácora
   Patrón interactivo de Tesorería (ámbitos, filtros, vista previa
   en vivo en formato ficha técnica con placa visual, visor de
   facturas en vista previa y exportación PDF).
   ============================================================ */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { toast } from '@/shared/ui/Toast';
import type { MaquinariaEquipo } from './maquinariaEquipos.repository';
import {
  FILTRO_REPORTE_DINAMICO_INICIAL,
  ensamblarFichasReporteDinamico,
  fmtFechaCorta,
  fmtMontoMoneda,
  formatearLineaFacturaRepuesto,
  formatearTotalesPorMoneda,
  sumarTotalesPorMoneda,
  type AlcanceReporteBitacora,
  type ContextoEnsamblajeBitacora,
  type FacturaAdjunto,
  type FiltroReporteDinamicoBitacora,
  type TipoReporteBitacora,
} from './reporteDinamicoBitacora';
import {
  cargarContextoReporteDinamicoBitacora,
  obtenerUrlFacturaBitacora,
} from './reporteDinamicoBitacora.repository';
import { generarReporteDinamicoBitacoraPdf } from './reporteDinamicoBitacoraPdf';

function hoyVE(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function diasAtrasVE(dias: number): string {
  const d = new Date(`${hoyVE()}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
}

function primerDiaMesVE(): string {
  return `${hoyVE().slice(0, 7)}-01`;
}

function esPdfNombre(nombre: string): boolean {
  return /\.pdf$/i.test(nombre.trim());
}

/** Placa metálica + matrícula visual en la vista previa, replicando el estilo del módulo. */
function PlacaEquipoPreview({ equipo }: { equipo: MaquinariaEquipo }) {
  const placaVal = (equipo.placa && equipo.placa.trim() && !/^(n\/a|s\/n)$/i.test(equipo.placa.trim()))
    ? equipo.placa.trim().toUpperCase()
    : (equipo.serial?.trim().toUpperCase() || 'SIN PLACA');
  const etiqueta = (equipo.placa && equipo.placa.trim() && !/^(n\/a|s\/n)$/i.test(equipo.placa.trim()))
    ? 'PLACA'
    : (equipo.serial?.trim() ? 'SERIAL / PIN' : 'PLACA');

  return (
    <div
      className="flo-plate"
      style={{
        margin: 0,
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '1rem',
        flexWrap: 'wrap',
        padding: '.75rem 1.05rem',
      }}
    >
      <div style={{ flex: '1 1 260px', minWidth: 0 }}>
        <div className="fila">
          <span className="marca">{equipo.marca || 'Sin marca'}</span>
          <span className="prop">{equipo.propietario || ''}</span>
        </div>
        <div
          style={{
            fontFamily: 'var(--flo-display, inherit)',
            fontWeight: 800,
            fontSize: '1.25rem',
            lineHeight: 1.05,
            textTransform: 'uppercase',
            marginTop: '.12rem',
          }}
        >
          {equipo.equipo}
        </div>
        <div className="modelo" style={{ fontSize: '.86rem', marginTop: '.1rem' }}>
          {[equipo.modelo, equipo.anio, equipo.tipo, equipo.ubicacion].filter(Boolean).join(' · ') || '—'}
        </div>
      </div>

      {/* Matrícula visual tipo placa vehicular */}
      <div
        style={{
          minWidth: 142,
          borderRadius: 8,
          border: '2.5px solid #1e3a5f',
          background: '#ffffff',
          boxShadow: '0 2px 6px rgba(15,23,42,.22), inset 0 0 0 1px rgba(30,58,95,.18)',
          overflow: 'hidden',
          textAlign: 'center',
          flexShrink: 0,
        }}
      >
        <div
          style={{
            background: '#1e3a5f',
            color: '#fff',
            fontSize: '.62rem',
            fontWeight: 800,
            letterSpacing: '.14em',
            padding: '2px 10px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#cbd5e1', display: 'inline-block' }} />
          <span>{etiqueta}</span>
          <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#cbd5e1', display: 'inline-block' }} />
        </div>
        <div
          className="mono"
          style={{
            color: '#0f172a',
            fontWeight: 800,
            fontSize: '1.15rem',
            letterSpacing: '.09em',
            padding: '5px 12px 6px',
            lineHeight: 1.1,
          }}
        >
          {placaVal}
        </div>
      </div>
    </div>
  );
}

/** Visor interno para abrir la factura o comprobante en vista previa. */
function VisorFacturaModal({ adj, onClose }: { adj: FacturaAdjunto; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    obtenerUrlFacturaBitacora(adj)
      .then((u) => { if (vivo) setUrl(u); })
      .catch((e) => { if (vivo) setError(e instanceof Error ? e.message : 'No se pudo cargar la factura.'); });
    return () => { vivo = false; };
  }, [adj]);

  const esPdf = esPdfNombre(adj.nombre) || esPdfNombre(adj.path);

  return (
    <Modal
      title={`${adj.tipo === 'factura' ? '📄 Factura' : '🧾 Comprobante'} · ${adj.nombre}`}
      size="xl"
      onClose={onClose}
      footer={
        <div style={{ display: 'flex', gap: '.5rem', justifyContent: 'flex-end', width: '100%' }}>
          {url && (
            <a className="btn btn-ghost" href={url} target="_blank" rel="noopener noreferrer">
              ↗ Abrir en pestaña nueva
            </a>
          )}
          <button type="button" className="btn btn-primary" onClick={onClose}>Cerrar</button>
        </div>
      }
    >
      {error && <p style={{ color: 'var(--danger)' }}>{error}</p>}
      {!error && !url && <p className="muted" style={{ textAlign: 'center', padding: '2rem 0' }}>Cargando vista previa…</p>}
      {url && (
        esPdf ? (
          <iframe
            src={url}
            title={adj.nombre}
            style={{ width: '100%', height: '68vh', border: '1px solid var(--border)', borderRadius: 8, background: '#fff' }}
          />
        ) : (
          <div style={{ display: 'flex', justifyContent: 'center', background: 'var(--bg-1)', borderRadius: 8, padding: '.75rem', maxHeight: '70vh', overflow: 'auto' }}>
            <img
              src={url}
              alt={adj.nombre}
              style={{ maxWidth: '100%', maxHeight: '66vh', objectFit: 'contain', borderRadius: 6 }}
            />
          </div>
        )
      )}
    </Modal>
  );
}

export interface ReporteDinamicoBitacoraModalProps {
  /** Si se abre desde un equipo específico (ej. BitacoraModal), arranca en modo 1 a 1 con ese equipo. */
  equipoInicial?: MaquinariaEquipo | null;
  tipoInicial?: TipoReporteBitacora;
  onClose: () => void;
}

export function ReporteDinamicoBitacoraModal({
  equipoInicial = null,
  tipoInicial = 'mantenimiento_servicio',
  onClose,
}: ReporteDinamicoBitacoraModalProps) {
  const [filtro, setFiltro] = useState<FiltroReporteDinamicoBitacora>(() => ({
    ...FILTRO_REPORTE_DINAMICO_INICIAL,
    tipoReporte: tipoInicial,
    alcance: equipoInicial ? 'equipo' : 'todos',
    equipoId: equipoInicial?.id ?? '',
  }));
  const [incluirImagenesFacturas, setIncluirImagenesFacturas] = useState(false);
  const [ctx, setCtx] = useState<ContextoEnsamblajeBitacora | null>(null);
  const [cargando, setCargando] = useState(true);
  const [exportando, setExportando] = useState(false);
  const [visorFactura, setVisorFactura] = useState<FacturaAdjunto | null>(null);

  const cargar = useCallback(async (alcance: AlcanceReporteBitacora, equipoId: string) => {
    setCargando(true);
    try {
      const datos = await cargarContextoReporteDinamicoBitacora(alcance === 'equipo' && equipoId ? equipoId : null);
      setCtx(datos);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo cargar la información del reporte', 'error');
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    void cargar(filtro.alcance, filtro.equipoId);
  }, [cargar, filtro.alcance, filtro.equipoId]);

  const setCampo = <K extends keyof FiltroReporteDinamicoBitacora>(k: K, v: FiltroReporteDinamicoBitacora[K]) => {
    setFiltro((prev) => ({ ...prev, [k]: v }));
  };

  const fichas = useMemo(() => {
    if (!ctx) return [];
    return ensamblarFichasReporteDinamico(ctx, filtro);
  }, [ctx, filtro]);

  const opcionesEquipos = useMemo(() => {
    const lista = [...(ctx?.equipos ?? (equipoInicial ? [equipoInicial] : []))]
      .sort((a, b) => a.equipo.localeCompare(b.equipo, 'es'));
    return lista.map((e) => ({
      value: e.id,
      label: `${e.equipo}${e.placa ? ` · ${e.placa}` : ''}`,
    }));
  }, [ctx?.equipos, equipoInicial]);

  const opcionesTipoMant = useMemo(() => {
    if (!ctx) return [];
    const base = ensamblarFichasReporteDinamico(ctx, { ...filtro, tipoMantenimiento: '' });
    const set = new Set<string>();
    for (const f of base) for (const m of f.mantenimientos) set.add(m.tipoMantenimiento);
    return [...set].sort((a, b) => a.localeCompare(b, 'es'));
  }, [ctx, filtro]);

  const opcionesProvOTaller = useMemo(() => {
    if (!ctx) return [];
    const base = ensamblarFichasReporteDinamico(ctx, { ...filtro, proveedorOTaller: '' });
    const set = new Set<string>();
    for (const f of base) {
      if (filtro.tipoReporte === 'mantenimiento_servicio') {
        for (const m of f.mantenimientos) if (m.tallerOMecanico) set.add(m.tallerOMecanico);
      } else {
        for (const r of f.repuestos) if (r.proveedor) set.add(r.proveedor);
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'es'));
  }, [ctx, filtro]);

  const esMant = filtro.tipoReporte === 'mantenimiento_servicio';

  const kpis = useMemo(() => {
    const registros = fichas.reduce((a, f) => a + (esMant ? f.mantenimientos.length : f.repuestos.length), 0);
    const conFactura = fichas.reduce(
      (a, f) => a + (esMant ? f.mantenimientos.filter((x) => x.facturas.length > 0).length : f.repuestos.filter((x) => x.facturas.length > 0).length),
      0,
    );
    const montos = fichas.flatMap((f) =>
      esMant
        ? f.mantenimientos.map((m) => ({ monto: m.costoServicio, moneda: m.moneda }))
        : f.repuestos.map((r) => ({ monto: r.total, moneda: r.moneda })),
    );
    return {
      equipos: fichas.length,
      registros,
      conFactura,
      totales: sumarTotalesPorMoneda(montos),
    };
  }, [fichas, esMant]);

  const subtituloFiltros = useMemo(() => {
    const partes = [
      filtro.alcance === 'equipo'
        ? (fichas[0]?.equipo.equipo ?? 'Equipo seleccionado')
        : `Todos los equipos (${fichas.length})`,
      filtro.desde || filtro.hasta
        ? `${filtro.desde ? fmtFechaCorta(filtro.desde) : 'Inicio'} al ${filtro.hasta ? fmtFechaCorta(filtro.hasta) : 'Presente'}`
        : 'Todo el historial',
      filtro.tipoMantenimiento ? `Tipo: ${filtro.tipoMantenimiento}` : '',
      filtro.proveedorOTaller ? `${esMant ? 'Taller/Mecánico' : 'Proveedor'}: ${filtro.proveedorOTaller}` : '',
      filtro.busqueda.trim() ? `Búsqueda: «${filtro.busqueda.trim()}»` : '',
    ].filter(Boolean);
    return partes.join(' · ');
  }, [filtro, fichas, esMant]);

  const atajoRango = (modo: 'hoy' | 'mes' | '30d' | '90d' | 'todo') => {
    const hoy = hoyVE();
    if (modo === 'todo') setFiltro((p) => ({ ...p, desde: '', hasta: '' }));
    else if (modo === 'hoy') setFiltro((p) => ({ ...p, desde: hoy, hasta: hoy }));
    else if (modo === 'mes') setFiltro((p) => ({ ...p, desde: primerDiaMesVE(), hasta: hoy }));
    else if (modo === '30d') setFiltro((p) => ({ ...p, desde: diasAtrasVE(29), hasta: hoy }));
    else setFiltro((p) => ({ ...p, desde: diasAtrasVE(89), hasta: hoy }));
  };

  async function exportarPdf() {
    setExportando(true);
    try {
      await generarReporteDinamicoBitacoraPdf({
        tipoReporte: filtro.tipoReporte,
        fichas,
        subtituloFiltros,
        incluirImagenesFacturas,
      });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar el PDF', 'error');
    } finally {
      setExportando(false);
    }
  }

  const footer = (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.6rem', width: '100%', flexWrap: 'wrap' }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: '.4rem', fontSize: '.8rem', cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={incluirImagenesFacturas}
          onChange={(e) => setIncluirImagenesFacturas(e.target.checked)}
        />
        <span>Anexar imágenes de facturas al final del PDF</span>
      </label>
      <div style={{ display: 'flex', gap: '.5rem' }}>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cerrar</button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={cargando || exportando || !fichas.length}
          onClick={() => void exportarPdf()}
        >
          {exportando ? 'Generando PDF…' : '📄 Vista previa / Descargar PDF'}
        </button>
      </div>
    </div>
  );

  return (
    <>
      <Modal title="📊 Reporte Dinámico · Bitácora de Maquinaria" size="xl" onClose={onClose} footer={footer}>
        {/* 1. Ámbito (2 reportes principales, estilo Tesorería) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '.5rem', marginBottom: '.75rem' }}>
          <button
            type="button"
            className={`btn ${esMant ? 'btn-primary' : 'btn-ghost'}`}
            style={{ justifyContent: 'center', padding: '.65rem .9rem', fontWeight: 700 }}
            onClick={() => setFiltro((p) => ({ ...p, tipoReporte: 'mantenimiento_servicio', proveedorOTaller: '' }))}
          >
            🔧 MANTENIMIENTO Y SERVICIO
          </button>
          <button
            type="button"
            className={`btn ${!esMant ? 'btn-primary' : 'btn-ghost'}`}
            style={{ justifyContent: 'center', padding: '.65rem .9rem', fontWeight: 700 }}
            onClick={() => setFiltro((p) => ({ ...p, tipoReporte: 'repuestos_insumos', tipoMantenimiento: '', proveedorOTaller: '' }))}
          >
            🔩 REPUESTOS E INSUMOS
          </button>
        </div>

        {/* 2. Alcance (1 a 1 vs Todos) + Selector de equipo + Fechas */}
        <div className="card" style={{ margin: '0 0 .75rem', padding: '.7rem .85rem', background: 'var(--bg-1)', display: 'grid', gap: '.6rem' }}>
          <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div style={{ display: 'flex', gap: '.3rem' }}>
              <button
                type="button"
                className={`btn btn-sm ${filtro.alcance === 'equipo' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setFiltro((p) => ({
                  ...p,
                  alcance: 'equipo',
                  equipoId: p.equipoId || equipoInicial?.id || opcionesEquipos[0]?.value || '',
                }))}
              >
                🚜 Uno a uno
              </button>
              <button
                type="button"
                className={`btn btn-sm ${filtro.alcance === 'todos' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setCampo('alcance', 'todos')}
              >
                📋 Todos los equipos
              </button>
            </div>

            {filtro.alcance === 'equipo' && (
              <div className="form-row" style={{ margin: 0, flex: '2 1 260px' }}>
                <label>Equipo / Vehículo</label>
                <SearchSelect
                  value={filtro.equipoId}
                  onChange={(v) => setCampo('equipoId', v)}
                  options={opcionesEquipos}
                  placeholder="Buscar por nombre o placa…"
                />
              </div>
            )}

            <div className="form-row" style={{ margin: 0, flex: '1 1 135px' }}>
              <label>Desde</label>
              <input className="input" type="date" value={filtro.desde} max={filtro.hasta || undefined} onChange={(e) => setCampo('desde', e.target.value)} />
            </div>
            <div className="form-row" style={{ margin: 0, flex: '1 1 135px' }}>
              <label>Hasta</label>
              <input className="input" type="date" value={filtro.hasta} min={filtro.desde || undefined} onChange={(e) => setCampo('hasta', e.target.value)} />
            </div>

            <div style={{ display: 'flex', gap: '.25rem', flexWrap: 'wrap', paddingBottom: '.15rem' }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => atajoRango('hoy')}>Hoy</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => atajoRango('mes')}>Mes</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => atajoRango('30d')}>30 días</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => atajoRango('90d')}>90 días</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => atajoRango('todo')}>Todo</button>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div className="form-row" style={{ margin: 0, flex: '2 1 220px' }}>
              <label>Buscar</label>
              <input
                className="input"
                type="search"
                value={filtro.busqueda}
                onChange={(e) => setCampo('busqueda', e.target.value)}
                placeholder={esMant ? '🔍 Servicio, taller, mecánico, solicitante, analista, comprobante…' : '🔍 Repuesto, proveedor, solicitante, comprobante…'}
              />
            </div>

            {esMant && (
              <div className="form-row" style={{ margin: 0, flex: '1 1 170px' }}>
                <label>Tipo de mantenimiento</label>
                <select className="input" value={filtro.tipoMantenimiento} onChange={(e) => setCampo('tipoMantenimiento', e.target.value)}>
                  <option value="">Todos los tipos</option>
                  {opcionesTipoMant.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
            )}

            <div className="form-row" style={{ margin: 0, flex: '1 1 170px' }}>
              <label>{esMant ? 'Taller o mecánico' : 'Proveedor'}</label>
              <select className="input" value={filtro.proveedorOTaller} onChange={(e) => setCampo('proveedorOTaller', e.target.value)}>
                <option value="">Todos</option>
                {opcionesProvOTaller.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>

            {esMant && filtro.alcance === 'equipo' && (
              <div className="form-row" style={{ margin: 0, flex: '1 1 165px' }}>
                <label>Fecha próximo mant. (opcional)</label>
                <input
                  className="input"
                  type="date"
                  value={filtro.fechaProximoManual}
                  onChange={(e) => setCampo('fechaProximoManual', e.target.value)}
                  title="Si indicas una fecha aquí, saldrá exactamente esa fecha centrada y en negrita al final del PDF"
                />
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', fontSize: '.8rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '.35rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={filtro.soloConCosto} onChange={(e) => setCampo('soloConCosto', e.target.checked)} />
              <span>Solo con costo cargado por Compras</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '.35rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={filtro.soloConFactura} onChange={(e) => setCampo('soloConFactura', e.target.checked)} />
              <span>Solo con factura adjunta</span>
            </label>
          </div>
        </div>

        {/* 3. KPIs resumen */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '.5rem', marginBottom: '.85rem' }}>
          <div className="card" style={{ margin: 0, padding: '.5rem .75rem' }}>
            <div className="muted" style={{ fontSize: '.68rem' }}>EQUIPOS EN REPORTE</div>
            <div className="mono" style={{ fontSize: '1.15rem', fontWeight: 700 }}>{kpis.equipos}</div>
          </div>
          <div className="card" style={{ margin: 0, padding: '.5rem .75rem' }}>
            <div className="muted" style={{ fontSize: '.68rem' }}>{esMant ? 'SERVICIOS / MANT.' : 'ÓRDENES REPUESTOS'}</div>
            <div className="mono" style={{ fontSize: '1.15rem', fontWeight: 700 }}>{kpis.registros}</div>
          </div>
          <div className="card" style={{ margin: 0, padding: '.5rem .75rem' }}>
            <div className="muted" style={{ fontSize: '.68rem' }}>TOTAL ACUMULADO</div>
            <div className="mono" style={{ fontSize: '1.02rem', fontWeight: 700, color: 'var(--primary)' }}>
              {formatearTotalesPorMoneda(kpis.totales)}
            </div>
          </div>
          <div className="card" style={{ margin: 0, padding: '.5rem .75rem' }}>
            <div className="muted" style={{ fontSize: '.68rem' }}>CON FACTURA EN VISTA PREVIA</div>
            <div className="mono" style={{ fontSize: '1.15rem', fontWeight: 700 }}>{kpis.conFactura}</div>
          </div>
        </div>

        {/* 4. Vista previa en vivo formato Ficha Técnica */}
        <div style={{ maxHeight: '52vh', overflowY: 'auto', display: 'grid', gap: '1rem', paddingRight: '.2rem' }}>
          {cargando && <p className="muted" style={{ textAlign: 'center', padding: '2rem 0' }}>Cargando datos de Bitácora, Compras y Tesorería…</p>}
          {!cargando && !fichas.length && (
            <p className="muted" style={{ textAlign: 'center', padding: '2rem 0' }}>
              No hay registros de {esMant ? 'Mantenimiento y Servicio' : 'Repuestos e Insumos'} con los filtros actuales.
            </p>
          )}

          {!cargando && fichas.map((ficha) => (
            <section
              key={ficha.equipo.id}
              className="card"
              style={{ margin: 0, padding: '.85rem', display: 'grid', gap: '.7rem', border: '1px solid var(--border-strong, var(--border))' }}
            >
              <PlacaEquipoPreview equipo={ficha.equipo} />

              {esMant ? (
                <>
                  {!ficha.mantenimientos.length ? (
                    <p className="muted" style={{ margin: '.25rem 0', fontSize: '.85rem' }}>Sin mantenimientos ni servicios en este rango.</p>
                  ) : (
                    ficha.mantenimientos.map((reg) => (
                      <article
                        key={reg.id}
                        style={{
                          border: '1px solid var(--border)',
                          borderLeft: '4px solid var(--primary)',
                          borderRadius: 8,
                          padding: '.65rem .8rem',
                          background: 'var(--bg-1)',
                          display: 'grid',
                          gap: '.45rem',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
                          <div>
                            <strong style={{ fontSize: '.92rem', letterSpacing: '.02em' }}>{reg.tipoMantenimiento}</strong>
                            {reg.codigoReferencia && <span className="badge" style={{ marginLeft: '.45rem', fontSize: '.7rem' }}>{reg.codigoReferencia}</span>}
                            {reg.estadoCompra && <span className="badge info" style={{ marginLeft: '.3rem', fontSize: '.7rem' }}>{reg.estadoCompra}</span>}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '.6rem' }}>
                            <span className="muted mono" style={{ fontSize: '.8rem' }}>{fmtFechaCorta(reg.fecha)}</span>
                            <strong className="mono" style={{ color: reg.costoServicio != null ? 'var(--primary)' : 'var(--text-muted)', fontSize: '.95rem' }}>
                              {reg.costoServicio != null ? fmtMontoMoneda(reg.costoServicio, reg.moneda) : 'Sin costo'}
                            </strong>
                          </div>
                        </div>

                        <div style={{ fontSize: '.84rem', whiteSpace: 'pre-line', lineHeight: 1.4 }}>
                          <span className="muted">Servicio realizado: </span>
                          {reg.servicioRealizado}
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '.35rem .75rem', fontSize: '.79rem', borderTop: '1px dashed var(--border)', paddingTop: '.4rem' }}>
                          <div><span className="muted">Taller / mecánico:</span> <strong>{reg.tallerOMecanico || '—'}</strong></div>
                          <div><span className="muted">Solicitado por:</span> <strong>{reg.solicitadoPor || '—'}</strong></div>
                          <div><span className="muted">Analista solicitud:</span> <strong>{reg.analistaSolicitud || '—'}</strong></div>
                          <div><span className="muted">N° Comprobante (Tesorería):</span> <strong className="mono">{reg.numeroComprobantePago || '—'}</strong></div>
                          {reg.datosPago?.metodoTexto && (
                            <div style={{ gridColumn: '1 / -1' }}>
                              <span className="muted">Datos del pago:</span> {reg.datosPago.metodoTexto}
                              {reg.datosPago.fechaPago ? ` · Pagado el ${fmtFechaCorta(reg.datosPago.fechaPago)}` : ''}
                            </div>
                          )}
                        </div>

                        {reg.facturas.length > 0 && (
                          <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap', paddingTop: '.2rem' }}>
                            {reg.facturas.map((fac, idx) => (
                              <button
                                key={`${fac.path}-${idx}`}
                                type="button"
                                className="btn btn-sm btn-ghost"
                                onClick={() => setVisorFactura(fac)}
                              >
                                {fac.tipo === 'factura' ? '📄 Ver factura' : '🧾 Ver comprobante'} ({fac.nombre})
                              </button>
                            ))}
                          </div>
                        )}
                      </article>
                    ))
                  )}

                  {/* Totales del equipo */}
                  {ficha.mantenimientos.length > 0 && (
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '.5rem .8rem',
                        borderRadius: 8,
                        background: 'color-mix(in srgb, var(--primary) 12%, var(--surface))',
                        border: '1px solid color-mix(in srgb, var(--primary) 40%, var(--border))',
                        fontWeight: 700,
                      }}
                    >
                      <span>TOTAL MANTENIMIENTO Y SERVICIO ({ficha.mantenimientos.length})</span>
                      <span className="mono" style={{ color: 'var(--primary)', fontSize: '1rem' }}>
                        {formatearTotalesPorMoneda(ficha.totalesMantPorMoneda)}
                      </span>
                    </div>
                  )}

                  {/* PRÓXIMO MANTENIMIENTO centrado, en negrita y letra un poco más grande */}
                  <div
                    style={{
                      textAlign: 'center',
                      padding: '.7rem 1rem',
                      borderRadius: 8,
                      border: '1.5px solid #1e3a5f',
                      background: 'var(--bg-1)',
                    }}
                  >
                    <div style={{ fontWeight: 800, fontSize: '1.08rem', letterSpacing: '.03em' }}>
                      {ficha.proximoMantenimiento.etiqueta}
                    </div>
                    {ficha.proximoMantenimiento.detalleLectura &&
                      !ficha.proximoMantenimiento.etiqueta.toUpperCase().includes(ficha.proximoMantenimiento.detalleLectura.toUpperCase()) && (
                        <div className="muted" style={{ fontSize: '.78rem', marginTop: '.15rem' }}>
                          {ficha.proximoMantenimiento.detalleLectura}
                        </div>
                      )}
                  </div>
                </>
              ) : (
                <>
                  {!ficha.repuestos.length ? (
                    <p className="muted" style={{ margin: '.25rem 0', fontSize: '.85rem' }}>Sin repuestos ni insumos registrados en este rango.</p>
                  ) : (
                    ficha.repuestos.map((reg) => (
                      <article
                        key={reg.id}
                        style={{
                          border: '1px solid var(--border)',
                          borderLeft: '4px solid #1e3a5f',
                          borderRadius: 8,
                          padding: '.7rem .85rem',
                          background: 'var(--bg-1)',
                          display: 'grid',
                          gap: '.5rem',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '.45rem', flexWrap: 'wrap' }}>
                            <strong className="mono">{fmtFechaCorta(reg.fecha)}</strong>
                            {reg.codigoReferencia && <span className="badge">{reg.codigoReferencia}</span>}
                            {reg.estadoCompra && <span className="badge info">{reg.estadoCompra}</span>}
                          </div>
                          <strong className="mono" style={{ color: 'var(--primary)', fontSize: '.98rem' }}>
                            {reg.total != null ? fmtMontoMoneda(reg.total, reg.moneda) : '—'}
                          </strong>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '.3rem .75rem', fontSize: '.79rem' }}>
                          <div><span className="muted">Proveedor:</span> <strong>{reg.proveedor || '—'}</strong></div>
                          <div><span className="muted">Solicitado por:</span> <strong>{reg.solicitadoPor || '—'}</strong></div>
                          <div><span className="muted">Analista:</span> <strong>{reg.analistaSolicitud || '—'}</strong></div>
                          <div><span className="muted">N° Comprobante (Tesorería):</span> <strong className="mono">{reg.numeroComprobantePago || '—'}</strong></div>
                          {reg.datosPago?.metodoTexto && (
                            <div style={{ gridColumn: '1 / -1' }}>
                              <span className="muted">Datos del pago:</span> {reg.datosPago.metodoTexto}
                              {reg.datosPago.fechaPago ? ` · Pagado el ${fmtFechaCorta(reg.datosPago.fechaPago)}` : ''}
                            </div>
                          )}
                        </div>

                        {/* Tabla estilo factura de repuestos e insumos */}
                        <div className="table-wrap" style={{ margin: 0 }}>
                          <table className="table" style={{ fontSize: '.8rem', margin: 0 }}>
                            <thead>
                              <tr>
                                <th>Descripción de Repuestos e Insumos</th>
                                <th style={{ textAlign: 'right' }}>Cant.</th>
                                <th style={{ textAlign: 'center' }}>Unid.</th>
                                <th style={{ textAlign: 'right' }}>Precio Unit.</th>
                                <th style={{ textAlign: 'right' }}>Total</th>
                              </tr>
                            </thead>
                            <tbody>
                              {reg.items.map((it, idx) => (
                                <tr key={idx} title={formatearLineaFacturaRepuesto(it)}>
                                  <td><strong>- {it.descripcion.toUpperCase()}</strong></td>
                                  <td className="mono" style={{ textAlign: 'right' }}>{it.cantidad.toLocaleString('es-VE', { maximumFractionDigits: 2 })}</td>
                                  <td style={{ textAlign: 'center' }}>{it.unidad}</td>
                                  <td className="mono" style={{ textAlign: 'right' }}>{it.precioUnitario != null ? fmtMontoMoneda(it.precioUnitario, it.moneda) : '—'}</td>
                                  <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{it.subtotal != null ? fmtMontoMoneda(it.subtotal, it.moneda) : '—'}</td>
                                </tr>
                              ))}
                              <tr>
                                <td colSpan={4} style={{ textAlign: 'right', fontWeight: 700 }}>TOTAL</td>
                                <td className="mono" style={{ textAlign: 'right', fontWeight: 800, color: 'var(--primary)' }}>
                                  {reg.total != null ? fmtMontoMoneda(reg.total, reg.moneda) : '—'}
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </div>

                        {reg.facturas.length > 0 && (
                          <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
                            {reg.facturas.map((fac, idx) => (
                              <button
                                key={`${fac.path}-${idx}`}
                                type="button"
                                className="btn btn-sm btn-ghost"
                                onClick={() => setVisorFactura(fac)}
                              >
                                {fac.tipo === 'factura' ? '📄 Ver factura' : '🧾 Ver comprobante'} ({fac.nombre})
                              </button>
                            ))}
                          </div>
                        )}
                      </article>
                    ))
                  )}

                  {ficha.repuestos.length > 0 && (
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '.5rem .8rem',
                        borderRadius: 8,
                        background: 'color-mix(in srgb, var(--primary) 12%, var(--surface))',
                        border: '1px solid color-mix(in srgb, var(--primary) 40%, var(--border))',
                        fontWeight: 700,
                      }}
                    >
                      <span>TOTAL REPUESTOS E INSUMOS ({ficha.repuestos.length})</span>
                      <span className="mono" style={{ color: 'var(--primary)', fontSize: '1rem' }}>
                        {formatearTotalesPorMoneda(ficha.totalesRepPorMoneda)}
                      </span>
                    </div>
                  )}
                </>
              )}
            </section>
          ))}
        </div>
      </Modal>

      {visorFactura && <VisorFacturaModal adj={visorFactura} onClose={() => setVisorFactura(null)} />}
    </>
  );
}
