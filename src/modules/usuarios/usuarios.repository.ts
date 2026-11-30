import { cargarDirectorioUsuarios } from '@/shared/lib/directorioUsuarios';
import { supabase } from '@/shared/lib/supabase';
import type { Role, Usuario } from '@/shared/lib/types';
import { listRoles, type CustomRole } from './roles.repository';
import { addTaxonomia, deleteTaxonomia, listTaxonomia, renameTaxonomia } from '@/shared/lib/taxonomias';
import { renombrarDepartamentoEnDestinatarios } from '@/shared/lib/recordatorioJornada.repo';
import { mensajeClaveEnEspanol } from './mensajesClave';

const TABLE = 'usuarios';

/** Opciones por defecto del dropdown (sistema). Se complementan con los roles dinámicos. */
export const ROLES_FORM: Array<{ value: Role; label: string }> = [
  { value: 'analista', label: 'Analista' },
  { value: 'admin', label: 'Administrador' },
  { value: 'obrero', label: 'Personal de Planta' },
];

let labelCache: Record<string, string> = {
  admin: 'Administrador',
  analista: 'Analista',
  obrero: 'Personal de Planta / Obrero',
};

let colorCache: Record<string, string> = {};

export function labelRol(role: Role | string | null | undefined): string {
  if (!role) return '—';
  return labelCache[String(role)] ?? String(role);
}

/** Color del rol (`custom_roles.color`), si el caché ya se cargó. */
export function colorRol(role: Role | string | null | undefined): string | undefined {
  if (!role) return undefined;
  return colorCache[String(role)];
}

/** Refresca el caché de etiquetas y colores (llamar tras cargar roles dinámicos). */
export function setRolesCache(roles: CustomRole[]): void {
  labelCache = roles.reduce<Record<string, string>>((acc, r) => {
    acc[r.key] = r.label;
    return acc;
  }, {});
  colorCache = roles.reduce<Record<string, string>>((acc, r) => {
    if (r.color) acc[r.key] = r.color;
    return acc;
  }, {});
}

export async function loadRolesAndCache(): Promise<CustomRole[]> {
  const roles = await listRoles();
  setRolesCache(roles);
  return roles;
}

export async function listUsuarios(): Promise<Usuario[]> {
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .order('created_at', { ascending: false });
  if (!error && data && data.length > 0) {
    return data as Usuario[];
  }
  // Si RLS restringe la tabla a usuarios no-admin, consultamos la RPC segura de directorio
  try {
    const { data: rpcData, error: rpcError } = await supabase.rpc('obtener_directorio_personas');
    if (!rpcError && rpcData && rpcData.length > 0) {
      return rpcData as Usuario[];
    }
  } catch {
    // Si la RPC no responde, devolvemos lo que trajo la tabla directa
  }
  if (error) throw error;
  return (data ?? []) as Usuario[];
}

export async function getUsuario(id: string): Promise<Usuario | null> {
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return (data ?? null) as Usuario | null;
}

export interface CrearUsuarioInput {
  nombre: string;
  apellido: string;
  ci: string;
  email: string;
  role: Role | string;
  telefono?: string;
  departamento?: string;
}

/* ──────────── Departamentos (taxonomía) ──────────── */

const DEPTOS_DEFAULT = [
  'Administración', 'Operaciones', 'Compras', 'Laboratorio', 'Logística', 'Sistemas',
];

export async function getDepartamentos(fromUsuarios: Usuario[] = []): Promise<string[]> {
  const set = new Set<string>();
  try {
    const extras = await listTaxonomia('usuario.departamento');
    extras.forEach((d) => set.add(d));
  } catch { /* falla silenciosa */ }
  fromUsuarios.forEach((u) => { if (u.departamento) set.add(u.departamento); });
  if (set.size === 0) DEPTOS_DEFAULT.forEach((d) => set.add(d));
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'es-VE'));
}

export async function addDepartamento(nombre: string, actorEmail?: string): Promise<string | null> {
  return addTaxonomia('usuario.departamento', nombre, actorEmail);
}

/** Renombra un departamento en cascada: actualiza taxonomías + re-etiqueta `usuarios.departamento`. */
export async function renombrarDepartamento(oldNombre: string, newNombre: string, actorEmail?: string): Promise<number> {
  const oldClean = oldNombre.trim();
  const newClean = newNombre.trim();
  if (!oldClean || !newClean) throw new Error('Nombres vacíos');
  if (oldClean === newClean) return 0;
  await renameTaxonomia('usuario.departamento', oldClean, newClean, actorEmail);
  const { data, error } = await supabase
    .from(TABLE)
    .update({ departamento: newClean })
    .eq('departamento', oldClean)
    .select('id');
  if (error) throw error;
  await renombrarDepartamentoEnDestinatarios(oldClean, newClean, actorEmail).catch(() => {});
  return (data ?? []).length;
}

