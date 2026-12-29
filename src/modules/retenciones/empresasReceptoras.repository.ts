/* ============================================================
   Golden Touch · Retenciones · Empresas receptoras (Multi-Empresa)

   Las empresas que reciben las facturas del buzón y su ficha fiscal
   (RIF, domicilio, municipio, licencia, régimen de agente IVA/ISLR).

   Todo se lee y se guarda en la base (retencion_empresas_receptoras):
   no hay empresas de fábrica ni copia en el navegador. Si la base no
   guarda, se avisa con el motivo.
   ============================================================ */

import { supabase } from '@/shared/lib/supabase';
import { rifEmpresaParaGuardar } from '@/modules/libroFiscal/parametrosEmpresa';
import { errorRetencion } from '@/modules/libroFiscal/erroresRetencion';
import { columnaDisponible } from '@/modules/libroFiscal/disponibilidad';
import { errorPorcentajesIva } from '@/modules/libroFiscal/retencionesFiscal.repository';
import { hoyVenezuela } from '@/shared/lib/rangosFecha';

const TABLA = 'retencion_empresas_receptoras';
const CLAVE_CONFIG_RETENCIONES = 'retenciones.parametros';

// Caché en memoria para respuesta instantánea, offline y pruebas unitarias
const logosMemoriaCache: Record<string, string> = {};

/**
 * Lee el mapa de logos por empresa guardados en la configuración persistente del módulo.
 */
export async function obtenerLogosConfig(): Promise<Record<string, string>> {
  try {
    const { data } = await supabase.from('config').select('value').eq('key', CLAVE_CONFIG_RETENCIONES).maybeSingle();
    const val = (data?.value as Record<string, unknown>) || {};
    const deDb = (val.logos_empresas as Record<string, string>) || {};
    return { ...logosMemoriaCache, ...deDb };
  } catch {
    return { ...logosMemoriaCache };
  }
}

/**
 * Guarda o elimina el logo de una empresa en la configuración persistente.
 */
export async function guardarLogoEnConfig(
  id?: string | null,
  clave?: string | null,
  rif?: string | null,
  logoUrl?: string | null,
): Promise<void> {
  if (logoUrl) {
    if (id) {
      logosMemoriaCache[id] = logoUrl;
      logosMemoriaCache[id.trim().toLowerCase()] = logoUrl;
    }
    if (clave) {
      logosMemoriaCache[clave] = logoUrl;
      logosMemoriaCache[clave.trim().toLowerCase()] = logoUrl;
    }
    if (rif) {
      const rifLimpio = rif.replace(/[^A-Za-z0-9]/g, '').toLowerCase();
      if (rifLimpio) logosMemoriaCache[rifLimpio] = logoUrl;
    }
  } else {
    if (id) {
      delete logosMemoriaCache[id];
      delete logosMemoriaCache[id.trim().toLowerCase()];
    }
    if (clave) {
      delete logosMemoriaCache[clave];
      delete logosMemoriaCache[clave.trim().toLowerCase()];
    }
    if (rif) {
      const rifLimpio = rif.replace(/[^A-Za-z0-9]/g, '').toLowerCase();
      if (rifLimpio) delete logosMemoriaCache[rifLimpio];
    }
  }

  try {
    const { data } = await supabase.from('config').select('value').eq('key', CLAVE_CONFIG_RETENCIONES).maybeSingle();
    const val = (data?.value as Record<string, unknown>) || {};
    const logosMap = { ...((val.logos_empresas as Record<string, string>) || {}) };

    if (logoUrl) {
      if (id) logosMap[id] = logoUrl;
      if (clave) logosMap[clave] = logoUrl;
      if (rif) {
        const rifLimpio = rif.replace(/[^A-Za-z0-9]/g, '').toLowerCase();
        if (rifLimpio) logosMap[rifLimpio] = logoUrl;
      }
    } else {
      if (id) delete logosMap[id];
      if (clave) delete logosMap[clave];
      if (rif) {
        const rifLimpio = rif.replace(/[^A-Za-z0-9]/g, '').toLowerCase();
        if (rifLimpio) delete logosMap[rifLimpio];
      }
    }

    await supabase.from('config').upsert(
      {
        key: CLAVE_CONFIG_RETENCIONES,
        value: {
          ...val,
          logos_empresas: logosMap,
        },
      },
      { onConflict: 'key' }
    );
  } catch {
    // best-effort
  }
}

