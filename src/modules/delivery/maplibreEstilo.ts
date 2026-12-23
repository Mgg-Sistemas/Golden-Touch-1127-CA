/* ============================================================
   Golden Touch · Delivery · Estilos MapLibre GL JS + OpenFreeMap

   · Motor vectorial gratuito sin clave de API (OpenFreeMap).
   · Tema de marca Golden Touch (oscuro por defecto, claro Liberty y Esri Satelital).
   · Marcadores circulares propios con foto del local (o ícono/monograma de respaldo),
     animación de caída con rebote y tarjeta emergente con dirección y horario.
   · Atribución de OpenStreetMap siempre visible.
   ============================================================ */
import { setWorkerUrl, type Map as MapLibreMap, type StyleSpecification } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker-dev.mjs?worker&url';
import { escaparHtml } from './deliveryPanel';
import type { PuntoMapa } from './deliveryRutas';

let workerConfigurado = false;
/**
 * En MapLibre GL JS v6 + Vite, el worker (`maplibre-gl-worker.mjs`) debe
 * declararse explícitamente con `setWorkerUrl()` antes de crear cualquier mapa;
 * de lo contrario el lienzo queda en blanco mientras los marcadores DOM sí cargan.
 */
export function asegurarWorkerMapLibre(): void {
  if (workerConfigurado || typeof window === 'undefined') return;
  try {
    setWorkerUrl(maplibreWorkerUrl);
    workerConfigurado = true;
  } catch {
    /* Entornos sin worker (p. ej. pruebas unitarias) */
  }
}

asegurarWorkerMapLibre();

export type TemaMapaDelivery = 'oscuro' | 'claro' | 'satelital';

export const ESTILO_OPENFREEMAP_DARK = 'https://tiles.openfreemap.org/styles/dark';
export const ESTILO_OPENFREEMAP_LIBERTY = 'https://tiles.openfreemap.org/styles/liberty';

export const ESTILO_ESRI_SATELITAL: StyleSpecification = {
  version: 8,
  sources: {
    'esri-sat': {
      type: 'raster',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      maxzoom: 19,
      attribution: 'Imágenes © Esri · © OpenStreetMap',
    },
  },
  layers: [
    {
      id: 'esri-sat-layer',
      type: 'raster',
      source: 'esri-sat',
      minzoom: 0,
      maxzoom: 22,
    },
  ],
};

export function obtenerEstiloBase(tema: TemaMapaDelivery): string | StyleSpecification {
  asegurarWorkerMapLibre();
  if (tema === 'satelital') return ESTILO_ESRI_SATELITAL;
  if (tema === 'claro') return ESTILO_OPENFREEMAP_LIBERTY;
  return ESTILO_OPENFREEMAP_DARK;
}

/** Aplica colores y tipografía de marca Golden Touch sobre el estilo vectorial de OpenFreeMap. */
export function aplicarColoresMarcaGT(map: MapLibreMap, tema: TemaMapaDelivery): void {
  if (tema === 'satelital') return;
  const style = map.getStyle();
  if (!style?.layers) return;
  const oscuro = tema === 'oscuro';

  const paleta = oscuro
    ? {
        fondo: '#151920',
        agua: '#132a42',
        parque: '#183329',
        edificio: '#202631',
        calleSec: '#2c3442',
        callePri: '#8f5b16',
        autopista: '#ff8a00',
        texto: '#e5e7eb',
        halo: '#11151b',
      }
    : {
        fondo: '#f5efe6',
        agua: '#9bc4e8',
        parque: '#b9ddc4',
        edificio: '#e7ddd0',
        calleSec: '#ffffff',
        callePri: '#f59e0b',
        autopista: '#ea580c',
        texto: '#1f2937',
        halo: '#fffaf2',
      };

  const set = (id: string, prop: string, val: unknown) => {
    try {
      (map.setPaintProperty as (l: string, p: string, v: unknown) => void)(id, prop, val);
    } catch {
      /* Algunas capas/versiones de OpenFreeMap no exponen la propiedad */
    }
  };
  const setLayout = (id: string, prop: string, val: unknown) => {
    try {
      (map.setLayoutProperty as (l: string, p: string, v: unknown) => void)(id, prop, val);
    } catch {
      /* Opcional */
    }
  };

  for (const layer of style.layers) {
    const id = layer.id.toLowerCase();
    if (layer.type === 'background') {
      set(layer.id, 'background-color', paleta.fondo);
      continue;
    }
    if (layer.type === 'fill') {
      if (id.includes('water')) set(layer.id, 'fill-color', paleta.agua);
      else if (id.includes('park') || id.includes('grass') || id.includes('wood') || id.includes('forest') || id.includes('green')) {
        set(layer.id, 'fill-color', paleta.parque);
      } else if (id.includes('building')) {
        set(layer.id, 'fill-color', paleta.edificio);
      }
      continue;
    }
    if (layer.type === 'line') {
      if (id.includes('water')) set(layer.id, 'line-color', paleta.agua);
      else if (id.includes('motorway') || id.includes('trunk')) {
        if (!id.includes('casing')) set(layer.id, 'line-color', paleta.autopista);
      } else if (id.includes('primary')) {
        if (!id.includes('casing')) set(layer.id, 'line-color', paleta.callePri);
      } else if (id.includes('road') || id.includes('street') || id.includes('secondary') || id.includes('tertiary') || id.includes('minor')) {
        if (!id.includes('casing')) set(layer.id, 'line-color', paleta.calleSec);
      }
      continue;
    }
    if (layer.type === 'symbol') {
      if (id.includes('label') || id.includes('place') || id.includes('road')) {
        set(layer.id, 'text-color', paleta.texto);
        set(layer.id, 'text-halo-color', paleta.halo);
        setLayout(layer.id, 'text-font', ['Noto Sans Bold']);
      }
    }
  }
}

