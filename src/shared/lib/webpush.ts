import { rolPermitePush, type ConfigPushRol } from './pushRol';
import type { ModuleKey } from '@/modules/usuarios/permisos.repository';
import { modulosDeNotificacion } from '@/modules/notificaciones/notifPermisos';
/* ============================================================
   Golden Touch · Web Push (cliente) — BORRADOR
   El lado CLIENTE para que la PWA instalada reciba notificaciones aunque esté
   cerrada: registra el service worker (public/sw.js), pide permiso, suscribe al
   push con la llave pública VAPID y guarda la suscripción en `push_subscriptions`.

   Falta el lado SERVIDOR (D27): un Edge Function que, al crearse una notificación,
   mande el Web Push a las suscripciones con la llave PRIVADA VAPID. Sin él, esto
   deja la app lista pero no llega ningún push todavía. La tabla `push_subscriptions`
   y la llave VAPID (VITE_VAPID_PUBLIC_KEY) las configura BD/infra.
   ============================================================ */
import { supabase } from '@/shared/lib/supabase';

const VAPID_PUBLIC = (import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '').trim();
const SW_URL = '/sw.js';

/** ¿El navegador soporta service worker + push + notificaciones? */
export function soportaPush(): boolean {
  return typeof navigator !== 'undefined'
    && 'serviceWorker' in navigator
    && typeof window !== 'undefined'
    && 'PushManager' in window
    && 'Notification' in window;
}

export function estadoPermisoNotif(): NotificationPermission | 'no-soportado' {
  if (!soportaPush()) return 'no-soportado';
  return Notification.permission;
}

let registro: Promise<ServiceWorkerRegistration | null> | null = null;

/** Registra el service worker de push (idempotente, best-effort). Solo registra;
 *  NO pide permiso ni suscribe (eso va tras una acción del usuario). */
export function registrarServiceWorkerPush(): Promise<ServiceWorkerRegistration | null> {
  if (!soportaPush()) return Promise.resolve(null);
  if (!registro) {
    registro = navigator.serviceWorker.register(SW_URL).catch((e) => {
      console.warn('No se pudo registrar el service worker de push:', e);
      return null;
    });
  }
  return registro;
}

function urlB64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  // Sobre un ArrayBuffer explícito: así el tipo es Uint8Array<ArrayBuffer> y sirve como
  // applicationServerKey (BufferSource), sin el choque con ArrayBufferLike de TS 5.7.
  const arr = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) arr[i] = raw.charCodeAt(i);
  return arr;
}

export interface ResultadoActivar { ok: boolean; motivo?: string; }

export type ModuloNotifKey =
  | 'administracion'
  | 'contabilidad'
  | 'delivery'
  | 'inventario'
  | 'maquinaria'
  | 'combustible'
  | 'tesoreria'
  | 'cocina'
  | 'compras'
  | 'retenciones'
  | 'acopio';

export interface ModuloNotifConfig {
  key: ModuloNotifKey;
  label: string;
  icono: string;
  hint: string;
}

export const MODULOS_NOTIFICACION: readonly ModuloNotifConfig[] = [
  { key: 'administracion', label: 'Administración', icono: '💼', hint: 'Vencimientos de documentos, licencias, permisos y reporte diario' },
  { key: 'contabilidad', label: 'Contabilidad', icono: '📒', hint: 'Comprobantes, cierres de mes y estados financieros' },
  { key: 'delivery', label: 'Delivery / Carga', icono: '🛵', hint: 'Nuevos pedidos por tomar, asignaciones y traslados' },
  { key: 'inventario', label: 'Almacén / Solicitudes', icono: '📦', hint: 'Solicitudes de pedido por revisar y stock mínimo' },
  { key: 'maquinaria', label: 'Maquinaria y Flota', icono: '🚜', hint: 'Mantenimientos por horas, servicios y averías' },
  { key: 'combustible', label: 'Combustible', icono: '⛽', hint: 'Surtidor de combustible y niveles bajos de tanques' },
  { key: 'tesoreria', label: 'Tesorería', icono: '🏦', hint: 'Cuentas por pagar, aprobaciones y movimientos' },
  { key: 'cocina', label: 'Cocina / Comidas', icono: '🍽️', hint: 'Reposición de mercado y comensales' },
  { key: 'compras', label: 'Compras / Pedidos', icono: '🛒', hint: 'Órdenes de compra nuevas y cotizaciones' },
  { key: 'retenciones', label: 'Retenciones / Facturas', icono: '🧾', hint: 'Facturas en buzón móvil, retenciones pendientes y reporte diario' },
  { key: 'acopio', label: 'Centro de Costo PERAMANAL', icono: '🪨', hint: 'Movimientos de caja, recepciones y reporte diario de jornada' },
];