/**
 * Sube una imagen de logo para una empresa receptora.
 * Soporta almacenamiento en bucket 'retenciones-logos' y fallback directo a DataURL base64.
 */
export async function subirLogoEmpresaReceptora(
  empresaId: string,
  archivo: File,
): Promise<string> {
  if (archivo.size > 2 * 1024 * 1024) {
    throw new Error('El logo debe ser de hasta 2 MB.');
  }
  const ext = archivo.name.split('.').pop()?.toLowerCase() || 'png';
  const ruta = `empresas/${empresaId}/logo_${Date.now()}.${ext}`;

  try {
    const { error: errSubida } = await supabase.storage
      .from('retenciones-logos')
      .upload(ruta, archivo, { upsert: true, contentType: archivo.type });
    if (!errSubida) {
      const { data: pubData } = supabase.storage.from('retenciones-logos').getPublicUrl(ruta);
      if (pubData?.publicUrl) {
        return pubData.publicUrl;
      }
    }
  } catch {
    /* fallback seguro */
  }

  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('No se pudo procesar la imagen del logo.'));
    reader.readAsDataURL(archivo);
  });
}

/**
 * Obtiene el logo propio correspondiente a una empresa receptora (NO-GT).
 * Busca en la ficha de retencion_empresas_receptoras, en config y en los logos institucionales de public/.
 * Si la empresa no tiene logo, retorna null (nunca devuelve el de Golden Touch).
 */
export async function obtenerLogoEmpresaReceptora(empresaIdOClave?: string | null): Promise<string | null> {
  if (!empresaIdOClave) return null;
  const idNorm = empresaIdOClave.trim().toLowerCase();
  if (idNorm === 'empresa-golden-touch' || idNorm === 'golden_touch' || idNorm === 'gt') {
    return null; // Golden Touch usa su propio flujo institucional
  }

  try {
    // 1. Intentar buscar en config['retenciones.parametros'].logos_empresas
    const logosMap = await obtenerLogosConfig().catch(() => ({} as Record<string, string>));
    if (logosMap[empresaIdOClave]) return logosMap[empresaIdOClave];
    if (logosMap[idNorm]) return logosMap[idNorm];

    // 2. Intentar buscar en la base de datos (retencion_empresas_receptoras)
    const { data: emps } = await supabase
      .from(TABLA)
      .select('id, clave, rif, logo_url')
      .or(`id.eq.${empresaIdOClave},clave.eq.${empresaIdOClave},rif.ilike.%${empresaIdOClave}%`)
      .limit(1);

    if (emps && emps.length > 0) {
      const empRow = emps[0] as Record<string, unknown>;
      if (empRow.logo_url && typeof empRow.logo_url === 'string') {
        return empRow.logo_url;
      }
      if (empRow.id && logosMap[String(empRow.id)]) return logosMap[String(empRow.id)];
      if (empRow.clave && logosMap[String(empRow.clave)]) return logosMap[String(empRow.clave)];
      if (empRow.rif) {
        const rClean = String(empRow.rif).replace(/[^A-Za-z0-9]/g, '').toLowerCase();
        if (logosMap[rClean]) return logosMap[rClean];
      }
    }

    // 3. Fallback de logos locales en public/ (ej. MTO -> Logo MTO.png)
    const clave = emps?.[0]?.clave ? String(emps[0].clave) : empresaIdOClave;
    const { loadLogoPdfEmpresa } = await import('@/shared/lib/pdfLogo');
    const logoLocal = await loadLogoPdfEmpresa(clave).catch(() => null);
    if (logoLocal && !logoLocal.includes('Golden Touch')) {
      return logoLocal;
    }
  } catch {
    // fallback seguro
  }
  return null;
}

export interface ElementoDigitalVersion {
  ruta: string;
  nombreArchivo?: string | null;
  desde: string;
  firmante?: string | null;
  motivo?: string | null;
  actualizadoEn?: string | null;
}

export interface FichaElementosDigitalesEmpresa {
  logo?: ElementoDigitalVersion | null;
  firma?: ElementoDigitalVersion | null;
  sello?: ElementoDigitalVersion | null;
}

/**
 * Obtiene los elementos digitales (logo, firma y sello) configurados para una empresa receptora.
 * Si no los tiene, retorna null en cada campo (nunca los de Golden Touch).
 */
