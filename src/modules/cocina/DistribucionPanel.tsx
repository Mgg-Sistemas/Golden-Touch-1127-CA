/* ============================================================
   Golden Touch · Cocina · Vista «📊 Distribución» del mercado

   21/09/2026: el control
   de distribución deja de ser una pantalla aparte y pasa a ser UNA VISTA MÁS
   del panel del mercado, al lado de Disponible / Movimientos / Ambos. Es el
   lugar correcto: se mira el mismo ciclo, con la misma ventana de fechas, sin
   cambiar de pantalla ni volver a elegir el período.

   El motor es el de GT (`controlDistribucion`), no el de MGG, por una razón
   concreta: MGG estima la demanda anual como «consumo ÷ días CON consumo × 365»,
   y eso multiplica el pedido de cualquier víver que se sirva de vez en cuando
   (un producto servido un solo día del ciclo daría 365 raciones al año). GT lo
   anualiza sobre los días del período; ver `demandaAnualEstimada`.
   ============================================================ */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from '@/shared/ui/Toast';
import { EmptyState } from '@/shared/ui/EmptyState';
import { useRealtime } from '@/shared/lib/useRealtime';
import { norm } from '@/shared/lib/texto';
import { mensajeError } from '@/shared/lib/errores';
import { date as fmtDate } from '@/shared/lib/format';
import {
  ESTADO_STOCK_BADGE, ESTADO_STOCK_LABEL, filtrarDistribucion, subtituloFiltro,
  type FiltroDistribucion,
} from './controlDistribucion';
import {
  cargarControl, ordenarPorUrgencia, type Control, type ControlProducto,
} from './controlDistribucion.repository';
import { descargarControlDistribucionPdf } from './controlDistribucionPdf';
import { DetalleMovimientosReporte } from './DetalleMovimientosReporte';
import { filtrarViveres, ventanaDelReporte } from './detalleDistribucion';
import { hoyCaracas } from './comidaMovil';

const num = (v: number, dec = 2) =>
  Number(v ?? 0).toLocaleString('es-VE', { minimumFractionDigits: dec, maximumFractionDigits: dec });

/** Sin rango elegido: «desde» es el inicio del ciclo y «hasta» es hoy, resueltos en cada lectura. */
const SIN_ELEGIR = { desde: '', hasta: '' };