export function modulosNotifDisponibles(can: (modulo: ModuleKey) => boolean, config: ConfigPushRol | null): ModuloNotifConfig[] {
  if (!config?.habilitado) return [];
  return MODULOS_NOTIFICACION.filter(({ key }) => {
    const modulos: ModuleKey[] = key === 'delivery' ? ['delivery', 'carga_pesada'] : [key];
    return modulos.some((modulo) => can(modulo) && config.modulos[modulo] !== false);
  });
}

const STORAGE_KEY_MODULOS_NOTIF = 'gt.notif_modulos_activos';
const MODULOS_DEFECTO: Record<ModuloNotifKey, boolean> = {
  administracion: true,
  contabilidad: true,
  delivery: true,
  inventario: true,
  maquinaria: true,
  combustible: true,
  tesoreria: true,
  cocina: true,
  compras: true,
  retenciones: true,
  acopio: true,
};

let _modulosMemoria: Record<ModuloNotifKey, boolean> = { ...MODULOS_DEFECTO };

export function getModulosNotifActivos(): Record<ModuloNotifKey, boolean> {
  if (typeof window === 'undefined') return _modulosMemoria;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_MODULOS_NOTIF);
    if (!raw) return { ...MODULOS_DEFECTO };
    const parsed = JSON.parse(raw) as Partial<Record<ModuloNotifKey, boolean>>;
    return { ...MODULOS_DEFECTO, ...parsed };
  } catch {
    return { ...MODULOS_DEFECTO };
  }
}

export function isModuloNotifActivo(key: ModuloNotifKey): boolean {
  const activos = getModulosNotifActivos();
  return activos[key] ?? true;
}

export function setModuloNotifActivo(key: ModuloNotifKey, activo: boolean): Record<ModuloNotifKey, boolean> {
  const actuales = getModulosNotifActivos();
  actuales[key] = activo;
  _modulosMemoria = actuales;
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY_MODULOS_NOTIF, JSON.stringify(actuales));
    } catch { /* ignore */ }
  }
  return actuales;
}

export function setTodosModulosNotif(activo: boolean, claves: readonly ModuloNotifKey[] = MODULOS_NOTIFICACION.map((m) => m.key)): Record<ModuloNotifKey, boolean> {
  const todos = getModulosNotifActivos();
  for (const key of claves) todos[key] = activo;
  _modulosMemoria = todos;
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY_MODULOS_NOTIF, JSON.stringify(todos));
    } catch { /* ignore */ }
  }
  return todos;
}