export async function obtenerFichaElementosDigitales(empresaIdOClave: string): Promise<FichaElementosDigitalesEmpresa> {
  const vacio: FichaElementosDigitalesEmpresa = { logo: null, firma: null, sello: null };
  if (!empresaIdOClave) return vacio;
  const idNorm = empresaIdOClave.trim().toLowerCase();
  if (idNorm === 'empresa-golden-touch' || idNorm === 'golden_touch' || idNorm === 'gt') {
    return vacio;
  }

  let match: FichaElementosDigitalesEmpresa | undefined;
  try {
    const { data } = await supabase.from('config').select('value').eq('key', CLAVE_CONFIG_RETENCIONES).maybeSingle();
    const val = (data?.value as Record<string, unknown>) || {};
    const elementosMap = (val.elementos_empresas as Record<string, FichaElementosDigitalesEmpresa>) || {};

    match = elementosMap[empresaIdOClave] || elementosMap[idNorm];

    if (!match) {
      const { data: emps } = await supabase
        .from(TABLA)
        .select('id, clave, rif, logo_url')
        .or(`id.eq.${empresaIdOClave},clave.eq.${empresaIdOClave},rif.ilike.%${empresaIdOClave}%`)
        .limit(1);

      const emp = emps?.[0];
      if (emp) {
        if (emp.id && elementosMap[String(emp.id)]) match = elementosMap[String(emp.id)];
        if (!match && emp.clave && elementosMap[String(emp.clave)]) match = elementosMap[String(emp.clave)];
        if (!match && emp.rif) {
          const rClean = String(emp.rif).replace(/[^A-Za-z0-9]/g, '').toLowerCase();
          if (elementosMap[rClean]) match = elementosMap[rClean];
        }
      }
    }

  } catch { /* El logo propio puede estar disponible en memoria aunque falle la lectura de configuración. */ }

  const res: FichaElementosDigitalesEmpresa = {
    logo: match?.logo ?? null,
    firma: match?.firma ?? null,
    sello: match?.sello ?? null,
  };

  if (!res.logo) {
    const logoUrl = await obtenerLogoEmpresaReceptora(empresaIdOClave).catch(() => null);
    if (logoUrl) {
      res.logo = {
        ruta: logoUrl,
        desde: '2026-01-01',
        nombreArchivo: 'logo.png',
      };
    }
  }

  return res;
}

/**
 * Guarda o actualiza un elemento digital (logo, firma o sello) para una empresa receptora.
 */
export async function guardarElementoDigitalEmpresa(
  empresaId: string,
  tipo: 'logo' | 'firma' | 'sello',
  archivo: File,
  desde: string,
  opciones: { firmante?: string | null; motivo?: string | null } = {},
): Promise<ElementoDigitalVersion> {
  if (archivo.size > 2 * 1024 * 1024) {
    throw new Error('La imagen debe ser de hasta 2 MB.');
  }

  const ext = archivo.name.split('.').pop()?.toLowerCase() || 'png';
  const rutaStorage = `empresas/${empresaId}/${tipo}_${Date.now()}.${ext}`;
  let rutaFinal: string | null = null;

  try {
    const { error: errSubida } = await supabase.storage
      .from('retenciones-logos')
      .upload(rutaStorage, archivo, { upsert: true, contentType: archivo.type });
    if (!errSubida) {
      const { data: pubData } = supabase.storage.from('retenciones-logos').getPublicUrl(rutaStorage);
      if (pubData?.publicUrl) {
        rutaFinal = pubData.publicUrl;
      }
    }
  } catch {
    // fallback seguro
  }

  if (!rutaFinal) {
    rutaFinal = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error('No se pudo procesar el archivo.'));
      reader.readAsDataURL(archivo);
    });
  }

  const version: ElementoDigitalVersion = {
    ruta: rutaFinal,
    nombreArchivo: archivo.name,
    desde: desde || hoyVenezuela(),
    firmante: tipo === 'firma' ? opciones.firmante?.trim() || null : null,
    motivo: opciones.motivo?.trim() || null,
    actualizadoEn: new Date().toISOString(),
  };

  try {
    const { data } = await supabase.from('config').select('value').eq('key', CLAVE_CONFIG_RETENCIONES).maybeSingle();
    const val = (data?.value as Record<string, unknown>) || {};
    const elementosMap = { ...((val.elementos_empresas as Record<string, FichaElementosDigitalesEmpresa>) || {}) };
    const empActual = { ...(elementosMap[empresaId] || {}) };
    empActual[tipo] = version;
    elementosMap[empresaId] = empActual;

    const nuevoVal: Record<string, unknown> = {
      ...val,
      elementos_empresas: elementosMap,
    };

    if (tipo === 'logo') {
      const logosMap = { ...((val.logos_empresas as Record<string, string>) || {}) };
      logosMap[empresaId] = rutaFinal;
      nuevoVal.logos_empresas = logosMap;
      try {
        await supabase.from(TABLA).update({ logo_url: rutaFinal }).eq('id', empresaId);
      } catch { /* best effort */ }
    }

    await supabase.from('config').upsert({
      key: CLAVE_CONFIG_RETENCIONES,
      value: nuevoVal,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'key' });
  } catch (err) {
    console.error('Error guardando elemento digital de empresa:', err);
  }

  return version;
}

