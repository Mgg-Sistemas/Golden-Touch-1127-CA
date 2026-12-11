import { supabase } from '@/shared/lib/supabase';
import { todasLasFilas } from '@/shared/lib/todasLasFilas';
import type { DatosJornadaMaquinaria, DocumentoJornada, EquipoJornada, HistoricoJornada, LecturaJornada } from './reporteDiarioMaquinaria';
import type { MantenimientoMaquinaria } from './maquinariaMant.repository';
import type { EventoEstado, LavadoEquipo, OrdenServicio } from './flota.repository';

export function rangoJornadaMaquinaria(fecha: string): { desde: string; hasta: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new Error('Selecciona una fecha válida.');
  const inicio = new Date(`${fecha}T00:00:00-04:00`);
  if (!Number.isFinite(inicio.getTime()) || inicio.toISOString().slice(0, 10) !== fecha) throw new Error('Selecciona una fecha válida.');
  return { desde: inicio.toISOString(), hasta: new Date(inicio.getTime() + 86400000).toISOString() };
}

export async function cargarJornadaMaquinaria(fecha: string): Promise<DatosJornadaMaquinaria> {
  const { desde, hasta } = rangoJornadaMaquinaria(fecha);
  async function leer<T>(tabla: string, rotulo: string, campo?: string, columnas = '*'): Promise<T[]> {
    try {
      return await todasLasFilas<T>((inicio, fin) => {
        let q = supabase.from(tabla).select(columnas).order('id');
        if (campo) q = q.gte(campo, desde).lt(campo, hasta);
        return q.range(inicio, fin) as unknown as PromiseLike<{ data: T[] | null; error: import('@supabase/supabase-js').PostgrestError | null }>;
      });
    } catch (e) {
      const mensaje = e && typeof e === 'object' && 'message' in e ? String(e.message) : 'Revisa la conexión y tus permisos.';
      throw new Error(`No se pudo cargar ${rotulo}. ${mensaje}`);
    }
  }
  const [equipos, mantenimientos, estados, lavados, lecturas, creadas, cerradas, modificadas, documentosCargados, documentosEditados, histCreados, histEditados] = await Promise.all([
    leer<EquipoJornada>('maquinaria_equipos', 'el catálogo de equipos', undefined, 'id,equipo,placa,tipo,clase,propietario,created_at,created_by,updated_at'),
    leer<MantenimientoMaquinaria>('maquinaria_mantenimientos', 'los mantenimientos de la jornada', 'created_at'),
    leer<EventoEstado>('maquinaria_estado_eventos', 'los cambios de estado de la jornada', 'created_at'),
    leer<LavadoEquipo>('maquinaria_lavados', 'los lavados de la jornada', 'created_at'),
    // Solo lecturas propias: la vista unificada vuelve a incluir las de mantenimiento y combustible.
    leer<LecturaJornada>('maquinaria_lecturas', 'las lecturas de la jornada', 'created_at'),
    leer<OrdenServicio>('maquinaria_ordenes_servicio', 'las órdenes creadas', 'created_at'),
    leer<OrdenServicio>('maquinaria_ordenes_servicio', 'las órdenes cerradas', 'cerrada_at'),
    leer<OrdenServicio>('maquinaria_ordenes_servicio', 'las órdenes actualizadas', 'updated_at'),
    leer<DocumentoJornada>('maquinaria_documentos', 'los documentos cargados', 'created_at', 'id,equipo_id,created_at,updated_at'),
    leer<DocumentoJornada>('maquinaria_documentos', 'los documentos actualizados', 'updated_at', 'id,equipo_id,created_at,updated_at'),
    // Los históricos viven en su propia tabla: se informan el día en que se cargan o editan y muestran su fecha real.
    // La edición se lee de `editado_en` (acción de una persona), no de `updated_at`,
    // que también se mueve al re-sincronizar correlativos.
    leer<HistoricoJornada>('maquinaria_bitacora_historicos', 'los históricos cargados', 'created_at',
      'id,tipo_reporte,equipo_id,fecha,created_at,updated_at,editado_en,editado_por,editado_por_nombre,codigo,tipo_mantenimiento,servicio_realizado,taller_o_mecanico,proveedor,costo,moneda,horometro,kilometraje,notas,created_by,actor_name,items'),
    leer<HistoricoJornada>('maquinaria_bitacora_historicos', 'los históricos actualizados', 'editado_en',
      'id,tipo_reporte,equipo_id,fecha,created_at,updated_at,editado_en,editado_por,editado_por_nombre,codigo,tipo_mantenimiento,servicio_realizado,taller_o_mecanico,proveedor,costo,moneda,horometro,kilometraje,notas,created_by,actor_name,items'),
  ]);
  const ordenes = [...new Map([...creadas, ...cerradas, ...modificadas].map((o) => [o.id, o])).values()];
  const documentos = [...new Map([...documentosCargados, ...documentosEditados].map((d) => [d.id, d])).values()];
  const historicos = [...new Map([...histCreados, ...histEditados].map((h) => [h.id, h])).values()];
  return { equipos, mantenimientos, estados, lavados, lecturas, ordenes, documentos, historicos };
}
