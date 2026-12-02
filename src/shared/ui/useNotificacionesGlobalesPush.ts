/* ============================================================
   Golden Touch · Vigilante Global de Notificaciones Push en Segundo Plano
   Se monta una sola vez en `AppShell` para que las alertas Push y
   sonidos de negocio funcionen SIN tener que entrar a cada módulo y
   aún con la pestaña oculta o minimizada (`document.hidden`):
     1. Recordatorios de Reporte del Día (Retenciones, Administración, Acopio).
     2. Nuevas notificaciones globales en `public.notificaciones` (polling 30s).
     3. Nuevas facturas en el Buzón Móvil de Retenciones (`retencion_facturas_externas`).
     4. Documentos próximos a vencer o caducados de Administración (1 vez por sesión).
   ============================================================ */
import { useEffect, useRef } from 'react';
import { useSession } from '@/modules/auth/authStore';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import { listLatest } from '@/modules/notificaciones/notif.repository';
import { modulosDeNotificacion, moduloDeNotificacion, notificacionPermitidaParaUsuario } from '@/modules/notificaciones/notifPermisos';
import { listFacturasBuzon, ultimaCreacionBuzon } from '@/modules/retenciones/facturasBuzon.repository';
import { lanzarAvisoFactura, yaFueAvisadaFactura } from '@/modules/retenciones/notificacionesDispositivo';
import { crearRepoSupabase } from '@/modules/administracion/admin.repository';
import {
  dispararSonidoAlertaAdmin,
  emitirNotificacionPushNativa,
  evaluarAlertasDocumentos,
} from '@/modules/administracion/notificacionesAdministracion';
import { fuePushEmitidoLocalmente, notify, registrarPushLocalEmitido } from '@/shared/lib/notify';
import { getSupabase, isSupabaseConfigured } from '@/shared/lib/supabase';
import { emitirWebPush, type ModuloNotifKey } from '@/shared/lib/webpush';
import { useRecordatorioJornada } from './RecordatorioJornada';

const MODULOS_NOTIF_VALIDOS = new Set<string>([
  'administracion',
  'contabilidad',
  'delivery',
  'inventario',
  'maquinaria',
  'combustible',
  'tesoreria',
  'cocina',
  'compras',
  'retenciones',
  'acopio',
]);

const SESSION_PUSH_NOTIFS = 'gt.notif.push_emitidos';
const SESSION_ADMIN_DOCS = 'gt.admin.alertas_notificadas_session';

function yaEmitidoPushNotif(id: string): boolean {
  if (typeof window === 'undefined' || !id) return false;
  try {
    const raw = sessionStorage.getItem(SESSION_PUSH_NOTIFS);
    if (!raw) return false;
    return new Set<string>(JSON.parse(raw)).has(id);
  } catch {
    return false;
  }
}

function marcarPushNotifEmitido(id: string): void {
  if (typeof window === 'undefined' || !id) return;
  try {
    const raw = sessionStorage.getItem(SESSION_PUSH_NOTIFS);
    const list: string[] = raw ? JSON.parse(raw) : [];
    if (!list.includes(id)) {
      list.push(id);
      if (list.length > 150) list.splice(0, list.length - 150);
      sessionStorage.setItem(SESSION_PUSH_NOTIFS, JSON.stringify(list));
    }
  } catch { /* ignore */ }
}

function aModuloNotif(raw: string | null): ModuloNotifKey | undefined {
  if (!raw) return undefined;
  return MODULOS_NOTIF_VALIDOS.has(raw) ? (raw as ModuloNotifKey) : undefined;
}