export function DistribucionPanel({ inicioCiclo, saldoCiclo, onAbrirDetalle, onResumen, onSolicitarReposicion }: {
  /** Inicio del mercado abierto (ISO). La vista arranca en ese ciclo. */
  inicioCiclo: string;
  saldoCiclo?: { producto_id: string; cantidad: number }[] | null;
  /** Abre la pantalla completa (rango libre + registro del conteo físico). */
  onAbrirDetalle: () => void;
  /** Informa al panel principal cuántos artículos requieren reposición. */
  onResumen?: (r: { reordenar: number; alerta: number }) => void;
  /** Acción opcional para enviar solicitud de reposición a Compras. */
  onSolicitarReposicion?: () => void;
}) {
  // El rango arranca en el ciclo abierto, que es lo que se mira todos los días, y
  // se puede mover: el reporte sirve igual para un mes cerrado o para una semana.
  //
  // «HASTA» ES HOY, Y HOY SE CALCULA EN CADA LECTURA (27/10/2026). Antes el «hasta»
  // se tomaba UNA sola vez al montar el panel. Esta pantalla queda abierta días en la
  // PC y se refresca sola con Realtime, así que cada refresco volvía a leer con el
  // tope del día en que se abrió: las comidas cargadas desde el teléfono del 19 al
  // 27/10 estaban en la base, pero el libro de la PC terminaba el 18 (el día del
  // corte) y «Queda» era el stock reconstruido a esa fecha. Ahora un campo vacío
  // significa «el inicio del ciclo» / «hoy», y se resuelve al leer (ventanaDelReporte).
  const [rango, setRango] = useState(SIN_ELEGIR);
  // Si se abre otro mercado, el rango vuelve al ciclo nuevo: dejarlo en el viejo
  // mostraría un reporte de otro ciclo sin avisar.
  const cicloDesde = (inicioCiclo ?? '').slice(0, 10);
  const cicloVisto = useRef(cicloDesde);
  useEffect(() => {
    if (cicloVisto.current === cicloDesde) return;
    cicloVisto.current = cicloDesde;
    setRango(SIN_ELEGIR);
  }, [cicloDesde]);
  // Un tic por minuto para enterarse de que cambió el día (en Caracas) aunque no
  // llegue ningún evento: a medianoche el libro pasa solo al día nuevo.
  const [hoy, setHoy] = useState(hoyCaracas);
  useEffect(() => {
    const t = setInterval(() => setHoy((h) => { const n = hoyCaracas(); return n === h ? h : n; }), 60_000);
    return () => clearInterval(t);
  }, []);
  const { desde, hasta, esDelCiclo } = ventanaDelReporte(inicioCiclo, rango, hoy);
  const [control, setControl] = useState<Control | null>(null);
  const [loading, setLoading] = useState(true);
  const [buscar, setBuscar] = useState('');
  const [fEstado, setFEstado] = useState<FiltroDistribucion>('todos');
  const [abierto, setAbierto] = useState<string | null>(null);

  // El saldo guardado solo vale si el reporte arranca donde arrancó el ciclo: en un
  // rango elegido a mano ese saldo es de otro día y hay que deducirlo del kardex.
  const aperturas = useMemo(() => {
    if (desde !== cicloDesde || !saldoCiclo?.length) return null;
    return new Map(saldoCiclo.map((s) => [s.producto_id, Number(s.cantidad) || 0]));
  }, [desde, cicloDesde, saldoCiclo]);

  const recargar = useCallback(async () => {
    try {
      // Con el saldo guardado, el kardex cuenta desde el instante del ciclo: lo de antes ya está en el saldo.
      // El tope se vuelve a resolver aquí: un refresco de Realtime que llega después de
      // medianoche lee hasta el día nuevo, no hasta el día en que se pintó la pantalla.
      const v = ventanaDelReporte(inicioCiclo, rango, hoyCaracas());
      setControl(await cargarControl(v.desde, v.hasta, { aperturas, desdeInstante: aperturas ? inicioCiclo : null }));
    } catch (e) {
      toast(mensajeError(e, 'No se pudo cargar la distribución'), 'error');
    }
    // `desde`/`hasta` van en las dependencias para releer cuando cambian (rango o día nuevo).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desde, hasta, rango, aperturas, inicioCiclo]);

  useEffect(() => {
    setLoading(true);
    void recargar().finally(() => setLoading(false));
  }, [recargar]);

  // `productos`: al desactivar uno en Inventario sale de la tabla sin recargar.
  useRealtime(['cocina_movimientos', 'movimientos', 'productos', 'cocina_conteos', 'cocina_eoq'], () => { void recargar(); });

  // Lo que se ve es exactamente lo que sale en el PDF: primero el recorte, después
  // la búsqueda. El orden sigue siendo el de urgencia dentro de lo que quede.
  const productos = useMemo(() => {
    const todos = filtrarDistribucion(ordenarPorUrgencia(control?.productos ?? []), fEstado);
    const q = norm(buscar.trim());
    if (!q) return todos;
    return todos.filter((p) => norm(`${p.nombre} ${p.sku}`).includes(q));
  }, [control, buscar, fEstado]);

  // La ecuación del período para TODO el mercado: lo que había, lo que se consumió,
  // lo que sacó o corrigió Inventario, y lo que queda. Es el resumen que se pidió.
  const totales = useMemo(() => {
    const ps = control?.productos ?? [];
    const suma = (f: (p: ControlProducto) => number) =>
      Math.round(ps.reduce((a, p) => a + f(p), 0) * 100) / 100;
    return {
      viveres: ps.length,
      reordenar: ps.filter((p) => p.estado === 'reordenar').length,
      alerta: ps.filter((p) => p.estado === 'alerta').length,
      habia: suma((p) => p.totales.disponible),
      consumo: suma((p) => p.totales.consumo),
      salidas: suma((p) => p.totales.salidas),
      ajustes: suma((p) => p.totales.ajustes),
      queda: suma((p) => p.totales.invFinal),
      mermas: suma((p) => p.totales.merma),
      comensales: [...(control?.comensalesPorDia.values() ?? [])].reduce((a, b) => a + b, 0),
    };
  }, [control]);

  useEffect(() => {
    if (control && onResumen) {
      onResumen({ reordenar: totales.reordenar, alerta: totales.alerta });
    }
  }, [control, onResumen, totales.reordenar, totales.alerta]);

  // El detalle sigue el recorte de arriba. Un conjunto vacío significa «todos», así
  // que sin recorte no se arma nada.
  const idsVisibles = useMemo(
    () => new Set(productos.length === (control?.productos.length ?? 0) ? [] : productos.map((p) => p.producto_id)),
    [productos, control],
  );

  /** Los totales de lo que se está viendo, para el pie de la tabla. */
  const totalesVista = useMemo(() => {
    const suma = (f: (p: ControlProducto) => number) =>
      Math.round(productos.reduce((a, p) => a + f(p), 0) * 100) / 100;
    return {
      habia: suma((p) => p.totales.disponible),
      consumo: suma((p) => p.totales.consumo),
      salidas: suma((p) => p.totales.salidas),
      ajustes: suma((p) => p.totales.ajustes),
      merma: suma((p) => p.totales.merma),
      queda: suma((p) => p.totales.invFinal),
    };
  }, [productos]);

  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.6rem', flexWrap: 'wrap', marginBottom: '.65rem' }}>
        <div className="card-title" style={{ margin: 0 }}>
          Sugerencia de compra{' '}
          <span className="muted" style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>
            · compara la existencia actual con el nivel mínimo de reposición según consumo diario
          </span>
        </div>
        <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
          {onSolicitarReposicion && (
            <button type="button" className="btn btn-sm btn-primary" onClick={onSolicitarReposicion}>
              🛒 Solicitar reposición
            </button>
          )}
          <button type="button" className="btn btn-sm btn-ghost" onClick={onAbrirDetalle}
            title="Seleccionar otro rango de fechas y registrar conteo físico">🔍 Rango y conteo</button>
          <button className="btn btn-sm btn-ghost" disabled={!control || !productos.length}
            onClick={() => {
              if (!control) return;
              descargarControlDistribucionPdf(control, null, {
                productos,
                subtitulo: subtituloFiltro(fEstado, buscar),
                sufijoArchivo: fEstado === 'todos' ? '' : fEstado,
                // El papel lleva el mismo detalle que la pantalla: si arriba quedaron
                // los víveres con ajustes, el detalle es el de esos víveres.
                detalle: filtrarViveres(control.detalle, idsVisibles),
              }).catch((e) => toast(mensajeError(e, 'No se pudo generar el PDF'), 'error'));
            }}
            title={fEstado === 'todos' && !buscar.trim()
              ? 'El resumen del mercado entero y el detalle de sus movimientos'
              : `Solo los ${productos.length} víveres que se están viendo, con su detalle`}>↓ PDF</button>
        </div>
      </div>

      {/* Las tarjetas son el filtro: tocar una deja abajo los víveres que la componen,
          y volver a tocarla muestra el mercado entero. */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '.5rem', marginBottom: '.7rem' }}>
        <Tira titulo="Artículos" valor={String(totales.viveres)} filtro="todos" activo={fEstado} onFiltrar={setFEstado}
          ayuda="Mostrar todos los artículos" />
        <Tira titulo="🚨 Reponer" valor={String(totales.reordenar)} tono={totales.reordenar ? 'danger' : undefined}
          filtro="reordenar" activo={fEstado} onFiltrar={setFEstado} ayuda="Filtrar artículos que requieren reposición" />
        <Tira titulo="⚠ Próximos" valor={String(totales.alerta)} tono={totales.alerta ? 'warning' : undefined}
          filtro="alerta" activo={fEstado} onFiltrar={setFEstado} ayuda="Filtrar artículos próximos al nivel de reposición" />
        <Tira titulo="📦 Disponible" valor={num(totales.habia)}
          ayuda="Saldo inicial más entradas registradas en el período" />
        <Tira titulo="🍽 Consumido" valor={num(totales.consumo)}
          filtro="con-consumo" activo={fEstado} onFiltrar={setFEstado} ayuda="Filtrar artículos con consumo" />
        <Tira titulo="📤 Salidas inv." valor={num(totales.salidas)} tono={totales.salidas > 0 ? 'warning' : undefined}
          filtro="con-salidas" activo={fEstado} onFiltrar={setFEstado}
          ayuda="Salidas de inventario distintas al consumo de comidas" />
        <Tira titulo="✏ Ajustes" valor={num(totales.ajustes)} tono={totales.ajustes > 0 ? 'warning' : undefined}
          filtro="con-ajustes" activo={fEstado} onFiltrar={setFEstado}
          ayuda="Ajustes negativos de inventario" />
        <Tira titulo="✅ Saldo inv." valor={num(totales.queda)}
          ayuda="Saldo al final del período" />
        <Tira titulo="Mermas" valor={num(totales.mermas)} tono={totales.mermas < 0 ? 'danger' : undefined}
          filtro="con-merma" activo={fEstado} onFiltrar={setFEstado} ayuda="Filtrar artículos con merma" />
        <Tira titulo="Comensales" valor={String(totales.comensales)} />
      </div>

      <div style={{ display: 'flex', gap: '.5rem', alignItems: 'center', marginBottom: '.5rem', flexWrap: 'wrap' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: '.3rem' }}>
          <span className="muted" style={{ fontSize: '.75rem' }}>Desde</span>
          <input className="input" type="date" style={{ maxWidth: 150 }} value={desde}
            max={hasta}
            onChange={(e) => setRango((r) => ({ ...r, desde: e.target.value }))} />
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: '.3rem' }}>
          <span className="muted" style={{ fontSize: '.75rem' }}>Hasta</span>
          <input className="input" type="date" style={{ maxWidth: 150 }} value={hasta}
            min={desde} max={hoy}
            onChange={(e) => setRango((r) => ({ ...r, hasta: e.target.value }))} />
        </label>
        {!esDelCiclo && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRango(SIN_ELEGIR)}
            title="Volver al mercado abierto: desde su inicio hasta hoy">↺ Al ciclo</button>
        )}
        <input className="input" style={{ maxWidth: 260 }} placeholder="Buscar víver por nombre o código"
          value={buscar} onChange={(e) => setBuscar(e.target.value)} />
        <select className="input" style={{ maxWidth: 210 }} value={fEstado}
          onChange={(e) => setFEstado(e.target.value as FiltroDistribucion)}
          title="Dejar solo esos víveres: la lista y el PDF salen con eso">
          <option value="todos">Todos los artículos</option>
          <option value="reordenar">🚨 Reponer</option>
          <option value="alerta">⚠ Próximos</option>
          <option value="normal">✅ Suficiente</option>
          <option value="con-consumo">Con consumo</option>
          <option value="con-salidas">Con salidas de inventario</option>
          <option value="con-ajustes">Con ajustes manuales</option>
          <option value="con-merma">Con merma</option>
        </select>
        <span className="muted" style={{ fontSize: '.78rem' }}>
          Del {fmtDate(desde)} al {fmtDate(hasta)} · {esDelCiclo ? 'el ciclo abierto, hasta hoy' : 'rango elegido'}
          {fEstado !== 'todos' && ` · ${productos.length} de ${totales.viveres}`}
        </span>
      </div>

      {loading && (
        <div style={{ display: 'grid', gap: '.45rem', marginBottom: '.5rem' }}>
          <div className="compras-skel" style={{ height: 34 }} />
          <div className="compras-skel" style={{ height: 34 }} />
          <div className="compras-skel" style={{ height: 34 }} />
        </div>
      )}
      {!loading && !productos.length && (
        <EmptyState message={fEstado === 'todos'
          ? 'No hay artículos con movimiento en este ciclo'
          : 'No hay artículos que coincidan con este filtro'} />
      )}

      {!loading && !!productos.length && (
        <div className="table-wrap">
          <table className="table" style={{ fontSize: '.84rem' }}>
            <thead>
              <tr>
                <th>Artículo</th>
                <th style={{ textAlign: 'right' }} title="Saldo inicial más entradas del período">Disponible</th>
                <th style={{ textAlign: 'right' }} title="Consumo registrado en comidas">Consumido</th>
                <th style={{ textAlign: 'right' }} title="Salidas de inventario distintas al consumo de comidas">Salidas inv.</th>
                <th style={{ textAlign: 'right' }} title="Ajustes negativos de inventario">Ajustes</th>
                <th style={{ textAlign: 'right' }} title="Saldo al final del período">Saldo inv.</th>
                <th style={{ textAlign: 'right' }}>Prom./día</th>
                <th style={{ textAlign: 'right' }}>Ratio</th>
                <th style={{ textAlign: 'right' }}>Merma</th>
                <th style={{ textAlign: 'right' }} title="Existencia mínima a partir de la cual se recomienda reponer">Nivel de reposición</th>
                <th style={{ textAlign: 'right' }} title="Cantidad recomendada para la siguiente compra según el consumo diario">Cantidad sugerida</th>
                <th style={{ textAlign: 'right' }}>Frecuencia</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {productos.map((p) => (
                <FilaViver key={p.producto_id} p={p}
                  abierto={abierto === p.producto_id}
                  onToggle={() => setAbierto((x) => (x === p.producto_id ? null : p.producto_id))} />
              ))}
            </tbody>
            {/* El resumen de lo que se está viendo. Son unidades de víveres distintos, así
                que la suma sirve para cotejar contra el panel, no como una cantidad sola. */}
            <tfoot>
              <tr>
                <th style={{ textAlign: 'left' }}>
                  TOTAL{productos.length !== totales.viveres ? ` (${productos.length} víveres)` : ''}
                </th>
                <th className="mono" style={{ textAlign: 'right' }}>{num(totalesVista.habia)}</th>
                <th className="mono" style={{ textAlign: 'right' }}>{num(totalesVista.consumo)}</th>
                <th className="mono" style={{ textAlign: 'right' }}>{num(totalesVista.salidas)}</th>
                <th className="mono" style={{ textAlign: 'right' }}>{num(totalesVista.ajustes)}</th>
                <th className="mono" style={{ textAlign: 'right' }}>{num(totalesVista.queda)}</th>
                <th colSpan={3} className="mono" style={{ textAlign: 'right' }}>{num(totalesVista.merma)}</th>
                <th colSpan={4} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {!loading && !!control && (
        <DetalleMovimientosReporte filas={control.detalle} idsVisibles={idsVisibles}
          recorte={subtituloFiltro(fEstado, buscar) || undefined} />
      )}

      <small className="muted" style={{ display: 'block', marginTop: '.55rem' }}>
        <strong>Nivel de reposición:</strong> existencia mínima a partir de la cual conviene emitir solicitud de compra según el consumo diario y el plazo de entrega.{' '}
        <strong>Cantidad sugerida:</strong> volumen estimado para la siguiente reposición. Un guion indica que el artículo aún no registra consumo en el ciclo.
      </small>
    </div>
  );
}

