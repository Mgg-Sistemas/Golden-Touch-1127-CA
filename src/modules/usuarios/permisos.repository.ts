import { normalizarPushRol, type ConfigPushRol } from '@/shared/lib/pushRol';
import { supabase } from '@/shared/lib/supabase';
import { normalizarPermisosAlmacenes, type PermisosAlmacenes } from '@/modules/auth/permisosAlmacen';

export type RoleKey = string;
export type ModuleKey =
  | 'dashboard'
  | 'solicitud_pedido'
  | 'compras'
  | 'pedidos'
  | 'delivery'
  | 'carga_pesada'
  | 'proveedores'
  | 'inventario'
  | 'produccion'
  | 'salidas'
  | 'combustible'
  | 'acopio'
  | 'cocina'
  | 'tesoreria'
  | 'administracion'
  | 'contabilidad'
  | 'ventas'
  | 'retenciones'
  | 'conciliacion'
  | 'documentacion'
  | 'recepciones'
  | 'rrhh'
  | 'geodesta'
  | 'asignaciones'
  | 'choferes'
  | 'maquinaria'
  | 'usuarios'
  | 'ajustes'
  | 'respaldo'
  | 'auditoria';

export interface ModulePermission {
  lectura: boolean;
  escritura: boolean;
  full: boolean;
  vaciarPapelera?: boolean;
}

export type RolePermisos = Record<ModuleKey, ModulePermission>;
export type AllPermisos = Record<RoleKey, RolePermisos>;

/** Lista canónica de módulos del sistema. Fuente única para la matriz, el menú y los guards.
 *  `ayuda`: nota corta que el panel de Roles y Permisos muestra bajo el nombre (y como tooltip). */
export const MODULES: { key: ModuleKey; label: string; ayuda?: string }[] = [
  { key: 'dashboard',   label: 'Dashboard' },
  // 31/10/2026: el viejo «Pedidos / Compras» se separa en dos permisos de pantalla.
  { key: 'solicitud_pedido', label: 'Solicitud de Pedido', ayuda: 'Crear Solicitudes de Pedido y ver solo las fases de las suyas.' },
  { key: 'compras',     label: 'Compras', ayuda: 'Todo Compras: cotizar, OC, OC por lote, servicios, compra y servicio directo, reportes e Histórico.' },
  // La clave `pedidos` se queda en la base: 33 políticas RLS (cajas, abonos, facturas,
  // recepción, ofertas…) la usan como permiso de escritura. Ya no decide quién ve Compras.
  {
    key: 'pedidos', label: 'Pedidos · base (pagos, recepción y retenciones)',
    ayuda: 'Permiso de escritura en la base que usan Tesorería, Recepción e Impuestos. Ya no decide quién ve Compras.',
  },
  { key: 'delivery',    label: 'Delivery' },
  // 04/11/2026: mismo flujo que Delivery, solo para las OC marcadas «Carga pesada» en el método de pago.
  { key: 'carga_pesada', label: 'Carga pesada', ayuda: 'Ve y entrega solo las OC marcadas «Carga pesada» al cargar el método de pago. Delivery no las ve.' },
  { key: 'proveedores', label: 'Proveedores' },
  {
    key: 'inventario', label: 'Inventario Los Pinos (General)',
    ayuda: 'Inventario General (Los Pinos). Los depósitos Mina, Reutilizables y Dañados se configuran en la pestaña Depósitos.',
  },
  { key: 'produccion',  label: 'Producción' },
  { key: 'salidas',     label: 'Salidas / Traslados' },
  { key: 'combustible', label: 'Combustible' },
  { key: 'acopio',      label: 'Centro de Costo PERAMANAL' },
  { key: 'cocina',      label: 'Control de Alimentación (Cocina)' },
  { key: 'tesoreria',   label: 'Tesorería' },
  { key: 'administracion', label: 'Administración', ayuda: 'Gastos fijos por servicio: plantillas, histórico y reporte; se reflejan en Tesorería (multi-empresa).' },
  { key: 'contabilidad', label: 'Contabilidad', ayuda: 'Plan de cuentas, comprobantes, balances y libros contables estilo Galac Software.' },
  { key: 'ventas',      label: 'Ventas' },
  { key: 'retenciones', label: 'Retenciones' },
  // 12/11/2026: solo lectura. Para ver las referencias de pago el rol necesita también leer Tesorería.
  { key: 'conciliacion', label: 'Conciliación', ayuda: 'Solo lectura: cada OC con su monto en $ y Bs, referencia del pago, retenciones, factura y estatus. Para ver las referencias de pago el rol también debe poder leer Tesorería.' },
  { key: 'documentacion', label: 'Documentación' },
  { key: 'recepciones', label: 'Recepciones' },
  { key: 'rrhh',        label: 'RRHH / Nómina' },
  { key: 'geodesta',    label: 'Geodesta' },
  { key: 'asignaciones', label: 'Asignaciones' },
  { key: 'choferes',    label: 'Choferes / Conductores' },
  { key: 'maquinaria',  label: 'Control de Maquinaria y Vehículos' },
  { key: 'usuarios',    label: 'Usuarios' },
  { key: 'ajustes',     label: 'Ajustes' },
  { key: 'respaldo',    label: 'Respaldo de Base de Datos', ayuda: 'Descargar el respaldo completo de la base y enviarlo por correo. Aqui viaja TODA la informacion del sistema: dalo solo a quien deba custodiarla.' },
  { key: 'auditoria',   label: 'Auditoría', ayuda: 'Ver el registro de quién hizo qué y cuándo en todo el sistema. Es la bitácora de control: dalo solo a quien deba supervisar.' },
];

