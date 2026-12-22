import { CargaModulo } from '@/shared/ui/CargaModulo';
import { AnticipoPagoBloque } from './AnticipoPagoBloque';
import { CATEGORIA_SERVICIOS_TECNOLOGICOS, OPCIONES_SERVICIOS_TECNOLOGICOS, esCategoriaTecnologica, esTipoTecnologico, ERROR_TIPO_TECNOLOGICO } from './serviciosTecnologicos';
import { Quien } from '@/shared/ui/Quien';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Modal, ConfirmDialog } from '@/shared/ui/Modal';
import { SearchSelect, SearchCreateSelect } from '@/shared/ui/SearchSelect';
import { toast } from '@/shared/ui/Toast';
import { previewArchivo } from '@/shared/lib/reportePreview';
import { useRealtime } from '@/shared/lib/useRealtime';
import { notify } from '@/shared/lib/notify';
import { dateTime, money, num, dosDecimales, montoMoneda } from '@/shared/lib/format';
import type { Caja, CajaSaldo, CuentaCaja, DetalleServicioItem, Proveedor, OrigenProveedor } from '@/shared/lib/types';
import { DetalleServicioEditor, limpiarDetalleServicio } from './DetalleServicioEditor';
import { DetalleServicioBloque } from './DetalleServicioBloque';
import { ivaDesdePorcentaje } from './impuestosOc';
import { listCajasActivas } from '@/modules/salidas/cajas.repository';
import { list as listProveedores, insert as crearProveedor } from '@/modules/proveedores/proveedores.repository';
import { listEquipos, type MaquinariaEquipo } from '@/modules/maquinaria/maquinariaEquipos.repository';
import { listProductos } from '@/modules/inventario/inventario.repository';
import type { Producto } from '@/shared/lib/types';
import { CATEGORIAS_SERVICIO, CATEGORIA_MANTENIMIENTO, listServiciosActivos, addServicioCatalogo, esRecargaGas, etiquetasRecarga, TIPOS_RECARGA, CATEGORIA_ELECTRODOMESTICOS, ELECTRODOMESTICOS, esElectrodomestico, type ServicioCatalogo } from './servicios.repository';
import { TIPOS_MANTENIMIENTO } from '@/modules/maquinaria/maquinariaMant.repository';
import { PREFIJOS_RIF, partirRif } from '@/shared/lib/rif';
import { listSaldos, round2 } from '@/modules/tesoreria/cajaSaldos.repository';
import { getTasaHoy, getTasasMercado, type TasasMercado } from '@/modules/tesoreria/tasas.repository';
import { convertirConTasa, errorTasaPago, requiereTasa, textoTasaPago } from './tasaPago';
import { listCategoriasGasto, soloCategorias, subcategoriasDe, type CategoriaGasto } from '@/modules/tesoreria/categoriasGasto.repository';
import { RetencionPagoCard, useRetencionPago } from '@/modules/tesoreria/RetencionPagoCard';
import { repartirPagoYReembolso } from '@/modules/tesoreria/reembolsoPago';
import {
  crearServicioDirecto, enviarServicioAPagar, pagarServicioDirecto, eliminarServicioDirecto, listServiciosDirectos,
  reabrirServicioDirecto, editarServicioDirectoEnProceso, actualizarDetalleServicioDirecto,
  urlAdjuntoServicio, type ServicioDirecto, type ServicioDirectoItem, type LineaServicio, type PagoLeg,
} from './serviciosDirectos.repository';
import { descargarServicioDirectoPdf } from './servicioDirectoPdf';
import { FacturasDirectas } from './FacturasDirectas';
import { agregarAdjuntoDirecto, cuentaComoFactura, listAdjuntosDirectos } from './adjuntosDirectos.repository';
import { useP03 } from './useP03';
import { listActivosPedido, addCatalogoPedido } from './pedidoCatalogos.repository';
import { PagoExternoFields, PAGO_EXTERNO_VACIO, pagoExternoDesdeRow, pagoExternoAInput, type PagoExternoState } from './PagoExternoFields';
import { mensajeError } from '@/shared/lib/errores';

type Vista = 'kanban' | 'lista';

const COLS: { key: ServicioDirecto['estado']; label: string }[] = [
  { key: 'en_proceso', label: 'En proceso' },
  { key: 'por_pagar', label: 'Por pagar' },
  { key: 'finalizada', label: 'Finalizada' },
];
const ESTADO_LABEL: Record<string, string> = { en_proceso: '⏳ En proceso', por_pagar: '🧾 Por pagar', finalizada: '🏁 Finalizada' };