/**
 * Una tarjeta del resumen. Con `filtro` se vuelve un botón: al tocarla, la lista
 * de abajo se queda con los víveres que forman ese número, y al tocarla de nuevo
 * (o al tocar «Víveres») se vuelve al mercado entero.
 */
function Tira({ titulo, valor, tono, filtro, activo, onFiltrar, ayuda }: {
  titulo: string;
  valor: string;
  tono?: 'danger' | 'warning';
  filtro?: FiltroDistribucion;
  activo?: FiltroDistribucion;
  onFiltrar?: (f: FiltroDistribucion) => void;
  ayuda?: string;
}) {
  const clicable = !!filtro && !!onFiltrar;
  const marcada = clicable && activo === filtro;
  const clase = `tira${tono ? ` ${tono}` : ''}${marcada ? ' marcada' : ''}`;
  const cuerpo = (
    <>
      <div className="tira-titulo">{titulo}</div>
      <div className="tira-valor mono">{valor}</div>
    </>
  );
  if (!clicable) return <div className={clase}>{cuerpo}</div>;
  return (
    <button type="button" className={clase} aria-pressed={marcada} title={ayuda}
      onClick={() => onFiltrar(marcada && filtro !== 'todos' ? 'todos' : filtro)}>
      {cuerpo}
    </button>
  );
}

