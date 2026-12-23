/* ============================================================
   Golden Touch · Delivery · Vista previa de recorrido (MapLibre GL JS)
   Solo dibuja la selección: no toma pedidos, no inicia navegación ni escribe en la base.
   ============================================================ */
import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { PUERTO_ORDAZ } from './delivery';
import { escaparHtml } from './deliveryPanel';
import { etiquetaPedidoRecorrido, type ParadaRecorrido } from './recorridoDelivery';
import type { RutaCalculada } from './deliveryRutas';
import {
  aplicarColoresMarcaGT,
  calcularBounds,
  lineaALngLat,
  obtenerEstiloBase,
} from './maplibreEstilo';

const SRC_RUTA = 'dlv-preview-ruta-src';
const LAYER_RUTA = 'dlv-preview-ruta-layer';

export function MapaVistaPreviaRecorrido({ paradas, ruta }: { paradas: ParadaRecorrido[]; ruta: RutaCalculada | null }) {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<maplibregl.Map | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const [estiloListo, setEstiloListo] = useState(0);

  useEffect(() => {
    if (!contenedor.current) return;
    const m = new maplibregl.Map({
      container: contenedor.current,
      style: obtenerEstiloBase('oscuro'),
      center: [PUERTO_ORDAZ[1], PUERTO_ORDAZ[0]],
      zoom: 12,
      attributionControl: { compact: true },
    });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    m.on('style.load', () => {
      aplicarColoresMarcaGT(m, 'oscuro');
      setEstiloListo((v) => v + 1);
    });
    mapa.current = m;
    const resize = new ResizeObserver(() => m.resize());
    resize.observe(contenedor.current);
    return () => {
      resize.disconnect();
      markers.current.forEach((mk) => mk.remove());
      markers.current = [];
      m.remove();
      mapa.current = null;
    };
  }, []);

  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    markers.current.forEach((mk) => mk.remove());
    markers.current = [];

    let numero = 0;
    const puntos: Array<[number, number]> = [];
    for (const p of paradas) {
      const esYo = p.tipo === 'yo';
      const esEntrega = p.tipo === 'entrega';
      const texto = esYo ? 'Tú' : String(++numero);
      const color = esYo ? '#0284c7' : esEntrega ? '#059669' : '#d97706';
      const el = document.createElement('div');
      el.className = 'dlv-preview-pin';
      el.innerHTML = `<span style="background:${color}">${escaparHtml(texto)}</span>`;
      const popup = new maplibregl.Popup({ offset: 18 }).setHTML(
        `<strong>${esYo ? 'Ubicación actual' : esEntrega ? 'Entregar' : 'Recoger'} · ${escaparHtml(p.nombre)}</strong><br>`
        + p.pedidos.map(etiquetaPedidoRecorrido).map(escaparHtml).join(', '),
      );
      const mk = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([p.punto.lng, p.punto.lat])
        .setPopup(popup)
        .addTo(m);
      markers.current.push(mk);
      puntos.push([p.punto.lng, p.punto.lat]);
    }

    if (m.isStyleLoaded()) {
      const coords = ruta?.linea.length ? lineaALngLat(ruta.linea) : [];
      const data: GeoJSON.Feature<GeoJSON.LineString> = {
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: coords },
      };
      const existing = m.getSource(SRC_RUTA) as maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(data);
        if (m.getLayer(LAYER_RUTA)) {
          m.setPaintProperty(LAYER_RUTA, 'line-color', ruta?.fuente === 'osrm' ? '#ff8a00' : '#64748b');
        }
      } else if (coords.length >= 2) {
        m.addSource(SRC_RUTA, { type: 'geojson', data });
        m.addLayer({
          id: LAYER_RUTA,
          type: 'line',
          source: SRC_RUTA,
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': ruta?.fuente === 'osrm' ? '#ff8a00' : '#64748b',
            'line-width': 5,
            ...(ruta?.fuente === 'osrm' ? {} : { 'line-dasharray': [2, 2] }),
          },
        });
      }
      if (coords.length) puntos.push(...coords);
    }

    const bounds = calcularBounds(puntos);
    if (bounds) m.fitBounds(bounds, { padding: 38, maxZoom: 16, duration: 350 });
  }, [paradas, ruta, estiloListo]);

  return <div ref={contenedor} className="dlv-preview-mapa" role="region" aria-label="Vista previa del recorrido seleccionado" />;
}
