import { CATEGORIA_SERVICIOS_TECNOLOGICOS, OPCIONES_SERVICIOS_TECNOLOGICOS, esCategoriaTecnologica, esTipoTecnologico, ERROR_TIPO_TECNOLOGICO } from './serviciosTecnologicos';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { SearchSelect, SearchCreateSelect } from '@/shared/ui/SearchSelect';
import { toast } from '@/shared/ui/Toast';
import { notify } from '@/shared/lib/notify';
import type { DetalleServicioItem, ItemOrden, Usuario } from '@/shared/lib/types';
import { crearOrden, subirImagenOrden } from './pedidos.repository';
import { agregarAdjuntoDirecto } from './adjuntosDirectos.repository';
import { DetalleServicioEditor, limpiarDetalleServicio } from './DetalleServicioEditor';
import { listActivosPedido, addCatalogoPedido } from './pedidoCatalogos.repository';
import {
  CATEGORIAS_SERVICIO, CATEGORIA_MANTENIMIENTO, esRecargaGas, etiquetasRecarga, TIPOS_RECARGA,
  CATEGORIA_ELECTRODOMESTICOS, ELECTRODOMESTICOS, esElectrodomestico,
  listServiciosActivos, addServicioCatalogo, type ServicioCatalogo,
} from './servicios.repository';
import { listEquipos, type MaquinariaEquipo } from '@/modules/maquinaria/maquinariaEquipos.repository';
import { TIPOS_MANTENIMIENTO } from '@/modules/maquinaria/maquinariaMant.repository';
import { listProductos } from '@/modules/inventario/inventario.repository';
import { reglasIslrServicio, resolverIslrServicio, SUJETOS_ISLR_SERVICIO, tasaIslrServicio } from '@/modules/retenciones/seleccionIslrServicioGt';
import type { Producto } from '@/shared/lib/types';

/**
 * Solicitud de Servicio (SS). Mismo procedimiento que la SP de productos, pero
 * en vez de productos de inventario se piden SERVICIOS (recargas, mantenimientos…)
 * tomados de un catálogo gestionable. Al adjudicar la oferta se convierte en
 * Control de Servicio (CS). Cuando la categoría es MANTENIMIENTO, el servicio se
 * casa con un equipo de Control de Maquinaria.
 */
