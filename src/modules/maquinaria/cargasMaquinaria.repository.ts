/* ============================================================
   Golden Touch · Control de Maquinaria · Repositorio de Cargas
   Consulta documentos de equipos, mantenimientos/bitácora y fotos
   de órdenes de servicio junto con el catálogo de máquinas.
   ============================================================ */

import { supabase } from '@/shared/lib/supabase';
import { resolverQuien } from '@/shared/lib/directorioUsuarios';
import {
  construirCargasMaquinaria,
  type CargaMaquinariaRow,
  type OrdenServicioMin,
} from './cargasMaquinaria';
import type { MaquinariaEquipo } from './maquinariaEquipos.repository';
import type { DocumentoEquipo } from './maquinariaDocumentos.repository';
import type { MantenimientoMaquinaria } from './maquinariaMant.repository';
import type { FotoOrden } from './osFotos.repository';
import type { HistoricoBitacoraCrudo } from './reporteDinamicoBitacora';

export async function cargarTodasLasCargasMaquinaria(): Promise<CargaMaquinariaRow[]> {
  const [quien, eqRes, docRes, mantRes, osFotoRes, osRes, histRes] = await Promise.all([
    resolverQuien(),
    supabase
      .from('maquinaria_equipos')
      .select('id, equipo, marca, modelo, placa, serial, propietario, ubicacion'),
    supabase
      .from('maquinaria_documentos')
      .select('id, equipo_id, espacio, nombre, path, archivo, content_type, tamano, subido_por, subido_por_nombre, created_at, updated_at')
      .order('created_at', { ascending: false })
      .limit(4000),
    supabase
      .from('maquinaria_mantenimientos')
      .select('id, equipo_id, fecha, tipo, tipos, pieza, trabajo, mecanico, observacion, numero_factura, fotos, created_by, actor_name, created_at')
      .order('created_at', { ascending: false })
      .limit(4000),
    supabase
      .from('maquinaria_os_fotos')
      .select('id, orden_id, path, nombre, orden, content_type, tamano, subido_por, subido_por_nombre, created_at')
      .order('created_at', { ascending: false })
      .limit(4000),
    supabase
      .from('maquinaria_ordenes_servicio')
      .select('id, codigo, equipo_id')
      .limit(4000),
    supabase
      .from('maquinaria_bitacora_historicos')
      .select('id, tipo_reporte, codigo, equipo_id, fecha, servicio_realizado, taller_o_mecanico, proveedor, numero_factura, factura_path, factura_nombre, created_by, actor_name, created_at, updated_at')
      .order('created_at', { ascending: false })
      .limit(4000),
  ]);

  if (eqRes.error) throw eqRes.error;
  if (docRes.error) throw docRes.error;
  if (mantRes.error) throw mantRes.error;
  if (osFotoRes.error) throw osFotoRes.error;
  if (osRes.error) throw osRes.error;

  return construirCargasMaquinaria({
    equipos: (eqRes.data ?? []) as MaquinariaEquipo[],
    documentos: (docRes.data ?? []) as DocumentoEquipo[],
    mantenimientos: (mantRes.data ?? []) as MantenimientoMaquinaria[],
    osFotos: (osFotoRes.data ?? []) as FotoOrden[],
    ordenesServicio: (osRes.data ?? []) as OrdenServicioMin[],
    historicos: histRes.error ? [] : ((histRes.data ?? []) as unknown as HistoricoBitacoraCrudo[]),
    resolverUsuario: (uid, nombreFallback) => {
      const n = (nombreFallback ?? '').trim();
      if (n && !/^[0-9a-f]{8}-/i.test(n)) return n;
      return quien(nombreFallback || uid) || 'Usuario';
    },
  });
}