export const emptyPermission: ModulePermission = { lectura: false, escritura: false, full: false };

/** Permisos por defecto de un rol cuando la matriz aún no tiene fila guardada en BD. */
export function defaultsFor(role: RoleKey): RolePermisos {
  const all: RolePermisos = MODULES.reduce<RolePermisos>((acc, m) => {
    acc[m.key] = { ...emptyPermission };
    return acc;
  }, {} as RolePermisos);

  if (role === 'admin') {
    MODULES.forEach((m) => (all[m.key] = { lectura: true, escritura: true, full: true }));
    all.rrhh.vaciarPapelera = true;
    all.produccion.vaciarPapelera = true;
    all.tesoreria.vaciarPapelera = true;
    all.inventario.vaciarPapelera = true;
    all.compras.vaciarPapelera = true;
    return all;
  }
  // 31/10/2026: todos los roles pueden pedir (crean sus SP y siguen solo las suyas).
  // `compras` (el resto de Compras) solo viene con el admin; a los demás se lo da el panel.
  all.solicitud_pedido = { lectura: true, escritura: true, full: false };
  if (role === 'analista') {
    (['dashboard', 'pedidos', 'proveedores', 'inventario', 'produccion', 'salidas', 'combustible', 'acopio', 'cocina', 'maquinaria', 'ajustes'] as ModuleKey[]).forEach((k) => {
      all[k] = { lectura: true, escritura: true, full: false };
    });
    all.usuarios = { lectura: true, escritura: false, full: false };
    all.tesoreria = { lectura: true, escritura: false, full: false };
    all.ventas = { lectura: true, escritura: false, full: false };
    all.retenciones = { lectura: true, escritura: true, full: false };
    all.recepciones = { lectura: true, escritura: true, full: false };
    all.rrhh = { lectura: true, escritura: true, full: false };
  } else if (role === 'obrero') {
    all.dashboard  = { lectura: true, escritura: false, full: false };
    all.pedidos    = { lectura: true, escritura: true, full: false };
    all.inventario = { lectura: true, escritura: true, full: false };
    all.produccion = { lectura: true, escritura: true, full: false };
    all.acopio     = { lectura: true, escritura: true, full: false };
    all.cocina     = { lectura: true, escritura: true, full: false };
    all.recepciones = { lectura: true, escritura: true, full: false };
    all.maquinaria = { lectura: true, escritura: true, full: false };
    all.ajustes    = { lectura: true, escritura: false, full: false };
  } else {
    all.dashboard = { lectura: true, escritura: false, full: false };
  }
  return all;
}

/**
 * Rellena los módulos faltantes de una fila parcial. Si se pasa `role`, los
 * módulos que la matriz guardada aún no tiene (p. ej. módulos nuevos creados
 * después de guardar la matriz) caen al default del rol —así no quedan
 * invisibles— sin pisar los que el admin sí configuró explícitamente.
 */