/** Convierte una ruta [lat, lng][] (formato interno / OSRM) a [lng, lat][] de MapLibre. */
export function lineaALngLat(linea: Array<[number, number]>): Array<[number, number]> {
  return linea.map(([lat, lng]) => [lng, lat]);
}

/** Construye un polígono circular aproximado (GeoJSON) para el radio de precisión GPS. */
export function crearCirculoGeoJson(centro: PuntoMapa, radioMetros: number, pasos = 48): GeoJSON.Feature<GeoJSON.Polygon> {
  const coords: Array<[number, number]> = [];
  const latRad = (centro.lat * Math.PI) / 180;
  const dLat = radioMetros / 111320;
  const dLng = radioMetros / (111320 * Math.max(Math.cos(latRad), 0.1));
  for (let i = 0; i <= pasos; i++) {
    const ang = (i / pasos) * Math.PI * 2;
    coords.push([centro.lng + Math.cos(ang) * dLng, centro.lat + Math.sin(ang) * dLat]);
  }
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [coords] },
  };
}

/** Sanitiza URL de foto de local antes de inyectarla en DOM del marcador/popup. */
export function urlFotoSegura(url?: string | null): string | null {
  const u = (url ?? '').trim();
  if (!u) return null;
  if (/^https?:\/\//i.test(u) || u.startsWith('data:image/')) return u;
  return null;
}

/** Crea el elemento DOM de un marcador circular propio con foto del local (o ícono/monograma) y caída con rebote. */
export function crearElementoPinLocal(opts: {
  nombre: string;
  icono: string;
  fotoUrl?: string | null;
  colorBorde: string;
  badge?: string | number | null;
  etiqueta?: string | null;
  rebote?: boolean;
}): HTMLButtonElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `dlv-local-pin${opts.rebote ? ' is-bounce' : ''}`;
  el.style.setProperty('--pin-borde', opts.colorBorde);
  el.title = opts.nombre;
  el.setAttribute('aria-label', opts.nombre);

  const foto = urlFotoSegura(opts.fotoUrl);
  const avatar = foto
    ? `<img src="${escaparHtml(foto)}" alt="${escaparHtml(opts.nombre)}" class="dlv-local-pin-img" />`
    : `<span class="dlv-local-pin-ic" aria-hidden="true">${escaparHtml(opts.icono)}</span>`;

  const badgeHtml = opts.badge != null && String(opts.badge).trim() !== ''
    ? `<span class="dlv-local-pin-badge">${escaparHtml(String(opts.badge))}</span>`
    : '';

  const labelHtml = opts.etiqueta
    ? `<span class="dlv-local-pin-label">${escaparHtml(opts.etiqueta)}</span>`
    : '';

  el.innerHTML = `<span class="dlv-local-pin-circle">${avatar}${badgeHtml}</span>${labelHtml}`;
  return el;
}

/** Tarjeta emergente (popup) del local con foto opcional, dirección, horario, teléfono y detalle extra. */
export function htmlPopupLocal(opts: {
  nombre: string;
  icono: string;
  fotoUrl?: string | null;
  direccion?: string | null;
  horario?: string | null;
  telefono?: string | null;
  extraHtml?: string;
}): string {
  const foto = urlFotoSegura(opts.fotoUrl);
  return [
    '<div class="dlv-local-popup">',
    foto ? `<div class="dlv-local-popup-img-wrap"><img src="${escaparHtml(foto)}" alt="${escaparHtml(opts.nombre)}" class="dlv-local-popup-img" /></div>` : '',
    '<div class="dlv-local-popup-body">',
    `<div class="dlv-local-popup-title">${escaparHtml(opts.icono)} ${escaparHtml(opts.nombre)}</div>`,
    opts.direccion ? `<div class="dlv-local-popup-row">📍 ${escaparHtml(opts.direccion)}</div>` : '',
    opts.horario ? `<div class="dlv-local-popup-row">🕒 ${escaparHtml(opts.horario)}</div>` : '',
    opts.telefono ? `<div class="dlv-local-popup-row">📞 ${escaparHtml(opts.telefono)}</div>` : '',
    opts.extraHtml ?? '',
    '</div></div>',
  ].join('');
}

/** Calcula los límites `[minLng, minLat, maxLng, maxLat]` para `map.fitBounds`. */
export function calcularBounds(puntos: Array<[number, number]>): [[number, number], [number, number]] | null {
  if (!puntos.length) return null;
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const [lng, lat] of puntos) {
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
    if (lng < minLng) minLng = lng;
    if (lat < minLat) minLat = lat;
    if (lng > maxLng) maxLng = lng;
    if (lat > maxLat) maxLat = lat;
  }
  if (!Number.isFinite(minLng)) return null;
  return [[minLng, minLat], [maxLng, maxLat]];
}