/**
 * Carga las imágenes DataURL para jsPDF de una empresa receptora.
 * Devuelve dataUrls listos para incrustar en el PDF, o null si la empresa no los tiene.
 */
export async function obtenerElementosDigitalesEmpresa(
  empresaIdOClave?: string | null,
  fechaRef = hoyVenezuela(),
): Promise<{
  logoDataUrl: string | null;
  firmaDataUrl: string | null;
  selloDataUrl: string | null;
  firmante: string | null;
}> {
  const resultado = {
    logoDataUrl: null as string | null,
    firmaDataUrl: null as string | null,
    selloDataUrl: null as string | null,
    firmante: null as string | null,
  };
  if (!empresaIdOClave) return resultado;
  const idNorm = empresaIdOClave.trim().toLowerCase();
  if (idNorm === 'empresa-golden-touch' || idNorm === 'golden_touch' || idNorm === 'gt') {
    return resultado;
  }

  const ficha = await obtenerFichaElementosDigitales(empresaIdOClave);

  if (ficha.logo?.ruta) {
    resultado.logoDataUrl = await urlADataUrlSeguro(ficha.logo.ruta).catch(() => null);
  }
  if (ficha.firma?.ruta && (!ficha.firma.desde || ficha.firma.desde <= fechaRef)) {
    resultado.firmaDataUrl = await urlADataUrlSeguro(ficha.firma.ruta).catch(() => null);
    resultado.firmante = ficha.firma.firmante || null;
  }
  if (ficha.sello?.ruta && (!ficha.sello.desde || ficha.sello.desde <= fechaRef)) {
    resultado.selloDataUrl = await urlADataUrlSeguro(ficha.sello.ruta).catch(() => null);
  }

  return resultado;
}

async function urlADataUrlSeguro(url: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith('data:')) return url;
  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/**
 * ¿La ficha de empresa trae ya los campos fiscales por empresa (F-ME1)? Se pregunta
 * por `pct_iva_especial`. Sin ellos, el editor fiscal por empresa se oculta y no se
 * intenta escribir esas columnas (degradación segura).
 */
export function fichaFiscalEmpresaDisponible(): Promise<boolean> {
  return columnaDisponible(TABLA, 'pct_iva_especial');
}

export interface EmpresaReceptora {
  id: string;
  clave: string;
  nombre: string;
  nombreCorto?: string;
  rif: string;
  colorBadge: string;
  activo: boolean;
  orden: number;

  // Ficha fiscal completa (para Retención / Impuestos)
  email?: string;
  telefono?: string;
  direccionFiscal?: string;
  municipio?: string;
  estado?: string;
  licenciaMunicipal?: string;

  // % y alícuotas de la empresa. El RÉGIMEN (qué retiene: IVA/ISLR/ISAE) NO vive acá:
  // su única fuente es L6 (Parámetros → Régimen), vía la RPC retencion_empresa_practica.
  // Los % los lee configDesdeFicha para una empresa NO-GT; su recorte definitivo es de D3.
  pctIvaGeneral?: number;
  /** % de retención de IVA al contribuyente especial (F-ME1, default 100). */
  pctIvaEspecial?: number;
  /** Alícuota del IGTF de la empresa (F-ME1, default 3). */
  pctIgtf?: number;
  /** Alícuota general del IVA para el desglose «IVA incluido» (F-ME1, default 16). */
  ivaAlicuota?: number;
  /** Alícuota del Impuesto Municipal (ISAE) de la empresa según su municipio (F-ME1, default = la global de hoy). */
  alicuotaMunicipal?: number;
  imprimirOriginalYCopia?: boolean;
  /** Designada Contribuyente Especial por el SENIAT (retiene IVA y percibe IGTF). */
  esContribuyenteEspecial?: boolean;
  /** Logo propio de la empresa (URL pública, firmado en bucket o data URL base64). */
  logoUrl?: string;
}

