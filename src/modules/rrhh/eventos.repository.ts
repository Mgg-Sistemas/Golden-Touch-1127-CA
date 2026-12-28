/* ============================================================
   Golden Touch · RRHH · Administrativo (Fase 3)
   Vacaciones, permisos, utilidades/aguinaldos y notas del historial
   laboral por persona. (Sin prestaciones sociales.)
   ============================================================ */
import { supabase } from '@/shared/lib/supabase';
import type { RrhhEvento } from '@/shared/lib/types';

const TABLE = 'rrhh_eventos';

export async function listEventos(personalId?: string, tipo?: RrhhEvento['tipo'], resumenPermisos = false): Promise<RrhhEvento[]> {
  const campos = resumenPermisos ? 'id,personal_id,tipo,fecha_desde,fecha_hasta,dias,descripcion,estado,created_at,control_permiso' : '*';
  const filas: RrhhEvento[] = [];
  const pagina = 500;
  for (let desde = 0; ; desde += pagina) {
    let q = supabase.from(TABLE).select(campos).order('created_at', { ascending: false }).order('id');
    if (personalId) q = q.eq('personal_id', personalId);
    if (tipo) q = q.eq('tipo', tipo);
    const { data, error } = await q.range(desde, desde + pagina - 1);
    if (error) throw error;
    filas.push(...((data ?? []) as unknown as RrhhEvento[]));
    if ((data?.length ?? 0) < pagina) return filas;
  }
}

export interface EventoInput {
  personal_id: string;
  tipo: RrhhEvento['tipo'];
  estado?: 'solicitada';
  fecha_desde?: string | null;
  fecha_hasta?: string | null;
  dias?: number | null;
  control_permiso?: RrhhEvento['control_permiso'];
  monto?: number | null;
  descripcion?: string | null;
}

export async function crearEvento(input: EventoInput, actorEmail?: string, actorName?: string | null): Promise<RrhhEvento> {
  if (!input.personal_id) throw new Error('Indica a quién corresponde.');
  const { data, error } = await supabase.from(TABLE).insert({
    personal_id: input.personal_id,
    tipo: input.tipo,
    ...(input.tipo === 'vacacion' && input.estado ? { estado: input.estado } : {}),
    fecha_desde: input.fecha_desde || null,
    fecha_hasta: input.fecha_hasta || null,
    dias: input.dias != null ? Number(input.dias) : null,
    ...(input.control_permiso ? { control_permiso: input.control_permiso } : {}),
    monto: input.monto != null ? Math.round(Number(input.monto) * 100) / 100 : null,
    descripcion: input.descripcion?.trim() || null,
    creado_por: actorEmail ?? null,
    actor_name: actorName ?? null,
  }).select('*').single();
  if (error) throw error;
  return data as RrhhEvento;
}

export async function eliminarEvento(id: string): Promise<void> {
  const { data, error } = await supabase.from(TABLE).delete().eq('id', id).select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw new Error('No se pudo eliminar: sin permiso o ya no existía.');
}

/** Marca una vacación como procesada (ya enviada a Tesorería) y guarda el renglón. */
export async function marcarVacacionProcesada(id: string, renglonId: string): Promise<void> {
  const { error } = await supabase.from(TABLE).update({ procesada: true, estado: 'procesada', nomina_renglon_id: renglonId }).eq('id', id);
  if (error) throw error;
}
