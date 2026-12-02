/* ============================================================
   Golden Touch · Retenciones · ¿La empresa practica el impuesto? (D2b)

   Una sola fuente para «quién retiene qué», tanto en el libro como en el
   registro: la RPC retencion_empresa_practica (L6) para TODAS las empresas
   (incluida Golden Touch y empresas secundarias).

   - Consulta la RPC `retencion_empresa_practica` por empresa y fecha.
   - Mientras la RPC no resuelve (o si falla/no está disponible), cae
     estrictamente a `puedePracticar(tipo, config)` como degradación segura.
   ============================================================ */
import { useCallback, useEffect, useState } from 'react';
import { hoyVenezuela } from '@/shared/lib/rangosFecha';
import { useRealtime } from '@/shared/lib/useRealtime';
import { impuestosQuePractica } from './noAplica.repository';
import { puedePracticar, TIPOS_IMPUESTO, type ConfigRetencion, type TipoImpuesto } from './retencionesCalculo';
import { tipoAGt, tipoDeGt } from './retencionesFiscal.repository';
import { condicionVigente, listCondiciones, type CondicionRegistrada } from './agenteCondiciones.repository';
import { esEmpresaGt } from '../retenciones/empresaActual';

/**
 * Reconcilia los impuestos practicados por una empresa no-GT a una fecha:
 * - Parte de la RPC `retencion_empresa_practica`.
 * - Respeta cualquier condición explícita (`valor = true | false`) en `retencion_agente_condiciones`.
 * - Garantiza coherencia fiscal venezolana cuando aún no existen filas explícitas para la empresa:
 *   · ISLR (Decreto 1.808) aplica salvo desactivación explícita (`valor = false`).
 *   · Un Contribuyente Especial (ej. MGG) practica IVA, IGTF, ISLR e ISAE Municipal salvo desactivación explícita.
 */
export function reconciliarPracticaEmpresa({
  rpcClaves,
  condiciones,
  esEspecialFicha = false,
  fecha,
}: {
  rpcClaves: Set<string> | null;
  condiciones: CondicionRegistrada[] | null;
  esEspecialFicha?: boolean;
  fecha: string;
}): Set<string> | null {
  if (!rpcClaves && !condiciones) return null;
  const out = new Set<string>(rpcClaves ?? []);
  const conds = condiciones ?? [];
  const f = (fecha || hoyVenezuela()).slice(0, 10);

  const explEsp = condiciones ? condicionVigente(conds, null, 'contribuyente_especial', f) : null;
  const esEspecial = explEsp ? explEsp.valor === true : esEspecialFicha;

  const explIva = condiciones ? condicionVigente(conds, 'IVA', 'agente_retencion', f) : null;
  const explIgtf = condiciones ? condicionVigente(conds, 'IGTF', 'agente_percepcion', f) : null;
  const explIslr = condiciones ? condicionVigente(conds, 'ISLR', 'agente_retencion', f) : null;
  const explMun = condiciones ? condicionVigente(conds, 'MUNICIPAL', 'agente_retencion', f) : null;
  const explEst = condiciones ? condicionVigente(conds, 'ESTADAL', 'agente_retencion', f) : null;

  if (explIslr) {
    if (explIslr.valor) out.add('ISLR'); else out.delete('ISLR');
  } else {
    out.add('ISLR');
  }

  if (explIva) {
    if (explIva.valor) out.add('IVA'); else out.delete('IVA');
  } else if (esEspecial) {
    out.add('IVA');
  }

  if (explIgtf) {
    if (explIgtf.valor) out.add('IGTF'); else out.delete('IGTF');
  } else if (esEspecial) {
    out.add('IGTF');
  }

  if (explMun) {
    if (explMun.valor) out.add('MUNICIPAL'); else out.delete('MUNICIPAL');
  } else if (esEspecial) {
    out.add('MUNICIPAL');
  }

  if (explEst) {
    if (explEst.valor) out.add('ESTADAL'); else out.delete('ESTADAL');
  }

  if (!esEspecial && !(explIva?.valor === true)) {
    out.delete('IVA');
  }
  if (!esEspecial && !(explIgtf?.valor === true)) {
    out.delete('IGTF');
  }

  return out;
}

/**
 * Consulta la RPC `retencion_empresa_practica` y reconcilia con `retencion_agente_condiciones`
 * y la naturaleza fiscal de la empresa (aplica tanto a GT como a empresas secundarias para
 * que todas respondan a la misma fuente y configuración per-impuesto).
 */