export type EmpresaReceptoraInput = Omit<EmpresaReceptora, 'id' | 'clave' | 'orden'> & { id?: string; clave?: string; orden?: number };

const texto = (v: unknown): string | undefined => (v == null || v === '' ? undefined : String(v));

function mapearFilaEmpresa(r: Record<string, unknown>, idx: number, logosMap?: Record<string, string>): EmpresaReceptora {
  // Modalidad de emisión: Solo Original (1 página) por defecto estándar del sistema,
  // salvo que explícitamente se guarde como true (Original y Copia).
  const impOrigCopia = r.imprimir_original_y_copia === true;
  const idStr = String(r.id);
  const claveStr = String(r.clave || r.id);
  const rifClean = r.rif ? String(r.rif).replace(/[^A-Za-z0-9]/g, '').toLowerCase() : '';
  const logoDeConfig = logosMap ? (logosMap[idStr] || logosMap[claveStr] || (rifClean ? logosMap[rifClean] : undefined)) : undefined;

  return {
    id: idStr,
    clave: claveStr,
    nombre: String(r.nombre ?? ''),
    nombreCorto: texto(r.nombre_corto),
    rif: String(r.rif ?? ''),
    colorBadge: String(r.color_badge || '#64748b'),
    activo: r.activo !== false,
    orden: Number(r.orden ?? idx + 1),
    email: texto(r.email),
    telefono: texto(r.telefono),
    direccionFiscal: texto(r.direccion_fiscal),
    municipio: texto(r.municipio),
    estado: texto(r.estado),
    licenciaMunicipal: texto(r.licencia_municipal),
    pctIvaGeneral: r.pct_iva_general != null ? Number(r.pct_iva_general) : 75,
    // Los campos fiscales de F-ME1 quedan en undefined si la base no los trae todavía:
    // así el guardado no los escribe (no rompe pre-F-ME1) y la config cae en su default.
    pctIvaEspecial: r.pct_iva_especial != null ? Number(r.pct_iva_especial) : undefined,
    pctIgtf: r.pct_igtf != null ? Number(r.pct_igtf) : undefined,
    ivaAlicuota: r.iva_alicuota != null ? Number(r.iva_alicuota) : undefined,
    alicuotaMunicipal: r.alicuota_municipal != null ? Number(r.alicuota_municipal) : undefined,
    imprimirOriginalYCopia: impOrigCopia,
    esContribuyenteEspecial: r.es_contribuyente_especial === true,
    logoUrl: texto(r.logo_url) ?? logoDeConfig,
  };
}

