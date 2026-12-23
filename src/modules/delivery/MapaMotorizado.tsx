/* ============================================================
   Golden Touch · Delivery · Mapa del Conductor / Repartidor (MapLibre GL JS)
   OpenFreeMap con estilo de marca Golden Touch + respaldo Esri Satelital.
   Marcadores circulares con foto del local (o ícono), rebote y tarjeta con
   dirección/horario, conservando intacta la estructura del módulo Delivery.
   ============================================================ */
import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { PUERTO_ORDAZ } from './delivery';
import { escaparHtml } from './deliveryPanel';
import { distanciaTxt, puntoLugar, LUGAR_LOS_PINOS, type LugarDelivery, type ParadaRuta, type PuntoMapa, type RutaCalculada } from './deliveryRutas';
import type { AtencionDelivery } from './atenciones';
import type { PosicionGps } from './usePosicionGps';
import {
  aplicarColoresMarcaGT,
  calcularBounds,
  crearCirculoGeoJson,
  crearElementoPinLocal,
  htmlPopupLocal,
  lineaALngLat,
  obtenerEstiloBase,
  type TemaMapaDelivery,
} from './maplibreEstilo';

export interface DestinoMapa {
  clave: string;
  nombre: string;
  punto: PuntoMapa;
  metros: number | null;
  cercano: boolean;
  fotoUrl?: string | null;
  direccion?: string | null;
  horario?: string | null;
}

const SRC_PREC = 'dlv-moto-prec-src';
const LAYER_PREC = 'dlv-moto-prec-layer';
const SRC_RUTA = 'dlv-moto-ruta-src';
const LAYER_RUTA_GLOW = 'dlv-moto-ruta-glow';
const LAYER_RUTA = 'dlv-moto-ruta-line';

function crearElementoConductor(icono = '🛵', rumbo?: number | null): HTMLDivElement {
  const tieneRumbo = rumbo != null && Number.isFinite(rumbo);
  const rotacion = tieneRumbo ? `transform: rotate(${Math.round(rumbo)}deg);` : '';
  const el = document.createElement('div');
  el.className = 'dlv-yo-divicon';
  el.innerHTML = `
    <div class="dlv-yo-wrap">
      <div class="dlv-yo-radar"></div>
      <div class="dlv-yo-pin" style="${rotacion}">
        ${tieneRumbo ? '<div class="dlv-yo-rumbo"></div>' : ''}
        ${escaparHtml(icono)}
      </div>
    </div>
  `;
  return el;
}

