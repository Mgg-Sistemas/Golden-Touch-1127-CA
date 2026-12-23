/* ============================================================
   Golden Touch · Delivery · Mapa del Controlador y Despacho (PC)
   Motor vectorial MapLibre GL JS + OpenFreeMap (sin API key) con estilo
   de marca Golden Touch, vista clara Liberty y respaldo Esri Satelital.
   · Conserva intacta la distribución, controles, HUD y tabla del módulo.
   · Marcadores circulares propios con foto del local (o ícono), rebote
     y tarjeta emergente con dirección, horario, teléfono y OCs pendientes.
   · Atribución de OpenStreetMap siempre visible.
   ============================================================ */
import type { CanalDelivery } from './delivery';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Link } from 'react-router-dom';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import { useRealtime } from '@/shared/lib/useRealtime';
import { ConfirmDialog } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import {
  ALMACEN_RETIRO, PUERTO_ORDAZ, esRetiroAlmacen, esRetornoPendiente, fechaHoraVE, montoTxt, ocDe,
  type PedidoDelivery, type UbicacionDelivery,
} from './delivery';
import {
  fijarLugarDelivery,
  listInfoLocalesProveedores,
  listRastroDelivery,
  listUbicaciones,
  useUbicacionesRuta,
  type InfoLocalProveedor,
  type PuntoRastro,
} from './delivery.repository';
import { escaparHtml, ubicacionVieja } from './deliveryPanel';
import { distanciaMetros } from './deliveryMovil';
import {
  LUGAR_LOS_PINOS, RECALCULAR_RUTA_M, calcularMejorRuta, claveRuta, distanciaTxt, tiempoRutaTxt as duracionTxt, puntoLugar,
  urlGoogleMapsRuta, urlNavegacionDestino, type ParadaRuta, type PuntoMapa, type RutaCalculada,
} from './deliveryRutas';
import { obtenerDiferenciador, type DiferenciadorRepartidor } from './deliveryIdentificadores';
import { useAtencionesDelivery, crearAtencion } from './atenciones.repository';
import { AtencionesDelivery } from './AtencionesDelivery';
import { DURACIONES_ATENCION } from './atenciones';
import { IconoAyuda } from './IconoAyuda';
import { armarRecorrido, etiquetaPedidoRecorrido } from './recorridoDelivery';
import { LiberarPedidoAdmin } from './LiberarPedidoAdmin';
import {
  aplicarColoresMarcaGT,
  calcularBounds,
  crearElementoPinLocal,
  htmlPopupLocal,
  lineaALngLat,
  obtenerEstiloBase,
  type TemaMapaDelivery,
} from './maplibreEstilo';

const ZOOM_INICIAL = 13;
const SRC_RUTAS = 'dlv-ctrl-rutas-src';
const LAYER_RUTAS_GLOW = 'dlv-ctrl-rutas-glow';
const LAYER_RUTAS_LINE = 'dlv-ctrl-rutas-line';
const SRC_RUTAS_RECTA = 'dlv-ctrl-rutas-recta-src';
const LAYER_RUTAS_RECTA = 'dlv-ctrl-rutas-recta-line';
const SRC_RASTRO = 'dlv-ctrl-rastro-src';
const LAYER_RASTRO = 'dlv-ctrl-rastro-line';

interface RutaPrevista { clave: string; ruta: RutaCalculada; paradas: ParadaRuta[] }

function crearElementoControlador(dif: DiferenciadorRepartidor, vieja: boolean, seleccionado: boolean): HTMLDivElement {
  const fondo = vieja ? '#9ca3af' : dif.color;
  const el = document.createElement('div');
  el.className = 'dlv-marcador-wrap';
  el.innerHTML = `
    <div class="dlv-pin-controlador ${seleccionado ? 'seleccionado' : ''}" style="background:${fondo};border-color:${seleccionado ? '#38bdf8' : '#ffffff'};${vieja ? 'opacity:.82;' : ''}">
      <span class="dlv-pin-cod">${escaparHtml(dif.codigo)}</span>
      <span class="dlv-pin-ico">${dif.icono}</span>
      <span class="dlv-pin-nombre">${escaparHtml(dif.nombreVisible)}</span>
    </div>
  `;
  return el;
}

function globoDetalle(
  u: UbicacionDelivery,
  dif: DiferenciadorRepartidor,
  pedido: PedidoDelivery | undefined,
  vieja: boolean,
  prevista: RutaPrevista | undefined,
): string {
  const partes = [
    `<div style="color:#1f2937;font:13px/1.4 system-ui,sans-serif;min-width:190px">`,
    `<div style="display:flex;align-items:center;gap:6px;font-weight:800;font-size:14px;color:${dif.color}">`
    + `<span style="background:${dif.color};color:#fff;padding:1px 6px;border-radius:4px;font-size:11px">${escaparHtml(dif.codigo)}</span>`
    + `${dif.icono} ${escaparHtml(dif.nombreVisible)}</div>`,
    `<div style="color:#4b5563;font-size:12px;margin-top:2px">Última señal: ${escaparHtml(fechaHoraVE(u.actualizado_en))}</div>`,
  ];
  if (vieja) partes.push('<div style="color:#b45309;font-weight:700;font-size:12px">⚠️ Sin señal reciente</div>');
  if (u.velocidad != null && u.velocidad > 0) {
    partes.push(`<div style="color:#059669;font-weight:600;font-size:12px">⚡ Velocidad: ${Math.round(u.velocidad * 3.6)} km/h</div>`);
  }
  if (pedido) {
    const retiro = esRetiroAlmacen(pedido);
    const vehTxt = [pedido.vehiculo_icono, pedido.vehiculo_etiqueta, pedido.vehiculo_placa].filter(Boolean).join(' ');
    partes.push(
      `<div style="margin-top:4px;padding-top:4px;border-top:1px solid #e5e7eb">`
      + `<b>${escaparHtml(retiro ? pedido.codigo : ocDe(pedido))}</b> · ${escaparHtml(retiro ? `Retiro en ${ALMACEN_RETIRO}` : (pedido.proveedor_nombre ?? '—'))}`
      + `${vehTxt ? `<br>Vehículo: <b>${escaparHtml(vehTxt)}</b>` : ''}`
      + `${pedido.almacen_destino && !retiro ? `<br>Hacia: ${escaparHtml(pedido.almacen_destino)}` : ''}`
      + `${esRetornoPendiente(pedido) ? '<br><span style="color:#0284c7;font-weight:700">📸 En retorno a almacén</span>' : ''}</div>`,
    );
  }
  if (prevista) {
    const destinos = prevista.paradas.filter((p) => p.tipo !== 'yo').map((p) => escaparHtml(p.nombre)).join(' → ');
    partes.push(
      `<div style="margin-top:4px;color:#1d4ed8"><b>🧭 ${prevista.ruta.fuente === 'osrm' ? 'Ruta vial' : 'Línea aproximada'}:</b> ${escaparHtml(distanciaTxt(prevista.ruta.metros))}`
      + `${prevista.ruta.segundos != null ? ` · ${escaparHtml(duracionTxt(prevista.ruta.segundos))}` : ' (aproximada)'}`
      + `${destinos ? `<br>${destinos}` : ''}</div>`,
    );
  }
  partes.push('</div>');
  return partes.join('');
}