/** Las empresas guardadas en la base, en su orden. Sin empresas, la lista viene vacía. */
export async function listEmpresasReceptoras(): Promise<EmpresaReceptora[]> {
  const { data, error } = await supabase
    .from(TABLA)
    .select('*')
    .order('orden', { ascending: true })
    .order('nombre', { ascending: true });
  if (error) throw errorRetencion(error, 'No se pudieron leer las empresas.');

  const logosMap = await obtenerLogosConfig().catch(() => ({} as Record<string, string>));

  // Reconciliación con retencion_agente_condiciones:
  // Prevalece la condición formal vigente para hoy en la tabla de régimen
  const hoy = hoyVenezuela().slice(0, 10);
  let mapaEspecial: Map<string, boolean> | null = null;
  try {
    const { data: conds } = await supabase
      .from('retencion_agente_condiciones')
      .select('empresa_id, valor, desde, hasta')
      .eq('condicion', 'contribuyente_especial');
    if (conds && conds.length > 0) {
      mapaEspecial = new Map();
      const validas = conds
        .filter((c) => String(c.desde) <= hoy && (!c.hasta || String(c.hasta) >= hoy))
        .sort((a, b) => String(a.desde).localeCompare(String(b.desde)));
      for (const c of validas) {
        const val = c.valor === true;
        if (c.empresa_id) {
          mapaEspecial.set(String(c.empresa_id).trim().toLowerCase(), val);
        } else {
          mapaEspecial.set('empresa-golden-touch', val);
          mapaEspecial.set('golden_touch', val);
          mapaEspecial.set('null', val);
        }
      }
    }
  } catch {
    /* si la tabla no está disponible, se preserva el valor de retencion_empresas_receptoras */
  }

  return (data ?? []).map((r, idx) => {
    const emp = mapearFilaEmpresa(r as Record<string, unknown>, idx, logosMap);
    if (mapaEspecial) {
      const idClean = String(emp.id).trim().toLowerCase();
      const claveClean = String(emp.clave || '').trim().toLowerCase();
      const rifClean = (emp.rif || '').replace(/[^A-Za-z0-9]/g, '').toLowerCase();
      const esGt = idClean === 'empresa-golden-touch' || claveClean === 'golden_touch' || rifClean.includes('50129993');

      if (mapaEspecial.has(idClean)) {
        emp.esContribuyenteEspecial = mapaEspecial.get(idClean)!;
      } else if (claveClean && mapaEspecial.has(claveClean)) {
        emp.esContribuyenteEspecial = mapaEspecial.get(claveClean)!;
      } else if (rifClean && mapaEspecial.has(rifClean)) {
        emp.esContribuyenteEspecial = mapaEspecial.get(rifClean)!;
      } else if (esGt && (mapaEspecial.has('empresa-golden-touch') || mapaEspecial.has('golden_touch') || mapaEspecial.has('null'))) {
        emp.esContribuyenteEspecial = (mapaEspecial.get('empresa-golden-touch') ?? mapaEspecial.get('golden_touch') ?? mapaEspecial.get('null'))!;
      }
    }
    return emp;
  });
}

/** La clave interna de la empresa, sacada de su nombre (no se muestra en pantalla). */
export function claveDeEmpresa(nombre: string): string {
  return nombre
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 30);
}

/** Qué falta o está mal en la ficha; null si se puede guardar. */
export function faltaEnEmpresa(empresa: EmpresaReceptoraInput): string | null {
  if (!empresa.nombre?.trim()) return 'Indica el nombre (razón social) de la empresa.';
  if (!String(empresa.rif ?? '').trim()) return 'Indica el RIF de la empresa.';
  if (empresa.nombre.trim().length > 200) return 'El nombre de la empresa va hasta 200 caracteres.';
  if ((empresa.nombreCorto?.trim().length ?? 0) > 60) return 'El nombre corto de la empresa va hasta 60 caracteres.';
  const rif = rifEmpresaParaGuardar(empresa.rif);
  if (rif.error) return rif.error;
  if (rif.rif.startsWith('C')) return 'El RIF de la empresa no puede empezar por C: letra J, G, V, E o P.';
  // Los % de retención de IVA y las alícuotas van de 0 a 100 (en pantalla el IVA se elige
  // entre 75 y 100; aquí se valida el rango por si llega otro valor).
  for (const [etq, v] of [
    ['de retención de IVA', empresa.pctIvaGeneral ?? 75],
    ['de retención de IVA al contribuyente especial', empresa.pctIvaEspecial],
    ['del IGTF', empresa.pctIgtf],
    ['general del IVA', empresa.ivaAlicuota],
    ['del ISAE (municipal)', empresa.alicuotaMunicipal],
  ] as const) {
    if (v != null && (!Number.isFinite(v) || v < 0 || v > 100)) return `El % ${etq} va de 0 a 100.`;
  }
  if (empresa.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(empresa.email.trim())) return 'El correo de la empresa no es válido.';
  return null;
}

/**
 * Guarda una empresa nueva o los cambios de una existente.
 * Devuelve lo que quedó en la base.
 */
