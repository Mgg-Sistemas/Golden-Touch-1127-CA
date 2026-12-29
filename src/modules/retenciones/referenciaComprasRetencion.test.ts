import { describe, expect, it } from 'vitest';
import { contrastarConTesoreria, leerReferenciaOrden } from './referenciaComprasRetencion';
import type { Orden } from '@/shared/lib/types';

function mockOrden(over: Record<string, unknown> = {}): Orden {
  return {
    id: 'oc-1',
    codigo: 'ORD-001',
    oc_codigo: 'OC-2026-001',
    proveedor_id: 'prov-1',
    solicitante_email: 'compras@empresa.com',
    items: [],
    historial: [],
    total: 116,
    total_moneda: 'USD',
    comprobante_tipo: 'factura',
    estado: 'recibida',
    created_at: '2026-12-01T10:00:00Z',
    ...over,
  } as unknown as Orden;
}

describe('referenciaComprasRetencion (GT)', () => {
  it('lee impuestos y momento de Compras en modo solo lectura', () => {
    const o = mockOrden({
      retencion_momento: 'antes_de_pagar',
      retencion_iva_pct: 75,
      retencion_iva_monto: 12,
      retencion_islr_pct: 2,
      retencion_islr_monto: 2,
      retencion_isae_pct: 1,
      retencion_isae_monto: 1,
      retencion_compras_total: 15,
    });

    const ref = leerReferenciaOrden(o, null);
    expect(ref).not.toBeNull();
    expect(ref!.momento).toBe('antes');
    expect(ref!.modalidadSugerida).toBe('deduccion_pago');
    expect(ref!.totalCompras).toBe(15);
    expect(ref!.impuestos.map((i) => i.tipo)).toEqual(['iva', 'islr', 'municipal']);
    expect(contrastarConTesoreria(ref, 15, 'USD', 1500)).toEqual({ estado: 'sin_pago' });
  });

  it('si Compras indicó antes pero Tesorería pagó el 100% sin descontar, sugiere espera_reintegro', () => {
    const o = mockOrden({
      retencion_momento: 'antes_de_pagar',
      retencion_iva_pct: 75,
      retencion_iva_monto: 12,
      pagada_en: '2026-12-05T12:00:00Z',
      retencion_aplicada: false,
      retencion_monto: null,
    });

    const pagoReal = { monto: 116, moneda: 'USD' };
    const ref = leerReferenciaOrden(o, pagoReal);
    expect(ref!.modalidadSugerida).toBe('espera_reintegro');
    expect(contrastarConTesoreria(ref, 12, 'USD', 1200)).toEqual({
      estado: 'pago_completo',
      pagoReal,
    });
  });

  it('contrasta descuento de Tesorería con tolerancia ±0,05 y reporta diferencia exacta', () => {
    const o = mockOrden({
      retencion_momento: 'antes_de_pagar',
      pagada_en: '2026-12-05T12:00:00Z',
      retencion_aplicada: true,
      retencion_monto: 15,
    });
    const ref = leerReferenciaOrden(o, null);

    expect(contrastarConTesoreria(ref, 15.04, 'USD', 0)).toEqual({
      estado: 'coincide',
      descontado: 15,
      moneda: 'USD',
    });
    expect(contrastarConTesoreria(ref, 18.5, 'USD', 0)).toEqual({
      estado: 'difiere',
      descontado: 15,
      calculado: 18.5,
      diferencia: 3.5,
      moneda: 'USD',
    });
  });

  it('prefiere comparación en Bs cuando Tesorería guardó retencion_monto_bs', () => {
    const o = mockOrden({
      pagada_en: '2026-12-05T12:00:00Z',
      retencion_aplicada: true,
      retencion_monto_bs: 500,
    });
    const ref = leerReferenciaOrden(o, null);

    expect(contrastarConTesoreria(ref, 10, 'USD', 500.02)).toEqual({
      estado: 'coincide',
      descontado: 500,
      moneda: 'Bs',
    });
  });

  it('tolera orden sin retenciones en Compras y sin pago en Tesorería', () => {
    const ref = leerReferenciaOrden(mockOrden(), null);
    expect(ref!.impuestos).toEqual([]);
    expect(ref!.momento).toBeNull();
    expect(ref!.modalidadSugerida).toBeNull();
    expect(contrastarConTesoreria(ref, 0, 'USD', 0)).toEqual({ estado: 'sin_pago' });
  });
});