/** Normaliza rutas internas del sistema para HashRouter (`/#/app/...`). */
export function normalizarRutaPush(ruta?: string | null): string {
  const raw = (ruta ?? '').trim();
  if (!raw || raw === '/') return '/#/app';
  if (/^https?:\/\//i.test(raw) || raw.startsWith('/#/')) return raw;
  if (raw.startsWith('#/')) return `/${raw}`;
  const path = raw.startsWith('/') ? raw : `/${raw}`;
  if (path === '/login' || path.startsWith('/c/') || path.startsWith('/app')) {
    return `/#${path}`;
  }
  return `/#/app${path}`;
}

export interface OpcionesWebPush {
  titulo: string;
  cuerpo: string;
  url?: string;
  modulo?: ModuloNotifKey;
  categoriasRol?: readonly import('@/modules/usuarios/permisos.repository').ModuleKey[];
  tag?: string;
  vibrar?: boolean;
}

/**
 * Emite una notificación push nativa en el dispositivo si el usuario tiene
 * el push habilitado y el módulo activo en sus ajustes.
 */
export async function emitirWebPush(opciones: OpcionesWebPush): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!('Notification' in window)) return false;
  const inferidas = modulosDeNotificacion({ link: opciones.url ?? null, title: opciones.titulo, message: opciones.cuerpo });
  const modulos = opciones.categoriasRol ?? (opciones.modulo && inferidas[0] !== 'carga_pesada'
    ? [opciones.modulo] : inferidas);
  if (!rolPermitePush(modulos)) return false;

  // Si se especifica un módulo, verificar si el usuario tiene activas sus alertas
  if (opciones.modulo && !isModuloNotifActivo(opciones.modulo)) {
    return false;
  }

  // Respeta el interruptor global de Push en Ajustes del dispositivo
  if (!isPushHabilitado()) {
    return false;
  }

  if (Notification.permission === 'granted') {
    try {
      const url = normalizarRutaPush(opciones.url);
      const tag = opciones.tag || (opciones.modulo ? `gt-${opciones.modulo}` : 'gt-alerta');
      const notificationOptions: NotificationOptions = {
        body: opciones.cuerpo,
        icon: '/android-chrome-192x192.png',
        badge: '/favicon-32x32.png',
        tag,
        data: { url },
      };

      if ('serviceWorker' in navigator) {
        const reg = (await navigator.serviceWorker.getRegistration(SW_URL)) || (await registrarServiceWorkerPush());
        if (reg && 'showNotification' in reg) {
          await reg.showNotification(opciones.titulo, notificationOptions);
          if (opciones.vibrar !== false && 'vibrate' in navigator && typeof navigator.vibrate === 'function') {
            try { navigator.vibrate([200, 100, 200]); } catch { /* ignore */ }
          }
          return true;
        }
      }

      const notif = new Notification(opciones.titulo, notificationOptions);
      notif.onclick = () => {
        try {
          window.focus();
          if (url.startsWith('/#/')) window.location.hash = url.slice(2);
        } catch { /* ignore */ }
        notif.close();
      };
      if (opciones.vibrar !== false && 'vibrate' in navigator && typeof navigator.vibrate === 'function') {
        try { navigator.vibrate([200, 100, 200]); } catch { /* ignore */ }
      }
      return true;
    } catch (e) {
      console.warn('Error al emitir notificación nativa:', e);
    }
  }
  return false;
}

const STORAGE_KEY_PUSH_HABILITADO = 'gt.push_habilitado';
let _pushHabilitadoMemoria = true;

/** Comprueba si las notificaciones push en este dispositivo están habilitadas por el usuario */
export function isPushHabilitado(): boolean {
  if (!soportaPush()) return false;
  if (typeof window === 'undefined') return _pushHabilitadoMemoria;
  if (Notification.permission !== 'granted') return false;
  const pref = localStorage.getItem(STORAGE_KEY_PUSH_HABILITADO);
  return pref === null ? true : pref === '1';
}

/** Pide permiso, suscribe al push y guarda la suscripción. Idempotente. */
export async function activarNotificaciones(): Promise<ResultadoActivar> {
  if (!soportaPush()) return { ok: false, motivo: 'Este navegador no soporta notificaciones push.' };
  const permiso = await Notification.requestPermission();
  if (permiso !== 'granted') return { ok: false, motivo: 'No se concedió el permiso de notificaciones en el navegador.' };
  const reg = await registrarServiceWorkerPush();
  if (!reg) return { ok: false, motivo: 'No se pudo registrar el service worker.' };

  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY_PUSH_HABILITADO, '1');
  }

  if (VAPID_PUBLIC) {
    try {
      const previa = await reg.pushManager.getSubscription();
      const sub = previa ?? await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlB64ToUint8Array(VAPID_PUBLIC),
      });
      await guardarSuscripcion(sub);
    } catch (e) {
      console.warn('No se pudo suscribir al push remoto:', e);
    }
  }
  return { ok: true };
}

