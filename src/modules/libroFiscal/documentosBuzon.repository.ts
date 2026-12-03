import { supabase } from '@/shared/lib/supabase';
import { errorRetencion } from './erroresRetencion';
import { aFacturaResumen, type FacturaResumen } from './facturasResumen.repository';

/** Enlace usado también por el registro del buzón; no depende del N° de factura, que es opcional. */
export const referenciaBuzon = (id: string) => `Procedente de Buzón Móvil (ID: ${id})`;

export async function documentosDeBuzon(ids: string[]): Promise<Map<string, FacturaResumen>> {
  const out = new Map<string, FacturaResumen>();
  if (!ids.length) return out;
  // Consultar en grupos pequeños para no exceder el largo de la URL de PostgREST.
  for (let i = 0; i < ids.length; i += 40) {
    const grupo = ids.slice(i, i + 40);
    if (grupo.some((id) => !/^[a-zA-Z0-9-]+$/.test(id))) throw new Error('La referencia de la factura del buzón no es válida.');
    const { data: docs, error } = await supabase.from('retencion_documentos').select('id, nota')
      .eq('rol', 'practicada').or(grupo.map((id) => `nota.like."*${referenciaBuzon(id)}*"`).join(','));
    if (error) throw errorRetencion(error, 'No se pudieron leer los documentos del buzón.');
    if (!docs?.length) continue;
    const { data, error: err } = await supabase.from('retencion_facturas_resumen').select('*').in('documento_id', docs.map((d) => d.id));
    if (err) throw errorRetencion(err, 'No se pudieron leer las decisiones de las facturas del buzón.');
    for (const d of docs) {
      const id = grupo.find((id) => String(d.nota ?? '').includes(referenciaBuzon(id)));
      const resumen = data?.find((r) => r.documento_id === d.id);
      if (id && resumen) out.set(id, aFacturaResumen(resumen));
    }
  }
  return out;
}
