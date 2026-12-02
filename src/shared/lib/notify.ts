import { toast, type ToastKind } from '@/shared/ui/Toast';
import { push } from '@/modules/notificaciones/notif.repository';
import { emitirWebPush, type ModuloNotifKey } from '@/shared/lib/webpush';

const TOAST_KIND_TO_NOTIF: Record<ToastKind, 'info' | 'success' | 'warning' | 'error'> = {
  info: 'info', success: 'success', warning: 'warning', error: 'error',
};

const refreshListeners = new Set<() => void>();
/** Huellas de notificaciones cuyo Web Push ya fue emitido localmente en esta pestaña. */
const pushRecientes = new Map<string, number>();

function clavePushLocal(title: string, dedupKey?: string | null): string {
  return dedupKey?.trim() || title.trim().toLowerCase();
}

export function registrarPushLocalEmitido(title: string, dedupKey?: string | null): void {
  const ahora = Date.now();
  pushRecientes.set(clavePushLocal(title, dedupKey), ahora);
  if (pushRecientes.size > 80) {
    for (const [k, t] of pushRecientes) {
      if (ahora - t > 180_000) pushRecientes.delete(k);
    }
  }
}

export function fuePushEmitidoLocalmente(title: string, dedupKey?: string | null): boolean {
  const clave = clavePushLocal(title, dedupKey);
  const t = pushRecientes.get(clave);
  if (t == null) return false;
  if (Date.now() - t > 180_000) {
    pushRecientes.delete(clave);
    return false;
  }
  return true;
}

/** Suscriptores (campana del topbar) que se refrescan cuando llega una notif nueva. */
export function onNotifRefresh(cb: () => void): () => void {
  refreshListeners.add(cb);
  return () => refreshListeners.delete(cb);
}

function emitRefresh() {
  refreshListeners.forEach((fn) => {
    try { fn(); } catch { /* listener faltante: ignorar */ }
  });
}

/** Refresca la campana cuando se persiste una notif por fuera de notify()
 *  (ej. el aviso de combustible bajo, que no muestra toast). */
export function emitNotifRefresh(): void { emitRefresh(); }

export interface NotifyOptions {
  /** Persistir además en la tabla `notificaciones` (campana). Default: true. */
  persist?: boolean;
  /** Cuerpo opcional para la notif persistida (si es distinto del título del toast). */
  detail?: string;
  /** Link de la notif (ruta del app). */
  link?: string;
  /** Clave única para dedup (evita duplicados no leídos). */
  dedup_key?: string;
  /** Destinatario lógico ('all' por default). */
  destino?: string;
  /** Emitir además notificación Web Push / PWA nativa en el dispositivo */
  push?: boolean;
  /** Módulo al que pertenece la alerta para respetar el selector de módulos en Ajustes */
  modulo?: ModuloNotifKey;
}

/**
 * Helper unificado: muestra toast, reproduce sonido (vía toast()) y persiste
 * el evento en la tabla `notificaciones` para que aparezca en la campana.
 * Si la persistencia falla, igual se ve el toast y suena.
 */
export function notify(
  message: string,
  kind: ToastKind = 'info',
  options: NotifyOptions = {},
): void {
  toast(message, kind);
  if (options.push) {
    registrarPushLocalEmitido(message, options.dedup_key);
    void emitirWebPush({
      titulo: message,
      cuerpo: options.detail || message,
      url: options.link || '/',
      modulo: options.modulo,
      vibrar: true,
    });
  }
  if (options.persist === false) return;
  push({
    kind: TOAST_KIND_TO_NOTIF[kind],
    title: message,
    message: options.detail ?? null,
    link: options.link ?? null,
    dedup_key: options.dedup_key ?? null,
    destino: options.destino ?? 'all',
  })
    .then(() => emitRefresh())
    .catch(() => { /* persistencia best-effort: ya se mostró el toast */ });
}