function montoCaja(n: number | null | undefined, moneda: string): string {
  const v = Number(n || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return moneda === 'USD' ? `$ ${v}` : `${moneda} ${v}`;
}

export function ServicioDirectoView({ actor, actorName }: { actor: string; actorName?: string | null }) {
  const [servicios, setServicios] = useState<ServicioDirecto[]>([]);
  const [cajas, setCajas] = useState<Caja[]>([]);
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [equipos, setEquipos] = useState<MaquinariaEquipo[]>([]);
  const [loading, setLoading] = useState(true);
  const [vista, setVista] = useState<Vista>('kanban');
  const [crear, setCrear] = useState(false);
  const [editar, setEditar] = useState<ServicioDirecto | null>(null);
  const [finalizar, setFinalizar] = useState<ServicioDirecto | null>(null);
  const [eliminar, setEliminar] = useState<ServicioDirecto | null>(null);
  const [reabrir, setReabrir] = useState<ServicioDirecto | null>(null);
  const [reabriendo, setReabriendo] = useState(false);
  const [ver, setVer] = useState<ServicioDirecto | null>(null);

  const reload = useCallback(async () => {
    const [sd, cjs, provs, eqs] = await Promise.all([
      listServiciosDirectos(), listCajasActivas(), listProveedores(), listEquipos().catch(() => [] as MaquinariaEquipo[]),
    ]);
    setServicios(sd); setCajas(cjs); setProveedores(provs); setEquipos(eqs);
  }, []);

  useEffect(() => {
    let cancel = false;
    setLoading(true);
    reload().catch(() => { /* RLS/red */ }).finally(() => { if (!cancel) setLoading(false); });
    return () => { cancel = true; };
  }, [reload]);

  useRealtime(['servicios_directos', 'proveedores'], () => { void reload(); });

  const porEstado = useMemo(() => {
    const m: Record<string, ServicioDirecto[]> = { en_proceso: [], por_pagar: [], finalizada: [] };
    servicios.forEach((s) => { (m[s.estado] ??= []).push(s); });
    return m;
  }, [servicios]);

  async function handlePdf(s: ServicioDirecto) {
    try { await descargarServicioDirectoPdf(s); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo generar el PDF', 'error'); }
  }

  async function confirmarEliminar() {
    const s = eliminar;
    if (!s) return;
    try {
      await eliminarServicioDirecto(s);
      notify('Servicio directo enviado a la papelera', 'success', { link: '#/app/pedidos' });
      setEliminar(null);
      await reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo eliminar el servicio directo', 'error'); }
  }

  async function confirmarReabrir() {
    const s = reabrir;
    if (!s) return;
    setReabriendo(true);
    try {
      await reabrirServicioDirecto(s, actor, actorName);
      notify(`Servicio ${s.codigo ?? ''} reabierto · se devolvió el dinero a la caja`, 'success', { link: '#/app/pedidos' });
      setReabrir(null); setVer(null);
      await reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo reabrir el servicio', 'error'); }
    finally { setReabriendo(false); }
  }

  return (
    <div>
      <div className="filterbar" style={{ justifyContent: 'flex-end' }}>
        {/* Oculto a pedido del usuario (servicios directos no se harán por ahora):
        <button className="btn btn-primary" onClick={() => setCrear(true)}>+ Nuevo servicio directo</button>
        */}
        <div className="view-toggle" role="tablist" aria-label="Modo de vista">
          <button className={vista === 'kanban' ? 'active' : ''} onClick={() => setVista('kanban')}>▦ Kanban</button>
          <button className={vista === 'lista' ? 'active' : ''} onClick={() => setVista('lista')}>☰ Lista</button>
        </div>
      </div>

      {loading ? (
        <CargaModulo tipo="tabla" etiqueta={"Cargando servicios directos..."} />
      ) : !servicios.length ? (
        <EmptyState message="Sin servicios directos registrados." icon="🔧" />
      ) : vista === 'kanban' ? (
        <div className="kanban">
          {COLS.map((col) => (
            <div key={col.key} className="kanban-col">
              <div className="kanban-col-head"><strong>{col.label}</strong><span className="badge">{porEstado[col.key]?.length ?? 0}</span></div>
              <div className="kanban-col-body">
                {(porEstado[col.key] ?? []).map((s) => (
                  <ServicioCard key={s.id} servicio={s} onFinalizar={() => setFinalizar(s)} onEliminar={() => setEliminar(s)} onPdf={() => handlePdf(s)} onVer={() => setVer(s)} />
                ))}
                {!(porEstado[col.key] ?? []).length && <div className="muted" style={{ padding: '.5rem' }}>—</div>}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Código</th><th>Servicio(s)</th><th>Proveedor</th><th>Equipo</th><th>Estado</th><th>Monto</th><th>Generó</th><th>Creado</th><th>Pagado</th><th></th></tr></thead>
            <tbody>
              {servicios.map((s) => (
                <tr key={s.id} className="row-selectable" style={{ cursor: 'pointer' }} onClick={() => setVer(s)} title="Ver detalle">
                  <td className="mono">{s.codigo ?? '—'}</td>
                  <td>{s.descripcion}{s.items.length > 1 ? <span className="muted"> · {s.items.length} ítems</span> : null}</td>
                  <td>{s.proveedor_nombre || <span className="muted">—</span>}</td>
                  <td>{s.equipo_nombre || <span className="muted">—</span>}</td>
                  <td>{ESTADO_LABEL[s.estado] ?? s.estado}</td>
                  <td className="mono">{s.gasto != null ? montoMoneda(s.gasto, s.moneda) : '—'}</td>
                  <td><Quien nombre={s.actor_name} correo={s.actor} vacio="—" /></td>
                  <td className="muted">{dateTime(s.created_at)}</td>
                  <td className="muted">{s.finalizada_at ? dateTime(s.finalizada_at) : '—'}</td>
                  <td className="actions" style={{ whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                    <button className="btn btn-sm btn-ghost" onClick={() => setVer(s)} title="Ver detalle">👁 Ver</button>
                    <button className="btn btn-sm btn-ghost" onClick={() => handlePdf(s)} title="Ver/descargar detalle en PDF">↓ PDF</button>
                    {s.estado === 'en_proceso' && <button className="btn btn-sm btn-primary" onClick={() => setFinalizar(s)}>Cargar factura y monto</button>}
                    {s.estado === 'por_pagar' && <button className="btn btn-sm btn-ghost" onClick={() => setFinalizar(s)} title="Editar factura, montos, moneda y nota (antes de que Tesorería pague)">✏ Editar factura/monto</button>}
                    {s.estado === 'por_pagar' && <span className="badge" title="El pago se realiza desde Tesorería">🧾 DIRECTO · por pagar</span>}
                    {s.estado === 'en_proceso' && <button className="btn btn-sm btn-ghost" style={{ color: 'var(--danger)' }} onClick={() => setEliminar(s)} title="Enviar servicio a la papelera">🗑 Papelera</button>}
                    {s.estado === 'finalizada' && <AdjuntoLink servicio={s} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(crear || editar) && (
        <CrearServicioModal proveedores={proveedores} equipos={equipos} editServicio={editar}
          actor={actor} actorName={actorName} onClose={() => { setCrear(false); setEditar(null); }} onSaved={async () => { setCrear(false); setEditar(null); await reload(); }} />
      )}

      {finalizar && (
        <FinalizarServicioModal modo="montar" servicio={finalizar} cajas={cajas} actor={actor} actorName={actorName}
          onClose={() => setFinalizar(null)} onSaved={async () => { setFinalizar(null); await reload(); }} />
      )}

      {ver && (
        <ServicioDetalleModal servicio={ver} actor={actor} onAnticipoGuardado={() => { setVer(null); void reload(); }} onClose={() => setVer(null)} onPdf={() => handlePdf(ver)}
          onReabrir={() => setReabrir(ver)} onEditar={() => { setEditar(ver); setVer(null); }} onMontar={() => { setFinalizar(ver); setVer(null); }} onEliminar={() => { setEliminar(ver); setVer(null); }} />
      )}

      {eliminar && (
        <ConfirmDialog
          title="Enviar servicio a la papelera"
          message="El servicio y sus archivos se conservan. Puedes recuperarlo desde Histórico → Papelera."
          confirmText="Enviar a la papelera"
          danger
          onConfirm={confirmarEliminar}
          onCancel={() => setEliminar(null)}
        />
      )}

      {reabrir && (
        <ConfirmDialog
          title="Reabrir servicio directo"
          message={`¿Reabrir ${reabrir.codigo ?? 'el servicio'}? Se devolverá ${reabrir.gasto != null ? money(reabrir.gasto) : 'el dinero'} a la caja. Quedará En proceso para editarlo.`}
          confirmText={reabriendo ? 'Reabriendo…' : 'Reabrir'}
          onConfirm={confirmarReabrir}
          onCancel={() => setReabrir(null)}
        />
      )}
    </div>
  );
}

function ServicioCard({ servicio, onFinalizar, onEliminar, onPdf, onVer }: {
  servicio: ServicioDirecto; onFinalizar: () => void; onEliminar: () => void; onPdf: () => void; onVer: () => void;
}) {
  return (
    <div className="card row-selectable" style={{ margin: 0, cursor: 'pointer' }} onClick={onVer} title="Ver detalle">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.5rem' }}>
        <strong>{servicio.descripcion}</strong>
        <span className="badge">🔧</span>
      </div>
      {servicio.codigo && <div className="mono" style={{ fontSize: '.74rem', color: 'var(--brand, #ff8a00)', marginTop: '.15rem' }}>{servicio.codigo}</div>}
      {servicio.equipo_nombre && <div className="muted" style={{ fontSize: '.78rem', marginTop: '.25rem' }}>🚜 {servicio.equipo_nombre}</div>}
      {servicio.proveedor_nombre && <div className="muted" style={{ fontSize: '.74rem', marginTop: '.15rem' }}>🏷 {servicio.proveedor_nombre}</div>}
      {servicio.items.length > 1 && (
        <ul className="muted" style={{ fontSize: '.72rem', margin: '.35rem 0 0', paddingLeft: '1rem' }}>
          {servicio.items.map((it, i) => <li key={i}>{it.descripcion} · {num(it.cantidad)}{it.equipo_nombre ? ` · ${it.equipo_nombre}` : ''}{it.insumo_nombre ? ` · 📦 ${it.insumo_nombre}` : ''}{it.bombonas ? ` · ${num(it.bombonas)} bombona(s)` : ''}{it.kg_recarga ? ` · ${num(it.kg_recarga)} kg` : ''}</li>)}
        </ul>
      )}
      <div className="muted" style={{ fontSize: '.72rem', marginTop: '.4rem', lineHeight: 1.5 }}>
        <div>Generó: <strong style={{ color: 'var(--text)' }}><Quien nombre={servicio.actor_name} correo={servicio.actor} vacio="—" /></strong></div>
        <div>Creado: {dateTime(servicio.created_at)}</div>
        {servicio.estado === 'finalizada' && <div>Pagado: {servicio.finalizada_at ? dateTime(servicio.finalizada_at) : '—'}</div>}
      </div>
      {servicio.estado === 'finalizada' && (
        <div style={{ fontSize: '.8rem', marginTop: '.4rem' }} onClick={(e) => e.stopPropagation()}>
          <div>Monto: <strong className="mono">{servicio.gasto != null ? montoMoneda(servicio.gasto, servicio.moneda) : '—'}</strong></div>
          <div className="muted"><AdjuntoLink servicio={servicio} /></div>
        </div>
      )}
      {servicio.estado === 'por_pagar' && (
        <div style={{ marginTop: '.4rem' }} onClick={(e) => e.stopPropagation()}>
          <span className="badge" style={{ background: 'var(--brand, #ff8a00)', color: '#1a1a1a' }}>DIRECTO</span>
          {(Number(servicio.anticipo_monto) || 0) > 0 ? (
            <span className="muted mono" style={{ marginLeft: '.4rem' }}>
              Total {servicio.gasto != null ? montoMoneda(servicio.gasto, servicio.moneda) : '—'} · anticipo −{montoMoneda(Number(servicio.abonado_total) || 0, servicio.moneda ?? 'USD')} · <strong style={{ color: 'var(--brand, #ff8a00)' }}>pendiente {montoMoneda(Math.max(0, (Number(servicio.gasto) || 0) - (Number(servicio.abonado_total) || 0)), servicio.moneda ?? 'USD')}</strong>
            </span>
          ) : (
            <span className="muted mono" style={{ marginLeft: '.4rem' }}>A pagar: {servicio.gasto != null ? montoMoneda(servicio.gasto, servicio.moneda) : '—'}</span>
          )}
        </div>
      )}
      <div style={{ display: 'flex', gap: '.4rem', marginTop: '.5rem', flexWrap: 'wrap' }} onClick={(e) => e.stopPropagation()}>
        <button className="btn btn-sm btn-ghost" onClick={onVer} title="Ver detalle">👁 Ver</button>
        <button className="btn btn-sm btn-ghost" onClick={onPdf} title="Ver/descargar detalle en PDF">↓ PDF</button>
        {servicio.estado === 'en_proceso' && <button className="btn btn-sm btn-primary" onClick={onFinalizar}>Cargar factura y monto</button>}
        {servicio.estado === 'por_pagar' && <button className="btn btn-sm btn-ghost" onClick={onFinalizar} title="Editar factura, montos, moneda y nota (antes de que Tesorería pague)">✏ Editar factura/monto</button>}
        {servicio.estado === 'en_proceso' && <button className="btn btn-sm btn-ghost" style={{ color: 'var(--danger)' }} onClick={onEliminar} title="Enviar servicio a la papelera">🗑 Papelera</button>}
      </div>
    </div>
  );
}

export function AdjuntoLink({ servicio }: { servicio: ServicioDirecto }) {
  if (!servicio.adjunto_path) return <span className="muted">—</span>;
  async function abrir() {
    try { previewArchivo(await urlAdjuntoServicio(servicio.adjunto_path as string), servicio.adjunto_nombre || ((servicio.adjunto_path as string).split('/').pop() ?? 'adjunto')); }
    catch { toast('No se pudo abrir el adjunto', 'error'); }
  }
  // type="button": también se usa dentro del formulario de pago y no debe enviarlo.
  return <button type="button" className="btn btn-sm btn-ghost" onClick={abrir} title={servicio.adjunto_nombre ?? 'Adjunto'}>📎 Factura</button>;
}

/* ───────── Modal: detalle del servicio directo ───────── */

function ServicioDetalleModal({ servicio, actor, onAnticipoGuardado, onClose, onPdf, onReabrir, onEditar, onMontar, onEliminar }: {
  servicio: ServicioDirecto; actor: string; onAnticipoGuardado: () => void; onClose: () => void; onPdf: () => void; onReabrir: () => void; onEditar: () => void; onMontar: () => void; onEliminar: () => void;
}) {
  const footer = (
    <>
      <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
      {servicio.estado === 'en_proceso' && <button className="btn btn-ghost" onClick={onEditar} title="Editar servicios / proveedor">✏ Editar</button>}
      {servicio.estado === 'por_pagar' && <button className="btn btn-ghost" onClick={onMontar} title="Editar factura, montos, moneda y nota (antes de que Tesorería pague)">✏ Editar factura/monto</button>}
      {servicio.estado === 'en_proceso' && <button className="btn btn-ghost" style={{ color: 'var(--danger)' }} onClick={onEliminar} title="Enviar servicio a la papelera">🗑 Papelera</button>}
      {servicio.estado === 'finalizada' && <button className="btn btn-ghost" style={{ color: 'var(--warning)' }} onClick={onReabrir} title="Reabrir para editar (devuelve el dinero a la caja)">↺ Reabrir</button>}
      <button className="btn btn-primary" onClick={onPdf}>↓ PDF</button>
    </>
  );
  const fila = (k: string, v: ReactNode) => (
    <div className="detail-row"><div className="k">{k}</div><div className="v">{v}</div></div>
  );
  return (
    <Modal title={`🔧 Servicio Directo ${servicio.codigo ?? ''}`} size="lg" onClose={onClose} footer={footer}>
      <AnticipoPagoBloque id={servicio.id} directo total={Number(servicio.gasto) || 0} abonado={Number(servicio.abonado_total) || 0}
        monedaOrden={servicio.moneda === 'Bs' ? 'Bs' : 'USD'} plan={servicio.anticipo_por_pagar}
        pagadoMonto={servicio.anticipo_monto} pagadoMoneda={servicio.anticipo_moneda}
        editable={servicio.estado === 'por_pagar' && !servicio.pago_externo} onSaved={onAnticipoGuardado} />
      {fila('Código', <span className="mono">{servicio.codigo ?? '—'}</span>)}
      {fila('Estado', servicio.estado === 'finalizada' ? '🏁 Finalizada (pagada)' : (ESTADO_LABEL[servicio.estado] ?? '⏳ En proceso'))}
      {fila('Proveedor', servicio.proveedor_nombre || '—')}
      {fila('Equipo', servicio.equipo_nombre || '—')}
      {(servicio.solicitante || servicio.unidad_solicitante) && fila('Solicitante', `${servicio.solicitante || '—'}${servicio.unidad_solicitante ? ` · ${servicio.unidad_solicitante}` : ''}`)}
      {fila('Generó', <Quien nombre={servicio.actor_name} correo={servicio.actor} vacio="—" />)}
      {fila('Creado', dateTime(servicio.created_at))}
      {servicio.estado === 'finalizada' && fila('Pagado', servicio.finalizada_at ? dateTime(servicio.finalizada_at) : '—')}
      {fila('Moneda', servicio.moneda === 'Bs' ? 'Bs' : '$ (USD)')}
      {(Number(servicio.tasa_pago) || 0) > 0 && fila('Tasa de pago (Tesorería)', <span className="mono">{textoTasaPago(servicio.tasa_pago, servicio.tasa_conversion)}</span>)}
      {(Number(servicio.tasa_conversion) || 0) > 0 && servicio.gasto != null && fila('Convertido a la tasa', <span>{num(servicio.tasa_conversion)} Bs/$ · equivale a <strong className="mono">{montoMoneda(servicio.moneda === 'Bs' ? Number(servicio.gasto) / Number(servicio.tasa_conversion) : Number(servicio.gasto) * Number(servicio.tasa_conversion), servicio.moneda === 'Bs' ? 'USD' : 'Bs')}</strong></span>)}
      {fila('Monto total', servicio.gasto != null ? montoMoneda(servicio.gasto, servicio.moneda) : '—')}
      {(Number(servicio.anticipo_monto) || 0) > 0 && fila('Pago anticipado',
        <span>💵 {montoMoneda(Number(servicio.anticipo_monto), servicio.anticipo_moneda === 'Bs' ? 'Bs' : 'USD')}
          <span className="muted" style={{ fontSize: '.75rem' }}> · adelanto (no descontó caja) · se resta del total</span>
          {servicio.gasto != null && (
            <> · pendiente <strong className="mono">{montoMoneda(Math.max(0, (Number(servicio.gasto) || 0) - (Number(servicio.abonado_total) || 0)), servicio.moneda ?? 'USD')}</strong></>
          )}
        </span>)}
      {servicio.nota && fila('Nota / motivo', <span style={{ whiteSpace: 'pre-wrap' }}>{servicio.nota}</span>)}
      <DetalleServicioBloque
        detalleInicial={servicio.detalle_servicio}
        onGuardar={(d) => actualizarDetalleServicioDirecto(servicio.id, d)}
        simboloMoneda={servicio.moneda === 'Bs' ? 'Bs ' : '$'}
      />
      {servicio.pago_externo && fila('Pago a externo',
        <span style={{ color: 'var(--warning)' }}>
          💵 Pagó: <strong>{servicio.pago_externo_nombre || '—'}</strong>
          {servicio.pago_externo_cedula ? ` · ${servicio.pago_externo_cedula}` : ''}
          {servicio.pago_externo_telefono ? ` · 📞 ${servicio.pago_externo_telefono}` : ''}
          {servicio.pago_externo_nota ? ` · ${servicio.pago_externo_nota}` : ''}
          <span className="muted" style={{ fontSize: '.75rem' }}> (reintegrar)</span>
        </span>)}
      {servicio.adjunto_path && fila('Factura', <AdjuntoLink servicio={servicio} />)}
      {servicio.con_abonos && fila('Pago', (
        <span>
          <span className="badge" style={{ background: 'var(--brand, #ff8a00)', color: '#111' }}>CON ABONOS</span>
          {servicio.gasto != null && (
            <span className="muted" style={{ marginLeft: '.5rem', fontSize: '.8rem' }}>
              Abonado {montoCaja(Number(servicio.abonado_total) || 0, servicio.moneda ?? 'USD')} de {montoCaja(Number(servicio.gasto) || 0, servicio.moneda ?? 'USD')}
              {' · '}saldo {montoCaja(Math.max(0, (Number(servicio.gasto) || 0) - (Number(servicio.abonado_total) || 0)), servicio.moneda ?? 'USD')}
            </span>
          )}
        </span>
      ))}

      <div className="table-wrap" style={{ marginTop: '.6rem' }}>
        <table className="table" style={{ fontSize: '.85rem' }}>
          <thead><tr>
            <th>Servicio</th><th>Categoría</th><th>Equipo</th><th>Insumo</th>
            <th style={{ textAlign: 'right' }}>Cant.</th><th style={{ textAlign: 'right' }}>Bomb./Cist.</th><th style={{ textAlign: 'right' }}>KG/Lts</th><th style={{ textAlign: 'right' }}>Monto</th>
          </tr></thead>
          <tbody>
            {servicio.items.map((it, i) => (
              <tr key={i}>
                <td>{it.descripcion}</td>
                <td>{it.categoria || <span className="muted">—</span>}</td>
                <td>{it.equipo_nombre || <span className="muted">—</span>}</td>
                <td>{it.insumo_nombre || <span className="muted">—</span>}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{num(it.cantidad)}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{it.bombonas ? num(it.bombonas) : '—'}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{it.kg_recarga ? num(it.kg_recarga) : '—'}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{it.gasto != null ? montoMoneda(it.gasto, servicio.moneda) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <FacturasDirectas modulo="servicio" refId={servicio.id} actor={actor} />
    </Modal>
  );
}

/* ───────── Modal: nuevo servicio (categoría + tipo + equipo por renglón) ───────── */

interface LineaUI { id: number; categoria: string; tipo: string; equipoId: string; tipoEquipo: string; electro: string; cantidad: string; bombonas: string; kg: string; insumoId: string; insumoNombre: string; sinInsumo: boolean }

function CrearServicioModal({ proveedores, equipos, editServicio, actor, actorName, onClose, onSaved }: {
  proveedores: Proveedor[]; equipos: MaquinariaEquipo[]; editServicio?: ServicioDirecto | null;
  actor: string; actorName?: string | null; onClose: () => void; onSaved: () => void;
}) {
  const esEdicion = !!editServicio;
  const provActivos = useMemo(() => proveedores.filter((p) => p.estado === 'activo'), [proveedores]);
  const equiposActivos = useMemo(() => equipos.filter((e) => e.activo), [equipos]);
  // Opciones de equipo (opcionalmente filtradas por tipo: VEHÍCULO, MOTO…). Así el
  // mantenimiento de una MOTO se hace igual que el de un vehículo, filtrando la lista.
  const opcionesEquipo = (tipoFiltro: string) => equiposActivos
    .filter((e) => !tipoFiltro || (e.tipo ?? '').trim().toUpperCase() === tipoFiltro.toUpperCase())
    .map((e) => ({ value: e.id, label: e.placa ? `${e.equipo} · ${e.placa}` : e.equipo }));
  const tiposEquipo = useMemo(
    () => Array.from(new Set(equiposActivos.map((e) => (e.tipo ?? '').trim()).filter(Boolean))).sort(),
    [equiposActivos],
  );

  // Catálogo de servicios (categorías + tipos reutilizables).
  const [catalogo, setCatalogo] = useState<ServicioCatalogo[]>([]);
  useEffect(() => { listServiciosActivos().then(setCatalogo).catch(() => setCatalogo([])); }, []);
  // Categorías sugeridas: las base + las que ya existen en el catálogo (creable).
  const categoriaOptions = useMemo(() => {
    const set = new Set<string>([...CATEGORIAS_SERVICIO, CATEGORIA_ELECTRODOMESTICOS, CATEGORIA_SERVICIOS_TECNOLOGICOS]);
    for (const c of catalogo) if (c.categoria) set.add(c.categoria);
    return Array.from(set);
  }, [catalogo]);
  // Tipos de servicio para una categoría: tipos de mantenimiento + lo cargado en el catálogo.
  const tiposDe = (categoria: string): string[] => {
    // En recargas (gas/oxígeno/extintores) los tipos son GAS / OXÍGENO / EXTINTORES.
    const base = esRecargaGas(categoria) ? [...TIPOS_RECARGA] : TIPOS_MANTENIMIENTO.map((t) => `${t.icon} ${t.label}`);
    const vistos = new Set(base.map((t) => t.toLowerCase()));
    const delCatalogo = catalogo.filter((s) => !categoria || s.categoria === categoria).map((s) => s.nombre);
    return [...base, ...delCatalogo.filter((s) => !vistos.has(s.toLowerCase()))];
  };

  const nuevaLinea = (id: number): LineaUI => ({ id, categoria: '', tipo: '', equipoId: '', tipoEquipo: '', electro: '', cantidad: '1', bombonas: '', kg: '', insumoId: '', insumoNombre: '', sinInsumo: false });
  // Al editar: precarga los renglones existentes del servicio.
  const lineasIniciales = (): LineaUI[] => {
    if (!editServicio || !editServicio.items.length) return [nuevaLinea(1)];
    return editServicio.items.map((it, i) => ({
      id: i + 1, categoria: it.categoria ?? '', tipo: it.descripcion ?? '', equipoId: it.equipo_id ?? '', tipoEquipo: '',
      electro: esElectrodomestico(it.categoria) ? (it.equipo_nombre ?? '') : '',
      cantidad: String(it.cantidad ?? 1), bombonas: it.bombonas != null ? String(it.bombonas) : '', kg: it.kg_recarga != null ? String(it.kg_recarga) : '',
      insumoId: it.insumo_producto_id ?? '', insumoNombre: it.insumo_nombre ?? '', sinInsumo: it.sin_insumo === true,
    }));
  };
  // Productos del inventario para el buscador de insumo del mantenimiento.
  const [productos, setProductos] = useState<Producto[]>([]);
  useEffect(() => { listProductos().then(setProductos).catch(() => setProductos([])); }, []);
  const productoOptions = useMemo(
    () => productos.filter((p) => p.estado === 'activo').map((p) => ({ value: p.id, label: `${p.nombre} · ${p.sku}` })),
    [productos],
  );
  const [lineas, setLineas] = useState<LineaUI[]>(lineasIniciales);
  const [seq, setSeq] = useState((editServicio?.items.length ?? 1) + 1);
  const [solicitante, setSolicitante] = useState(editServicio?.solicitante ?? '');
  const [unidadSolicitante, setUnidadSolicitante] = useState(editServicio?.unidad_solicitante ?? '');
  // Nota / motivo libre (se muestra en el detalle y en el PDF).
  const [nota, setNota] = useState(editServicio?.nota ?? '');
  // Detalle del servicio (piezas + descripción). Opcional.
  const [detalleServicio, setDetalleServicio] = useState<DetalleServicioItem[]>(editServicio?.detalle_servicio ?? []);
  // Moneda del servicio (Bs o $). Editable; se puede cambiar al editar.
  const [moneda, setMoneda] = useState<'USD' | 'Bs'>(editServicio?.moneda === 'Bs' ? 'Bs' : 'USD');
  // Pago a externo: una persona externa pagó de su bolsillo y debe reintegrársele.
  const [pagoExterno, setPagoExterno] = useState<PagoExternoState>(() => pagoExternoDesdeRow(editServicio) ?? PAGO_EXTERNO_VACIO);
  // Catálogo de unidades solicitantes (mismo que el servicio/OP normal, sincronizado).
  const [unidadOpciones, setUnidadOpciones] = useState<string[]>([]);
  useEffect(() => { listActivosPedido('unidad_solicitante').then(setUnidadOpciones).catch(() => setUnidadOpciones([])); }, []);
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Proveedor (opcional): directorio + alta en línea.
  const [proveedorId, setProveedorId] = useState(editServicio?.proveedor_id ?? '');
  const [nuevoProveedor, setNuevoProveedor] = useState(false);
  const [provRazon, setProvRazon] = useState('');
  const [provRif, setProvRif] = useState('J-');
  const [provTelefono, setProvTelefono] = useState('');
  const [provEmail, setProvEmail] = useState('');
  const [provOrigen, setProvOrigen] = useState<OrigenProveedor>('nacional');
  const rifPartes = partirRif(provRif);

  function set(id: number, patch: Partial<LineaUI>) { setLineas((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l))); }
  function add() { setLineas((ls) => [...ls, nuevaLinea(seq)]); setSeq((s) => s + 1); }
  function quitar(id: number) { setLineas((ls) => (ls.length > 1 ? ls.filter((l) => l.id !== id) : ls)); }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault(); setError(null);
    const payload: LineaServicio[] = [];
    for (const l of lineas) {
      const cat = l.categoria.trim();
      const tipo = l.tipo.trim();
      if (esCategoriaTecnologica(cat) && !esTipoTecnologico(tipo)) { setError(ERROR_TIPO_TECNOLOGICO); return; }
      const gas = esRecargaGas(cat, tipo);
      // En recargas la cantidad la dan las bombonas (no hay campo Cantidad).
      const cant = gas ? (Number(l.bombonas) || 0) : (Number(l.cantidad) || 0);
      if (!cat) { setError('Indica la categoría de cada servicio.'); return; }
      if (!tipo) { setError('Indica el tipo de servicio en cada renglón.'); return; }
      if (cant <= 0) { setError(gas ? `Indica la ${etiquetasRecarga(cat, tipo).cantidad.toLowerCase()}.` : 'Cada servicio debe tener cantidad mayor que 0.'); return; }
      // Mantenimiento: hay que DECIDIR si lleva repuesto del inventario o no.
      // Dejarlo en blanco no se puede; la base tampoco lo acepta.
      if (cat === CATEGORIA_MANTENIMIENTO && !l.insumoId && !l.sinInsumo) {
        setError('En los renglones de mantenimiento, elige el repuesto del inventario o marca que ese servicio no lleva ninguno.');
        return;
      }
      const esElectro = esElectrodomestico(cat);
      const eq = equiposActivos.find((x) => x.id === l.equipoId) ?? null;
      // Electrodomésticos: el "equipo" es el artículo elegido (sin id de maquinaria).
      const equipoId = esElectro ? null : (eq?.id ?? null);
      const equipoNombre = esElectro ? (l.electro.trim() || null) : (eq?.equipo ?? null);
      payload.push({
        categoria: cat, descripcion: tipo, equipoId, equipoNombre, cantidad: cant,
        bombonas: gas && l.bombonas ? Number(l.bombonas) : null,
        kg_recarga: gas && l.kg ? Number(l.kg) : null,
        insumoProductoId: !gas && l.insumoId ? l.insumoId : null,
        insumoNombre: !gas && l.insumoId ? l.insumoNombre : null,
        sinInsumo: cat === CATEGORIA_MANTENIMIENTO && !l.insumoId ? true : null,
      });
    }
    if (nuevoProveedor) {
      if (!provRazon.trim() || !rifPartes.numero) { setError('Razón social y RIF (con número) son obligatorios para el nuevo proveedor.'); return; }
      const emailClean = provEmail.trim();
      if (!emailClean) { setError('El correo del proveedor es obligatorio.'); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailClean)) { setError('El correo del proveedor no tiene un formato válido.'); return; }
    }
    setSaving(true);
    try {
      // Guarda en el catálogo los tipos nuevos (para reutilizarlos), igual que la Solicitud de Servicio.
      for (const l of payload) {
        const cat = (l.categoria ?? '').trim();
        const tipo = l.descripcion.trim();
        if (cat && tipo && !catalogo.some((s) => s.categoria === cat && s.nombre.toLowerCase() === tipo.toLowerCase())
          && !TIPOS_MANTENIMIENTO.some((t) => `${t.icon} ${t.label}`.toLowerCase() === tipo.toLowerCase())) {
          try { const nuevo = await addServicioCatalogo(cat, tipo, actor); setCatalogo((prev) => [...prev, nuevo]); } catch { /* ya existe */ }
        }
      }
      let proveedorIdFinal: string | null = null;
      let proveedorNombreFinal: string | null = null;
      if (nuevoProveedor) {
        const creado = await crearProveedor({
          razon_social: provRazon.trim().toUpperCase(),
          rif: `${rifPartes.letra}-${rifPartes.numero}`,
          contacto: null, telefono: provTelefono.trim() || null, email: provEmail.trim() || null,
          direccion: null, categorias: [], origen: provOrigen, estado: 'activo',
        });
        proveedorIdFinal = creado.id;
        proveedorNombreFinal = creado.razon_social;
        notify(`Proveedor "${creado.razon_social}" registrado`, 'success', { link: '#/app/proveedores' });
      } else if (proveedorId) {
        proveedorIdFinal = proveedorId;
        proveedorNombreFinal = provActivos.find((p) => p.id === proveedorId)?.razon_social ?? null;
      }
      if (files.some((f) => f.type && f.type !== 'application/pdf' && !f.type.startsWith('image/'))) { setError('Los adjuntos deben ser PDF o imagen.'); setSaving(false); return; }
      // Sincroniza la unidad solicitante con el catálogo (igual que el servicio normal).
      const uniClean = unidadSolicitante.trim().toUpperCase();
      if (uniClean && !unidadOpciones.some((u) => u.toLowerCase() === uniClean.toLowerCase())) {
        await addCatalogoPedido('unidad_solicitante', uniClean).catch(() => {});
      }
      const pe = pagoExternoAInput(pagoExterno);
      if (esEdicion && editServicio) {
        const edit = await editarServicioDirectoEnProceso({ servicio: editServicio, lineas: payload, proveedorId: proveedorIdFinal, proveedorNombre: proveedorNombreFinal, solicitante, unidadSolicitante, nota, moneda, detalleServicio: limpiarDetalleServicio(detalleServicio), pagoExterno: pe, actor, actorName });
        for (const f of files) await agregarAdjuntoDirecto('servicio', edit.id, f, actor, false);
        notify(`Servicio directo ${edit.codigo ?? ''} actualizado · ${payload.length} servicio(s)`, 'success', { link: '#/app/pedidos' });
      } else {
        const creado = await crearServicioDirecto({
          lineas: payload, proveedorId: proveedorIdFinal, proveedorNombre: proveedorNombreFinal, solicitante, unidadSolicitante, nota, moneda, detalleServicio: limpiarDetalleServicio(detalleServicio), pagoExterno: pe, actor, actorName,
        });
        for (const f of files) await agregarAdjuntoDirecto('servicio', creado.id, f, actor, false);
        notify(`Servicio directo ${creado.codigo ?? ''} creado · ${payload.length} servicio(s)`, 'success', { link: '#/app/pedidos' });
      }
      onSaved();
    } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo crear el servicio directo.'); setSaving(false); }
  }

  const footer = (
    <>
      <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
      <button type="submit" form="sd-form" className="btn btn-primary" disabled={saving}>{saving ? (esEdicion ? 'Guardando…' : 'Creando…') : (esEdicion ? 'Guardar cambios' : 'Crear servicio directo')}</button>
    </>
  );

  return (
    <Modal title={esEdicion ? `Editar servicio directo ${editServicio?.codigo ?? ''}` : 'Nuevo servicio directo'} size="lg" onClose={onClose} footer={footer}>
      <form id="sd-form" onSubmit={handleSubmit}>
        {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.75rem' }}><strong>Error:</strong> {error}</div>}

        {/* Proveedor (opcional): buscador del directorio + alta en línea. */}
        <div className="form-row">
          <label>Proveedor <span className="muted">(opcional)</span></label>
          {!nuevoProveedor ? (
            <>
              <SearchSelect value={proveedorId} onChange={setProveedorId} style={{ maxWidth: 360 }}
                placeholder={provActivos.length ? '🔍 Buscar proveedor…' : '— sin proveedores —'}
                options={provActivos.map((p) => ({ value: p.id, label: `${p.razon_social}${p.rif ? ` · ${p.rif}` : ''}` }))} />
              <small className="muted">
                {proveedorId
                  ? <button type="button" className="btn btn-sm btn-ghost" style={{ padding: '0 .3rem' }} onClick={() => setProveedorId('')}>✕ Quitar proveedor</button>
                  : <>¿No está? <button type="button" className="btn btn-sm btn-ghost" style={{ padding: '0 .3rem' }} onClick={() => setNuevoProveedor(true)}>＋ Agregar proveedor nuevo</button> (se guarda en el directorio)</>}
              </small>
            </>
          ) : (
            <div className="card" style={{ background: 'var(--bg-2)', padding: '.85rem', marginTop: '.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.5rem' }}>
                <strong style={{ fontSize: '.88rem' }}>Nuevo proveedor</strong>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setNuevoProveedor(false)} title="Elegir uno existente">↩ Elegir existente</button>
              </div>
              <div className="form-grid">
                <div className="form-row">
                  <label>Razón social *</label>
                  <input className="input" name="prov-razon" defaultValue={provRazon} onChange={(e) => { e.target.value = e.target.value.toUpperCase(); setProvRazon(e.target.value); }} placeholder="Nombre del proveedor" />
                </div>
                <div className="form-row">
                  <label>RIF *</label>
                  <div style={{ display: 'flex', gap: '.4rem' }}>
                    <select className="select" value={rifPartes.letra} onChange={(e) => setProvRif(`${e.target.value}-${rifPartes.numero}`)}
                      style={{ width: 'auto', flex: '0 0 auto' }} aria-label="Tipo de RIF">
                      {PREFIJOS_RIF.map((p) => <option key={p.letra} value={p.letra}>{p.letra} · {p.desc}</option>)}
                    </select>
                    <input className="input mono" name="prov-rif-num" defaultValue={rifPartes.numero}
                      onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 10); e.target.value = v; setProvRif(`${rifPartes.letra}-${v}`); }}
                      placeholder="40778442" inputMode="numeric" style={{ flex: 1 }} />
                  </div>
                </div>
              </div>
              <div className="form-grid">
                <div className="form-row">
                  <label>Teléfono</label>
                  <input className="input" name="prov-telefono" inputMode="numeric" defaultValue={provTelefono}
                    onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 15); e.target.value = v; setProvTelefono(v); }} maxLength={15} placeholder="Solo dígitos" />
                </div>
                <div className="form-row">
                  <label>Email *</label>
                  <input className="input" type="email" name="prov-email" defaultValue={provEmail} onChange={(e) => setProvEmail(e.target.value)} placeholder="correo@dominio.com" required />
                </div>
                <div className="form-row">
                  <label>Origen</label>
                  <select className="select" value={provOrigen} onChange={(e) => setProvOrigen(e.target.value as OrigenProveedor)}>
                    <option value="nacional">Nacional</option>
                    <option value="internacional">Internacional</option>
                  </select>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Quién solicita y su unidad/área (editable). */}
        <div className="form-grid">
          <div className="form-row">
            <label>Solicitante <span className="muted">(quién lo solicitó)</span></label>
            <input className="input" value={solicitante} onChange={(e) => setSolicitante(e.target.value.toUpperCase())} placeholder="Nombre y apellido del solicitante" />
          </div>
          <div className="form-row">
            <label>Unidad solicitante</label>
            <SearchCreateSelect options={unidadOpciones} value={unidadSolicitante}
              onChange={(v) => setUnidadSolicitante(v.toUpperCase())} placeholder="Unidad / área…" />
          </div>
          <div className="form-row">
            <label>Moneda del servicio</label>
            <select className="select" value={moneda} onChange={(e) => setMoneda(e.target.value as 'USD' | 'Bs')}>
              <option value="USD">$ (USD)</option>
              <option value="Bs">Bs</option>
            </select>
            <small className="muted">Los montos se muestran en esta moneda. Puedes cambiarla al editar.</small>
          </div>
        </div>

        <p className="muted" style={{ fontSize: '.8rem', margin: '.25rem 0 .6rem' }}>Categoría + tipo + equipo de maquinaria. Los montos se cargan al finalizar (con la factura).</p>

        {lineas.map((l, idx) => (
          <div key={l.id} className="card" style={{ margin: '0 0 .6rem', padding: '.7rem .85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.5rem' }}>
              <strong style={{ fontSize: '.85rem' }}>Servicio #{idx + 1}</strong>
              {lineas.length > 1 && <button type="button" className="btn btn-sm btn-ghost" onClick={() => quitar(l.id)} title="Quitar servicio">✕</button>}
            </div>
            <div className="form-grid">
              <div className="form-row">
                <label>Categoría del servicio *</label>
                <SearchCreateSelect options={categoriaOptions} value={l.categoria} onChange={(v) => set(l.id, { categoria: v, tipo: esCategoriaTecnologica(v) || esCategoriaTecnologica(l.categoria) ? '' : l.tipo })}
                  placeholder="Busca o escribe (mantenimiento de vehículos…)" emptyText="Escribe para crear una categoría" />
              </div>
              <div className="form-row">
                <label>Tipo de servicio</label>
                {esCategoriaTecnologica(l.categoria)
                  ? <SearchSelect options={OPCIONES_SERVICIOS_TECNOLOGICOS} value={l.tipo} onChange={(v) => set(l.id, { tipo: v })}
                      placeholder="Selecciona un servicio tecnológico…" />
                  : <SearchCreateSelect options={tiposDe(l.categoria)} value={l.tipo} onChange={(v) => set(l.id, { tipo: v })}
                  placeholder="Elige el tipo (caucho, aceite, pintura…)" emptyText="Escribe para crear un tipo" />}
              </div>
            </div>
            {/* En recargas (gas / oxígeno / extintores) NO se pide equipo ni cantidad:
                solo Cantidad de bombonas y KG. En el resto, equipo + cantidad. */}
            {!esRecargaGas(l.categoria, l.tipo) && (
              <div className="form-grid">
                {esElectrodomestico(l.categoria) ? (
                  <div className="form-row">
                    <label>Electrodoméstico *</label>
                    <SearchCreateSelect options={[...ELECTRODOMESTICOS]} value={l.electro} onChange={(v) => set(l.id, { electro: v })}
                      placeholder="Elige (cocina, nevera, lavadora, microondas…)" emptyText="Escribe para agregar otro" />
                    <small className="muted">Artículo electrodoméstico al que se le hace el mantenimiento.</small>
                  </div>
                ) : (
                  <div className="form-row">
                    <label>Equipo (Control de Maquinaria)</label>
                    <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr', gap: '.4rem' }}>
                      <SearchSelect value={l.tipoEquipo} onChange={(v) => set(l.id, { tipoEquipo: v, equipoId: '' })}
                        options={[{ value: '', label: 'Todos los tipos' }, ...tiposEquipo.map((t) => ({ value: t, label: t }))]}
                        placeholder="Todos los tipos" emptyText="Sin tipos" />
                      <SearchSelect value={l.equipoId} onChange={(v) => set(l.id, { equipoId: v })} options={opcionesEquipo(l.tipoEquipo)}
                        placeholder={l.tipoEquipo ? `🔍 Busca la ${l.tipoEquipo.toLowerCase()}…` : '🔍 Busca el equipo / vehículo / moto…'} emptyText="Sin equipos" />
                    </div>
                    <small className="muted">Filtra por tipo (ej. MOTO) y elige el equipo. Vincula el servicio al equipo (aparece en Control de Mantenimiento).</small>
                  </div>
                )}
                {(() => {
                  const insProd = l.insumoId ? productos.find((p) => p.id === l.insumoId) : null;
                  const stock = insProd ? Number(insProd.stock) || 0 : null;
                  const excede = stock != null && (Number(l.cantidad) || 0) > stock;
                  return (
                    <>
                      <div className="form-row">
                        <label>Cantidad{stock != null ? ' (según existencia)' : ''}</label>
                        <input className="input mono" name={`linea-cant-${l.id}`} type="number" min={stock != null ? 0 : 1} max={stock ?? undefined} step="any" defaultValue={l.cantidad} onChange={(e) => set(l.id, { cantidad: e.target.value })} required style={excede ? { borderColor: 'var(--danger)' } : undefined} />
                        {stock != null && (
                          <small className={excede ? '' : 'muted'} style={excede ? { color: 'var(--danger)' } : undefined}>
                            {excede ? `⚠ Supera la existencia disponible (${num(stock)} ${insProd?.unidad ?? ''}).` : `Existencia disponible: ${num(stock)} ${insProd?.unidad ?? ''}.`}
                          </small>
                        )}
                      </div>
                      <div className="form-row" style={{ gridColumn: '1 / -1' }}>
                        <label>Repuesto del inventario <span className="muted">(la pieza que se le pone al equipo, p. ej. el caucho)</span></label>
                        <SearchSelect value={l.insumoId}
                          onChange={(v) => set(l.id, { insumoId: v, insumoNombre: productos.find((p) => p.id === v)?.nombre ?? '', sinInsumo: v ? false : l.sinInsumo })}
                          options={productoOptions} placeholder={productoOptions.length ? '🔍 Buscar en inventario…' : '— sin productos —'} emptyText="Sin coincidencias" />
                        {insProd && (
                          <small className="muted" style={{ display: 'flex', alignItems: 'center', gap: '.5rem' }}>
                            📦 En stock: <strong className="mono">{num(stock ?? 0)} {insProd.unidad ?? ''}</strong>
                            <button type="button" className="btn btn-sm btn-ghost" style={{ padding: '0 .3rem' }} onClick={() => set(l.id, { insumoId: '', insumoNombre: '' })}>✕ Quitar repuesto</button>
                          </small>
                        )}
                        {/* En mantenimiento la ausencia de repuesto es una respuesta, no un
                            olvido: es lo que permite saber qué servicios consumen inventario. */}
                        {l.categoria === CATEGORIA_MANTENIMIENTO && !l.insumoId && (
                          <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', marginTop: '.4rem', cursor: 'pointer' }}>
                            <input type="checkbox" checked={l.sinInsumo} onChange={(e) => set(l.id, { sinInsumo: e.target.checked })} />
                            <span>No lleva repuesto del inventario <span className="muted">(mano de obra, diagnóstico, reparación sin pieza)</span></span>
                          </label>
                        )}
                      </div>
                    </>
                  );
                })()}
              </div>
            )}
            {esRecargaGas(l.categoria, l.tipo) && (() => {
              const etq = etiquetasRecarga(l.categoria, l.tipo);
              const esAgua = etq.volumenCorta === 'Litros';
              return (
              <div className="form-grid">
                <div className="form-row">
                  <label>{etq.cantidad}</label>
                  <input className="input mono" name={`linea-bomb-${l.id}`} type="number" min={0} step="any" defaultValue={l.bombonas} onChange={(e) => set(l.id, { bombonas: e.target.value })} placeholder="Ej. 4" />
                </div>
                <div className="form-row">
                  <label>{etq.volumen}</label>
                  <input className="input mono" name={`linea-kg-${l.id}`} type="number" min={0} step="any" defaultValue={l.kg} onChange={(e) => set(l.id, { kg: e.target.value })} placeholder={esAgua ? 'Ej. 5000' : 'Ej. 40'} />
                  <small className="muted">{esAgua ? '💧 Recarga de agua (cisterna).' : '⛽ Recarga de gas / oxígeno / extintores.'}</small>
                </div>
              </div>
              );
            })()}
          </div>
        ))}

        <button type="button" className="btn btn-sm btn-ghost" onClick={add}>＋ Agregar servicio</button>

        <div className="form-row" style={{ marginTop: '.75rem' }}>
          <label>Adjuntar imágenes o PDF <span className="muted">(puedes elegir varios)</span></label>
          <input className="input" type="file" accept="application/pdf,image/*" multiple onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
          {files.length > 0 && <small className="muted">{files.length} archivo(s): {files.map((f) => f.name).join(', ')}</small>}
          {esEdicion && editServicio && <small className="muted" style={{ display: 'block' }}>Los adjuntos se agregan a la lista del servicio (puedes verlos/borrarlos en el detalle).</small>}
        </div>

        <div style={{ marginTop: '.75rem' }}>
          <DetalleServicioEditor value={detalleServicio} onChange={setDetalleServicio} simboloMoneda={moneda === 'Bs' ? 'Bs ' : '$'} />
        </div>

        <div className="form-row" style={{ marginTop: '.75rem' }}>
          <label>Nota / motivo <span className="muted">(opcional)</span></label>
          <textarea className="input" rows={2} value={nota} onChange={(e) => setNota(e.target.value)}
            placeholder="Motivo u observación de este servicio (se muestra en el detalle y el PDF)…" />
        </div>

        <PagoExternoFields value={pagoExterno} onChange={setPagoExterno} />

        <p className="muted" style={{ fontSize: '.78rem', marginTop: '.5rem' }}>En este método no se cargan montos al crear. La factura, el monto y la caja se indican al finalizar.</p>
      </form>
    </Modal>
  );
}

/* ───────── Modal: finalizar (monto por servicio + caja + factura) ───────── */

export function FinalizarServicioModal({ modo, servicio, cajas, actor, actorName, onClose, onSaved }: {
  modo: 'montar' | 'pagar'; servicio: ServicioDirecto; cajas: Caja[]; actor: string; actorName?: string | null; onClose: () => void; onSaved: () => void;
}) {
  const esPago = modo === 'pagar';
  const [cajaId, setCajaId] = useState(cajas[0]?.id ?? '');
  // Moneda del servicio (Bs o $): el analista la fija/edita al montar; se muestra en los montos.
  const [monedaServicio, setMonedaServicio] = useState<'USD' | 'Bs'>(servicio.moneda === 'Bs' ? 'Bs' : 'USD');
  // Montos: en pagar ya vienen cargados (del montaje); al RE-montar un «por pagar» también
  // se precargan para poder corregirlos (no solo en pagar).
  const montosIniciales: Record<number, string> = {};
  const exentosIniciales: Record<number, boolean> = {};
  servicio.items.forEach((it, i) => {
    if (it.gasto != null) montosIniciales[i] = String(it.gasto);
    if (it.exento) exentosIniciales[i] = true;
  });
  const [gastos, setGastos] = useState<Record<number, string>>(montosIniciales);
  const [exentos, setExentos] = useState<Record<number, boolean>>(exentosIniciales);
  const [conIva, setConIva] = useState(false);
  const [ivaPct, setIvaPct] = useState('16');
  const [ivaIncluido, setIvaIncluido] = useState(false);
  // Conversor (modo montar): re-monta los inputs de monto con `convKey` y recuerda la tasa usada.
  const [convKey, setConvKey] = useState(0);
  const [tasaConversion, setTasaConversion] = useState<number | null>(servicio.tasa_conversion ?? null);
  const [files, setFiles] = useState<File[]>([]);
  // P03: al enviar a pagar, el servicio tiene que tener al menos una factura del proveedor (como la compra directa).
  const conP03 = useP03();
  const [facturasPrevias, setFacturasPrevias] = useState<number | null>(null);
  useEffect(() => {
    if (!conP03 || esPago) return;
    let vivo = true;
    listAdjuntosDirectos('servicio', servicio.id)
      .then((l) => { if (vivo) setFacturasPrevias(l.filter(cuentaComoFactura).length + (servicio.adjunto_path ? 1 : 0)); })
      .catch(() => { if (vivo) setFacturasPrevias(0); });
    return () => { vivo = false; };
  }, [conP03, esPago, servicio.id, servicio.adjunto_path]);
  const pideFactura = conP03 && !esPago && facturasPrevias === 0;
  const [catsGasto, setCatsGasto] = useState<CategoriaGasto[]>([]);
  const [catId, setCatId] = useState('');
  const [subId, setSubId] = useState('');
  useEffect(() => { listCategoriasGasto().then(setCatsGasto).catch(() => setCatsGasto([])); }, []);
  const catNombre = catsGasto.find((c) => c.id === catId)?.nombre ?? null;
  const subNombre = catsGasto.find((c) => c.id === subId)?.nombre ?? null;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // ¿Se pagará con abonos (cuotas)? Lo marca el analista al montar; Tesorería lo respeta.
  const [conAbonos, setConAbonos] = useState<boolean>(!!servicio.con_abonos);
  // Pago anticipado (adelanto de referencia, no toca caja). Si ya tiene uno, queda bloqueado.
  const anticipoYaPuesto = (Number(servicio.anticipo_monto) || 0) > 0;
  const [anticipoOn, setAnticipoOn] = useState<boolean>(anticipoYaPuesto);
  const [anticipoMoneda, setAnticipoMoneda] = useState<'USD' | 'Bs'>(servicio.anticipo_moneda === 'Bs' ? 'Bs' : 'USD');
  const [anticipoMonto, setAnticipoMonto] = useState<string>(servicio.anticipo_monto ? String(servicio.anticipo_monto) : '');
  const caja = cajas.find((c) => c.id === cajaId) ?? null;
  const moneda = caja?.moneda ?? 'USD';

  const subtotal = useMemo(
    () => Math.round(servicio.items.reduce((a, _it, i) => a + (Number(gastos[i]) || 0), 0) * 100) / 100,
    [gastos, servicio.items],
  );
  const montoExento = useMemo(
    () => Math.round(servicio.items.reduce((a, _it, i) => a + (exentos[i] ? (Number(gastos[i]) || 0) : 0), 0) * 100) / 100,
    [gastos, exentos, servicio.items],
  );
  const subtotalGravado = Math.max(0, Math.round((subtotal - montoExento) * 100) / 100);
  const ivaPctNum = Math.max(0, Math.min(100, Math.round((Number(ivaPct) || 0) * 100) / 100));
  const ivaMonto = conIva && subtotalGravado > 0 ? ivaDesdePorcentaje(subtotalGravado, ivaPctNum, ivaIncluido) : 0;
  const total = Math.round((subtotal + (conIva && !ivaIncluido ? ivaMonto : 0)) * 100) / 100;

  // Conversor de moneda (modo montar): convierte todos los montos de $↔Bs a la tasa
  // (del día o la que escriba el usuario) y cambia la moneda del servicio. Guarda la tasa usada.
  function convertirMoneda() {
    const t = Number(tasa) || 0;
    if (t <= 0) { setError('Carga la tasa (Bs por $) para convertir.'); return; }
    const destino: 'USD' | 'Bs' = monedaServicio === 'USD' ? 'Bs' : 'USD';
    const factor = destino === 'Bs' ? t : 1 / t;
    setGastos((m) => {
      const next: Record<number, string> = {};
      servicio.items.forEach((_it, i) => {
        const v = Number(m[i]) || 0;
        next[i] = v > 0 ? String(Math.round(v * factor * 100) / 100) : (m[i] ?? '');
      });
      return next;
    });
    setMonedaServicio(destino);
    setTasaConversion(t);
    setConvKey((k) => k + 1);
    setError(null);
  }

  // Multipago ENTRE CAJAS: además de la caja principal, se pueden sumar otras cajas.
  const [cajasExtra, setCajasExtra] = useState<string[]>([]);
  const [saldosTodas, setSaldosTodas] = useState<CajaSaldo[]>([]);
  useEffect(() => { listSaldos().then(setSaldosTodas).catch(() => setSaldosTodas([])); }, []);
  const saldoMostrar = (c: Caja): number => {
    const rows = saldosTodas.filter((s) => s.caja_id === c.id);
    if (!rows.length) return Number(c.saldo) || 0;
    const enMoneda = rows.filter((r) => r.moneda === c.moneda).reduce((a, r) => a + Number(r.saldo), 0);
    return enMoneda || rows.reduce((a, r) => a + Number(r.saldo), 0);
  };
  // Saldos (billeteras con saldo > 0) de la caja principal + las cajas extra.
  const cajasSel = useMemo(() => [cajaId, ...cajasExtra].filter(Boolean), [cajaId, cajasExtra]);
  const saldosCaja = useMemo(
    () => saldosTodas.filter((s) => cajasSel.includes(s.caja_id) && Number(s.saldo) > 0),
    [saldosTodas, cajasSel],
  );
  const [legMontos, setLegMontos] = useState<Record<string, string>>({});
  const [tasa, setTasa] = useState<number>(0);
  const [mercado, setMercado] = useState<TasasMercado | null>(null);
  useEffect(() => { setCajasExtra([]); setLegMontos({}); }, [cajaId]);
  useEffect(() => { getTasaHoy().then((t) => { if (t.usd != null) setTasa(t.usd); }).catch(() => { /* sin tasa */ }); }, []);
  useEffect(() => { getTasasMercado().then(setMercado).catch(() => setMercado(null)); }, []);

  // Retención al pagar (como en la OC): se paga el NETO (total − retención).
  const ret = useRetencionPago(total, monedaServicio, tasa);
  const aPagar = esPago ? ret.neto : total;
  // Pagar de más ya no se bloquea: con confirmación, lo que sobra sale como reembolso.
  const [confirmarReembolso, setConfirmarReembolso] = useState(false);
  const reembolsoConfirmado = useRef(false);

  const esMultimoneda = saldosCaja.length >= 2;
  function legUsd(monedaLeg: string, n: number): number {
    if (!n || n <= 0) return 0;
    if (monedaLeg === 'USD' || monedaLeg === 'USDT') return round2(n);
    if (monedaLeg === 'Bs') return tasa > 0 ? round2(n / tasa) : 0;
    if (monedaLeg === 'COP') return mercado?.copUsd ? round2(n / mercado.copUsd) : 0;
    return round2(n);
  }
  // El total del servicio, expresado en USD y Bs a partir de la MONEDA DE LA FACTURA
  // (monedaServicio), no de la caja. El multipago normaliza cada leg a USD, así que la
  // cobertura se compara en USD (antes se comparaba contra `total` crudo: si la factura
  // era en Bs, exigía "cubrir" 8.000 USD con 8.000 Bs = 10,84 USD y nunca dejaba pagar).
  const totalUsd = monedaServicio === 'Bs' ? (tasa > 0 ? round2(aPagar / tasa) : 0) : aPagar;
  const totalBs = monedaServicio === 'Bs' ? aPagar : (tasa > 0 ? round2(aPagar * tasa) : 0);
  // ¿El pago CRUZA de moneda? (servicio en $ desde una billetera en Bs, o al revés). Solo
  // entonces la tasa convierte algo, y solo entonces se guarda como «tasa de pago».
  const monedasPago = saldosCaja.length ? saldosCaja.map((s) => s.moneda) : [moneda];
  const cruzaMoneda = monedasPago.some((m) => requiereTasa(monedaServicio, m));
  // Inverso de legUsd: cuánto representa, en la moneda de la cuenta, un monto en USD.
  function desdeUsd(monedaLeg: string, usd: number): number {
    if (!usd || usd <= 0) return 0;
    if (monedaLeg === 'USD' || monedaLeg === 'USDT') return round2(usd);
    if (monedaLeg === 'Bs') return round2(usd * tasa);
    if (monedaLeg === 'COP') return mercado?.copUsd ? round2(usd * mercado.copUsd) : 0;
    return round2(usd);
  }

  const sumUsdMulti = round2(saldosCaja.reduce((a, s) => a + legUsd(s.moneda, Number(legMontos[s.id]) || 0), 0));
  const cubreTotalMulti = sumUsdMulti >= totalUsd - 0.01;
  // Pagar MÁS que lo debido: se paga lo debido y el resto sale como reembolso (se confirma).
  const excedeTotalMulti = esMultimoneda && sumUsdMulti > totalUsd + 0.01;
  const excedenteUsd = excedeTotalMulti ? round2(sumUsdMulti - totalUsd) : 0;
  const cuentaLabel = (c: string) => c === 'general' ? '' : c === 'juridica' ? ' · Jurídica' : ' · Personal';

  async function handleSubmit(e: FormEvent) {
    e.preventDefault(); setError(null);
    if (total <= 0) { setError('Indica cuánto costó cada servicio.'); return; }
    if (files.some((f) => f.type && f.type !== 'application/pdf' && !f.type.startsWith('image/'))) { setError('Los adjuntos deben ser PDF o imagen.'); return; }
    const items: ServicioDirectoItem[] = servicio.items.map((it, i) => ({
      ...it,
      gasto: Number(gastos[i]) || 0,
      exento: !!exentos[i],
    }));

    // MODO MONTAR (analista): carga factura + montos y lo deja "Por pagar" (no toca caja).
    if (!esPago) {
      if (pideFactura && !files.length) { setError('El servicio no tiene factura del proveedor: carga al menos una (PDF o imagen).'); return; }
      setSaving(true);
      try {
        for (const f of files) await agregarAdjuntoDirecto('servicio', servicio.id, f, actor, true);
        await enviarServicioAPagar({ servicio, items, moneda: monedaServicio, tasaConversion, conAbonos,
          ...(!servicio.anticipo_por_pagar ? {
            anticipoMonto: anticipoOn ? (Number(anticipoMonto) || 0) : 0, anticipoMoneda: anticipoOn ? anticipoMoneda : null,
          } : { conAbonos: true }),
          actor, actorName });
        notify(`Servicio ${servicio.codigo ?? ''} enviado a pagar · ${montoCaja(total, monedaServicio)} · Tesorería`, 'success', { link: '#/app/tesoreria' });
        onSaved();
      } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo enviar a pagar.'); setSaving(false); }
      return;
    }

    // MODO PAGAR (Tesorería): valida la caja y descuenta el dinero.
    const confirmado = reembolsoConfirmado.current;
    reembolsoConfirmado.current = false;
    if (ret.error) { setError(ret.error); return; }
    if (!cajaId) { setError('Elige la caja de la que sale el dinero.'); return; }
    if (catsGasto.length && (!catId || !subId)) { setError('Elige la categoría y la subcategoría de gasto.'); return; }
    let legs: PagoLeg[] | undefined;
    let reembolsoLegs: PagoLeg[] = [];
    let reembolsoUsd = 0;
    if (esMultimoneda) {
      legs = saldosCaja
        .map((s) => ({ cuenta: s.cuenta as CuentaCaja, moneda: s.moneda, monto: Number(legMontos[s.id]) || 0, cajaId: s.caja_id }))
        .filter((l) => l.monto > 0);
      if (!legs.length) { setError('Indica cuánto pagar en al menos una moneda.'); return; }
      if (!cubreTotalMulti) { setError(`Lo cargado (${montoCaja(sumUsdMulti, 'USD')}) no cubre el total (${montoCaja(totalUsd, 'USD')}).`); return; }
      if (excedeTotalMulti) {
        if (!confirmado) { setConfirmarReembolso(true); return; }
        const rep = repartirPagoYReembolso(legs, totalUsd, legUsd, desdeUsd);
        legs = rep.pago; reembolsoLegs = rep.reembolso; reembolsoUsd = rep.reembolsoUsd;
      }
    } else if (saldosCaja.length === 1) {
      // Billetera única: si está en OTRA moneda que la factura, sale el EQUIVALENTE a la
      // tasa de pago (ajustable arriba). Antes salía el monto crudo, como si 8.000 Bs y
      // 8.000 $ fueran lo mismo.
      const s = saldosCaja[0];
      const errT = errorTasaPago(monedaServicio, s.moneda, tasa);
      if (errT) { setError(errT); return; }
      const montoLeg = convertirConTasa(aPagar, monedaServicio, s.moneda, tasa);
      if (montoLeg <= 0) { setError('No se pudo convertir el total a la moneda de la billetera.'); return; }
      if (montoLeg > Number(s.saldo) + 0.01) { setError(`Saldo insuficiente en la billetera (${montoCaja(Number(s.saldo), s.moneda)}). Requiere ${montoCaja(montoLeg, s.moneda)}.`); return; }
      legs = [{ cuenta: s.cuenta as CuentaCaja, moneda: s.moneda, monto: montoLeg, cajaId: s.caja_id }];
    }
    setSaving(true);
    try {
      const res = await pagarServicioDirecto({
        servicio, cajaId, legs, actor, actorName, gastoCategoria: catNombre, gastoSubcategoria: subNombre,
        retencionMonto: ret.activa ? ret.monto : 0,
        retencionMontoBs: ret.activa ? ret.conv.enBs : 0,
        retencionTasa: ret.activa ? Number(ret.tasaStr) || 0 : 0,
        tasaPago: cruzaMoneda ? Number(tasa) || 0 : 0,
        reembolsoLegs, reembolsoUsd,
      });
      const resumenPago = esMultimoneda ? `multipago ${montoCaja(round2(sumUsdMulti - reembolsoUsd), 'USD')}` : montoCaja(aPagar, moneda);
      const extras = [
        ret.activa ? `retención ${montoCaja(ret.monto, monedaServicio)}` : '',
        reembolsoUsd > 0 ? `reembolso ${montoCaja(reembolsoUsd, 'USD')}` : '',
      ].filter(Boolean).join(' · ');
      notify(`Servicio pagado · ${resumenPago}${extras ? ` · ${extras}` : ''} desde ${caja?.nombre ?? ''}`, 'success', { link: '#/app/tesoreria' });
      if (res.aviso) notify(res.aviso, 'warning', { link: '#/app/tesoreria' });
      onSaved();
    } catch (err) { setError(mensajeError(err, 'No se pudo pagar el servicio.')); setSaving(false); }
  }

  const footer = (
    <>
      <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
      {esPago
        ? <button type="submit" form="sd-fin-form" className="btn btn-primary" disabled={saving || !!ret.error}>
            {saving ? 'Pagando…' : `💳 Pagar · ${montoCaja(aPagar, monedaServicio)}${excedenteUsd > 0 ? ` · reembolso ${montoCaja(excedenteUsd, 'USD')}` : ''}`}
          </button>
        : <button type="submit" form="sd-fin-form" className="btn btn-primary" disabled={saving}>{saving ? 'Enviando…' : '🧾 Enviar a pagar'}</button>}
    </>
  );

  return (
    <Modal title={esPago ? 'Pagar servicio' : 'Cargar factura y monto'} size="lg" onClose={onClose} footer={footer}>
      <form id="sd-fin-form" onSubmit={handleSubmit}>
        {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.75rem' }}><strong>Error:</strong> {error}</div>}

        {/* Tesorería paga viendo la factura que cargó el analista (12/10/2026). */}
        {esPago && (
          <div style={{ marginBottom: '.75rem' }}>
            {servicio.adjunto_path && <div style={{ display: 'flex', alignItems: 'center', gap: '.4rem', fontSize: '.85rem' }}><strong>🧾 Factura:</strong> <AdjuntoLink servicio={servicio} /></div>}
            <FacturasDirectas modulo="servicio" refId={servicio.id} actor={actor} soloLectura titulo="🧾 Facturas del proveedor" />
          </div>
        )}

        {confirmarReembolso && (
          <ConfirmDialog
            title="Se pagó de más"
            confirmText="Sí, pagar y registrar el reembolso"
            message={`Al servicio ${servicio.codigo ?? ''} le corresponden ${montoCaja(totalUsd, 'USD')} y se cargaron ${montoCaja(sumUsdMulti, 'USD')}. Se pagan ${montoCaja(totalUsd, 'USD')} al servicio y los ${montoCaja(excedenteUsd, 'USD')} de más salen en otro movimiento: «REEMBOLSO DE SERVICIO DIRECTO ${servicio.codigo ?? ''}», desde las mismas cuentas. ¿Continuar?`}
            onCancel={() => setConfirmarReembolso(false)}
            onConfirm={() => {
              setConfirmarReembolso(false);
              reembolsoConfirmado.current = true;
              (document.getElementById('sd-fin-form') as HTMLFormElement | null)?.requestSubmit();
            }}
          />
        )}

        {servicio.equipo_nombre && (
          <div className="card" style={{ marginBottom: '.75rem' }}>🚜 Servicio del equipo <strong>{servicio.equipo_nombre}</strong> — se reflejará en su historial de Control de Maquinaria.</div>
        )}

        {!esPago && (
          <div className="form-row">
            <label>Moneda del servicio</label>
            <div style={{ display: 'flex', gap: '.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
              <select className="select" style={{ maxWidth: 150 }} value={monedaServicio} onChange={(e) => { setMonedaServicio(e.target.value as 'USD' | 'Bs'); setTasaConversion(null); }}>
                <option value="USD">$ (USD)</option>
                <option value="Bs">Bs</option>
              </select>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '.35rem' }}>
                <span className="muted" style={{ fontSize: '.8rem' }}>Tasa BCV (Bs/$):</span>
                <input className="input mono" type="number" min={0} step="any" value={tasa || ''} onChange={(e) => setTasa(Number(e.target.value) || 0)} placeholder="0,00" style={{ width: 120, textAlign: 'right' }} />
              </label>
              <button type="button" className="btn btn-sm btn-ghost" onClick={convertirMoneda} disabled={!(Number(tasa) > 0)}
                title={Number(tasa) > 0 ? `Convierte todos los montos a la tasa ${num(tasa)}` : 'Carga la tasa para convertir'}>
                ⇄ Convertir a {monedaServicio === 'USD' ? 'Bs' : '$'}
              </button>
              {tasaConversion != null && tasaConversion > 0 && (
                <span className="muted" style={{ fontSize: '.72rem' }}>convertido a tasa <strong className="mono">{num(tasaConversion)}</strong></span>
              )}
            </div>
            <small className="muted">Los montos que cargues abajo son en esta moneda. El conversor los pasa de $ a Bs (o viceversa) a la tasa del día o la que escribas.</small>
          </div>
        )}

        {esPago && (
        <div className="form-row">
          <label>Caja (de dónde sale el dinero)</label>
          <SearchSelect value={cajaId} onChange={setCajaId} disabled={!cajas.length} style={{ maxWidth: 320 }}
            placeholder={cajas.length ? '🔍 Buscar caja…' : '— sin cajas —'}
            options={cajas.map((c) => ({ value: c.id, label: `${c.nombre} · ${montoCaja(saldoMostrar(c), c.moneda)}` }))} />
          <small className="muted">El monto total se descuenta de esta caja (egreso en Tesorería / registro de movimientos).{esMultimoneda ? ' Reparte el pago por moneda/caja abajo.' : ''}</small>
        </div>
        )}

        {/* Multipago ENTRE CAJAS: sumar otra caja para repartir el pago (ej. 50$ en divisas
            de una caja + 50$ en Bs de otra). Al agregar una 2da caja aparece la grilla. */}
        {esPago && cajas.length > 1 && (
          <div className="form-row">
            <label>Pagar con varias cajas <span className="muted">(opcional)</span></label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
              <div style={{ minWidth: 220 }}>
                <SearchSelect value="" onChange={(id) => { if (id) setCajasExtra((xs) => (xs.includes(id) ? xs : [...xs, id])); }}
                  placeholder="+ Añadir otra caja…"
                  options={cajas.filter((c) => c.id !== cajaId && !cajasExtra.includes(c.id)).map((c) => ({ value: c.id, label: `${c.nombre} · ${montoCaja(saldoMostrar(c), c.moneda)}` }))} />
              </div>
              {cajasExtra.map((id) => (
                <span key={id} className="badge" style={{ display: 'inline-flex', alignItems: 'center', gap: '.3rem', background: 'var(--bg-1)' }}>
                  {cajas.find((c) => c.id === id)?.nombre ?? id}
                  <button type="button" className="btn btn-sm btn-ghost" style={{ padding: '0 .25rem', lineHeight: 1 }} title="Quitar caja"
                    onClick={() => setCajasExtra((xs) => xs.filter((x) => x !== id))}>✕</button>
                </span>
              ))}
            </div>
            <small className="muted">Suma otra caja para pagar parte en una moneda/caja y el resto en otra (ej. 50$ divisas + 50$ Bs al cambio).</small>
          </div>
        )}

        {esPago && catsGasto.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '.75rem' }}>
            <div className="form-row">
              <label>Categoría de gasto</label>
              <SearchSelect value={catId} onChange={(v) => { setCatId(v); setSubId(''); }}
                placeholder="🔍 Categoría…" emptyText="Sin categorías"
                options={soloCategorias(catsGasto).map((c) => ({ value: c.id, label: c.nombre }))} />
            </div>
            <div className="form-row">
              <label>Subcategoría</label>
              <SearchSelect value={subId} onChange={setSubId} disabled={!catId}
                placeholder={catId ? '🔍 Subcategoría…' : '— elige primero la categoría —'} emptyText="Sin subcategorías"
                options={(catId ? subcategoriasDe(catsGasto, catId) : []).map((c) => ({ value: c.id, label: c.nombre }))} />
            </div>
          </div>
        )}

        {esPago && caja && (
          <div className="card" style={{ marginBottom: '.75rem', borderColor: 'var(--brand, #ff8a00)' }}>
            <div className="card-title" style={{ marginBottom: '.4rem' }}>👛 Billetera · {caja.nombre}</div>
            {saldosCaja.length ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.4rem' }}>
                {saldosCaja.map((s) => (
                  <span key={s.id} className="badge" style={{ fontSize: '.82rem', padding: '.3rem .55rem' }}>
                    {s.moneda}{cuentaLabel(s.cuenta)}: <strong className="mono">{montoCaja(Number(s.saldo), s.moneda)}</strong>
                  </span>
                ))}
              </div>
            ) : (
              <div>Disponible: <strong className="mono">{montoCaja(Number(caja.saldo), caja.moneda)}</strong></div>
            )}
          </div>
        )}

        <div className="table-wrap">
          <table className="table" style={{ fontSize: '.85rem' }}>
            <thead><tr><th>Servicio</th><th>Equipo</th><th style={{ textAlign: 'right' }}>Cantidad</th><th style={{ textAlign: 'right' }}>Bomb./Cist.</th><th style={{ textAlign: 'right' }}>KG/Lts</th><th style={{ textAlign: 'center' }} title="Exento de IVA (Art. 18 Ley del IVA). No genera base gravada de IVA.">Exento</th><th style={{ width: 160 }}>Monto</th><th style={{ textAlign: 'right' }}>Costo unit.</th></tr></thead>
            <tbody>
              {servicio.items.map((it, i) => {
                const g = Number(gastos[i]) || 0;
                const cu = it.cantidad > 0 && g > 0 ? g / it.cantidad : 0;
                return (
                  <tr key={i}>
                    <td>{it.descripcion}{it.categoria ? <span className="muted"> · {it.categoria}</span> : null}</td>
                    <td>{it.equipo_nombre || <span className="muted">—</span>}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{num(it.cantidad)}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{it.bombonas ? num(it.bombonas) : '—'}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{it.kg_recarga ? num(it.kg_recarga) : '—'}</td>
                    <td style={{ textAlign: 'center' }}>
                      <input
                        type="checkbox"
                        checked={!!exentos[i]}
                        onChange={(e) => setExentos((m) => ({ ...m, [i]: e.target.checked }))}
                        title="Ítem exento de IVA (0%)"
                      />
                    </td>
                    <td><input key={`g-${i}-${convKey}`} className="input mono" name={`gasto-${i}`} type="number" min={0} step="any" defaultValue={gastos[i] ?? ''} onChange={(e) => { e.target.value = dosDecimales(e.target.value); setGastos((m) => ({ ...m, [i]: e.target.value })); }} placeholder="0,00" /></td>
                    <td className="mono" style={{ textAlign: 'right' }}>{montoCaja(cu, esPago ? moneda : monedaServicio)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="card" style={{ margin: '.5rem 0', display: 'grid', gap: '.4rem' }}>
          <div style={{ display: 'flex', gap: '.65rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '.4rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={conIva} onChange={(e) => setConIva(e.target.checked)} />
              <span>Calcular IVA sobre base gravada</span>
            </label>
            {conIva && (
              <>
                <input
                  className="input mono"
                  type="number"
                  min={0}
                  max={100}
                  step="any"
                  style={{ width: 80 }}
                  value={ivaPct}
                  onChange={(e) => setIvaPct(e.target.value)}
                />
                <span className="muted">%</span>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '.35rem', cursor: 'pointer', fontSize: '.82rem' }}>
                  <input type="checkbox" checked={ivaIncluido} onChange={(e) => setIvaIncluido(e.target.checked)} />
                  <span>IVA incluido en los montos</span>
                </label>
              </>
            )}
          </div>
          {(montoExento > 0 || conIva) && (
            <div className="muted" style={{ fontSize: '.82rem' }}>
              {montoExento > 0 && <>Exento (0% IVA): <strong className="mono">{montoCaja(montoExento, monedaServicio)}</strong> · </>}
              Base gravada: <strong className="mono">{montoCaja(subtotalGravado, monedaServicio)}</strong>
              {conIva && <> · IVA ({ivaPctNum}%): <strong className="mono">{montoCaja(ivaMonto, monedaServicio)}</strong>{ivaIncluido ? ' (incluido)' : ''}</>}
            </div>
          )}
        </div>
        {esPago && <RetencionPagoCard r={ret} total={total} monedaDoc={monedaServicio} tasaBcv={tasa} />}
        <div className="card" style={{ margin: '.5rem 0' }}>
          {esPago ? 'Total a descontar' : 'Total del servicio'}: <strong className="mono">{montoCaja(aPagar, monedaServicio)}</strong>
          {esPago && ret.activa && !ret.error ? <span className="muted"> (factura {montoCaja(total, monedaServicio)} − retención)</span> : null}
        </div>

        {!esPago && (
          <div className="form-row" style={{ margin: '.25rem 0 .5rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={conAbonos} onChange={(e) => setConAbonos(e.target.checked)} />
              <span>Se pagará <strong>con abonos</strong> (cuotas)</span>
            </label>
            <small className="muted">Si lo marcas, Tesorería registra pagos parciales que se acumulan hasta saldar el servicio (en vez de un solo pago). Igual se puede pagar todo de una desde Tesorería.</small>
          </div>
        )}

        {!esPago && (
          <div className="form-row" style={{ margin: '.25rem 0 .5rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={anticipoOn} onChange={(e) => setAnticipoOn(e.target.checked)} />
              <span>Registrar <strong>pago anticipado</strong> (adelanto)</span>
            </label>
            {anticipoOn && (
              <div style={{ display: 'flex', gap: '.5rem', alignItems: 'center', marginTop: '.4rem', flexWrap: 'wrap' }}>
                <select className="select" style={{ maxWidth: 120 }} value={anticipoMoneda} onChange={(e) => setAnticipoMoneda(e.target.value === 'Bs' ? 'Bs' : 'USD')}>
                  <option value="USD">$ (USD)</option>
                  <option value="Bs">Bs</option>
                </select>
                <input className="input mono" type="number" min={0} step="any" placeholder="Monto del anticipo"
                  style={{ maxWidth: 190, textAlign: 'right' }} value={anticipoMonto} onChange={(e) => setAnticipoMonto(e.target.value)} />
              </div>
            )}
            <small className="muted">El anticipo NO descuenta caja: se resta del total y el resto queda como crédito pendiente (se ve en Tesorería y en el saldo). Editable mientras no esté pagado.</small>
          </div>
        )}

        {esPago && cajaId && (
          <div className="card" style={{ marginBottom: '.75rem', borderColor: 'var(--brand, #ff8a00)', display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'center' }}>
            <div>
              <div className="muted" style={{ fontSize: '.72rem' }}>Total en USD</div>
              <strong className="mono" style={{ fontSize: '1.05rem' }}>{tasa > 0 || moneda !== 'Bs' ? montoCaja(totalUsd, 'USD') : '—'}</strong>
            </div>
            <div className="muted" style={{ fontSize: '1.1rem' }}>⇄</div>
            <div>
              <div className="muted" style={{ fontSize: '.72rem' }}>Equivale en Bs (BCV)</div>
              <strong className="mono" style={{ fontSize: '1.05rem' }}>{tasa > 0 || moneda === 'Bs' ? montoCaja(totalBs, 'Bs') : '—'}</strong>
            </div>
            <div className="form-row" style={{ marginLeft: 'auto', minWidth: 170, margin: 0 }}>
              <label style={{ fontSize: '.72rem' }}>Tasa de pago (Bs por $)</label>
              <input className="input mono" type="number" min={0} step="any" value={tasa || ''}
                onChange={(e) => setTasa(Number(e.target.value) || 0)} placeholder="0,00" />
            </div>
            <small className="muted" style={{ flexBasis: '100%', fontSize: '.72rem' }}>
              Arranca en la <strong>BCV de hoy</strong> y se puede <strong>ajustar</strong>: es la tasa con la que
              sale el dinero de la caja.
              {(Number(servicio.tasa_conversion) || 0) > 0 && <> La factura se montó a <strong className="mono">{num(servicio.tasa_conversion)}</strong> Bs/$.</>}
              {cruzaMoneda
                ? <> Este pago <strong>cruza de moneda</strong>, así que la tasa queda guardada en la ficha.</>
                : <> Este pago no cruza de moneda: la tasa solo sirve de referencia.</>}
            </small>
          </div>
        )}

        {esPago && esMultimoneda && (
          <div className="card" style={{ marginBottom: '.75rem', borderColor: 'var(--brand, #ff8a00)' }}>
            <div className="card-title" style={{ marginBottom: '.4rem' }}>Pago por moneda/caja · ¿cuánto sale de cada una?</div>
            <div className="table-wrap">
              <table className="table" style={{ fontSize: '.84rem' }}>
                <thead><tr><th>Caja</th><th>Moneda</th><th style={{ textAlign: 'right' }}>Disponible</th><th style={{ textAlign: 'right' }}>A pagar (en su moneda)</th><th style={{ textAlign: 'right' }}>Equiv. USD</th></tr></thead>
                <tbody>
                  {saldosCaja.map((s) => {
                    const n = Number(legMontos[s.id]) || 0;
                    const excede = n > Number(s.saldo);
                    return (
                      <tr key={s.id}>
                        <td>{cajas.find((c) => c.id === s.caja_id)?.nombre ?? '—'}</td>
                        <td><span className="badge">{s.moneda}</span>{cuentaLabel(s.cuenta)}</td>
                        <td className="mono" style={{ textAlign: 'right' }}>{montoCaja(Number(s.saldo), s.moneda)}</td>
                        <td style={{ textAlign: 'right' }}>
                          <input className="input mono" name={`leg-${s.id}`} type="number" min={0} max={Number(s.saldo)} step="any"
                            defaultValue={legMontos[s.id] ?? ''} placeholder="0,00"
                            onChange={(e) => { e.target.value = dosDecimales(e.target.value); setLegMontos((m) => ({ ...m, [s.id]: e.target.value })); }}
                            style={{ width: 130, textAlign: 'right', borderColor: excede ? 'var(--danger)' : undefined }} />
                        </td>
                        <td className="mono" style={{ textAlign: 'right' }}>{n > 0 ? montoCaja(legUsd(s.moneda, n), 'USD') : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={4} style={{ textAlign: 'right', fontWeight: 600 }}>Cubierto / Total</td>
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 700, color: excedeTotalMulti ? 'var(--warning)' : cubreTotalMulti ? 'var(--success)' : 'var(--warning)' }}>
                      {montoCaja(sumUsdMulti, 'USD')} / {montoCaja(totalUsd, 'USD')}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <small className="muted" style={{ display: 'block', marginTop: '.3rem' }}>
              {excedeTotalMulti
                ? <span style={{ color: 'var(--warning)' }}>↩ Te pasaste por <strong>{montoCaja(excedenteUsd, 'USD')}</strong>: se pagan {montoCaja(totalUsd, 'USD')} al servicio y el resto sale como <strong>REEMBOLSO DE SERVICIO DIRECTO {servicio.codigo ?? ''}</strong>, desde las mismas cuentas. Se pide confirmación.</span>
                : cubreTotalMulti
                ? <>✓ Cubre exactamente el total. Cada moneda se descuenta de su saldo real con la tasa del día.</>
                : <>Faltan <strong>{montoCaja(round2(totalUsd - sumUsdMulti), 'USD')}</strong>. Bs↔$ usa la tasa BCV de arriba.</>}
            </small>
          </div>
        )}

        <div className="form-row">
          <label>Adjuntar facturas / comprobantes · PDF o imagen{pideFactura
            ? <> <span style={{ color: 'var(--danger)' }}>*</span> <span className="muted">(al menos una factura del proveedor · puedes elegir varios)</span></>
            : ' (puedes elegir varios)'}</label>
          <input className="input" type="file" accept="application/pdf,image/*" multiple onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
          {files.length > 0 && <small className="muted">{files.length} archivo(s): {files.map((f) => f.name).join(', ')}</small>}
        </div>
      </form>
    </Modal>
  );
}