const corto = (s: string, n = 22) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function MapaMotorizado({
  yo,
  destinos,
  losPinos,
  lugares = [],
  ruta,
  iconoVehiculo = '🛵',
  atenciones = [],
  atencionEnfocar,
  ubicacionSolicitada,
  onElegir,
}: {
  yo: PosicionGps | null;
  destinos: DestinoMapa[];
  losPinos: PuntoMapa | null;
  lugares?: LugarDelivery[];
  ruta: { ruta: RutaCalculada | null; paradas: ParadaRuta[] } | null;
  iconoVehiculo?: string;
  atenciones?: AtencionDelivery[];
  atencionEnfocar?: AtencionDelivery | null;
  ubicacionSolicitada?: PosicionGps | null;
  onElegir?: (clave: string) => void;
}) {
  const contenedor = useRef<HTMLDivElement | null>(null);
  const mapa = useRef<maplibregl.Map | null>(null);
  const yoMarker = useRef<maplibregl.Marker | null>(null);
  const destMarkers = useRef<maplibregl.Marker[]>([]);
  const lugarMarkers = useRef<maplibregl.Marker[]>([]);
  const pasoMarkers = useRef<maplibregl.Marker[]>([]);
  const atencionMarkers = useRef<maplibregl.Marker[]>([]);
  const centrado = useRef(false);
  const [autoSeguir, setAutoSeguir] = useState(true);
  const [tema, setTema] = useState<TemaMapaDelivery>('oscuro');
  const [estiloListo, setEstiloListo] = useState(0);
  const elegir = useRef(onElegir);
  useEffect(() => { elegir.current = onElegir; }, [onElegir]);

  // Inicializar mapa MapLibre GL JS con OpenFreeMap y estilo Golden Touch
  useEffect(() => {
    if (!contenedor.current || mapa.current) return;
    const m = new maplibregl.Map({
      container: contenedor.current,
      style: obtenerEstiloBase('oscuro'),
      center: [PUERTO_ORDAZ[1], PUERTO_ORDAZ[0]],
      zoom: 13,
      attributionControl: { compact: true },
    });

    m.on('style.load', () => {
      aplicarColoresMarcaGT(m, tema);
      setEstiloListo((v) => v + 1);
    });
    m.on('dragstart', () => setAutoSeguir(false));

    const resize = new ResizeObserver(() => m.resize());
    resize.observe(contenedor.current);
    mapa.current = m;
    const t = setTimeout(() => m.resize(), 180);

    return () => {
      resize.disconnect();
      clearTimeout(t);
      yoMarker.current?.remove();
      yoMarker.current = null;
      destMarkers.current.forEach((mk) => mk.remove());
      lugarMarkers.current.forEach((mk) => mk.remove());
      pasoMarkers.current.forEach((mk) => mk.remove());
      atencionMarkers.current.forEach((mk) => mk.remove());
      m.remove();
      mapa.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cambio de estilo (Marca GT / Satelital)
  const temaInicialRef = useRef(true);
  useEffect(() => {
    if (temaInicialRef.current) { temaInicialRef.current = false; return; }
    const m = mapa.current;
    if (!m) return;
    m.once('style.load', () => {
      aplicarColoresMarcaGT(m, tema);
      setEstiloListo((v) => v + 1);
    });
    m.setStyle(obtenerEstiloBase(tema));
  }, [tema]);

  useEffect(() => {
    if (!ubicacionSolicitada || !mapa.current) return;
    setAutoSeguir(true);
    mapa.current.easeTo({
      center: [ubicacionSolicitada.lng, ubicacionSolicitada.lat],
      zoom: Math.max(16, mapa.current.getZoom()),
      duration: 500,
    });
  }, [ubicacionSolicitada]);

  // Posición del conductor en vivo + radio de precisión GPS
  useEffect(() => {
    const m = mapa.current;
    if (!m || !yo) return;
    const lngLat: [number, number] = [yo.lng, yo.lat];

    if (!yoMarker.current) {
      yoMarker.current = new maplibregl.Marker({
        element: crearElementoConductor(iconoVehiculo, yo.rumbo),
        anchor: 'center',
      }).setLngLat(lngLat).addTo(m);
    } else {
      yoMarker.current.setLngLat(lngLat);
      const el = yoMarker.current.getElement();
      el.innerHTML = crearElementoConductor(iconoVehiculo, yo.rumbo).innerHTML;
    }

    if (m.isStyleLoaded()) {
      const radio = Math.min(Math.max(yo.precision ?? 0, 8), 600);
      const data = crearCirculoGeoJson({ lat: yo.lat, lng: yo.lng }, radio);
      const src = m.getSource(SRC_PREC) as maplibregl.GeoJSONSource | undefined;
      if (src) src.setData(data);
      else {
        m.addSource(SRC_PREC, { type: 'geojson', data });
        m.addLayer({
          id: LAYER_PREC,
          type: 'fill',
          source: SRC_PREC,
          paint: { 'fill-color': '#38bdf8', 'fill-opacity': 0.14 },
        });
      }
    }

    if (autoSeguir) {
      const zoomObj = Math.max(m.getZoom(), 16);
      if (!centrado.current) {
        centrado.current = true;
        m.jumpTo({ center: lngLat, zoom: zoomObj });
      } else {
        m.easeTo({ center: lngLat, duration: 750 });
      }
    }
  }, [yo, autoSeguir, iconoVehiculo, estiloListo]);

  // Proveedores por tomar y Almacén Los Pinos (marcadores circulares con foto/ícono + rebote)
  const claveDestinos = destinos.map((d) => `${d.clave}:${d.punto.lat},${d.punto.lng}:${d.cercano ? 1 : 0}:${Math.round((d.metros ?? -1) / 50)}`).join('|')
    + `|pinos:${losPinos ? `${losPinos.lat},${losPinos.lng}` : '-'}`;
  const destinosRef = useRef(destinos);
  useEffect(() => { destinosRef.current = destinos; });

  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    destMarkers.current.forEach((mk) => mk.remove());
    destMarkers.current = [];
    lugarMarkers.current.forEach((mk) => mk.remove());
    lugarMarkers.current = [];

    for (const d of destinosRef.current) {
      const dist = d.metros != null ? ` · ${distanciaTxt(d.metros)}` : '';
      const el = crearElementoPinLocal({
        nombre: d.nombre,
        icono: '🏭',
        fotoUrl: d.fotoUrl,
        colorBorde: d.cercano ? '#10b981' : '#ff8a00',
        etiqueta: `${corto(d.nombre, 16)}${dist}`,
        rebote: true,
      });
      el.addEventListener('click', () => elegir.current?.(d.clave));
      const popup = new maplibregl.Popup({ offset: 22 }).setHTML(htmlPopupLocal({
        nombre: d.nombre,
        icono: '🏭',
        fotoUrl: d.fotoUrl,
        direccion: d.direccion,
        horario: d.horario,
        extraHtml: d.metros != null ? `<div class="dlv-local-popup-row">🧭 A ${escaparHtml(distanciaTxt(d.metros))}</div>` : '',
      }));
      const mk = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([d.punto.lng, d.punto.lat])
        .setPopup(popup)
        .addTo(m);
      destMarkers.current.push(mk);
    }

    if (losPinos) {
      const infoPinos = lugares.find((l) => l.clave === LUGAR_LOS_PINOS);
      const el = crearElementoPinLocal({
        nombre: infoPinos?.nombre || 'Almacén Los Pinos',
        icono: '🏬',
        fotoUrl: infoPinos?.foto_local_url,
        colorBorde: '#8b5cf6',
        etiqueta: 'Los Pinos',
        rebote: true,
      });
      const popup = new maplibregl.Popup({ offset: 22 }).setHTML(htmlPopupLocal({
        nombre: infoPinos?.nombre || 'Almacén Los Pinos',
        icono: '🏬',
        fotoUrl: infoPinos?.foto_local_url,
        direccion: infoPinos?.direccion,
        horario: infoPinos?.horario,
      }));
      lugarMarkers.current.push(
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
        etiqueta: corto(lugar.nombre, 16),
      });
      const popup = new maplibregl.Popup({ offset: 22 }).setHTML(htmlPopupLocal({
        nombre: lugar.nombre,
        icono: '📍',
        fotoUrl: lugar.foto_local_url,
        direccion: lugar.direccion,
        horario: lugar.horario,
      }));
      lugarMarkers.current.push(
        new maplibregl.Marker({ element: el, anchor: 'bottom' })
          .setLngLat([punto.lng, punto.lat])
          .setPopup(popup)
          .addTo(m),
      );
    }
  }, [claveDestinos, losPinos, lugares]);

  // Trazado de ruta óptima (GeoJSON vectorial)
  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    pasoMarkers.current.forEach((mk) => mk.remove());
    pasoMarkers.current = [];

    const coords = ruta?.ruta && ruta.ruta.linea.length >= 2 ? lineaALngLat(ruta.ruta.linea) : [];
    const recta = ruta?.ruta?.fuente === 'recta';

    if (m.isStyleLoaded()) {
      const data: GeoJSON.Feature<GeoJSON.LineString> = {
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: coords },
      };
      const existing = m.getSource(SRC_RUTA) as maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(data);
        if (m.getLayer(LAYER_RUTA)) m.setPaintProperty(LAYER_RUTA, 'line-color', recta ? '#94a3b8' : '#ff8a00');
        if (m.getLayer(LAYER_RUTA_GLOW)) m.setPaintProperty(LAYER_RUTA_GLOW, 'line-color', recta ? '#64748b' : '#c26a00');
      } else if (coords.length >= 2) {
        m.addSource(SRC_RUTA, { type: 'geojson', data });
        m.addLayer({
          id: LAYER_RUTA_GLOW,
          type: 'line',
          source: SRC_RUTA,
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': recta ? '#64748b' : '#c26a00', 'line-width': 9, 'line-opacity': 0.35 },
        });
        m.addLayer({
          id: LAYER_RUTA,
          type: 'line',
          source: SRC_RUTA,
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': recta ? '#94a3b8' : '#ff8a00',
            'line-width': 5,
            'line-opacity': 0.96,
            ...(recta ? { 'line-dasharray': [2, 2] } : {}),
          },
        });
      }
    }

    if (ruta) {
      ruta.paradas.forEach((p, i) => {
        if (p.tipo === 'yo') return;
        const esEntrega = p.tipo === 'entrega';
        const el = document.createElement('div');
        el.className = 'dlv-map-chip';
        el.style.background = esEntrega ? 'rgba(6, 78, 59, 0.95)' : 'rgba(15, 23, 42, 0.95)';
        el.style.borderColor = esEntrega ? '#10b981' : '#ff8a00';
        el.innerHTML = `<span class="dlv-chip-step">${i}</span><span>${esEntrega ? '🏬' : '📦'} ${escaparHtml(corto(p.nombre))}</span>`;
        pasoMarkers.current.push(
          new maplibregl.Marker({ element: el, anchor: 'center' })
            .setLngLat([p.punto.lng, p.punto.lat])
            .addTo(m),
        );
      });
    }

    if (!autoSeguir && coords.length >= 2) {
      const bounds = calcularBounds(coords);
      if (bounds) m.fitBounds(bounds, { padding: 60, maxZoom: 16 });
    }
  }, [ruta, autoSeguir, estiloListo]);

  // Avisos de Atención en el mapa
  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    atencionMarkers.current.forEach((mk) => mk.remove());
    atencionMarkers.current = [];
    for (const a of atenciones) {
      const el = document.createElement('div');
      el.className = 'dlv-map-chip';
      el.style.background = '#92400e';
      el.style.borderColor = '#fbbf24';
      el.innerHTML = '<span class="dlv-atencion-pulso">⚠ ATENCIÓN</span>';
      const popup = new maplibregl.Popup({ offset: 18 }).setHTML(
        `<div style="color:#1f2937"><b>⚠ ${escaparHtml(a.autor)}</b><p>${escaparHtml(a.nota)}</p></div>`,
      );
      atencionMarkers.current.push(
        new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat([a.punto.lng, a.punto.lat])
          .setPopup(popup)
          .addTo(m),
      );
    }
  }, [atenciones]);

  useEffect(() => {
    if (!atencionEnfocar || !mapa.current) return;
    setAutoSeguir(false);
    mapa.current.easeTo({ center: [atencionEnfocar.punto.lng, atencionEnfocar.punto.lat], zoom: 17 });
  }, [atencionEnfocar]);

  const centrarEnMi = () => {
    setAutoSeguir(true);
    if (mapa.current && yo) {
      mapa.current.easeTo({ center: [yo.lng, yo.lat], zoom: Math.max(mapa.current.getZoom(), 16) });
    }
  };

  const verTodo = () => {
    setAutoSeguir(false);
    const m = mapa.current;
    if (!m) return;
    const pts: Array<[number, number]> = destinos.map((d) => [d.punto.lng, d.punto.lat]);
    if (yo) pts.push([yo.lng, yo.lat]);
    if (losPinos) pts.push([losPinos.lng, losPinos.lat]);
    if (ruta?.ruta) pts.push(...lineaALngLat(ruta.ruta.linea));
    const bounds = calcularBounds(pts);
    if (bounds) m.fitBounds(bounds, { padding: 50, maxZoom: 16 });
  };

  return (
    <div className="dlv-mapa-canvas-root">
      <div ref={contenedor} className="dlv-mapa-lienzo-full" />
      <div className="dlv-mapa-flotantes">
        <button
          type="button"
          className={`dlv-btn-mapa-flotante ${autoSeguir ? 'activo' : ''}`}
          onClick={centrarEnMi}
          title={autoSeguir ? 'Modo Navegación activo (centrado en vehículo)' : 'Reanudar seguimiento en vivo'}
          disabled={!yo}
          style={autoSeguir ? { borderColor: '#38bdf8', color: '#38bdf8' } : undefined}
        >
          🧭
        </button>
        <button
          type="button"
          className="dlv-btn-mapa-flotante"
          onClick={() => setTema((t) => (t === 'satelital' ? 'oscuro' : 'satelital'))}
          title={tema === 'satelital' ? 'Volver a mapa vectorial GT' : 'Ver vista satelital'}
        >
          {tema === 'satelital' ? '🗺' : '🛰'}
        </button>
        <button
          type="button"
          className="dlv-btn-mapa-flotante"
          onClick={verTodo}
          title="Ver ruta completa"
        >
          🎯
        </button>
      </div>
    </div>
  );
}