export async function contarUsuariosPorDepartamento(): Promise<Record<string, number>> {
  const { data, error } = await supabase.from(TABLE).select('departamento');
  if (error) throw error;
  return (data ?? []).reduce<Record<string, number>>((acc, row) => {
    const d = (row as { departamento: string | null }).departamento;
    if (d) acc[d] = (acc[d] ?? 0) + 1;
    return acc;
  }, {});
}

export async function eliminarDepartamento(nombre: string): Promise<void> {
  const counts = await contarUsuariosPorDepartamento();
  if ((counts[nombre] ?? 0) > 0) {
    throw new Error(`No se puede eliminar: ${counts[nombre]} usuario(s) usan este departamento`);
  }
  await deleteTaxonomia('usuario.departamento', nombre);
}

/**
 * Cuando una Edge Function responde con un status != 2xx, supabase-js entrega un
 * FunctionsHttpError cuyo `message` es siempre el texto genérico
 * «Edge Function returned a non-2xx status code». El mensaje real (p. ej. «Ese
 * correo ya está registrado») viaja en el cuerpo de la respuesta, accesible vía
 * `error.context`. Esta función lo extrae para mostrarlo al usuario.
 */
async function mensajeErrorFuncion(error: unknown, fallback: string): Promise<string> {
  const ctx = (error as { context?: unknown } | null)?.context;
  if (ctx && typeof (ctx as Response).json === 'function') {
    try {
      const body = await (ctx as Response).json();
      if (body && typeof body.error === 'string' && body.error.trim()) return mensajeClaveEnEspanol(body.error);
    } catch { /* el cuerpo no era JSON */ }
  }
  return error instanceof Error && error.message ? mensajeClaveEnEspanol(error.message) : fallback;
}

/**
 * Llama a la Edge Function crear-usuario. El usuario nace con la clave inicial
 * «gt-2026» (Supabase rechaza «123456» por filtrada), que la función devuelve; al
 * entrar la primera vez debe cambiarla.
 */
export async function crearUsuario(input: CrearUsuarioInput): Promise<{ id: string; claveTemporal: string }> {
  const { data, error } = await supabase.functions.invoke<
    { ok: true; id: string; email: string; clave_temporal: string } | { error: string }
  >('crear-usuario', { body: input });
  if (error) throw new Error(await mensajeErrorFuncion(error, 'Error al crear usuario'));
  if (!data || 'error' in data) throw new Error((data && 'error' in data && data.error) || 'Respuesta inválida');
  void cargarDirectorioUsuarios(true);
  return { id: data.id, claveTemporal: data.clave_temporal };
}

export interface ActualizarUsuarioInput {
  nombre?: string;
  apellido?: string;
  ci?: string;
  telefono?: string;
  departamento?: string;
  role?: Role | string;
  /** Obligatorio si cambia el nombre o el apellido: queda en el historial de nombres. */
  motivoCambioNombre?: string;
}

/** Actualiza datos editables del usuario (no toca email ni password). */
export async function actualizarUsuario(id: string, input: ActualizarUsuarioInput): Promise<void> {
  const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (input.nombre != null) payload.nombre = input.nombre.trim();
  if (input.apellido != null) payload.apellido = input.apellido.trim();
  if (input.ci != null) payload.ci = input.ci.trim();
  if (input.telefono != null) payload.telefono = input.telefono.trim() || null;
  if (input.departamento != null) payload.departamento = input.departamento.trim() || null;
  if (input.role != null) payload.role = String(input.role);
  // El trigger de la base lo exige si cambia el nombre, lo guarda en el historial y lo borra.
  if (input.motivoCambioNombre?.trim()) payload.nombre_cambio_motivo = input.motivoCambioNombre.trim();
  const { error } = await supabase.from(TABLE).update(payload).eq('id', id);
  // El error de Supabase no es un Error de JS: se envuelve para que la pantalla muestre
  // el motivo real (p. ej. «Indica el motivo del cambio de nombre.») y no uno genérico.
  if (error) throw new Error(error.message || 'No se pudo actualizar el usuario');
  void cargarDirectorioUsuarios(true);
}

