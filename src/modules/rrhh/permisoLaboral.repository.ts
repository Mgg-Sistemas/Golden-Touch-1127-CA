/* ============================================================
   Golden Touch · RRHH · Repositorio de Solicitud de Permiso Laboral
   ============================================================ */
import { supabase } from '@/shared/lib/supabase';
import type { AdjuntoPermisoLaboral, RrhhEvento, SolicitudPermisoLaboral } from '@/shared/lib/types';
export type { AdjuntoPermisoLaboral };
import { crearEvento } from './eventos.repository';
import { diasInclusivePermiso } from './permisoLaboral';

export async function guardarSolicitudPermiso(params: {
  eventoId?: string | null;
  personalId: string;
  empresa?: string;
  solicitud: SolicitudPermisoLaboral;
  actor: string;
  actorName: string | null;
}): Promise<RrhhEvento> {
  const { eventoId, personalId, solicitud, actor, actorName } = params;
  const dias = diasInclusivePermiso(solicitud.fecha_inicio, solicitud.fecha_fin);
  const descripcion = solicitud.motivo?.trim() || 'Permiso laboral';

  if (eventoId) {
    const { data, error } = await supabase
      .from('rrhh_eventos')
      .update({
        fecha_desde: solicitud.fecha_inicio || null,
        fecha_hasta: solicitud.fecha_fin || null,
        dias,
        descripcion,
      })
      .eq('id', eventoId)
      .select('*')
      .single();
    if (error) throw error;
    return data as RrhhEvento;
  }

  return crearEvento(
    {
      personal_id: personalId,
      tipo: 'permiso',
      fecha_desde: solicitud.fecha_inicio || null,
      fecha_hasta: solicitud.fecha_fin || null,
      dias,
      descripcion,
    },
    actor,
    actorName,
  );
}

export async function agregarAdjuntosPermiso(
  _eventoId: string,
  _files: File[],
  _existentes: AdjuntoPermisoLaboral[],
): Promise<AdjuntoPermisoLaboral[]> {
  return _existentes;
}

export async function urlArchivoPermiso(_path: string): Promise<string | undefined> {
  return undefined;
}
