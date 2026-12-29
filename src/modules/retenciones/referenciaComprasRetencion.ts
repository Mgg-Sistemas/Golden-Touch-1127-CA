/* ============================================================
   Golden Touch · Retenciones · Referencia de Compras y Tesorería
   Lectura estrictamente de SOLO LECTURA sobre los datos que ya
   existen en la orden (`ordenes`) y en el egreso real de caja.
   No modifica Compras ni Tesorería y nunca bloquea la emisión.
   ============================================================ */
import { leerRetencionesCompras, type CamposRetencionesCompras } from '@/modules/pedidos/retencionesCompras';
import type { TipoImpuesto } from '@/modules/libroFiscal/retencionesCalculo';
import type { Orden } from '@/shared/lib/types';
import type { MontoPagado } from './pagoOrden.repository';

export interface ImpuestoReferenciaCompras {
  tipo: TipoImpuesto;
  etiqueta: string;
  pct: number | null;
  monto: number;
  moneda: 'Bs' | 'USD';
}

export interface EstadoTesoreriaReferencia {
  pagada: boolean;
  retencionAplicada: boolean;
  montoDescontado: number | null;
  montoDescontadoBs: number | null;
  moneda: 'Bs' | 'USD';
  pagoReal: MontoPagado | null;
}

export interface ReferenciaComprasTesoreria {
  momento: 'antes' | 'despues' | null;
  impuestos: ImpuestoReferenciaCompras[];
  totalCompras: number;
  monedaOrden: 'Bs' | 'USD';
  tesoreria: EstadoTesoreriaReferencia;
  modalidadSugerida: 'deduccion_pago' | 'espera_reintegro' | null;
}

export type ContrasteTesoreria =
  | { estado: 'sin_pago' }
  | { estado: 'pago_completo'; pagoReal: MontoPagado | null }
  | { estado: 'coincide'; descontado: number; moneda: 'Bs' | 'USD' }
  | { estado: 'difiere'; descontado: number; calculado: number; diferencia: number; moneda: 'Bs' | 'USD' };

const r2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

function normalizarMomento(raw: string | null | undefined): 'antes' | 'despues' | null {
  if (raw === 'antes_de_pagar' || raw === 'antes') return 'antes';
  if (raw === 'despues_de_pagar' || raw === 'despues') return 'despues';
  return null;
}

export function leerReferenciaOrden(
  o: Orden | null | undefined,
  pagoReal?: MontoPagado | null,
): ReferenciaComprasTesoreria | null {
  if (!o) return null;

  const monedaOrden: 'Bs' | 'USD' = o.total_moneda === 'Bs' ? 'Bs' : 'USD';
  const ret = leerRetencionesCompras(o as Orden & CamposRetencionesCompras);
  const momento = normalizarMomento(ret?.momento ?? o.retencion_momento);

  const impuestos: ImpuestoReferenciaCompras[] = [];
  if (ret) {
    if (ret.iva.monto > 0) {
      impuestos.push({ tipo: 'iva', etiqueta: 'IVA', pct: ret.iva.pct > 0 ? ret.iva.pct : null, monto: r2(ret.iva.monto), moneda: monedaOrden });
    }
    if (ret.islr.monto > 0) {
      impuestos.push({ tipo: 'islr', etiqueta: 'ISLR', pct: ret.islr.pct > 0 ? ret.islr.pct : null, monto: r2(ret.islr.monto), moneda: monedaOrden });
    }
    if (ret.isae.monto > 0) {
      impuestos.push({ tipo: 'municipal', etiqueta: 'ISAE', pct: ret.isae.pct > 0 ? ret.isae.pct : null, monto: r2(ret.isae.monto), moneda: monedaOrden });
    }
    if (ret.igtf.monto > 0) {
      impuestos.push({ tipo: 'igtf', etiqueta: 'IGTF', pct: ret.igtf.pct > 0 ? ret.igtf.pct : null, monto: r2(ret.igtf.monto), moneda: monedaOrden });
    }
  }

  const estadoStr = String(o.estado ?? '');
  const pagada = Boolean(
    o.pagada_en
      || o.retencion_pagada
      || estadoStr === 'pagada'
      || estadoStr === 'finalizada'
      || (pagoReal && pagoReal.monto > 0),
  );
  const montoDescontado = Number(o.retencion_monto) > 0 ? r2(Number(o.retencion_monto)) : null;
  const montoDescontadoBs = Number(o.retencion_monto_bs) > 0 ? r2(Number(o.retencion_monto_bs)) : null;
  const retencionAplicada = Boolean(
    o.retencion_aplicada
      || (montoDescontado != null && montoDescontado > 0)
      || (montoDescontadoBs != null && montoDescontadoBs > 0),
  );

  const modalidadSugerida: 'deduccion_pago' | 'espera_reintegro' | null =
    pagada && !retencionAplicada
      ? 'espera_reintegro'
      : momento === 'despues'
        ? 'espera_reintegro'
        : momento === 'antes'
          ? 'deduccion_pago'
          : null;

  return {
    momento,
    impuestos,
    totalCompras: r2(ret?.total ?? impuestos.reduce((acc, it) => acc + it.monto, 0)),
    monedaOrden,
    tesoreria: {
      pagada,
      retencionAplicada,
      montoDescontado,
      montoDescontadoBs,
      moneda: monedaOrden,
      pagoReal: pagoReal ?? null,
    },
    modalidadSugerida,
  };
}

export function contrastarConTesoreria(
  ref: ReferenciaComprasTesoreria | null,
  totalRetenidoMoneda: number,
  monedaFormulario: 'Bs' | 'USD',
  totalRetenidoBs: number,
): ContrasteTesoreria | null {
  if (!ref) return null;
  if (!ref.tesoreria.pagada) return { estado: 'sin_pago' };
  if (!ref.tesoreria.retencionAplicada) return { estado: 'pago_completo', pagoReal: ref.tesoreria.pagoReal };

  let descontado: number;
  let calculado: number;
  let moneda: 'Bs' | 'USD';

  if (ref.tesoreria.montoDescontadoBs != null && ref.tesoreria.montoDescontadoBs > 0 && totalRetenidoBs > 0) {
    descontado = ref.tesoreria.montoDescontadoBs;
    calculado = r2(totalRetenidoBs);
    moneda = 'Bs';
  } else if (
    ref.tesoreria.montoDescontado != null
    && ref.tesoreria.montoDescontado > 0
    && ref.tesoreria.moneda === monedaFormulario
  ) {
    descontado = ref.tesoreria.montoDescontado;
    calculado = r2(totalRetenidoMoneda);
    moneda = monedaFormulario;
  } else {
    return { estado: 'sin_pago' };
  }

  const diferencia = r2(calculado - descontado);
  if (Math.abs(diferencia) <= 0.05) {
    return { estado: 'coincide', descontado, moneda };
  }
  return { estado: 'difiere', descontado, calculado, diferencia, moneda };
}