/** Cambia el correo del usuario (Auth + tabla) vía Edge Function. Solo admin. */
export async function cambiarEmailUsuario(userId: string, email: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke<
    { ok: true; email: string } | { error: string }
  >('actualizar-email', { body: { user_id: userId, email } });
  if (error) {
    // «Failed to fetch» (14/10/2026): la función puede haber hecho el cambio y la respuesta
    // perderse en el camino (red lenta, conexión cortada). Antes de dar error se mira la ficha.
    const emailNorm = email.trim().toLowerCase();
    if ((error as { name?: string }).name === 'FunctionsFetchError' || /failed to fetch|network/i.test(String((error as Error).message ?? ''))) {
      const { data: fila } = await supabase.from(TABLE).select('email').eq('id', userId).maybeSingle();
      if ((fila?.email ?? '').toLowerCase() === emailNorm) return emailNorm;
      throw new Error('No hubo respuesta del servidor y el correo no cambió. Revisa la conexión e inténtalo de nuevo.');
    }
    throw new Error(await mensajeErrorFuncion(error, 'Error al cambiar el correo'));
  }
  if (!data || 'error' in data) throw new Error((data && 'error' in data && data.error) || 'Respuesta inválida');
  void cargarDirectorioUsuarios(true);
  return data.email;
}

/** Llama a la Edge Function resetear-clave (vuelve a «gt-2026»). Devuelve la clave. */
export async function resetearClave(userId: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke<
    { ok: true; clave_temporal: string } | { error: string }
  >('resetear-clave', { body: { user_id: userId } });
  if (error) throw new Error(await mensajeErrorFuncion(error, 'Error al resetear'));
  if (!data || 'error' in data) throw new Error((data && 'error' in data && data.error) || 'Respuesta inválida');
  return data.clave_temporal;
}

export async function setEstadoUsuario(id: string, estado: 'activo' | 'inactivo'): Promise<void> {
  const { error } = await supabase.from(TABLE).update({ estado }).eq('id', id);
  if (error) throw error;
}

/**
 * Archiva un usuario: deja de aparecer en la lista principal de Usuarios. No se borra
 * nada (sus órdenes, salidas e historial siguen mostrando su nombre). La base exige que
 * esté `inactivo` (restricción `usuarios_archivado_solo_inactivo`) y que quien archiva
 * sea administrador (trigger de guardia), igual que para deshabilitar.
 */
export async function archivarUsuario(id: string): Promise<void> {
  const { error } = await supabase
    .from(TABLE)
    .update({ archivado_en: new Date().toISOString() })
    .eq('id', id)
    .eq('estado', 'inactivo');
  if (error) throw error;
}

/** Restaura un archivado: vuelve a la lista como DESHABILITADO. Habilitarlo es un paso aparte. */
export async function restaurarUsuario(id: string): Promise<void> {
  const { error } = await supabase.from(TABLE).update({ archivado_en: null }).eq('id', id);
  if (error) throw error;
}

/**
 * Desbloquea un usuario que llegó al límite de 3 intentos de clave fallidos.
 * Solo un admin (validado en la RPC `admin_desbloquear_usuario`). Además de quitar el
 * bloqueo y reiniciar el contador, deja `must_change_password=true` y RESETEA la clave a
 * la inicial «gt-2026» (edge function): el usuario entra con ella y debe cambiarla.
 * Devuelve esa clave para mostrársela al admin.
 */
export async function desbloquearUsuario(id: string): Promise<string> {
  const { error } = await supabase.rpc('admin_desbloquear_usuario', { p_user_id: id });
  if (error) throw error;
  // La clave se olvidó (por eso se bloqueó): vuelve a la inicial para que pueda reingresar.
  return resetearClave(id);
}

/** Cambia la clave del usuario logueado y desactiva el flag must_change_password.
 *  El flag se limpia vía RPC `clear_must_change_password` (SECURITY DEFINER) porque
 *  las políticas RLS de `usuarios` no permiten que un usuario actualice su propia
 *  fila directamente — un UPDATE plano se rechazaba en silencio. */
export async function cambiarMiClave(nuevaClave: string): Promise<void> {
  const { error: pwErr } = await supabase.auth.updateUser({ password: nuevaClave });
  if (pwErr) throw new Error(mensajeClaveEnEspanol(pwErr.message));
  const { data, error: rpcErr } = await supabase.rpc('clear_must_change_password');
  if (rpcErr) {
    throw new Error(`Clave actualizada pero no se pudo limpiar la bandera de cambio obligatorio: ${rpcErr.message}`);
  }
  if (data === false) {
    throw new Error('No se encontró la ficha del usuario en el sistema para limpiar la bandera.');
  }
}