/** Alterna el switch de notificaciones push guardando preferencia y gestionando permisos/suscripción */
export async function togglePushHabilitado(habilitar: boolean): Promise<ResultadoActivar> {
  _pushHabilitadoMemoria = habilitar;
  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY_PUSH_HABILITADO, habilitar ? '1' : '0');
  }

  if (!soportaPush()) return { ok: false, motivo: 'Este navegador no soporta notificaciones push.' };

  if (habilitar) {
    return await activarNotificaciones();
  } else {
    await desactivarNotificaciones();
    return { ok: true };
  }
}

/** Envía una notificación nativa de prueba al dispositivo (con vibración) */
export async function probarNotificacionPush(): Promise<ResultadoActivar> {
  if (!soportaPush()) {
    return { ok: false, motivo: 'Este navegador no soporta notificaciones en este dispositivo.' };
  }

  if (Notification.permission !== 'granted') {
    const res = await activarNotificaciones();
    if (!res.ok) return res;
  }

  try {
    const reg = (await navigator.serviceWorker.getRegistration(SW_URL)) || (await registrarServiceWorkerPush());
    const titulo = '🔔 Golden Touch · Notificación de prueba';
    const opciones: NotificationOptions = {
      body: 'Las notificaciones push en este dispositivo están funcionando correctamente.',
      icon: '/android-chrome-192x192.png',
      badge: '/favicon-32x32.png',
      tag: 'gt-push-test',
      data: { url: normalizarRutaPush('/app/ajustes') },
    };

    if (reg && 'showNotification' in reg) {
      await reg.showNotification(titulo, opciones);
    } else {
      new Notification(titulo, opciones);
    }

    if (typeof navigator !== 'undefined' && 'vibrate' in navigator && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate([150, 80, 150]); } catch { /* ignore */ }
    }

    return { ok: true };
  } catch (err) {
    return { ok: false, motivo: err instanceof Error ? err.message : 'Error al mostrar la notificación.' };
  }
}

/** Cancela la suscripción de este dispositivo y la borra del servidor. */
export async function desactivarNotificaciones(): Promise<void> {
  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY_PUSH_HABILITADO, '0');
  }
  if (!soportaPush()) return;
  const reg = await navigator.serviceWorker.getRegistration(SW_URL);
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await borrarSuscripcion(sub.endpoint);
    await sub.unsubscribe().catch(() => { /* best-effort */ });
  }
}

async function guardarSuscripcion(sub: PushSubscription): Promise<void> {
  const json = sub.toJSON();
  const { data: auth } = await supabase.auth.getUser();
  const fila = {
    endpoint: sub.endpoint,
    p256dh: json.keys?.p256dh ?? null,
    auth: json.keys?.auth ?? null,
    user_id: auth.user?.id ?? null,
    user_email: auth.user?.email ?? null,
    user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
  };
  // Tabla `push_subscriptions` (SQL en borrador, D27). Mientras no exista, el upsert falla y
  // solo se avisa: la suscripción del navegador queda igual, solo no se registra en el servidor.
  try {
    const { error } = await supabase.from('push_subscriptions').upsert(fila, { onConflict: 'endpoint' });
    if (error) console.warn('No se guardó la suscripción push (¿tabla sin aplicar?):', error.message);
  } catch (e) {
    console.warn('No se guardó la suscripción push:', e);
  }
}

async function borrarSuscripcion(endpoint: string): Promise<void> {
  try { await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint); }
  catch { /* best-effort */ }
}
