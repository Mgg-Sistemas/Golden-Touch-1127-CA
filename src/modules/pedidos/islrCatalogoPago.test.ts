import { describe, expect, it } from 'vitest';
import { islrCatalogoParaPago } from './islrCatalogoPago';

const servicios = '9.11 · SERVICIOS';
const servicioPjd = { es_servicio: true, islr_codigo: '055', islr_sujeto: 3, islr_concepto: servicios };
const servicioPnr = { ...servicioPjd, islr_codigo: '053', islr_sujeto: 1 };
const servicioPjnd = { ...servicioPjd, islr_codigo: '056', islr_sujeto: 2 };
const noAplicaPjd = { ...servicioPjd, islr_codigo: null, islr_concepto: '9.1. a · HONORARIOS PROFESIONALES' };

describe('ISLR de catálogo en la preparación de pago de GT', () => {
  it('precarga servicios de persona jurídica domiciliada y excluye productos y descartados', () => {
    const orden = { items: [servicioPjd, servicioPjd, { es_servicio: false }, { es_servicio: true, comprar: false }] };
    expect(islrCatalogoParaPago(orden)).toEqual({ estado: 'tasa_plana', porcentaje: 2, codigos: ['055'] });
    expect(islrCatalogoParaPago({ items: [{ es_servicio: false }] })).toEqual({ estado: 'sin_servicios' });
  });

  it('distingue la selección explícita No aplica de un servicio sin clasificar', () => {
    expect(islrCatalogoParaPago({ items: [noAplicaPjd] })).toEqual({ estado: 'no_aplica' });
    expect(islrCatalogoParaPago({ tipo: 'servicio', items: [{}] })).toMatchObject({ estado: 'revisar' });
    expect(islrCatalogoParaPago({ items: [servicioPjd, noAplicaPjd] })).toMatchObject({ estado: 'revisar' });
  });

  it('deriva a Retenciones sustraendo, tarifa especial y distintos tratamientos', () => {
    const honorariosPjd = { ...servicioPjd, islr_codigo: '004', islr_concepto: '9.1. b · HONORARIOS PROFESIONALES' };
    for (const items of [[servicioPnr], [servicioPjnd], [servicioPjd, servicioPnr], [servicioPjd, honorariosPjd]]) {
      expect(islrCatalogoParaPago({ items })).toMatchObject({ estado: 'revisar' });
    }
  });
});