export async function resolverImpuestosPracticaEmpresa(
  claves: string[],
  fecha: string,
  empresaId?: string | null,
  esEspecialEmpresa?: boolean,
): Promise<Set<string> | null> {
  const f = (fecha || hoyVenezuela()).slice(0, 10);
  const esGt = !empresaId || esEmpresaGt({ id: empresaId });
  const targetCondId = esGt ? null : empresaId;
  const [rpcClaves, condicionesRaw] = await Promise.all([
    impuestosQuePractica(claves, f, empresaId ?? 'empresa-golden-touch').catch(() => null),
    listCondiciones(targetCondId).catch(() => null),
  ]);
  const condiciones = condicionesRaw && esGt
    ? condicionesRaw.filter((c) => !c.empresaId || c.empresaId === empresaId || esEmpresaGt({ id: c.empresaId }))
    : condicionesRaw;
  return reconciliarPracticaEmpresa({
    rpcClaves,
    condiciones,
    esEspecialFicha: Boolean(esEspecialEmpresa),
    fecha: f,
  });
}

/**
 * Sincroniza los flags de régimen de `ConfigRetencion` según lo resuelto por `puede`
 * para que funciones puras (`calcularRetencionIva`, `motivoNoPuedePracticar`, etc.)
 * no evalúen las banderas de GT cuando se opera sobre otra empresa (ej. MGG Especial).
 */
export function configConRegimenEfectivo(
  config: ConfigRetencion,
  puede: (tipo: TipoImpuesto, cfg: ConfigRetencion) => boolean,
  esEspecialEmpresa?: boolean,
): ConfigRetencion {
  const puedeIva = puede('iva', config);
  const puedeIgtf = puede('igtf', config);
  return {
    ...config,
    esContribuyenteEspecial: esEspecialEmpresa ?? puedeIgtf ?? config.esContribuyenteEspecial,
    esAgenteRetencionIva: puedeIva,
    retieneIslr: puede('islr', config),
    retieneMunicipal: puede('municipal', config),
    retieneEstadal: puede('regional', config),
  };
}

/**
 * Devuelve `puede(tipo, config)`: consulta la RPC y reconcilia con `retencion_agente_condiciones`
 * para TODAS las empresas (GT y secundarias), usando el régimen/parámetros solo como fallback mientras carga.
 * Se actualiza en tiempo real al guardar Parámetros / Régimen / Gestión de empresas.
 */
export function usePuedePracticarEmpresa(
  _empresaFicha: { esContribuyenteEspecial?: boolean } | unknown | null | undefined,
  empresaId: string | null | undefined,
  fecha: string,
  refreshKey?: string | number | boolean,
): (tipo: TipoImpuesto, config: ConfigRetencion) => boolean {
  const [practica, setPractica] = useState<Set<TipoImpuesto> | null>(null);
  const [tickRealtime, setTickRealtime] = useState(0);
  const esGt = !empresaId || esEmpresaGt({ id: empresaId }) || (_empresaFicha ? esEmpresaGt(_empresaFicha as any) : false);
  const esEspecialFicha = Boolean((_empresaFicha as { esContribuyenteEspecial?: boolean } | null | undefined)?.esContribuyenteEspecial);

  useRealtime(['retencion_agente_condiciones', 'retencion_empresas_receptoras', 'parametros'], () => {
    setTickRealtime((n) => n + 1);
  });

  useEffect(() => {
    let vivo = true;
    const f = (fecha || hoyVenezuela()).slice(0, 10);
    resolverImpuestosPracticaEmpresa(
      TIPOS_IMPUESTO.map((t) => tipoAGt(t.key)),
      f,
      empresaId ?? 'empresa-golden-touch',
      esEspecialFicha,
    )
      .then((s) => {
        if (vivo) {
          setPractica(s ? new Set([...s].map((c) => tipoDeGt(c))) : null);
        }
      })
      .catch(() => {
        if (vivo) setPractica(null);
      });
    return () => { vivo = false; };
  }, [empresaId, fecha, esGt, esEspecialFicha, refreshKey, tickRealtime]);

  return useCallback(
    (tipo: TipoImpuesto, config: ConfigRetencion) => {
      if (practica) return practica.has(tipo);
      if (esGt) return puedePracticar(tipo, config);
      if (esEspecialFicha && (tipo === 'iva' || tipo === 'igtf' || tipo === 'islr' || tipo === 'municipal')) return true;
      return tipo === 'islr';
    },
    [esGt, esEspecialFicha, practica],
  );
}