export function useNotificacionesGlobalesPush(onRefreshUnread: () => void): void {
  const { user } = useSession();
  const { can, isAdmin, appUser, loading } = usePermissions();

  const puedeRetencionesEsc = !loading && Boolean(user) && can('retenciones', 'escritura');
  const puedeAdminEsc = !loading && Boolean(user) && can('administracion', 'escritura');
  const puedeAcopioEsc = !loading && Boolean(user) && can('acopio', 'escritura');

  // 1. Recordatorios de Reporte del Día activos en toda la aplicación (no solo dentro de cada página)
  useRecordatorioJornada({
    modulo: 'retenciones',
    tieneEscritura: puedeRetencionesEsc,
    isAdmin,
    departamento: appUser?.departamento,
  });
  useRecordatorioJornada({
    modulo: 'administracion',
    tieneEscritura: puedeAdminEsc,
    isAdmin,
    departamento: appUser?.departamento,
  });
  useRecordatorioJornada({
    modulo: 'acopio',
    tieneEscritura: puedeAcopioEsc,
    isAdmin,
    departamento: appUser?.departamento,
  });

  // 2. Vigilante global de `public.notificaciones` en segundo plano (cada 30s, incluso con pestaña oculta)
  const vistosRef = useRef<Set<string> | null>(null);
  const refreshRef = useRef(onRefreshUnread);
  refreshRef.current = onRefreshUnread;

  useEffect(() => {
    if (!user?.id || loading) {
      vistosRef.current = null;
      return;
    }
    let cancelado = false;

    const revisarNotifs = async () => {
      try {
        const items = await listLatest(20);
        if (cancelado) return;

        if (vistosRef.current === null) {
          vistosRef.current = new Set(items.map((n) => n.id));
          return;
        }

        const nuevasPermitidas = items.filter((n) => {
          if (vistosRef.current?.has(n.id)) return false;
          vistosRef.current?.add(n.id);
          if (n.read) return false;
          return notificacionPermitidaParaUsuario(n, can, isAdmin, user.email);
        });

        if (nuevasPermitidas.length > 0) {
          refreshRef.current();
          for (const n of nuevasPermitidas) {
            if (yaEmitidoPushNotif(n.id)) continue;
            if (fuePushEmitidoLocalmente(n.title, n.dedup_key)) {
              marcarPushNotifEmitido(n.id);
              continue;
            }
            marcarPushNotifEmitido(n.id);
            const mod = aModuloNotif(moduloDeNotificacion(n));
            void emitirWebPush({
              titulo: n.title,
              cuerpo: n.message || n.title,
              url: n.link || '/app/dashboard',
              modulo: mod,
              categoriasRol: modulosDeNotificacion(n),
              tag: `gt-notif-${n.id}`,
              vibrar: true,
            });
          }
        }
      } catch { /* best-effort en segundo plano */ }
    };

    void revisarNotifs();
    const id = window.setInterval(() => { void revisarNotifs(); }, 30_000);
    const onVis = () => {
      if (!document.hidden) void revisarNotifs();
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      cancelado = true;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [user?.id, user?.email, loading, can, isAdmin]);

  // 3. Vigilante global del Buzón Móvil de Retenciones (`retencion_facturas_externas`, sin omitir `document.hidden`)
  const puedeVerRetenciones = !loading && Boolean(user?.id) && can('retenciones');
  const ultimaBuzonRef = useRef<string | null>(null);

  useEffect(() => {
    if (!puedeVerRetenciones || !isSupabaseConfigured) {
      ultimaBuzonRef.current = null;
      return;
    }

    let sb: ReturnType<typeof getSupabase>;
    try { sb = getSupabase(); } catch { return; }

    let cancelado = false;

    const chequearBuzon = async (emitirAlerta: boolean) => {
      try {
        const facs = await listFacturasBuzon();
        if (cancelado) return;
        const ultima = ultimaCreacionBuzon(facs);
        if (!emitirAlerta || ultimaBuzonRef.current === null) {
          ultimaBuzonRef.current = ultima;
          return;
        }
        if (ultima > ultimaBuzonRef.current && facs.length > 0) {
          const facReciente = facs[0];
          if (!yaFueAvisadaFactura(facReciente.id)) {
            lanzarAvisoFactura(facReciente, { conSonido: true });
            const titulo = `🧾 Factura recibida de ${facReciente.proveedorNombre || 'Proveedor'}: ${facReciente.facturaNumero || 'S/N'}`;
            registrarPushLocalEmitido(titulo, `buzon:${facReciente.id}`);
            notify(titulo, 'info', {
              push: true,
              modulo: 'retenciones',
              link: '/app/retenciones',
              dedup_key: `buzon:${facReciente.id}`,
              detail: `Monto: ${facReciente.moneda === 'USD' ? '$' : 'Bs'} ${Number(facReciente.montoTotal || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })}`,
            });
          }
        }
        ultimaBuzonRef.current = ultima;
      } catch { /* best-effort */ }
    };

    void chequearBuzon(false);

    let timer: ReturnType<typeof setTimeout> | null = null;
    const canal = sb
      .channel('gt-global-push-buzon')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'retencion_facturas_externas' },
        () => {
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => { void chequearBuzon(true); }, 350);
        },
      )
      .subscribe();

    return () => {
      cancelado = true;
      if (timer) clearTimeout(timer);
      void sb.removeChannel(canal);
    };
  }, [puedeVerRetenciones]);

  // 4. Chequeo global único por sesión de documentos vencidos/por vencer de Administración
  const puedeVerAdmin = !loading && Boolean(user?.id) && can('administracion');
  const adminChequeadoRef = useRef(false);

  useEffect(() => {
    if (!puedeVerAdmin) {
      adminChequeadoRef.current = false;
      return;
    }
    if (adminChequeadoRef.current) return;
    adminChequeadoRef.current = true;

    let cancelado = false;
    void (async () => {
      try {
        const docs = await crearRepoSupabase().listDocumentos();
        if (cancelado || !docs.length) return;
        const { nuevasParaSonar } = evaluarAlertasDocumentos(docs);
        if (!nuevasParaSonar.length) return;

        const raw = sessionStorage.getItem(SESSION_ADMIN_DOCS);
        const yaNotificados = new Set<string>(raw ? JSON.parse(raw) : []);
        const pendientes = nuevasParaSonar.filter((a) => !yaNotificados.has(`${a.docId}_${a.hitoActual}`));
        if (!pendientes.length) return;

        for (const p of pendientes) yaNotificados.add(`${p.docId}_${p.hitoActual}`);
        sessionStorage.setItem(SESSION_ADMIN_DOCS, JSON.stringify(Array.from(yaNotificados)));

        dispararSonidoAlertaAdmin();
        const masUrgente = pendientes[0];
        const titulo = pendientes.length === 1
          ? `💼 Alerta de Documento · ${masUrgente.empresaClave}`
          : `💼 Administración: ${pendientes.length} alertas de vigencia`;
        const cuerpo = pendientes.length === 1
          ? `«${masUrgente.nombre}»: ${masUrgente.mensaje}`
          : `«${masUrgente.nombre}» y otros documentos requieren atención.`;
        void emitirNotificacionPushNativa(titulo, cuerpo, '/app/administracion');
      } catch { /* best-effort */ }
    })();

    return () => { cancelado = true; };
  }, [puedeVerAdmin]);
}