export function normalizeRolePermisos(stored: Partial<RolePermisos>, role?: RoleKey): RolePermisos {
  const base = role ? defaultsFor(role) : null;
  return MODULES.reduce<RolePermisos>((acc, m) => {
    const fallback = base ? base[m.key] : emptyPermission;
    acc[m.key] = stored[m.key] ? {
      ...emptyPermission,
      ...(role === 'admin' && (m.key === 'tesoreria' || m.key === 'inventario' || m.key === 'compras') ? { vaciarPapelera: true } : {}),
      ...stored[m.key],
    } : { ...fallback };
    return acc;
  }, {} as RolePermisos);
}

const TABLE = 'roles_permisos';

interface Row {
  role: RoleKey;
  permisos: RolePermisos;
  updated_at?: string;
  updated_by?: string | null;
}

export async function loadPermisos(): Promise<AllPermisos | null> {
  const { data, error } = await supabase.from(TABLE).select('role, permisos');
  if (error) throw error;
  if (!data || !data.length) return null;
  return (data as Row[]).reduce<AllPermisos>((acc, row) => {
    acc[row.role] = row.permisos;
    return acc;
  }, {} as AllPermisos);
}

/** Carga la matriz de permisos de un rol concreto. `null` si la fila aún no existe. */
export async function loadRolePermisos(role: RoleKey): Promise<RolePermisos | null> {
  const { data, error } = await supabase.from(TABLE).select('permisos').eq('role', role).maybeSingle();
  if (error) throw error;
  return (data?.permisos as RolePermisos | undefined) ?? null;
}

/** Pantallas de teléfono de un rol (ver auth/vistasTelefono.ts). */
export interface AccesoTelefonoRol {
  /** Claves de las pantallas que el rol puede abrir (surtidor, comidas…). */
  vistas: string[];
  /** Trabaja solo desde el teléfono: no ve las pantallas de PC, salvo Ajustes. */
  soloTelefono: boolean;
}

export const SIN_TELEFONO: AccesoTelefonoRol = { vistas: [], soloTelefono: false };

interface FilaTelefono { role?: RoleKey; vistas_telefono?: unknown; solo_telefono?: unknown }
function aAccesoTelefono(r: FilaTelefono): AccesoTelefonoRol {
  return {
    vistas: Array.isArray(r.vistas_telefono) ? r.vistas_telefono.filter((x): x is string => typeof x === 'string') : [],
    soloTelefono: r.solo_telefono === true,
  };
}

/** ¿El error es porque la columna `almacenes` todavía no existe en la base? */
function faltaColumnaAlmacenes(e: { code?: string; message?: string } | null): boolean {
  if (!e) return false;
  return e.code === '42703' || e.code === 'PGRST204' || /almacenes/i.test(e.message ?? '');
}

/**
 * Lo que la sesión necesita de su rol: la matriz, sus pantallas de teléfono y
 * sus depósitos (`almacenes`, ver auth/permisosAlmacen.ts). `null` si no hay fila.
 * Si la columna `almacenes` aún no existe, sigue sin ella (= ningún depósito).
 */
export async function loadAccesoRol(role: RoleKey): Promise<{ permisos: RolePermisos | null; push: ConfigPushRol; telefono: AccesoTelefonoRol; almacenes: PermisosAlmacenes } | null> {
  let res = await supabase.from(TABLE).select('permisos, notificaciones_push, vistas_telefono, solo_telefono, almacenes').eq('role', role).maybeSingle();
  if (res.error && faltaColumnaAlmacenes(res.error)) {
    res = await supabase.from(TABLE).select('permisos, notificaciones_push, vistas_telefono, solo_telefono').eq('role', role).maybeSingle();
  }
  const { data, error } = res;
  if (error) throw error;
  if (!data) return null;
  return {
    permisos: ((data as { permisos?: RolePermisos }).permisos) ?? null,
    push: normalizarPushRol(data.notificaciones_push),
    telefono: aAccesoTelefono(data as FilaTelefono),
    almacenes: normalizarPermisosAlmacenes((data as { almacenes?: unknown }).almacenes),
  };
}

/** Los depósitos de todos los roles, para la sección «Depósitos» del panel de Roles. */
export async function loadAlmacenesRoles(): Promise<Record<RoleKey, PermisosAlmacenes>> {
  const { data, error } = await supabase.from(TABLE).select('role, almacenes');
  if (error) {
    if (faltaColumnaAlmacenes(error)) return {};
    throw error;
  }
  const out: Record<RoleKey, PermisosAlmacenes> = {};
  for (const r of (data ?? []) as Array<{ role?: RoleKey; almacenes?: unknown }>) {
    if (r.role) out[r.role] = normalizarPermisosAlmacenes(r.almacenes);
  }
  return out;
}

