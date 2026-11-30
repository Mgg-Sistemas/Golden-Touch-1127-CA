import { useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '@/shared/lib/supabase';

/** Los roles son dinámicos (custom_roles). Se exporta como string para no restringir nuevos valores. */
export type Role = string;

export interface AppUser {
  id: string;
  email: string;
  nombre: string;
  apellido?: string | null;
  role: Role;
  ci?: string | null;
  estado?: string | null;
  departamento?: string | null;
}

export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      if (data?.session) setSession(data.session);
      setLoading(false);
    }).catch(() => {
      if (mounted) setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (!mounted) return;
      // Al cambiar de pestaña y volver, Supabase refresca el token y emite eventos
      // (TOKEN_REFRESHED / SIGNED_IN) con un objeto `session` NUEVO del MISMO usuario.
      // Si cambiáramos la referencia, todo el árbol re-renderiza (y según el consumidor
      // se remonta, cerrando el modal abierto). Reglas:
      //  · SIGNED_OUT → null (cierre real de sesión).
      //  · sesión nula que NO es signout → la ignoramos (null transitorio del refresh):
      //    así ProtectedRoute no redirige a /login y no se desmonta /app.
      //  · mismo usuario con mismo access_token → mantenemos la referencia previa (sin re-render).
      //  · token refrescado / usuario distinto / primer login → actualizamos.
      setSession((prev) => {
        if (event === 'SIGNED_OUT') return null;
        if (!s) return prev;
        if (prev && prev.user?.id === s.user?.id && prev.access_token === s.access_token) return prev;
        return s;
      });
      if (s || event === 'SIGNED_OUT') setLoading(false);
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  return { session, loading, user: session?.user ?? null };
}

export async function signIn(email: string, password: string) {
  return supabase.auth.signInWithPassword({ email, password });
}

/* ─────────── Bloqueo por intentos fallidos (3 strikes) ───────────
   El login usa Supabase Auth: una clave incorrecta NO autentica, así que el conteo
   de intentos vive en `usuarios` y se maneja con RPCs (SECURITY DEFINER). A los 3
   intentos la cuenta queda `bloqueada` y solo el administrador la desbloquea (lo que
   además fuerza el cambio de clave en el próximo ingreso). */

/** ¿La cuenta de ese correo está bloqueada? (se consulta ANTES de intentar el login). */
export async function estaBloqueado(email: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('auth_estado_bloqueo', { p_email: email });
  if (error) throw error;
  return Boolean(data);
}

/** ¿La cuenta de ese correo está inhabilitada (estado <> 'activo')? Se consulta ANTES del
 *  login para no crear siquiera la sesión de un usuario deshabilitado. En el servidor,
 *  `is_operativo()`/`is_admin()` ya bloquean toda escritura de una cuenta inactiva. */
export async function estaInhabilitado(email: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('auth_estado_inhabilitado', { p_email: email });
  if (error) throw error;
  return Boolean(data);
}

export interface ResultadoFallo {
  bloqueado: boolean;
  intentos: number;
  restantes: number;
}

/** Registra un intento fallido; si llega a 3 bloquea. Devuelve los intentos restantes. */
export async function registrarFalloLogin(email: string): Promise<ResultadoFallo> {
  const { data, error } = await supabase.rpc('auth_fallo_login', { p_email: email });
  if (error) throw error;
  const r = (data ?? {}) as Partial<ResultadoFallo>;
  return { bloqueado: Boolean(r.bloqueado), intentos: Number(r.intentos ?? 0), restantes: Number(r.restantes ?? 0) };
}

/** Reinicia el contador de intentos del usuario recién autenticado. */
export async function resetIntentosLogin(): Promise<void> {
  await supabase.rpc('auth_reset_intentos');
}

export async function signOut(opts?: { scope?: 'global' | 'local' | 'others' }) {
  return supabase.auth.signOut(opts);
}

export async function getAppUser(user: User): Promise<AppUser | null> {
  const { data, error } = await supabase
    .from('usuarios')
    .select('id, email, nombre, apellido, role, ci, estado, departamento')
    .eq('id', user.id)
    .single();

  if (error) return null;
  return data as AppUser;
}
