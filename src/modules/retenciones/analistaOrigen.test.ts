import { describe, expect, it } from 'vitest';
import { resolverAnalistaOrigen } from './analistaOrigen';
import type { Orden } from '@/shared/lib/types';

function mockOrden(over: Partial<Orden> = {}): Orden {
  return {
    id: 'oc-1',
    codigo: 'ORD-001',
    oc_codigo: 'OC-2026-001',
    proveedor_id: 'prov-1',
    solicitante_email: 'comprasanalista9@gmail.com',
    items: [],
    historial: [],
    total: 100,
    total_moneda: 'USD',
    estado: 'recibida',
    created_at: '2026-12-01T10:00:00Z',
    ...over,
  };
}

describe('resolverAnalistaOrigen (GT)', () => {
  it('resuelve OC desde catálogo institucional y mapa de usuarios sin mostrar correo', () => {
    const mapa = new Map([['usuario.nuevo@empresa.com', 'LUIS MENDEZ']]);

    expect(
      resolverAnalistaOrigen(
        {
          docKind: 'oc',
          ordenItem: {
            orden: mockOrden({ oc_creada_por: 'usuario.nuevo@empresa.com' }),
            proveedorNombre: 'Ferremax',
          },
        },
        mapa,
      ),
    ).toBe('LUIS MENDEZ');

    expect(
      resolverAnalistaOrigen({
        docKind: 'oc',
        ordenItem: {
          orden: mockOrden({ oc_creada_por: 'asistentecomprasgt2@gmail.com' }),
          proveedorNombre: 'Ferremax',
        },
      }),
    ).toBe('NAZARET SALAZAR');
  });

  it('prioriza oc_creada_por, oc_emitida_por, metodo_pago_por y solicitante_email e ignora aprobada_por', () => {
    const sinAnalista = resolverAnalistaOrigen({
      docKind: 'oc',
      ordenItem: {
        orden: mockOrden({
          oc_creada_por: null,
          oc_emitida_por: null,
          metodo_pago_por: null,
          solicitante_email: '',
          aprobada_por: 'touchgolden1127@gmail.com',
        }),
        proveedorNombre: 'Proveedor',
      },
    });
    expect(sinAnalista).toBe('');

    const conEmitida = resolverAnalistaOrigen({
      docKind: 'oc',
      ordenItem: {
        orden: mockOrden({
          oc_creada_por: null,
          oc_emitida_por: 'comprasanalista9@gmail.com',
          metodo_pago_por: 'analistadecomprasgt@gmail.com',
          aprobada_por: 'touchgolden1127@gmail.com',
        }),
        proveedorNombre: 'Proveedor',
      },
    });
    expect(conEmitida).toBe('KELVIN PEÑA');

    const conMetodoPago = resolverAnalistaOrigen({
      docKind: 'oc',
      ordenItem: {
        orden: mockOrden({
          oc_creada_por: null,
          oc_emitida_por: null,
          metodo_pago_por: 'analistadecomprasgt@gmail.com',
          aprobada_por: 'touchgolden1127@gmail.com',
        }),
        proveedorNombre: 'Proveedor',
      },
    });
    expect(conMetodoPago).toBe('JOSE LIENDRO');
  });

  it('resuelve compra directa y servicio directo desde analistaRaw o subidoPor', () => {
    expect(
      resolverAnalistaOrigen({
        docKind: 'compra_directa',
        analistaRaw: 'analista1mgg@gmail.com',
      }),
    ).toBe('JAVIER LEIVA');

    expect(
      resolverAnalistaOrigen({
        docKind: 'servicio_directo',
        analistaRaw: null,
        facturaOrigen: {
          adjuntoId: 'a1',
          modulo: 'servicio',
          origen: { tipo: 'servicio_directo', id: 'sd-1' },
          bucket: 'servicios-directos',
          path: 'sd/f.pdf',
          nombre: 'f.pdf',
          contentType: 'application/pdf',
          subidoPor: 'comprasanalista9@gmail.com',
          subidoEn: '2026-12-01T00:00:00Z',
          registrado: false,
          documentos: [],
        },
      }),
    ).toBe('KELVIN PEÑA');
  });
});