function FilaViver({ p, abierto, onToggle }: { p: ControlProducto; abierto: boolean; onToggle: () => void }) {
  const unidad = p.unidad ?? '';
  return (
    <>
      <tr onClick={onToggle} style={{ cursor: 'pointer' }} title="Ver el registro diario de este víver">
        <td>
          <strong>{abierto ? '▾' : '▸'} {p.nombre}</strong>
          <div className="muted" style={{ fontSize: '.72rem' }}>{p.sku}{unidad ? ` · ${unidad}` : ''}</div>
        </td>
        <td className="mono" style={{ textAlign: 'right' }}>{num(p.totales.disponible)}</td>
        <td className="mono" style={{ textAlign: 'right' }}>{num(p.totales.consumo)}</td>
        <td className="mono" style={{ textAlign: 'right', color: p.totales.salidas > 0 ? 'var(--warning)' : undefined }}>
          {p.totales.salidas ? num(p.totales.salidas) : '—'}
        </td>
        <td className="mono" style={{ textAlign: 'right', color: p.totales.ajustes > 0 ? 'var(--warning)' : undefined }}>
          {p.totales.ajustes ? num(p.totales.ajustes) : '—'}
        </td>
        <td className="mono" style={{ textAlign: 'right', fontWeight: 600 }}
          title={Math.abs(p.totales.invFinal - p.stockActual) > 0.01
            ? `El inventario tiene ${num(p.stockActual)}: el cierre viene de un conteo físico`
            : 'Es el stock del inventario'}>
          {num(p.totales.invFinal)}
        </td>
        <td className="mono" style={{ textAlign: 'right' }}>{num(p.totales.promedioDiario)}</td>
        <td className="mono" style={{ textAlign: 'right' }}>{num(p.totales.ratioPromedio, 3)}</td>
        <td className="mono" style={{ textAlign: 'right', color: p.totales.merma < 0 ? 'var(--danger)' : undefined }}>
          {num(p.totales.merma)}
        </td>
        <td className="mono" style={{ textAlign: 'right' }}>{p.puntoReorden || '—'}</td>
        <td className="mono" style={{ textAlign: 'right' }}>{p.lote || '—'}</td>
        <td className="mono" style={{ textAlign: 'right' }}>{p.cicloDias ? `${p.cicloDias} d` : '—'}</td>
        <td>
          <span className={ESTADO_STOCK_BADGE[p.estado]}>
            {p.estado === 'reordenar' ? '🚨 Reponer' : p.estado === 'alerta' ? '⚠ Próximo' : '✓ Suficiente'}
          </span>
        </td>
      </tr>
      {abierto && (
        <tr>
          <td colSpan={13} style={{ background: 'var(--bg-soft, rgba(127,127,127,.06))' }}>
            <div style={{ padding: '.4rem .2rem' }}>
              <div className="muted" style={{ fontSize: '.76rem', marginBottom: '.4rem' }}>
                Demanda anual (D): <strong>{num(p.demandaAnual)}</strong>{' '}
                {p.demandaEstimada ? '(estimada del consumo del período)' : '(fijada a mano)'} ·
                {' '}${num(p.costoOrden)} por orden · ${num(p.costoAlmacenar)} unidad/año ·
                {' '}entrega {p.leadTimeDias} días · {num(p.ordenesPorAno)} órdenes/año
              </div>
              <div className="table-wrap">
                <table className="table" style={{ fontSize: '.78rem' }}>
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th style={{ textAlign: 'right' }}>Inv. inicial</th>
                      <th style={{ textAlign: 'right' }}>Entradas</th>
                      <th style={{ textAlign: 'right' }}>Había</th>
                      <th style={{ textAlign: 'right' }}>Consumo</th>
                      <th style={{ textAlign: 'right' }}>Salidas inv.</th>
                      <th style={{ textAlign: 'right' }}>Ajustes</th>
                      <th style={{ textAlign: 'right' }}>Inv. teórico</th>
                      <th style={{ textAlign: 'right' }}>Inv. físico</th>
                      <th style={{ textAlign: 'right' }}>Merma</th>
                      <th style={{ textAlign: 'right' }}>Comensales</th>
                      <th style={{ textAlign: 'right' }}>Ratio</th>
                      <th>Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {p.dias.map((d) => (
                      <tr key={d.fecha}>
                        <td>{fmtDate(d.fecha)}</td>
                        <td className="mono" style={{ textAlign: 'right' }}>{num(d.invInicial)}</td>
                        <td className="mono" style={{ textAlign: 'right' }}>{d.entradas ? num(d.entradas) : '—'}</td>
                        <td className="mono" style={{ textAlign: 'right' }}>{num(d.disponible)}</td>
                        <td className="mono" style={{ textAlign: 'right' }}>{d.consumo ? num(d.consumo) : '—'}</td>
                        <td className="mono" style={{ textAlign: 'right' }}>{d.salidas ? num(d.salidas) : '—'}</td>
                        <td className="mono" style={{ textAlign: 'right' }}>{d.ajustes ? num(d.ajustes) : '—'}</td>
                        <td className="mono" style={{ textAlign: 'right' }}>{num(d.invTeorico)}</td>
                        <td className="mono" style={{ textAlign: 'right' }}>{d.invFisico == null ? '—' : num(d.invFisico)}</td>
                        <td className="mono" style={{ textAlign: 'right', color: (d.diferencia ?? 0) < 0 ? 'var(--danger)' : undefined }}>
                          {d.diferencia == null ? '—' : num(d.diferencia)}
                        </td>
                        <td className="mono" style={{ textAlign: 'right' }}>{d.comensales || '—'}</td>
                        <td className="mono" style={{ textAlign: 'right' }}>{d.comensales ? num(d.ratio, 3) : '—'}</td>
                        <td><span className={ESTADO_STOCK_BADGE[d.estado]}>{ESTADO_STOCK_LABEL[d.estado].split(' (')[0]}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