export function CrearServicioModal({
  usuario, authEmail, onClose, onCreated,
}: {
  usuario: Usuario | null;
  authEmail: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [items, setItems] = useState<ItemOrden[]>([]);
  const [detalleServicio, setDetalleServicio] = useState<DetalleServicioItem[]>([]);
  const [notas, setNotas] = useState('');
  const [urgente, setUrgente] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Solicitante (persona): nombre y apellido del usuario (NO el correo). Editable.
  // Campo CONTROLADO (estado): así no se borra lo tecleado en un re-render (realtime),
  // a diferencia de un input no controlado con defaultValue.
  const nombreSolicitante = [usuario?.nombre, usuario?.apellido].filter(Boolean).join(' ').toUpperCase().trim();
  const [solicitante, setSolicitante] = useState(nombreSolicitante);
  // Si los datos del usuario llegan después de montar, precargamos el nombre una sola
  // vez (solo si el campo sigue vacío y el usuario aún no escribió nada).
  const solicitanteTocado = useRef(false);
  useEffect(() => {
    if (!solicitanteTocado.current && !solicitante && nombreSolicitante) setSolicitante(nombreSolicitante);
  }, [nombreSolicitante, solicitante]);
  const [unidadSolicitante, setUnidadSolicitante] = useState((usuario?.departamento ?? '').toUpperCase());
  const [unidadOpciones, setUnidadOpciones] = useState<string[]>([]);

  // Catálogo de servicios + equipos de maquinaria.
  const [catalogo, setCatalogo] = useState<ServicioCatalogo[]>([]);
  const [equipos, setEquipos] = useState<MaquinariaEquipo[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);

  // Builder del ítem de servicio.
  const [categoria, setCategoria] = useState<string>(CATEGORIAS_SERVICIO[0]);
  const [servicio, setServicio] = useState('');
  const [islrSujeto, setIslrSujeto] = useState<number | null>(null);
  const [islrConcepto, setIslrConcepto] = useState('');
  const idFiscal = useId();
  const reglasIslr = useMemo(() => islrSujeto == null ? [] : reglasIslrServicio(islrSujeto), [islrSujeto]);
  const reglaIslr = reglasIslr.find((regla) => regla.clave === islrConcepto);
  const opcionesIslr = useMemo(() => reglasIslr.map((regla) => ({
    value: regla.clave, label: regla.concepto,
    hint: ['Art. ' + regla.articulo, regla.codigo, tasaIslrServicio(regla)].filter(Boolean).join(' · '),
  })), [reglasIslr]);
  const [equipoId, setEquipoId] = useState('');
  const [tipoFiltro, setTipoFiltro] = useState('');   // filtro del selector de equipo por tipo (VEHÍCULO, MOTO…)
  const [electro, setElectro] = useState('');   // electrodoméstico (mantenimiento de electrodomésticos)
  const [insumoId, setInsumoId] = useState('');   // insumo del inventario (mantenimiento)
  // La otra mitad de la decisión: el servicio es mano de obra y no lleva pieza.
  // En mantenimiento hay que elegir una de las dos; en blanco no se guarda.
  const [sinInsumo, setSinInsumo] = useState(false);
  const [cantidad, setCantidad] = useState('1');
  const [medida, setMedida] = useState('');
  // Recarga de gas / oxígeno / extintores: cantidad de bombonas + KG a recargar.
  const [bombonas, setBombonas] = useState('');
  const [kg, setKg] = useState('');

  useEffect(() => {
    listServiciosActivos().then(setCatalogo).catch(() => setCatalogo([]));
    listEquipos().then((e) => setEquipos(e.filter((x) => x.activo))).catch(() => setEquipos([]));
    listActivosPedido('unidad_solicitante').then(setUnidadOpciones).catch(() => setUnidadOpciones([]));
    listProductos().then(setProductos).catch(() => setProductos([]));
  }, []);

  const esMantenimiento = categoria === CATEGORIA_MANTENIMIENTO;
  const esElectro = esElectrodomestico(categoria);
  const categoriaOpts = useMemo(() => Array.from(new Set<string>([...CATEGORIAS_SERVICIO, CATEGORIA_ELECTRODOMESTICOS, CATEGORIA_SERVICIOS_TECNOLOGICOS])), []);
  const productoOptions = useMemo(
    () => productos.filter((p) => p.estado === 'activo').map((p) => ({ value: p.id, label: `${p.nombre} · ${p.sku}` })),
    [productos],
  );
  const esGas = esRecargaGas(categoria, servicio);
  // Etiquetas de los dos campos de recarga (agua → cisternas/litros; resto → bombonas/KG).
  const etqRecarga = etiquetasRecarga(categoria, servicio);
  // Servicios del catálogo para la categoría elegida (nombres), para el desplegable.
  // En MANTENIMIENTO (Control de Maquinaria) la lista de "tipo de servicio" se
  // arma desde el catálogo de tipos de mantenimiento (cambio de aceite, filtro,
  // servicio/preventivo, reparación…) + lo que ya se haya cargado en el catálogo.
  const serviciosCat = useMemo(() => {
    const delCatalogo = catalogo.filter((s) => s.categoria === categoria).map((s) => s.nombre);
    // En RECARGA los tipos son GAS / OXÍGENO / EXTINTORES.
    if (esRecargaGas(categoria)) {
      const tipos = [...TIPOS_RECARGA] as string[];
      const vistos = new Set(tipos.map((t) => t.toLowerCase()));
      return [...tipos, ...delCatalogo.filter((s) => !vistos.has(s.toLowerCase()))];
    }
    if (!esMantenimiento) return delCatalogo;
    const tipos = TIPOS_MANTENIMIENTO.map((t) => `${t.icon} ${t.label}`);
    const vistos = new Set(tipos.map((t) => t.toLowerCase()));
    return [...tipos, ...delCatalogo.filter((s) => !vistos.has(s.toLowerCase()))];
  }, [catalogo, categoria, esMantenimiento]);
  // Tipos disponibles para filtrar el equipo (VEHÍCULO, MOTO, CAMIÓN…). Así el
  // mantenimiento de una MOTO funciona igual que el de un vehículo, filtrando la lista.
  const tiposEquipo = useMemo(
    () => Array.from(new Set(equipos.map((e) => (e.tipo ?? '').trim()).filter(Boolean))).sort(),
    [equipos],
  );
  const equipoOptions = useMemo(
    () => equipos
      .filter((e) => !tipoFiltro || (e.tipo ?? '').trim().toUpperCase() === tipoFiltro.toUpperCase())
      .map((e) => ({ value: e.id, label: e.placa ? `${e.equipo} · ${e.placa}` : e.equipo })),
    [equipos, tipoFiltro],
  );

  /** Construye el ítem desde el builder (valida y guarda el servicio nuevo en el
   *  catálogo). Devuelve el ítem o null si falta algo. NO toca el estado. */
  async function buildItem(): Promise<ItemOrden | null> {
    const nom = servicio.trim();
    if (esCategoriaTecnologica(categoria) && !esTipoTecnologico(nom)) { toast(ERROR_TIPO_TECNOLOGICO, 'error'); return null; }
    if (!nom) { toast('Elige o escribe el servicio', 'error'); return null; }
    if (!reglaIslr) { toast('Selecciona el tipo de proveedor previsto y el concepto de ISLR del servicio', 'error'); return null; }
    const gas = esRecargaGas(categoria, nom);
    const etq = etiquetasRecarga(categoria, nom);
    // En recargas la cantidad la dan los recipientes (bombonas/cisternas), no hay campo Cantidad.
    const cant = gas
      ? (Number(String(bombonas).replace(',', '.')) || 0)
      : (Number(String(cantidad).replace(',', '.')) || 0);
    if (cant <= 0) { toast(gas ? `Indica la ${etq.cantidad.toLowerCase()}` : 'La cantidad debe ser mayor a 0', 'error'); return null; }
    let equipoNombre: string | null = null;
    if (esMantenimiento) {
      if (!equipoId) { toast('Selecciona la máquina/vehículo del mantenimiento', 'error'); return null; }
      if (!insumoId && !sinInsumo) {
        toast('Elige el repuesto del inventario, o marca que este servicio no lleva ninguno', 'error');
        return null;
      }
      equipoNombre = equipos.find((e) => e.id === equipoId)?.equipo ?? null;
    } else if (esElectro) {
      if (!electro.trim()) { toast('Elige el electrodoméstico', 'error'); return null; }
      equipoNombre = electro.trim();
    }
    // Si el servicio no existe en el catálogo, lo guardamos para reutilizarlo.
    if (!serviciosCat.some((s) => s.toLowerCase() === nom.toLowerCase())) {
      try {
        const nuevo = await addServicioCatalogo(categoria, nom, usuario?.email ?? authEmail);
        setCatalogo((prev) => [...prev, nuevo]);
      } catch { /* si ya existe o no se pudo, seguimos igual */ }
    }
    const sku = `SRV-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
    const nombreItem = equipoNombre ? `${nom} · ${equipoNombre}` : nom;
    return {
      sku, nombre: nombreItem, cantidad: cant, precio: 0, comprar: true,
      unidad: medida.trim() || undefined,
      es_servicio: true, categoria_servicio: categoria,
      islr_codigo: reglaIslr.codigo, islr_sujeto: reglaIslr.sujeto, islr_concepto: reglaIslr.clave,
      equipo_id: esMantenimiento ? equipoId : null,
      equipo_nombre: equipoNombre,
      bombonas: gas && bombonas ? Number(bombonas) : null,
      kg_recarga: gas && kg ? Number(kg) : null,
      insumo_producto_id: esMantenimiento && insumoId ? insumoId : null,
      insumo_nombre: esMantenimiento && insumoId ? (productos.find((p) => p.id === insumoId)?.nombre ?? null) : null,
      sin_insumo: esMantenimiento && !insumoId ? true : null,
    };
  }

  async function addServicioItem(): Promise<boolean> {
    const it = await buildItem();
    if (!it) return false;
    setItems((prev) => [...prev, it]);
    // Reset del builder (conserva la categoría para cargar varios del mismo tipo).
    setServicio(''); setIslrConcepto(''); setEquipoId(''); setElectro(''); setInsumoId(''); setSinInsumo(false); setCantidad('1'); setMedida(''); setBombonas(''); setKg('');
    return true;
  }

  function quitarItem(idx: number) {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSubmit() {
    // Si no se tocó "+ Añadir" pero hay un servicio cargado en el builder, lo
    // agregamos automáticamente para que "Crear solicitud" funcione igual.
    let lista = items;
    if (!lista.length) {
      if (servicio.trim()) {
        const it = await buildItem();
        if (!it) return; // buildItem ya avisó qué falta
        lista = [it];
      } else {
        toast('Añade al menos un servicio', 'error');
        return;
      }
    }
    const solicitanteFinal = (solicitante || nombreSolicitante).toUpperCase().trim();
    const unidad = unidadSolicitante.trim();
    if (files.some((f) => f.type && f.type !== 'application/pdf' && !f.type.startsWith('image/'))) { toast('Los adjuntos deben ser imagen o PDF', 'error'); return; }
    setSubmitting(true);
    try {
      const email = usuario?.email ?? authEmail;
      // Guardar unidad nueva en el catálogo si no existe.
      if (unidad && !unidadOpciones.some((u) => u.toLowerCase() === unidad.toLowerCase())) {
        await addCatalogoPedido('unidad_solicitante', unidad).catch(() => {});
      }
      // La primera imagen/PDF queda como imagen principal (preview del detalle); las
      // demás se suman como adjuntos de la orden (se ven/borran en el detalle).
      const imagenPath = files[0] ? await subirImagenOrden(files[0]) : null;
      const saved = await crearOrden({
        tipo: 'servicio',
        proveedor_id: null,
        items: lista,
        notas: notas.trim() || null,
        motivo: null,
        finalidad: null,
        clasificacion: ['Servicios'],
        urgente,
        imagen_path: imagenPath,
        detalle_servicio: limpiarDetalleServicio(detalleServicio),
        solicitante_email: email,
        solicitante: solicitanteFinal || null,
        unidad_solicitante: unidad || null,
        ci_solicitante: null,
      });
      // Adjuntos extra (a partir del 2º archivo) → lista de adjuntos de la orden.
      for (const f of files.slice(1)) await agregarAdjuntoDirecto('orden', saved.id, f, email ?? '');
      notify(`Nueva solicitud de servicio ${saved.codigo} enviada para aprobación`, 'success',
        { link: '#/app/pedidos', destino: 'admin' });
      toast(`Solicitud de servicio ${saved.codigo} creada`, 'success');
      onCreated();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo crear la solicitud', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      title="🔧 Nueva Solicitud de Servicio"
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>Cancelar</button>
          <button className="btn btn-primary" onClick={() => void handleSubmit()} disabled={submitting || (!items.length && !servicio.trim())}>
            {submitting ? 'Creando…' : 'Crear solicitud'}
          </button>
        </>
      }
    >
      <div style={{ display: 'grid', gap: '.75rem' }}>
        {/* Solicitante / unidad */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '.6rem' }}>
          <div>
            <label className="label">Solicitante</label>
            <input className="input" name="ss-solicitante"
              value={solicitante}
              placeholder="Nombre y apellido del solicitante"
              onChange={(e) => { solicitanteTocado.current = true; setSolicitante(e.target.value.toUpperCase()); }} />
          </div>
          <div>
            <label className="label">Unidad solicitante</label>
            <SearchCreateSelect options={unidadOpciones} value={unidadSolicitante}
              onChange={(v) => setUnidadSolicitante(v.toUpperCase())} placeholder="Unidad / área…" />
          </div>
        </div>

        {/* Builder de servicio */}
        <div className="card" style={{ padding: '.75rem', display: 'grid', gap: '.6rem' }}>
          <div style={{ fontWeight: 700, fontSize: '.9rem' }}>Agregar servicio</div>
          <div style={{ display: 'grid', gridTemplateColumns: esMantenimiento ? '1fr 1fr' : '1fr 1fr', gap: '.6rem' }}>
            <div>
              <label className="label">Categoría</label>
              <select className="select" value={categoria}
                onChange={(e) => { setCategoria(e.target.value); setServicio(''); setIslrConcepto(''); setEquipoId(''); setElectro(''); }}>
                {categoriaOpts.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="label">{esMantenimiento ? 'Tipo de servicio' : 'Servicio'}</label>
              {esCategoriaTecnologica(categoria)
                ? <SearchSelect options={OPCIONES_SERVICIOS_TECNOLOGICOS} value={servicio} onChange={setServicio}
                    placeholder="Selecciona un servicio tecnológico…" />
                : <SearchCreateSelect options={serviciosCat} value={servicio} onChange={setServicio}
                placeholder={esMantenimiento ? 'Elige el tipo (caucho, repuesto, aceite, pintura…)' : 'Elige o escribe un servicio…'}
                emptyText="Sin servicios en esta categoría" />}
            </div>
          </div>
          <div className="form-grid">
            <div>
              <label className="label" htmlFor={idFiscal + '-sujeto'}>Tipo de proveedor previsto</label>
              <select id={idFiscal + '-sujeto'} className="select" value={islrSujeto ?? ''}
                onChange={(e) => { setIslrSujeto(e.target.value === '' ? null : Number(e.target.value)); setIslrConcepto(''); }}>
                <option value="">Selecciona un tipo de proveedor</option>
                {SUJETOS_ISLR_SERVICIO.map((sujeto, i) => <option key={sujeto} value={i}>{sujeto}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor={idFiscal + '-concepto'}>Concepto de ISLR</label>
              <SearchSelect id={idFiscal + '-concepto'} options={opcionesIslr} value={islrConcepto} onChange={setIslrConcepto}
                disabled={islrSujeto == null} placeholder="Busca por concepto o código SENIAT…" pageSize={12} />
              {reglaIslr && <small className="muted" aria-live="polite">
                {tasaIslrServicio(reglaIslr)}{reglaIslr.codigo && ' · Código SENIAT ' + reglaIslr.codigo}
              </small>}
            </div>
          </div>
          {esMantenimiento && (
            <div style={{ display: 'grid', gridTemplateColumns: '180px 1fr', gap: '.5rem', alignItems: 'end' }}>
              <div>
                <label className="label">Filtrar por tipo</label>
                <SearchSelect
                  value={tipoFiltro}
                  onChange={(v) => { setTipoFiltro(v); setEquipoId(''); }}
                  options={[{ value: '', label: 'Todos' }, ...tiposEquipo.map((t) => ({ value: t, label: t }))]}
                  placeholder="Todos" emptyText="Sin tipos" />
              </div>
              <div>
                <label className="label">Máquina / Vehículo / Moto (Control de Maquinaria)</label>
                <SearchSelect value={equipoId} onChange={setEquipoId} options={equipoOptions}
                  placeholder={tipoFiltro ? `🔍 Buscar ${tipoFiltro.toLowerCase()}…` : '🔍 Buscar equipo…'} emptyText="Sin equipos" />
              </div>
            </div>
          )}
          {esElectro && (
            <div>
              <label className="label">Electrodoméstico</label>
              <SearchCreateSelect options={[...ELECTRODOMESTICOS]} value={electro} onChange={setElectro}
                placeholder="Elige (cocina, nevera, lavadora, microondas…)" emptyText="Escribe para agregar otro" />
            </div>
          )}
          {esMantenimiento && (
            <div>
              <label className="label">Repuesto del inventario <span className="muted">(la pieza que se le pone al equipo, p. ej. el caucho)</span></label>
              <SearchSelect value={insumoId} onChange={(v) => { setInsumoId(v); if (v) setSinInsumo(false); }} options={productoOptions}
                placeholder={productoOptions.length ? '🔍 Buscar en inventario…' : '— sin productos —'} emptyText="Sin coincidencias" />
              {insumoId && (
                <small className="muted" style={{ display: 'flex', alignItems: 'center', gap: '.5rem' }}>
                  📦 En stock: <strong className="mono">{Number(productos.find((p) => p.id === insumoId)?.stock) || 0} {productos.find((p) => p.id === insumoId)?.unidad ?? ''}</strong>
                  <button type="button" className="btn btn-sm btn-ghost" style={{ padding: '0 .3rem' }} onClick={() => setInsumoId('')}>✕ Quitar repuesto</button>
                </small>
              )}
              {/* La ausencia de repuesto pasa a ser una respuesta, no un olvido: es lo
                  que después permite saber qué mantenimientos consumen inventario. */}
              {!insumoId && (
                <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', marginTop: '.4rem', cursor: 'pointer' }}>
                  <input type="checkbox" checked={sinInsumo} onChange={(e) => setSinInsumo(e.target.checked)} />
                  <span>No lleva repuesto del inventario <span className="muted">(mano de obra, diagnóstico, reparación sin pieza)</span></span>
                </label>
              )}
            </div>
          )}
          <div style={{ display: 'flex', gap: '.6rem', alignItems: 'flex-end' }}>
            {esGas ? (
              <>
                {/* Recarga: bombonas + KG (gas/oxígeno/extintores) o cisternas + litros (agua). */}
                <div style={{ width: 160 }}>
                  <label className="label">{etqRecarga.cantidad}</label>
                  <input className="input mono" value={bombonas} inputMode="decimal"
                    onChange={(e) => setBombonas(e.target.value)} placeholder="Ej. 4" />
                </div>
                <div style={{ width: 160 }}>
                  <label className="label">{etqRecarga.volumen}</label>
                  <input className="input mono" value={kg} inputMode="decimal"
                    onChange={(e) => setKg(e.target.value)} placeholder={etqRecarga.volumenCorta === 'Litros' ? 'Ej. 5000' : 'Ej. 40'} />
                </div>
              </>
            ) : (
              <>
                <div style={{ width: 140 }}>
                  <label className="label">Cantidad</label>
                  {(() => {
                    const insProd = insumoId ? productos.find((p) => p.id === insumoId) : null;
                    const stock = insProd ? Number(insProd.stock) || 0 : null;
                    const excede = stock != null && (Number(String(cantidad).replace(',', '.')) || 0) > stock;
                    return (
                      <>
                        <input className="input" value={cantidad} inputMode="decimal"
                          onChange={(e) => setCantidad(e.target.value)}
                          style={excede ? { borderColor: 'var(--danger)' } : undefined} />
                        {stock != null && (
                          <small className={excede ? '' : 'muted'} style={excede ? { color: 'var(--danger)', display: 'block' } : { display: 'block' }}>
                            {excede ? `⚠ Supera la existencia (${stock} ${insProd?.unidad ?? ''}).` : `Disp.: ${stock} ${insProd?.unidad ?? ''}`}
                          </small>
                        )}
                      </>
                    );
                  })()}
                </div>
                <div style={{ width: 160 }}>
                  <label className="label">Medida</label>
                  <input className="input" value={medida}
                    onChange={(e) => setMedida(e.target.value)}
                    placeholder="L, und, m, kg, juego…" />
                </div>
              </>
            )}
            <button className="btn btn-primary" onClick={() => void addServicioItem()}>+ Añadir</button>
          </div>
          {esMantenimiento && (
            <div className="muted" style={{ fontSize: '.78rem' }}>
              🛠 El mantenimiento queda casado a la máquina seleccionada de Control de Maquinaria.
            </div>
          )}
        </div>

        {/* Lista de servicios añadidos */}
        {items.length > 0 && (
          <div className="table-wrap">
            <table className="table" style={{ fontSize: '.85rem' }}>
              <thead><tr><th>Servicio</th><th>Categoría</th><th>ISLR</th><th>Equipo</th><th>Insumo</th><th style={{ textAlign: 'right' }}>Cant.</th><th style={{ textAlign: 'right' }}>Bomb./Cist.</th><th style={{ textAlign: 'right' }}>KG/Lts</th><th>Medida</th><th></th></tr></thead>
              <tbody>
                {items.map((it, i) => (
                  <tr key={it.sku}>
                    <td>{it.nombre}</td>
                    <td>{it.categoria_servicio || '—'}</td>
                    <td>{(() => {
                      const regla = resolverIslrServicio(it);
                      return regla ? tasaIslrServicio(regla) + ' · Art. ' + regla.articulo : '—';
                    })()}</td>
                    <td>{it.equipo_nombre || <span className="muted">—</span>}</td>
                    <td>{it.insumo_nombre || <span className="muted">—</span>}</td>
                    <td style={{ textAlign: 'right' }}>{it.cantidad}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{it.bombonas ? it.bombonas : '—'}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{it.kg_recarga ? it.kg_recarga : '—'}</td>
                    <td>{it.unidad || <span className="muted">—</span>}</td>
                    <td><button className="btn btn-sm btn-ghost" title="Quitar" onClick={() => quitarItem(i)}>✕</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <DetalleServicioEditor value={detalleServicio} onChange={setDetalleServicio} />

        <div>
          <label className="label">Nota / observación (opcional)</label>
          <textarea className="input" rows={2} value={notas} onChange={(e) => setNotas(e.target.value)}
            placeholder="Detalle del servicio requerido…" />
        </div>
        <div>
          <label className="label">Adjuntar imágenes o PDF <span className="muted">(puedes elegir varios)</span></label>
          <input className="input" type="file" accept="application/pdf,image/*" multiple onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
          {files.length > 0 && <small className="muted">{files.length} archivo(s): {files.map((f) => f.name).join(', ')}</small>}
        </div>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '.4rem', fontSize: '.85rem' }}>
          <input type="checkbox" checked={urgente} onChange={(e) => setUrgente(e.target.checked)} /> 🚨 Marcar URGENTE
        </label>
      </div>
    </Modal>
  );
}