/**
 * Guarda los depósitos de UN rol (autoguardado). Solo toca la columna `almacenes`;
 * si el rol todavía no tiene fila, se crea con `permisosSiFalta`.
 */
export async function saveAlmacenesRol(
  role: RoleKey, almacenes: PermisosAlmacenes, actorEmail: string, permisosSiFalta: RolePermisos,
): Promise<void> {
  const cambios = { almacenes: normalizarPermisosAlmacenes(almacenes), updated_at: new Date().toISOString(), updated_by: actorEmail };
  const { data, error } = await supabase.from(TABLE).update(cambios).eq('role', role).select('role');
  if (error) {
    if (faltaColumnaAlmacenes(error)) throw new Error('La base todavía no tiene los permisos por depósito (columna roles_permisos.almacenes).');
    throw error;
  }
  if (data?.length) return;
  const { error: eIns } = await supabase.from(TABLE).insert({ role, permisos: permisosSiFalta, ...cambios });
  if (eIns) throw eIns;
}

/** Las pantallas de teléfono de todos los roles, para el panel de Roles y Permisos. */
export async function loadTelefonoRoles(): Promise<Record<RoleKey, AccesoTelefonoRol>> {
  const { data, error } = await supabase.from(TABLE).select('role, vistas_telefono, solo_telefono');
  if (error) throw error;
  const out: Record<RoleKey, AccesoTelefonoRol> = {};
  for (const r of (data ?? []) as FilaTelefono[]) if (r.role) out[r.role] = aAccesoTelefono(r);
  return out;
}

/**
 * Guarda las pantallas de teléfono de UN rol (autoguardado). Solo toca esas dos
 * columnas: la matriz de módulos queda como está. Si el rol todavía no tiene fila,
 * se crea con `permisosSiFalta`.
 */
export async function saveTelefonoRol(
  role: RoleKey, acceso: AccesoTelefonoRol, actorEmail: string, permisosSiFalta: RolePermisos,
): Promise<void> {
  const cambios = {
    vistas_telefono: [...new Set(acceso.vistas)], solo_telefono: acceso.soloTelefono,
    updated_at: new Date().toISOString(), updated_by: actorEmail,
  };
  const { data, error } = await supabase.from(TABLE).update(cambios).eq('role', role).select('role');
  if (error) throw error;
  if (data?.length) return;
  const { error: eIns } = await supabase.from(TABLE).insert({ role, permisos: permisosSiFalta, ...cambios });
  if (eIns) throw eIns;
}

/** Persiste los permisos de UN solo rol (autoguardado por celda en la matriz). */
export async function savePermisosRole(
  role: RoleKey,
  permisos: RolePermisos,
  actorEmail: string,
): Promise<void> {
  const { error } = await supabase.from(TABLE).upsert(
    { role, permisos, updated_at: new Date().toISOString(), updated_by: actorEmail },
    { onConflict: 'role' },
  );
  if (error) throw error;
}

export async function savePermisos(all: AllPermisos, actorEmail: string): Promise<void> {
  const rows = Object.keys(all).map((role) => ({
    role,
    permisos: all[role],
    updated_at: new Date().toISOString(),
    updated_by: actorEmail,
  }));
  const { error } = await supabase.from(TABLE).upsert(rows, { onConflict: 'role' });
  if (error) throw error;
}

export async function eliminarPermisosRol(role: RoleKey): Promise<void> {
  const { error } = await supabase.from(TABLE).delete().eq('role', role);
  if (error) throw error;
}

export async function loadPushRol(role: RoleKey): Promise<ConfigPushRol> {
  const { data, error } = await supabase.from(TABLE).select('notificaciones_push').eq('role', role).maybeSingle();
  if (error) throw error;
  return normalizarPushRol(data?.notificaciones_push);
}

export async function savePushRol(role: RoleKey, config: ConfigPushRol, actorEmail: string): Promise<void> {
  const cambios = { notificaciones_push: normalizarPushRol(config), updated_by: actorEmail, updated_at: new Date().toISOString() };
  const { data, error } = await supabase.from(TABLE).update(cambios).eq('role', role).select('role').maybeSingle();
  if (error) throw error;
  if (data) return;
  const { error: errorInsert } = await supabase.from(TABLE).insert({ role, permisos: defaultsFor(role), ...cambios });
  if (errorInsert) throw errorInsert;
}
