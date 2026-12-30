import { describe, expect, it } from 'vitest';
import { islrServicioParaProveedor, reglasIslrServicio, resolverIslrServicio, tasaIslrServicio } from './seleccionIslrServicioGt';

function camposDeFila(sujeto: number, articulo: string) {
  const regla = reglasIslrServicio(sujeto).find((fila) => fila.articulo === articulo)!;
  return { islr_sujeto: sujeto, islr_concepto: regla.clave, islr_codigo: regla.codigo };
}

describe('selección de ISLR en solicitudes de GT', () => {
  it('lee la tasa oficial por concepto y sujeto y distingue la tarifa por tramos', () => {
    expect(resolverIslrServicio(camposDeFila(3, '9.11'))).toMatchObject({ codigo: '055', tasa: 2 });
    expect(resolverIslrServicio(camposDeFila(1, '9.11'))).toMatchObject({ codigo: '053', tasa: 1 });
    expect(resolverIslrServicio(camposDeFila(2, '9.11'))).toMatchObject({ codigo: '056', tasa: 'TARIFA N° 2' });
  });

  it('aplica el código 055 al cotizar Servicios con una empresa nacional', () => {
    const seleccionPrevista = camposDeFila(1, '9.11');
    const empresa = { rif: 'J-12345678-9', origen: 'nacional' } as const;
    expect(islrServicioParaProveedor(seleccionPrevista, empresa)).toEqual(camposDeFila(3, '9.11'));
    expect(islrServicioParaProveedor(seleccionPrevista, { ...empresa, rif: 'V-12345678-9' })).toEqual(seleccionPrevista);
    expect(islrServicioParaProveedor(seleccionPrevista, { ...empresa, origen: 'internacional' })).toEqual(seleccionPrevista);
    const honorarios = camposDeFila(1, '9.1. b');
    expect(islrServicioParaProveedor(honorarios, empresa)).toEqual(honorarios);
  });

  it('distingue el No aplica explícito de los renglones históricos sin selección', () => {
    const sinRetencion = resolverIslrServicio(camposDeFila(3, '9.1. a'));
    expect(sinRetencion).toMatchObject({ codigo: null, tasa: null });
    expect(tasaIslrServicio(sinRetencion!)).toBe('No aplica');
    expect(resolverIslrServicio({})).toBeNull();
  });

  it('usa el concepto para distinguir códigos compartidos y rechaza incoherencias', () => {
    const coincidencias = reglasIslrServicio(0).filter(({ codigo }) => codigo === '030');
    expect(coincidencias).toHaveLength(2);
    for (const coincidencia of coincidencias) {
      expect(resolverIslrServicio({ islr_sujeto: 0, islr_concepto: coincidencia.clave, islr_codigo: '030' })).toEqual(coincidencia);
    }
    expect(resolverIslrServicio({ ...camposDeFila(3, '9.11'), islr_codigo: '053' })).toBeNull();
  });
});
