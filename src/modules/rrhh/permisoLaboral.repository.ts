/* ============================================================
   Golden Touch · RRHH · Repositorio de Solicitud de Permiso Laboral
   ============================================================ */
import { supabase } from '@/shared/lib/supabase';
import type { AdjuntoPermisoLaboral, RrhhEvento, SolicitudPermisoLaboral } from '@/shared/lib/types';
import { crearEvento } from './eventos.repository';
import { diasInclusivePermiso } from './permisoLaboral';

export type { AdjuntoPermisoLaboral };

const BUCKET_ADJUNTOS = 'personal-documentos';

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
  eventoId: string,
  files: File[],
  existentes: AdjuntoPermisoLaboral[],
): Promise<AdjuntoPermisoLaboral[]> {
  const subidos: AdjuntoPermisoLaboral[] = [];
  for (const file of files) {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]+/g, '_');
    const path = `permisos/${eventoId}/${Date.now()}_${safeName}`;
    const { error: upErr } = await supabase.storage
      .from(BUCKET_ADJUNTOS)
      .upload(path, file, { contentType: file.type || undefined, upsert: false });
    if (!upErr) {
      subidos.push({
        path,
        filename: file.name,
        size: file.size,
        type: file.type || null,
      });
    }
  }
  const todos = [...existentes, ...subidos];
  if (subidos.length > 0) {
    await supabase.from('rrhh_eventos').update({ adjuntos: todos }).eq('id', eventoId).then(() => {}, () => {});
  }
  return todos;
}

export async function urlArchivoPermiso(path: string): Promise<string | undefined> {
  if (!path) return undefined;
  const { data } = await supabase.storage.from(BUCKET_ADJUNTOS).createSignedUrl(path, 3600);
  return data?.signedUrl ?? undefined;
}