const enCurso = (p: PedidoDelivery | undefined) => !!p && (p.estado === 'aceptado' || p.estado === 'en_ruta');

export function DeliveryMapa({
  pedidos,
  canal = 'delivery',
  repartidorEnfocar,
  pedidoEnfocar,
  expandido = false,
  onToggleExpandir,
}: {
  pedidos: PedidoDelivery[];
  canal?: CanalDelivery;
  repartidorEnfocar?: string | null;
  pedidoEnfocar?: PedidoDelivery | null;
  expandido?: boolean;
  onToggleExpandir?: () => void;
}) {
  const puedeMarcar = usePermissions().can('delivery', 'escritura');
  const contenedor = useRef<HTMLDivElement | null>(null);
  const mapa = useRef<maplibregl.Map | null>(null);
  const markersConductores = useRef<maplibregl.Marker[]>([]);
  const markersProveedores = useRef<maplibregl.Marker[]>([]);
  const markersLugares = useRef<maplibregl.Marker[]>([]);
  const markersAtenciones = useRef<maplibregl.Marker[]>([]);
  const markerPinosPend = useRef<maplibregl.Marker | null>(null);
  const [tema, setTema] = useState<TemaMapaDelivery>('oscuro');
  const temaRef = useRef<TemaMapaDelivery>('oscuro');
  temaRef.current = tema;
  const [estiloListo, setEstiloListo] = useState(0);
  const [ubicaciones, setUbicaciones] = useState<UbicacionDelivery[]>([]);
  const [rastro, setRastro] = useState<Map<string, PuntoRastro[]>>(() => new Map());
  const [infoLocales, setInfoLocales] = useState<Map<string, InfoLocalProveedor>>(() => new Map());
  const [error, setError] = useState<string | null>(null);
  const [ahora, setAhora] = useState(() => Date.now());
  const [modoPinos, setModoPinos] = useState(false);
  const [modoAtencion, setModoAtencion] = useState(false);
  const [notaAtencion, setNotaAtencion] = useState('');
  const [vigenciaAtencion, setVigenciaAtencion] = useState(15);
  const [enviandoAtenciones, setEnviandoAtenciones] = useState(0);
  const [proveedoresVisibles, setProveedoresVisibles] = useState(true);
  const [conductoresVisibles, setConductoresVisibles] = useState(true);
  const [lugaresVisibles, setLugaresVisibles] = useState(true);
  const [rutasVisibles, setRutasVisibles] = useState(true);
  const avisos = useAtencionesDelivery(pedidos.filter((p) => ['por_tomar', 'aceptado', 'en_ruta'].includes(p.estado)).map((p) => p.orden_id));
  const [pinosPendiente, setPinosPendiente] = useState<PuntoMapa | null>(null);
  const [seleccionado, setSeleccionado] = useState<string | null>(repartidorEnfocar ?? null);
  const [alcanceRuta, setAlcanceRuta] = useState<'pedido' | 'conductor'>('pedido');

  useEffect(() => {
    setAlcanceRuta('pedido');
    setSeleccionado(pedidoEnfocar?.repartidor_id ?? null);
  }, [pedidoEnfocar?.orden_id, pedidoEnfocar?.pedido_id]);

  useEffect(() => {
    if (repartidorEnfocar) { setSeleccionado(repartidorEnfocar); setAlcanceRuta('conductor'); }
  }, [repartidorEnfocar]);

  const pedidoPorId = useMemo(() => {
    const mp = new Map<string, PedidoDelivery>();
    for (const p of pedidos) if (p.pedido_id) mp.set(p.pedido_id, p);
    return mp;
  }, [pedidos]);
  const idsEnCurso = useMemo(() => pedidos.filter((p) => enCurso(p)).map((p) => p.pedido_id as string).sort().join(','), [pedidos]);
  const idsProveedoresKey = useMemo(
    () => [...new Set(pedidos.map((p) => p.proveedor_id).filter(Boolean))].sort().join(','),
    [pedidos],
  );

  const { provs, lugares } = useUbicacionesRuta(pedidos.map((p) => p.proveedor_id));
  const losPinos = useMemo(() => puntoLugar(lugares, LUGAR_LOS_PINOS), [lugares]);

  useEffect(() => {
    let vivo = true;
    const ids = idsProveedoresKey ? idsProveedoresKey.split(',') : [];
    void listInfoLocalesProveedores(ids)
      .then((mp) => { if (vivo) setInfoLocales(mp); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [idsProveedoresKey]);

  const cargar = useCallback(async () => {
    try {
      const [u, r] = await Promise.all([
        listUbicaciones(canal),
        listRastroDelivery(idsEnCurso ? idsEnCurso.split(',') : []).catch(() => new Map<string, PuntoRastro[]>()),
      ]);
      setUbicaciones(u);
      setRastro(r);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron leer las ubicaciones.');
    }
  }, [idsEnCurso, canal]);
  useEffect(() => { void cargar(); }, [cargar]);
  useRealtime(['delivery_ubicaciones'], () => { void cargar(); });

  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const alClic = useRef<((p: PuntoMapa) => void) | null>(null);
  useEffect(() => {
    alClic.current = modoAtencion && pedidoEnfocar && enCurso(pedidoEnfocar) && puedeMarcar
      ? (punto) => { void guardarAtencion(pedidoEnfocar, punto); }
      : modoPinos ? (p) => setPinosPendiente(p) : null;
  }, [modoPinos, modoAtencion, pedidoEnfocar, puedeMarcar, notaAtencion, vigenciaAtencion]);

  // Creación del mapa MapLibre GL JS + OpenFreeMap (sin API key)
  useEffect(() => {
    if (!contenedor.current || mapa.current) return;
    const m = new maplibregl.Map({
      container: contenedor.current,
      style: obtenerEstiloBase('oscuro'),
      center: [PUERTO_ORDAZ[1], PUERTO_ORDAZ[0]],
      zoom: ZOOM_INICIAL,
      attributionControl: { compact: false },
    });
    m.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right');
    m.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
    m.on('style.load', () => {
      aplicarColoresMarcaGT(m, temaRef.current);
      setEstiloListo((v) => v + 1);
    });
    m.on('error', (ev: maplibregl.ErrorEvent) => {
      const msg = ev?.error?.message ?? '';
      if (!msg || /abort|cancel/i.test(msg)) return;
      const sourceId = (ev as { sourceId?: string }).sourceId;
      console.warn('[DeliveryMapa] Error MapLibre:', msg, sourceId ?? '');
      if (/worker|webgl|style|failed to fetch/i.test(msg) && !sourceId) {
        setError('No se pudo cargar el mapa base. Revisa tu conexión o prueba cambiar a la capa Satelital.');
      }
    });
    m.on('click', (e: maplibregl.MapMouseEvent) => {
      alClic.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng });
    });

    const resize = new ResizeObserver(() => m.resize());
    resize.observe(contenedor.current);
    mapa.current = m;
    const t = setTimeout(() => m.resize(), 120);

    return () => {
      resize.disconnect();
      clearTimeout(t);
      markersConductores.current.forEach((mk) => mk.remove());
      markersProveedores.current.forEach((mk) => mk.remove());
      markersLugares.current.forEach((mk) => mk.remove());
      markersAtenciones.current.forEach((mk) => mk.remove());
      markerPinosPend.current?.remove();
      m.remove();
      mapa.current = null;
    };
  }, []);

  // Cambio de estilo (Marca GT / Claro Liberty / Esri Satelital)
  const temaInicialRef = useRef(true);
  useEffect(() => {
    if (temaInicialRef.current) { temaInicialRef.current = false; return; }
    const m = mapa.current;
    if (!m) return;
    setError(null);
    m.setStyle(obtenerEstiloBase(tema));
  }, [tema]);

  useEffect(() => {
    const t = setTimeout(() => mapa.current?.resize(), 180);
    return () => clearTimeout(t);
  }, [expandido]);

  useEffect(() => {
    const m = mapa.current;
    if (m) {
      m.getCanvas().style.cursor = modoPinos || modoAtencion ? 'crosshair' : '';
      if (modoAtencion) m.doubleClickZoom.disable();
      else m.doubleClickZoom.enable();
    }
  }, [modoPinos, modoAtencion, pedidoEnfocar]);

  // Diferenciadores estables para cada repartidor
  const diferenciadores = useMemo(() => {
    const mp = new Map<string, DiferenciadorRepartidor>();
    const ids = [...new Set(ubicaciones.map((u) => u.repartidor_id))].sort();
    ids.forEach((id, idx) => {
      const u = ubicaciones.find((x) => x.repartidor_id === id);
      const base = obtenerDiferenciador(id, u?.repartidor_nombre || u?.repartidor_email, canal, idx);
      const pedido = u?.pedido_id ? pedidoPorId.get(u.pedido_id) : undefined;
      if (pedido && (pedido.vehiculo_icono || pedido.vehiculo_color || pedido.vehiculo_etiqueta)) {
        mp.set(id, {
          ...base,
          icono: pedido.vehiculo_icono || base.icono,
          color: pedido.vehiculo_color || base.color,
          codigo: pedido.vehiculo_etiqueta ? pedido.vehiculo_etiqueta.slice(0, 12) : base.codigo,
        });
      } else {
        mp.set(id, base);
      }
    });
    return mp;
  }, [ubicaciones, pedidoPorId, canal]);

  /* ── Ruta prevista de cada motorizado con pedido en curso ── */
  const [previstas, setPrevistas] = useState<Map<string, RutaPrevista>>(() => new Map());
  const origenes = useRef(new Map<string, PuntoMapa>());
  const previstasRef = useRef(previstas);
  useEffect(() => { previstasRef.current = previstas; }, [previstas]);

  useEffect(() => {
    let vivo = true;
    const activos = new Set<string>();
    const pendientes: Array<{ rep: string; clave: string; paradas: ParadaRuta[] }> = [];

    for (const u of ubicaciones) {
      const pedido = pedidos.find((p) => p.repartidor_id === u.repartidor_id && enCurso(p));
      if (!enCurso(pedido) || ubicacionVieja(u.actualizado_en, ahora) || !Number.isFinite(u.lat) || !Number.isFinite(u.lng)) continue;
      activos.add(u.repartidor_id);
      const aqui = { lat: u.lat, lng: u.lng };
      const antes = origenes.current.get(u.repartidor_id);
      const origen = antes && distanciaMetros(antes, aqui) <= RECALCULAR_RUTA_M ? antes : aqui;
      origenes.current.set(u.repartidor_id, origen);
      const paradas = armarRecorrido(pedidos.filter((p) => p.repartidor_id === u.repartidor_id && enCurso(p)), origen, provs, lugares).paradas;
      if (paradas.length < 2) continue;
      const clave = claveRuta(paradas.map((p) => p.punto));
      if (previstasRef.current.get(u.repartidor_id)?.clave !== clave) pendientes.push({ rep: u.repartidor_id, clave, paradas });
    }

    const sobran = [...previstasRef.current.keys()].filter((k) => !activos.has(k));
    if (sobran.length) {
      setPrevistas((prev) => { const n = new Map(prev); sobran.forEach((k) => n.delete(k)); return n; });
    }
    for (const x of pendientes) {
      void calcularMejorRuta(x.paradas.map((p) => p.punto)).then((ruta) => {
        if (!vivo) return;
        setPrevistas((prev) => new Map(prev).set(x.rep, { clave: x.clave, ruta, paradas: x.paradas }));
      });
    }
    return () => { vivo = false; };
  }, [ubicaciones, pedidoPorId, pedidos, provs, lugares, losPinos, ahora]);

  // Marcadores de repartidores
  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    markersConductores.current.forEach((mk) => mk.remove());
    markersConductores.current = [];
    if (!conductoresVisibles) return;

    for (const u of ubicaciones) {
      if (!Number.isFinite(u.lat) || !Number.isFinite(u.lng)) continue;
      const vieja = ubicacionVieja(u.actualizado_en, ahora);
      const dif = diferenciadores.get(u.repartidor_id) ?? obtenerDiferenciador(u.repartidor_id, u.repartidor_nombre, canal);
      const pedido = u.pedido_id ? pedidoPorId.get(u.pedido_id) : undefined;
      const esSel = seleccionado === u.repartidor_id;

      const el = crearElementoControlador(dif, vieja, esSel);
      el.addEventListener('click', () => { setSeleccionado(u.repartidor_id); setAlcanceRuta('conductor'); });
      const popup = new maplibregl.Popup({ offset: 18 }).setHTML(
        globoDetalle(u, dif, pedido, vieja, previstas.get(u.repartidor_id)),
      );
      const mk = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([u.lng, u.lat])
        .setPopup(popup)
        .addTo(m);
      markersConductores.current.push(mk);
    }
  }, [ubicaciones, pedidoPorId, ahora, previstas, diferenciadores, seleccionado, canal, conductoresVisibles]);

  // Proveedores y Almacén Los Pinos (marcadores circulares con foto del local + rebote)
  const porTomar = useMemo(() => pedidos.filter((p) => p.estado === 'por_tomar'), [pedidos]);
  const { gruposProv, sinUbicacion } = useMemo(() => {
    const grupos = new Map<string, { id: string; nombre: string; punto: PuntoMapa; ocs: PedidoDelivery[]; enCurso: number }>();
    const sin = new Set<string>();
    for (const p of pedidos) {
      const libre = p.estado === 'por_tomar';
      if (esRetiroAlmacen(p) || !p.proveedor_id || !(libre || enCurso(p))) continue;
      const punto = provs.get(p.proveedor_id);
      if (!punto) { sin.add(p.proveedor_id); continue; }
      const g = grupos.get(p.proveedor_id) ?? { id: p.proveedor_id, nombre: p.proveedor_nombre ?? 'Proveedor', punto, ocs: [], enCurso: 0 };
      if (libre) g.ocs.push(p); else g.enCurso++;
      grupos.set(p.proveedor_id, g);
    }
    return { gruposProv: [...grupos.values()], sinUbicacion: sin.size };
  }, [pedidos, provs]);
  const retirosPorTomar = porTomar.filter((p) => esRetiroAlmacen(p)).length;

  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    markersProveedores.current.forEach((mk) => mk.remove());
    markersProveedores.current = [];
    if (!proveedoresVisibles) return;

    for (const x of gruposProv) {
      const info = infoLocales.get(x.id);
      const urgente = x.ocs.some((p) => p.urgente);
      const colorBorde = x.ocs.length ? (urgente ? '#ef4444' : '#ff8a00') : '#38bdf8';
      const lista = x.ocs.map((p) => `<li><b>${escaparHtml(ocDe(p))}</b> · ${escaparHtml(montoTxt(p.total, p.moneda))}${p.urgente ? ' · 🚨 Urgente' : ''}</li>`).join('');
      const extraHtml = [
        x.ocs.length ? `<div style="margin-top:4px;font-weight:700">OC por tomar:</div><ul style="margin:2px 0 0;padding-left:16px">${lista}</ul>` : '',
        x.enCurso ? `<div style="margin-top:4px;color:#0284c7;font-weight:700">🚚 ${x.enCurso} en curso</div>` : '',
      ].join('');

      const el = crearElementoPinLocal({
        nombre: x.nombre,
        icono: '🏭',
        fotoUrl: info?.foto_local_url,
        colorBorde,
        badge: x.ocs.length > 0 ? x.ocs.length : null,
        etiqueta: x.nombre.length > 20 ? `${x.nombre.slice(0, 19)}…` : x.nombre,
        rebote: true,
      });
      const popup = new maplibregl.Popup({ offset: 22 }).setHTML(htmlPopupLocal({
        nombre: x.nombre,
        icono: '🏭',
        fotoUrl: info?.foto_local_url,
        direccion: info?.direccion,
        horario: info?.horario,
        telefono: info?.telefono,
        extraHtml,
      }));
      markersProveedores.current.push(
        new maplibregl.Marker({ element: el, anchor: 'bottom' })
          .setLngLat([x.punto.lng, x.punto.lat])
          .setPopup(popup)
          .addTo(m),
      );
    }
  }, [gruposProv, infoLocales, proveedoresVisibles]);

  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    markersLugares.current.forEach((mk) => mk.remove());
    markersLugares.current = [];
    markerPinosPend.current?.remove();
    markerPinosPend.current = null;

    if (lugaresVisibles) {
      if (losPinos) {
        const infoPinos = lugares.find((l) => l.clave === LUGAR_LOS_PINOS);
        const el = crearElementoPinLocal({
          nombre: infoPinos?.nombre || 'Almacén Los Pinos',
          icono: '🏬',
          fotoUrl: infoPinos?.foto_local_url,
          colorBorde: '#8b5cf6',
          badge: retirosPorTomar > 0 ? retirosPorTomar : null,
          etiqueta: 'LOS PINOS',
          rebote: true,
        });
        const popup = new maplibregl.Popup({ offset: 22 }).setHTML(htmlPopupLocal({
          nombre: infoPinos?.nombre || 'Almacén Los Pinos',
          icono: '🏬',
          fotoUrl: infoPinos?.foto_local_url,
          direccion: infoPinos?.direccion,
          horario: infoPinos?.horario,
          extraHtml: retirosPorTomar > 0 ? `<div class="dlv-local-popup-row">📦 ${retirosPorTomar} retiro${retirosPorTomar === 1 ? '' : 's'} por tomar</div>` : '',
        }));
        markersLugares.current.push(
          new maplibregl.Marker({ element: el, anchor: 'bottom' })
            .setLngLat([losPinos.lng, losPinos.lat])
            .setPopup(popup)
            .addTo(m),
        );
      }

      for (const lugar of lugares) {
        if (lugar.clave === LUGAR_LOS_PINOS) continue;
        const punto = puntoLugar(lugares, lugar.clave);
        if (!punto) continue;
        const el = crearElementoPinLocal({
          nombre: lugar.nombre,
          icono: '📍',
          fotoUrl: lugar.foto_local_url,
          colorBorde: '#64748b',
          etiqueta: lugar.nombre,
        });
        const popup = new maplibregl.Popup({ offset: 22 }).setHTML(htmlPopupLocal({
          nombre: lugar.nombre,
          icono: '📍',
          fotoUrl: lugar.foto_local_url,
          direccion: lugar.direccion,
          horario: lugar.horario,
        }));
        markersLugares.current.push(
          new maplibregl.Marker({ element: el, anchor: 'bottom' })
            .setLngLat([punto.lng, punto.lat])
            .setPopup(popup)
            .addTo(m),
        );
      }
    }

    if (pinosPendiente) {
      const el = document.createElement('div');
      el.style.cssText = 'width:18px;height:18px;border-radius:50%;background:#c4b5fd;border:3px solid #7c3aed;box-shadow:0 2px 8px rgba(0,0,0,.45);';
      markerPinosPend.current = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([pinosPendiente.lng, pinosPendiente.lat])
        .addTo(m);
    }
  }, [losPinos, lugares, retirosPorTomar, pinosPendiente, lugaresVisibles]);

  // Ruta del pedido / conductor enfocado
  const [rutaPedido, setRutaPedido] = useState<RutaCalculada | null>(null);
  const pedidosRecorrido = useMemo(() => {
    if (alcanceRuta === 'pedido') return pedidoEnfocar ? [pedidoEnfocar] : [];
    const conductor = seleccionado ?? pedidoEnfocar?.repartidor_id;
    const propios = conductor ? pedidos.filter((p) => p.repartidor_id === conductor && enCurso(p)) : [];
    return propios.length ? propios : pedidoEnfocar ? [pedidoEnfocar] : [];
  }, [alcanceRuta, seleccionado, pedidoEnfocar, pedidos]);
  const paradasPedido = useMemo(() => {
    if (!pedidosRecorrido.length) return [];
    const unidad = ubicaciones.find((u) => u.repartidor_id === pedidosRecorrido[0].repartidor_id
      && !ubicacionVieja(u.actualizado_en, ahora) && Number.isFinite(u.lat) && Number.isFinite(u.lng));
    const origen = unidad ? origenes.current.get(unidad.repartidor_id) ?? { lat: unidad.lat, lng: unidad.lng } : null;
    return armarRecorrido(pedidosRecorrido, origen, provs, lugares).paradas;
  }, [pedidosRecorrido, provs, lugares, ubicaciones, ahora]);

  useEffect(() => {
    let vigente = true;
    setRutaPedido(null);
    if (paradasPedido.length >= 2) {
      void calcularMejorRuta(paradasPedido.map((p) => p.punto))
        .then((r) => { if (vigente) setRutaPedido(r); });
    }
    return () => { vigente = false; };
  }, [paradasPedido]);

  // Capas GeoJSON de rutas óptimas e histórico de rastro
  useEffect(() => {
    const m = mapa.current;
    if (!m || !m.isStyleLoaded()) return;

    const featuresRuta: GeoJSON.Feature<GeoJSON.LineString>[] = [];
    const featuresRecta: GeoJSON.Feature<GeoJSON.LineString>[] = [];
    const featuresRastro: GeoJSON.Feature<GeoJSON.LineString>[] = [];

    if (rutasVisibles) {
      if (pedidoEnfocar || seleccionado) {
        if (rutaPedido && rutaPedido.linea.length >= 2) {
          const target = rutaPedido.fuente === 'osrm' ? featuresRuta : featuresRecta;
          target.push({
            type: 'Feature',
            properties: { color: rutaPedido.fuente === 'osrm' ? '#ff8a00' : '#64748b' },
            geometry: { type: 'LineString', coordinates: lineaALngLat(rutaPedido.linea) },
          });
        }
      } else {
        for (const u of ubicaciones) {
          const dif = diferenciadores.get(u.repartidor_id) ?? obtenerDiferenciador(u.repartidor_id, u.repartidor_nombre, canal);
          const r = u.pedido_id ? rastro.get(u.pedido_id) : undefined;
          if (r && r.length >= 2 && enCurso(pedidoPorId.get(u.pedido_id as string))) {
            featuresRastro.push({
              type: 'Feature',
              properties: { color: dif.color },
              geometry: { type: 'LineString', coordinates: r.map((x) => [x.lng, x.lat]) },
            });
          }
          const prev = previstas.get(u.repartidor_id);
          if (prev && prev.ruta.linea.length >= 2) {
            const target = prev.ruta.fuente === 'osrm' ? featuresRuta : featuresRecta;
            target.push({
              type: 'Feature',
              properties: { color: dif.color },
              geometry: { type: 'LineString', coordinates: lineaALngLat(prev.ruta.linea) },
            });
          }
        }
      }
    }

    const syncSource = (
      srcId: string,
      features: GeoJSON.Feature<GeoJSON.LineString>[],
      addLayers: () => void,
    ) => {
      const data: GeoJSON.FeatureCollection<GeoJSON.LineString> = { type: 'FeatureCollection', features };
      const existing = m.getSource(srcId) as maplibregl.GeoJSONSource | undefined;
      if (existing) existing.setData(data);
      else {
        m.addSource(srcId, { type: 'geojson', data });
        addLayers();
      }
    };

    syncSource(SRC_RASTRO, featuresRastro, () => {
      m.addLayer({
        id: LAYER_RASTRO,
        type: 'line',
        source: SRC_RASTRO,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': 4, 'line-opacity': 0.5 },
      });
    });

    syncSource(SRC_RUTAS, featuresRuta, () => {
      m.addLayer({
        id: LAYER_RUTAS_GLOW,
        type: 'line',
        source: SRC_RUTAS,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': 9, 'line-opacity': 0.28 },
      });
      m.addLayer({
        id: LAYER_RUTAS_LINE,
        type: 'line',
        source: SRC_RUTAS,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': 5, 'line-opacity': 0.96 },
      });
    });

    syncSource(SRC_RUTAS_RECTA, featuresRecta, () => {
      m.addLayer({
        id: LAYER_RUTAS_RECTA,
        type: 'line',
        source: SRC_RUTAS_RECTA,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': 4, 'line-dasharray': [2, 2], 'line-opacity': 0.8 },
      });
    });
  }, [rutaPedido, ubicaciones, rastro, previstas, pedidoPorId, diferenciadores, seleccionado, pedidoEnfocar, canal, rutasVisibles, estiloListo]);

  useEffect(() => {
    if (rutaPedido && rutaPedido.linea.length >= 2 && mapa.current) {
      const bounds = calcularBounds(lineaALngLat(rutaPedido.linea));
      if (bounds) mapa.current.fitBounds(bounds, { padding: 48, maxZoom: 16, duration: 400 });
    }
  }, [rutaPedido]);

  // Avisos de Atención en el mapa
  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    markersAtenciones.current.forEach((mk) => mk.remove());
    markersAtenciones.current = [];
    for (const a of avisos.atenciones) {
      const el = document.createElement('div');
      el.className = 'dlv-map-chip';
      el.style.background = '#b45309';
      el.style.borderColor = '#fbbf24';
      el.style.pointerEvents = modoAtencion ? 'none' : 'auto';
      el.innerHTML = '<span class="dlv-atencion-pulso">⚠ ATENCIÓN</span>';
      const popup = new maplibregl.Popup({ offset: 18 }).setHTML(
        `<div style="color:#1f2937"><b>⚠ ${escaparHtml(a.autor)}</b><p>${escaparHtml(a.nota)}</p><small>Hasta ${escaparHtml(fechaHoraVE(a.vence))}</small></div>`,
      );
      markersAtenciones.current.push(
        new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat([a.punto.lng, a.punto.lat])
          .setPopup(popup)
          .addTo(m),
      );
    }
  }, [avisos.atenciones, modoAtencion]);

  async function guardarAtencion(pedido: PedidoDelivery, punto: PuntoMapa) {
    setEnviandoAtenciones((v) => v + 1);
    try {
      await crearAtencion(pedido.orden_id, punto, notaAtencion, vigenciaAtencion);
      void avisos.recargar();
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo guardar la indicación.', 'error'); }
    finally { setEnviandoAtenciones((v) => v - 1); }
  }

  async function guardarPinos() {
    if (!pinosPendiente) return;
    try {
      await fijarLugarDelivery(LUGAR_LOS_PINOS, pinosPendiente);
      toast(`${ALMACEN_RETIRO} quedó marcado en el mapa.`, 'success');
      setModoPinos(false);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo marcar el almacén.', 'error');
    } finally {
      setPinosPendiente(null);
    }
  }

  function verATodos() {
    setSeleccionado(null);
    const m = mapa.current;
    if (!m) return;
    const puntos: Array<[number, number]> = ubicaciones
      .filter((u) => Number.isFinite(u.lat) && Number.isFinite(u.lng))
      .map((u) => [u.lng, u.lat]);
    gruposProv.forEach((x) => puntos.push([x.punto.lng, x.punto.lat]));
    if (losPinos) puntos.push([losPinos.lng, losPinos.lat]);
    const bounds = calcularBounds(puntos);
    if (!bounds) {
      m.easeTo({ center: [PUERTO_ORDAZ[1], PUERTO_ORDAZ[0]], zoom: ZOOM_INICIAL });
      return;
    }
    m.fitBounds(bounds, { padding: 48, maxZoom: 16, duration: 450 });
  }

  function enfocarUnidad(repId: string) {
    setAlcanceRuta('conductor');
    setSeleccionado(repId);
    const u = ubicaciones.find((x) => x.repartidor_id === repId);
    if (mapa.current && u && Number.isFinite(u.lat) && Number.isFinite(u.lng)) {
      mapa.current.flyTo({ center: [u.lng, u.lat], zoom: 16, duration: 900 });
    }
  }

  const conSenal = ubicaciones.filter((u) => !ubicacionVieja(u.actualizado_en, ahora)).length;
  const enRutaConMapa = previstas.size;

  const repSel = seleccionado ? ubicaciones.find((u) => u.repartidor_id === seleccionado) : null;
  const difSel = seleccionado ? (diferenciadores.get(seleccionado) ?? obtenerDiferenciador(seleccionado, repSel?.repartidor_nombre, canal)) : null;
  const pedidoSel = repSel?.pedido_id ? pedidoPorId.get(repSel.pedido_id) : null;
  const prevSel = seleccionado && rutaPedido ? { ruta: rutaPedido, paradas: paradasPedido } : null;
  const paradaSiguiente = prevSel?.paradas.find((p) => p.tipo !== 'yo');
  const urlGmaps = paradaSiguiente && repSel ? urlNavegacionDestino(paradaSiguiente.punto, { lat: repSel.lat, lng: repSel.lng }) : null;

  return (
    <div className="card dlv-mapa-shell">
      <div className="dlv-mapa-bar">
        <div className="dlv-mapa-status">
          <strong>🗺 Mapa en vivo</strong>
          <span className="dlv-mapa-stat ok">● {conSenal} en línea</span>
          {ubicaciones.length - conSenal > 0 && <span className="dlv-mapa-stat warn">● {ubicaciones.length - conSenal} sin señal</span>}
          {enRutaConMapa > 0 && <span className="dlv-mapa-stat info">🧭 {enRutaConMapa} en ruta</span>}
        </div>
        <div className="dlv-mapa-tools">
          <select className="dlv-map-tool-btn dlv-ruta-selector" aria-label="Ruta a mostrar" value={alcanceRuta} onChange={(e) => setAlcanceRuta(e.target.value as 'pedido' | 'conductor')}>
            <option value="pedido" disabled={!pedidoEnfocar}>Ruta del pedido</option>
            <option value="conductor" disabled={!seleccionado && !pedidoEnfocar?.repartidor_id}>Ruta del conductor</option>
          </select>
          <div className="dlv-control-grupo" aria-label="Avisos al conductor"><div>
            {puedeMarcar && <button type="button" className={`dlv-map-tool-btn dlv-atencion-accion ${modoAtencion ? 'activo' : ''}`} aria-pressed={modoAtencion}
              disabled={!pedidoEnfocar || !enCurso(pedidoEnfocar)}
              title="Selecciona un pedido tomado para avisar a su conductor"
              onClick={() => { setModoAtencion((v) => !v); setModoPinos(false); }}>
              {modoAtencion ? '✓ Dejar de marcar' : '⚠ Atención'}
            </button>}
          </div></div>
          <details className="dlv-control-popover"><summary className="dlv-map-tool-btn">Capas ▾</summary><div className="dlv-popover-contenido">
            <button type="button" className={`dlv-map-tool-btn ${tema === 'oscuro' ? 'activo' : ''}`} onClick={() => setTema('oscuro')}>🌑 Estilo Marca GT</button>
            <button type="button" className={`dlv-map-tool-btn ${tema === 'claro' ? 'activo' : ''}`} onClick={() => setTema('claro')}>🗺 Calles (Claro)</button>
            <button type="button" className={`dlv-map-tool-btn ${tema === 'satelital' ? 'activo' : ''}`} onClick={() => setTema('satelital')}>🛰 Satelital</button>
            <hr style={{ width: '100%', border: 0, borderTop: '1px solid var(--border)', margin: '2px 0' }} />
            <button type="button" className={`dlv-map-tool-btn ${proveedoresVisibles ? 'activo' : ''}`} aria-pressed={proveedoresVisibles}
              onClick={() => setProveedoresVisibles((v) => !v)}>📍 Proveedores ({gruposProv.length})</button>
            <button type="button" className={`dlv-map-tool-btn ${conductoresVisibles ? 'activo' : ''}`} aria-pressed={conductoresVisibles}
              onClick={() => setConductoresVisibles((v) => !v)}>🛵 Conductores</button>
            <button type="button" className={`dlv-map-tool-btn ${lugaresVisibles ? 'activo' : ''}`} aria-pressed={lugaresVisibles}
              onClick={() => setLugaresVisibles((v) => !v)}>📌 Puntos de interés</button>
            <button type="button" className={`dlv-map-tool-btn ${rutasVisibles ? 'activo' : ''}`} aria-pressed={rutasVisibles}
              onClick={() => setRutasVisibles((v) => !v)}>🧭 Rutas</button>
          </div></details>
          <div className="dlv-control-grupo" aria-label="Encuadre del mapa"><div>
            <button type="button" className="dlv-map-tool-btn" onClick={verATodos} title="Encuadrar todos los conductores">🎯 Ver todos</button>
            {onToggleExpandir && <button type="button" className="dlv-map-tool-btn" onClick={onToggleExpandir}>{expandido ? '⤡ Reducir mapa' : '⤢ Ampliar mapa'}</button>}
          </div></div>
          <details className="dlv-control-opciones dlv-control-popover"><summary className="dlv-map-tool-btn">Más ▾</summary><div className="dlv-popover-contenido">
            <button type="button" className="dlv-map-tool-btn" onClick={() => mapa.current?.easeTo({ center: [PUERTO_ORDAZ[1], PUERTO_ORDAZ[0]], zoom: ZOOM_INICIAL })}>Centrar ciudad</button>
            {pedidoEnfocar?.proveedor_id && <Link to={`/app/proveedores?detalle=${encodeURIComponent(pedidoEnfocar.proveedor_id)}`} className="dlv-map-tool-btn" title={`Abrir la ficha de ${pedidoEnfocar.proveedor_nombre || 'este proveedor'} en Proveedores`}>↗ Ficha del proveedor</Link>}
            {puedeMarcar && (
              <button type="button" className={`dlv-map-tool-btn ${modoPinos ? 'activo' : ''}`} onClick={() => { setModoPinos((v) => !v); setModoAtencion(false); setPinosPendiente(null); }}>
                {modoPinos ? '✕ Cancelar ubicación' : losPinos ? '📍 Reubicar almacén Los Pinos' : '📍 Ubicar almacén Los Pinos'}
              </button>
            )}
          </div></details>
        </div>
      </div>

      {modoAtencion && <div className="aviso info dlv-atencion-rapida">
        <strong>Toca para avisar · {pedidoEnfocar ? ocDe(pedidoEnfocar) : 'selecciona un pedido tomado'}</strong>
        <input aria-label="Descripción opcional de Atención" className="input" maxLength={300} value={notaAtencion} onChange={(e) => setNotaAtencion(e.target.value)} placeholder="Descripción opcional" />
        <select aria-label="Duración de Atención" className="select" value={vigenciaAtencion} onChange={(e) => setVigenciaAtencion(Number(e.target.value))}>
          {DURACIONES_ATENCION.map((d) => <option key={d.segundos} value={d.segundos}>{d.texto}</option>)}
        </select>
        <small role="status">{enviandoAtenciones ? `Enviando ${enviandoAtenciones}…` : 'Cada toque crea un aviso. Puedes seguir marcando.'}</small>
      </div>}
      {sinUbicacion > 0 && <small className="dlv-proveedores-sin-gps">{sinUbicacion} proveedor(es) sin ubicación GPS.</small>}
      {avisos.error && <div className="aviso warning" role="alert">{avisos.error}<button className="btn btn-ghost btn-sm" onClick={() => void avisos.recargar()}>Reintentar</button></div>}
      <AtencionesDelivery atenciones={avisos.atenciones.filter((a) => a.ordenId === pedidoEnfocar?.orden_id)} analista={puedeMarcar}
        onCambio={() => void avisos.recargar()} onEnfocar={(a) => mapa.current?.easeTo({ center: [a.punto.lng, a.punto.lat], zoom: 17 })} />
      {error && <div className="aviso warning" style={{ marginBottom: '.45rem' }}><span className="aviso-icono">⚠</span><div>{error}</div></div>}
      {modoPinos && (
        <div className="aviso info sm" style={{ marginBottom: '.45rem' }}>
          <span className="aviso-icono">📍</span><div>Haz clic en el mapa donde queda el {ALMACEN_RETIRO} (usa «Satelital» en Capas si prefieres).</div>
        </div>
      )}

      {pedidosRecorrido.length > 0 && <details className="dlv-ruta-plegable"><summary>
        <strong>{alcanceRuta === 'pedido' ? etiquetaPedidoRecorrido(pedidosRecorrido[0]) : `${pedidosRecorrido[0].repartidor_nombre || 'Conductor'} · ${pedidosRecorrido.length} pedidos`}</strong>
        <span>{rutaPedido ? (rutaPedido.fuente === 'osrm'
          ? `Recorrido sugerido · ${distanciaTxt(rutaPedido.metros)} · ${duracionTxt(rutaPedido.segundos)}`
          : 'Servicio vial no disponible · línea aproximada, no navegable')
          : paradasPedido.length >= 2 ? 'Calculando ruta…' : 'Ruta incompleta · faltan coordenadas'}</span>
        <span className="dlv-ruta-ver">Detalle ▾</span></summary><div className="dlv-ruta-resumen">
        {rutaPedido?.resumenVia && <span>Vía {rutaPedido.resumenVia}</span>}
        {armarRecorrido(pedidosRecorrido, null, provs, lugares).sinUbicacion.length > 0 && <small>Recorrido incompleto: faltan coordenadas en {armarRecorrido(pedidosRecorrido, null, provs, lugares).sinUbicacion.map(etiquetaPedidoRecorrido).join(', ')}.</small>}
        <details className="dlv-recorrido-paradas"><summary>Ver paradas y pedidos</summary><ol>{paradasPedido.filter((p) => p.tipo !== 'yo').map((p, i) => <li key={`${p.tipo}-${i}`}><strong>{i === 0 ? 'Próxima: ' : ''}{p.tipo === 'recogida' ? 'Recoger' : 'Entregar'} · {p.nombre}</strong><small>{p.pedidos.map(etiquetaPedidoRecorrido).join(', ')}</small></li>)}</ol></details>
        {pedidoEnfocar && <LiberarPedidoAdmin pedido={pedidoEnfocar} onHecho={() => void cargar()} />}
        <small>{paradasPedido.map((p) => p.tipo === 'yo' ? 'Conductor' : p.nombre).join(' → ')}</small><details><summary><IconoAyuda /> Tiempo estimado</summary><small>*Con tráfico: escenario orientativo de 50 % más de tiempo, no congestión medida. No es el tiempo transcurrido del pedido.</small></details>
        {paradasPedido.length >= 2 && <a className="dlv-map-tool-btn"
          href={urlGoogleMapsRuta(paradasPedido.map((p) => p.punto), true) ?? undefined}
          target="_blank" rel="noopener noreferrer">🧭 Abrir navegación</a>}
      </div></details>}

      {/* Escenario del Mapa con HUD Flotante del Controlador (estructura conservada) */}
      <div className={`dlv-mapa-wrap ${expandido ? 'expandido' : ''}`} style={{ position: 'relative', borderRadius: 10, overflow: 'hidden', isolation: 'isolate' }}>
        <div ref={contenedor} style={{ height: expandido ? 'min(76vh, 680px)' : 'min(64vh, 520px)', minHeight: 380, width: '100%', background: '#151920' }} />

        {seleccionado && repSel && difSel && (
          <div className="dlv-hud-controlador">
            <div className="cab">
              <span className="dlv-badge-id" style={{ background: difSel.color }}>
                {difSel.codigo} {difSel.icono}
              </span>
              <strong style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {difSel.nombreVisible}
              </strong>
              <button
                type="button"
                className="btn-cerrar"
                onClick={() => setSeleccionado(null)}
                title="Cerrar seguimiento y ver a todos"
              >
                ✕
              </button>
            </div>
            <div style={{ fontSize: '.76rem', color: '#94a3b8' }}>
              📡 Señal: {fechaHoraVE(repSel.actualizado_en)}
              {repSel.velocidad != null && repSel.velocidad > 0 && ` · ${Math.round(repSel.velocidad * 3.6)} km/h`}
            </div>

            {pedidoSel ? (
              <div style={{ marginTop: 6, paddingTop: 6, borderTop: '1px solid rgba(255,255,255,0.14)' }}>
                <div style={{ fontWeight: 800 }}>
                  {esRetiroAlmacen(pedidoSel) ? pedidoSel.codigo : ocDe(pedidoSel)}
                  {esRetornoPendiente(pedidoSel) && <span style={{ color: '#38bdf8', fontSize: '.72rem', marginLeft: 6 }}>📸 En retorno</span>}
                </div>
                <div style={{ fontSize: '.76rem', color: '#cbd5e1' }}>
                  {esRetiroAlmacen(pedidoSel) ? `Retiro en ${ALMACEN_RETIRO}` : (pedidoSel.proveedor_nombre ?? 'Proveedor')}
                  {pedidoSel.almacen_destino && ` → ${pedidoSel.almacen_destino}`}
                </div>
              </div>
            ) : (
              <div style={{ marginTop: 4, color: '#10b981', fontSize: '.78rem', fontWeight: 600 }}>
                ✅ Sin pedido en curso (Libre)
              </div>
            )}

            {prevSel && (
              <div className="dlv-hud-telemetria">
                <span>🧭 <strong>{distanciaTxt(prevSel.ruta.metros)}</strong></span>
                <span>⏱ <strong>{duracionTxt(prevSel.ruta.segundos) || 'Sin ruta vial'}</strong></span>
                {urlGmaps && (
                  <a
                    href={urlGmaps}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-ghost btn-sm"
                    style={{ marginLeft: 'auto', padding: '2px 8px', fontSize: '.72rem', background: '#2563eb', color: '#fff', textDecoration: 'none' }}
                  >
                    🗺 Google Maps
                  </a>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Lista de Unidades y Estado de Conducción en la Torre de Despacho */}
      {ubicaciones.some((u) => !ubicacionVieja(u.actualizado_en, ahora)) && (
        <div className="table-wrap" style={{ marginTop: '.75rem' }}>
          <table className="table" style={{ fontSize: '.85rem' }}>
            <thead>
              <tr>
                <th>Unidad / Delivery</th>
                <th>Pedido en curso</th>
                <th>Ruta óptima vial</th>
                <th>Última señal</th>
                <th style={{ textAlign: 'right' }}>Acción</th>
              </tr>
            </thead>
            <tbody>
              {ubicaciones.filter((u) => !ubicacionVieja(u.actualizado_en, ahora)).map((u) => {
                const dif = diferenciadores.get(u.repartidor_id) ?? obtenerDiferenciador(u.repartidor_id, u.repartidor_nombre, canal);
                const p = u.pedido_id ? pedidoPorId.get(u.pedido_id) : undefined;
                const pr = previstas.get(u.repartidor_id);
                const retiro = p ? esRetiroAlmacen(p) : false;
                const esSel = seleccionado === u.repartidor_id;

                return (
                  <tr key={u.repartidor_id} style={esSel ? { background: 'rgba(56, 189, 248, 0.08)' } : undefined}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span className="dlv-badge-id" style={{ background: dif.color }}>
                          {dif.codigo}
                        </span>
                        <strong>{dif.nombreVisible}</strong>
                        {dif.alias && <span className="muted" style={{ fontSize: '.72rem' }}>({u.repartidor_nombre})</span>}
                      </div>
                    </td>
                    <td>
                      {p && enCurso(p) ? (
                        <>
                          <strong>{retiro ? p.codigo : ocDe(p)}</strong> · {retiro ? `Retiro en ${ALMACEN_RETIRO}` : (p.proveedor_nombre ?? '—')}
                          {esRetornoPendiente(p) && <span style={{ color: '#38bdf8', fontSize: '.72rem', display: 'block' }}>📸 Foto tomada · Posible retorno</span>}
                        </>
                      ) : (
                        <span className="muted">Libre</span>
                      )}
                    </td>
                    <td>
                      {pr ? (
                        <>
                          <span style={{ color: '#0284c7', fontWeight: 700 }}>🧭 {distanciaTxt(pr.ruta.metros)}</span>
                          {pr.ruta.segundos != null ? ` · ${duracionTxt(pr.ruta.segundos)}` : <span className="muted"> (vial)</span>}
                        </>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {fechaHoraVE(u.actualizado_en)}
                      {u.velocidad != null && u.velocidad > 0 && <span style={{ color: '#059669', marginLeft: 4 }}>({Math.round(u.velocidad * 3.6)} km/h)</span>}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className={`btn btn-sm ${esSel ? 'btn-primary' : 'btn-ghost'}`}
                        onClick={() => enfocarUnidad(u.repartidor_id)}
                      >
                        {esSel ? '🎯 Siguiendo' : '🎯 Seguir'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="dlv-mapa-leyenda" aria-label="Leyenda">
        <span><i style={{ background: 'var(--success)' }} /> En línea</span>
        <span><i style={{ background: '#64748b' }} /> Sin señal</span>
        <span><i style={{ background: 'var(--warning)' }} /> Proveedor</span>
        <span><i style={{ background: 'var(--danger)' }} /> Urgente</span>
        <span>🏬 Los Pinos</span>
        <span>┄ Ruta óptima</span>
      </div>

      {pinosPendiente && (
        <ConfirmDialog
          title={losPinos ? `Mover ${ALMACEN_RETIRO}` : `Marcar ${ALMACEN_RETIRO}`}
          message={`¿Guardar este punto (${pinosPendiente.lat.toFixed(5)}, ${pinosPendiente.lng.toFixed(5)}) como el ${ALMACEN_RETIRO}? Las rutas de Delivery terminan ahí.`}
          confirmText="Guardar"
          onConfirm={() => void guardarPinos()}
          onCancel={() => setPinosPendiente(null)}
        />
      )}
    </div>
  );
}