export async function guardarEmpresaReceptora(empresa: EmpresaReceptoraInput): Promise<EmpresaReceptora> {
  const falta = faltaEnEmpresa(empresa);
  if (falta) throw new Error(falta);
  // A2: el % de retención de IVA solo puede ser 75 o 100 (Providencia SNAT/2025/000054),
  // igual que la config de GT. El select de la UI ya lo protege; el repo lo cierra también.
  const faltaIva = errorPorcentajesIva({ pctIvaGeneral: empresa.pctIvaGeneral ?? 75, pctIvaEspecial: empresa.pctIvaEspecial ?? 100 });
  if (faltaIva) throw new Error(faltaIva);
  const nombre = empresa.nombre.trim();

  const filaBase = {
    clave: empresa.clave || claveDeEmpresa(empresa.nombreCorto || nombre) || `empresa_${Date.now()}`,
    nombre,
    nombre_corto: empresa.nombreCorto?.trim() || null,
    rif: rifEmpresaParaGuardar(empresa.rif).rif,
    color_badge: empresa.colorBadge || '#2563eb',
    activo: empresa.activo !== false,
    orden: empresa.orden ?? 10,
    email: empresa.email?.trim() || null,
    telefono: empresa.telefono?.trim() || null,
    direccion_fiscal: empresa.direccionFiscal?.trim() || null,
    municipio: empresa.municipio?.trim() || null,
    estado: empresa.estado?.trim() || null,
    licencia_municipal: empresa.licenciaMunicipal?.trim() || null,
  };

  // Lo por-empresa del comprobante que SÍ gobierna esta ficha: la alícuota municipal (ISAE)
  // y si imprime en Original y Copia. Se escriben solo si vienen definidos (presence-gate), así
  // el alta/edición de identidad en el buzón no los pisa. El RÉGIMEN (qué retiene) y los %
  // nacionales NO se escriben desde aquí: su fuente es L6 (Parámetros → Régimen) y R3
  // (Parámetros → Valores); el editor único nunca manda esos campos.
  const filaFiscal: Record<string, unknown> = {};
  if (empresa.alicuotaMunicipal !== undefined) filaFiscal.alicuota_municipal = empresa.alicuotaMunicipal;
  if (empresa.imprimirOriginalYCopia !== undefined) filaFiscal.imprimir_original_y_copia = empresa.imprimirOriginalYCopia;
  if (empresa.esContribuyenteEspecial !== undefined) filaFiscal.es_contribuyente_especial = empresa.esContribuyenteEspecial;
  if (empresa.logoUrl !== undefined) {
    const tieneColLogo = await columnaDisponible(TABLA, 'logo_url').catch(() => false);
    if (tieneColLogo) filaFiscal.logo_url = empresa.logoUrl?.trim() || null;
  }
  const fila = { ...filaBase, ...filaFiscal };

  const textos = { unico: 'Ya hay una empresa con ese nombre corto: usa otro.' };
  // El autor y las fechas los pone la base.
  const { data, error } = empresa.id
    ? await supabase.from(TABLA).update(fila).eq('id', empresa.id).select('*')
    : await supabase.from(TABLA).insert({ id: crypto.randomUUID(), ...fila }).select('*');
  if (error) throw errorRetencion(error, 'No se pudo guardar la empresa.', textos);
  const guardada = (data ?? [])[0] as Record<string, unknown> | undefined;
  if (!guardada) throw new Error('No se guardó la empresa: sin permiso para modificarla, o ya no existe.');

  // Persistir logo en config persistente para máxima robustez
  if (empresa.logoUrl !== undefined) {
    await guardarLogoEnConfig(
      guardada.id ? String(guardada.id) : empresa.id,
      guardada.clave ? String(guardada.clave) : empresa.clave,
      guardada.rif ? String(guardada.rif) : empresa.rif,
      empresa.logoUrl?.trim() || null,
    ).catch(() => {});
  }

  return mapearFilaEmpresa(guardada, 0);
}

/** Borra una empresa sin facturas (con escritura en Retenciones). Con facturas cargadas, la base no la deja borrar: se desactiva. */
export async function eliminarEmpresaReceptora(id: string): Promise<void> {
  const { data, error } = await supabase.from(TABLA).delete().eq('id', id).select('id');
  if (error?.code === '23503') throw new Error('No se puede borrar: tiene facturas cargadas. Desactívala para que no aparezca al cargar.');
  if (error) throw errorRetencion(error, 'No se pudo borrar la empresa.');
  if (!data?.length) throw new Error('No se borró la empresa: sin permiso para borrarla, o ya no existe.');
}

/**
 * Preconfigura / sincroniza las empresas receptoras de Retenciones a partir de las
 * existentes en el catálogo del módulo de Administración (`admin_empresas`).
 *
 * Si una empresa de Administración aún no existe en `retencion_empresas_receptoras`,
 * la inserta automáticamente con su clave, nombre, RIF y defaults fiscales.
 */
export async function sincronizarEmpresasDesdeAdmin(): Promise<{
  totalAdmin: number;
  creadas: number;
  actualizadas: number;
  mensajes: string[];
}> {
  // 1. Consultar empresas registradas en Administración
  const { data: adminData, error: errAdmin } = await supabase
    .from('admin_empresas')
    .select('*')
    .order('orden', { ascending: true });

  if (errAdmin || !adminData) {
    return {
      totalAdmin: 0,
      creadas: 0,
      actualizadas: 0,
      mensajes: [errAdmin ? `No se pudo consultar admin_empresas: ${errAdmin.message}` : 'Sin empresas en Administración'],
    };
  }

  // 2. Consultar empresas receptoras actuales
  const { data: receptorasData, error: errRec } = await supabase
    .from(TABLA)
    .select('*');

  if (errRec) {
    return {
      totalAdmin: adminData.length,
      creadas: 0,
      actualizadas: 0,
      mensajes: [`Error al consultar ${TABLA}: ${errRec.message}`],
    };
  }

  const receptoras = (receptorasData ?? []) as Record<string, unknown>[];
  let creadas = 0;
  let actualizadas = 0;
  const mensajes: string[] = [];

  for (const adm of adminData as Record<string, unknown>[]) {
    const claveAdm = String(adm.clave || '').trim();
    const nombreAdm = String(adm.nombre || '').trim();
    const rifAdm = adm.rif ? String(adm.rif).trim() : '';
    const esGt = claveAdm.toUpperCase() === 'GT' || nombreAdm.toLowerCase().includes('golden touch');

    // Buscar si ya existe en receptoras
    const match = receptoras.find((r) => {
      if (esGt && (String(r.id) === 'empresa-golden-touch' || String(r.clave) === 'golden_touch')) return true;
      if (adm.id && String(r.id) === String(adm.id)) return true;
      if (claveAdm && (String(r.clave).toLowerCase() === claveAdm.toLowerCase() || String(r.clave) === claveDeEmpresa(claveAdm))) return true;
      if (rifAdm && r.rif && String(r.rif).replace(/[^A-Za-z0-9]/g, '').toUpperCase() === rifAdm.replace(/[^A-Za-z0-9]/g, '').toUpperCase()) return true;
      return false;
    });

    if (!match) {
      // Determinar ID y Clave
      const nuevoId = esGt ? 'empresa-golden-touch' : (adm.id ? String(adm.id) : crypto.randomUUID());
      const nuevaClave = esGt ? 'golden_touch' : (claveDeEmpresa(nombreAdm) || claveAdm.toLowerCase() || `emp_${Date.now()}`);
      const color = esGt ? '#eab308' : (claveAdm.toUpperCase() === 'MTO' ? '#d97706' : '#2563eb');

      const filaInsert: Record<string, unknown> = {
        id: nuevoId,
        clave: nuevaClave,
        nombre: nombreAdm,
        nombre_corto: claveAdm || nombreAdm.slice(0, 30),
        rif: rifAdm || 'J-00000000-0',
        color_badge: color,
        activo: adm.activa !== false,
        orden: Number(adm.orden ?? 10),
        pct_iva_general: 75,
      };

      const { error: insErr } = await supabase.from(TABLA).insert(filaInsert);
      if (insErr) {
        mensajes.push(`No se pudo importar ${nombreAdm}: ${insErr.message}`);
      } else {
        creadas++;
        receptoras.push(filaInsert);
      }
    } else {
      // Si existe pero le falta el RIF o nombre corto, complementar
      const updates: Record<string, unknown> = {};
      const rifExistente = String(match.rif ?? '').trim();
      if ((!rifExistente || rifExistente === 'J-00000000-0') && rifAdm) {
        updates.rif = rifAdm;
      }
      if (!match.nombre_corto && claveAdm) {
        updates.nombre_corto = claveAdm;
      }
      if (Object.keys(updates).length > 0) {
        const { error: upErr } = await supabase.from(TABLA).update(updates).eq('id', match.id);
        if (!upErr) actualizadas++;
      }
    }
  }

  return {
    totalAdmin: adminData.length,
    creadas,
    actualizadas,
    mensajes,
  };
}
