import { describe, expect, it } from 'vitest';
import { construirColaPorHacer, desglosarColaParaRegistro } from './colaPorHacer';
import type { Orden } from '@/shared/lib/types';
import type { FacturaBuzon } from './facturasBuzon.repository';
import type { FacturaDeOrigen } from '@/modules/libroFiscal/documentosOrigen.repository';
import type { RetencionItem } from './retenciones.repository';

// Fórmulas mínimas para mock
function mockOrden(id: string, over: Partial<Orden> = {}): Orden {
  return {
    id,
    codigo: `ORD-${id}`,
    oc_codigo: `OC-${id}`,
    proveedor_id: 'prov-1',
    solicitante_email: 'test@example.com',
    items: [],
    historial: [],
    total: 100,
    total_moneda: 'USD',
    estado: 'recibida',
    created_at: '2026-11-10T10:00:00Z',
    ...over,
  };
}

function mockBuzon(id: string, over: Partial<FacturaBuzon> = {}): FacturaBuzon {
  return {
    id,
    empresaId: 'empresa-golden-touch',
    empresaNombre: 'Golden Touch',
    tipoDocumento: 'factura',
    proveedorNombre: 'Proveedor Buzon',
    proveedorRif: 'J-12345678-0',
    facturaNumero: 'FAC-001',
    facturaControl: 'CTRL-001',
    facturaFecha: '2026-11-10',
    montoTotal: 250,
    moneda: 'USD',
    tasa: null,
    montoBs: 0,
    descripcion: 'Compra de insumos',
    observaciones: null,
    estatus: 'recibida',
    adjuntos: [{ id: 'adj-b1', facturaId: id, nombreOriginal: 'factura.pdf', path: 'buzon/factura.pdf', tamanoBytes: 1024, mimeType: 'application/pdf', tipo: 'pdf', createdAt: '2026-11-10' }],
    createdBy: 'user@test.com',
    createdAt: '2026-11-10T12:00:00Z',
    updatedAt: null,
    ...over,
  };
}

function mockFacturaOrigen(id: string, over: Partial<FacturaDeOrigen> = {}): FacturaDeOrigen {
  return {
    adjuntoId: `adj-${id}`,
    modulo: 'orden_factura',
    origen: { tipo: 'oc', id },
    bucket: 'compras-oc',
    path: `${id}/facturas/f.pdf`,
    nombre: 'f.pdf',
    contentType: 'application/pdf',
    subidoPor: 'compras@test.com',
    subidoEn: '2026-11-11T10:00:00Z',
    registrado: false,
    documentos: [],
    esFactura: true,
    ...over,
  };
}

describe('construirColaPorHacer · Rediseño de Retenciones (Etapa 1)', () => {
  const registradasVacias = new Map();
  const practicaDefecto = new Set(['iva', 'islr'] as const);

  it('el buzón conserva decisiones parciales y sale de la cola al resolver todos los impuestos', () => {
    const crear = (tipos: string[]) => construirColaPorHacer({
      empresaId: 'empresa-golden-touch', esGt: true, facturasBuzon: [mockBuzon('b-1')],
      facturasCompras: [], pendientesOrdenes: [], soportesFisicos: {},
      registradas: new Map([['buzon-b-1', new Set(tipos)]]),
      practica: new Set(['islr', 'municipal']),
    });
    expect(crear(['islr'])[0].impuestosPendientes).toEqual(['municipal']);
    expect(crear(['islr', 'municipal'])).toEqual([]);
  });

  describe('Regla estricta: Sin archivo adjunto no hay retención', () => {
    it('excluye órdenes que no tienen archivo de factura adjunto', () => {
      const sinArchivo: RetencionItem = {
        orden: mockOrden('oc-sin-archivo', { tipo: 'servicio', factura_recepcion_path: null }),
        proveedorNombre: 'Proveedor Sin Archivo',
      };
      const conArchivo: RetencionItem = {
        orden: mockOrden('oc-con-archivo', {
          tipo: 'servicio',
          factura_recepcion_path: 'oc-con-archivo/factura-recepcion-f.pdf',
          factura_recepcion_nombre: 'f.pdf',
        }),
        proveedorNombre: 'Proveedor Con Archivo',
      };

      const cola = construirColaPorHacer({
        empresaId: 'empresa-golden-touch',
        esGt: true,
        facturasBuzon: [],
        facturasCompras: [],
        pendientesOrdenes: [sinArchivo, conArchivo],
        registradas: registradasVacias,
        practica: practicaDefecto,
      });

      expect(cola).toHaveLength(1);
      expect(cola[0].codigo).toBe('OC-oc-con-archivo');
      expect(cola[0].archivoNombre).toBe('f.pdf');
    });

    it('excluye facturas de buzón que no tienen adjuntos', () => {
      const buzonSinAdjuntos = mockBuzon('b-vacio', { adjuntos: [] });
      const buzonConAdjuntos = mockBuzon('b-con-adjunto');

      const cola = construirColaPorHacer({
        empresaId: 'empresa-golden-touch',
        esGt: true,
        facturasBuzon: [buzonSinAdjuntos, buzonConAdjuntos],
        facturasCompras: [],
        pendientesOrdenes: [],
        registradas: registradasVacias,
        practica: practicaDefecto,
      });

      expect(cola).toHaveLength(1);
      expect(cola[0].id).toBe('buzon-b-con-adjunto');
    });

    it('incluye siempre facturas válidas de Compras (todas traen adjuntoId y path)', () => {
      const fc = mockFacturaOrigen('oc-compras-1');
      const cola = construirColaPorHacer({
        empresaId: 'empresa-golden-touch',
        esGt: true,
        facturasBuzon: [],
        facturasCompras: [fc],
        pendientesOrdenes: [],
        registradas: registradasVacias,
        practica: practicaDefecto,
      });

      expect(cola).toHaveLength(1);
      expect(cola[0].origen).toBe('compras_archivo');
      expect(cola[0].archivoNombre).toBe('f.pdf');
    });
  });

  describe('Regla multi-empresa: cola independiente por empresa', () => {
    it('para Golden Touch: muestra facturas de buzón de GT y compras de GT, pero no de filiales', () => {
      const buzonGt = mockBuzon('b-gt', { empresaId: 'empresa-golden-touch' });
      const buzonFilial = mockBuzon('b-filial', { empresaId: 'empresa-filial-1' });
      const fcGt = mockFacturaOrigen('oc-gt');

      const cola = construirColaPorHacer({
        empresaId: 'empresa-golden-touch',
        esGt: true,
        facturasBuzon: [buzonGt, buzonFilial],
        facturasCompras: [fcGt],
        pendientesOrdenes: [],
        registradas: registradasVacias,
        practica: practicaDefecto,
      });

      const ids = cola.map((x) => x.id);
      expect(ids).toContain('buzon-b-gt');
      expect(ids).toContain('compras-adj-oc-gt');
      expect(ids).not.toContain('buzon-b-filial');
    });

    it('para empresa filial: muestra solo facturas de buzón de esa filial, sin compras ni órdenes de GT', () => {
      const buzonGt = mockBuzon('b-gt', { empresaId: 'empresa-golden-touch' });
      const buzonFilial1 = mockBuzon('b-filial1', { empresaId: 'empresa-filial-1' });
      const buzonFilial2 = mockBuzon('b-filial2', { empresaId: 'empresa-filial-2' });
      const fcGt = mockFacturaOrigen('oc-gt');
      const ordenGt: RetencionItem = {
        orden: mockOrden('oc-gt-orden', { factura_recepcion_path: 'oc-gt-orden/factura.pdf' }),
        proveedorNombre: 'Prov GT',
      };

      const cola = construirColaPorHacer({
        empresaId: 'empresa-filial-1',
        esGt: false,
        facturasBuzon: [buzonGt, buzonFilial1, buzonFilial2],
        facturasCompras: [fcGt],
        pendientesOrdenes: [ordenGt],
        registradas: registradasVacias,
        practica: practicaDefecto,
      });

      expect(cola).toHaveLength(1);
      expect(cola[0].id).toBe('buzon-b-filial1');
      expect(cola[0].empresaId).toBe('empresa-filial-1');
    });
  });

  describe('Deduplicación entre archivo de Compras y orden de recepción', () => {
    it('no duplica una orden si ya está listada como archivo de Compras', () => {
      const ordenId = 'oc-compartida';
      const fc = mockFacturaOrigen(ordenId, { origen: { tipo: 'oc', id: ordenId } });
      const ordenItem: RetencionItem = {
        orden: mockOrden(ordenId, {
          factura_recepcion_path: `${ordenId}/recepcion.pdf`,
          factura_recepcion_nombre: 'recepcion.pdf',
        }),
        proveedorNombre: 'Proveedor Compartido',
      };

      const cola = construirColaPorHacer({
        empresaId: 'empresa-golden-touch',
        esGt: true,
        facturasBuzon: [],
        facturasCompras: [fc],
        pendientesOrdenes: [ordenItem],
        registradas: registradasVacias,
        practica: practicaDefecto,
      });

      expect(cola).toHaveLength(1);
      expect(cola[0].origen).toBe('compras_archivo');
      expect(cola[0].id).toBe(`compras-${fc.adjuntoId}`);
    });
  });

  describe('Filtro por estatus de Buzón', () => {
    it('solo incluye facturas de buzón con estatus recibida o en_revision', () => {
      const recibida = mockBuzon('b-recibida', { estatus: 'recibida' });
      const enRevision = mockBuzon('b-revision', { estatus: 'en_revision' });
      const retenida = mockBuzon('b-retenida', { estatus: 'retenida' });
      const descartada = mockBuzon('b-descartada', { estatus: 'descartada' });

      const cola = construirColaPorHacer({
        empresaId: 'empresa-golden-touch',
        esGt: true,
        facturasBuzon: [recibida, enRevision, retenida, descartada],
        facturasCompras: [],
        pendientesOrdenes: [],
        registradas: registradasVacias,
        practica: practicaDefecto,
      });

      const ids = cola.map((x) => x.id);
      expect(ids).toContain('buzon-b-recibida');
      expect(ids).toContain('buzon-b-revision');
      expect(ids).not.toContain('buzon-b-retenida');
      expect(ids).not.toContain('buzon-b-descartada');
    });
  });

  describe('Resolución de orden asociada y soporte físico', () => {
    it('resuelve orden padre desde todasOrdenes aunque no esté en pendientesOrdenes', () => {
      const fc = mockFacturaOrigen('oc-resuelto');
      const ordenResuelta: RetencionItem = {
        orden: mockOrden('oc-resuelto', {
          oc_codigo: 'OC-2026-0999',
          total: 450,
          total_moneda: 'USD',
          iva_monto: 50,
        }),
        proveedorNombre: 'DISTRIBUIDORA REAL, C.A',
      };

      const cola = construirColaPorHacer({
        empresaId: 'empresa-golden-touch',
        esGt: true,
        facturasBuzon: [],
        facturasCompras: [fc],
        pendientesOrdenes: [], // Vacío en pendientes
        todasOrdenes: [ordenResuelta], // Resuelto
        registradas: registradasVacias,
        practica: practicaDefecto,
      });

      expect(cola).toHaveLength(1);
      expect(cola[0].codigo).toBe('OC-2026-0999');
      expect(cola[0].proveedorNombre).toBe('DISTRIBUIDORA REAL, C.A');
      expect(cola[0].total).toBe(450);
      expect(cola[0].ivaMonto).toBe(50);
      expect(cola[0].rawOrdenItem).toBeDefined();
    });

    it('excluye órdenes canceladas o desistidas de la cola por hacer', () => {
      const fc = mockFacturaOrigen('oc-cancelada');
      const ordenCancelada: RetencionItem = {
        orden: mockOrden('oc-cancelada', { estado: 'cancelada' }),
        proveedorNombre: 'Proveedor Cancelado',
      };

      const cola = construirColaPorHacer({
        empresaId: 'empresa-golden-touch',
        esGt: true,
        facturasBuzon: [],
        facturasCompras: [fc],
        pendientesOrdenes: [],
        todasOrdenes: [ordenCancelada],
        registradas: registradasVacias,
        practica: practicaDefecto,
      });

      expect(cola).toHaveLength(0);
    });

    it('asigna el soporte físico correspondiente según soportesFisicos', () => {
      const fc = mockFacturaOrigen('oc-con-fisico');
      const cola = construirColaPorHacer({
        empresaId: 'empresa-golden-touch',
        esGt: true,
        facturasBuzon: [],
        facturasCompras: [fc],
        pendientesOrdenes: [],
        registradas: registradasVacias,
        practica: practicaDefecto,
        soportesFisicos: {
          [`compras-${fc.adjuntoId}`]: {
            recibido: true,
            entregadoPor: 'Kelvin Peña',
            recibidoEn: '2026-11-25T10:00:00Z',
          },
        },
      });

      expect(cola).toHaveLength(1);
      expect(cola[0].soporteFisico?.recibido).toBe(true);
      expect(cola[0].soporteFisico?.entregadoPor).toBe('Kelvin Peña');
    });
  });

  describe('desglosarColaParaRegistro · paridad 1:1 con Por hacer e inclusión de servicios', () => {
    it('incluye OC, compras directas, servicios directos y buzón sumando exactamente igual que colaPorHacer', () => {
      const fcOc = mockFacturaOrigen('oc-1');
      const fcServ = mockFacturaOrigen('sd-1', {
        adjuntoId: 'adj-sd-1',
        modulo: 'servicio' as any,
        origen: { tipo: 'servicio_directo', id: 'sd-1' },
      });
      const fcCompra = mockFacturaOrigen('cd-1', {
        adjuntoId: 'adj-cd-1',
        modulo: 'compra' as any,
        origen: { tipo: 'compra_directa', id: 'cd-1' },
      });
      const buz = mockBuzon('b-1');
      const directosExtra = new Map([
        ['sd-1', { id: 'sd-1', codigo: 'SD-001', proveedorId: 'prov-sd', proveedorNombre: 'Servicios Eléctricos C.A.', moneda: 'Bs' as const, total: 5000 }],
        ['cd-1', { id: 'cd-1', codigo: 'CD-001', proveedorId: 'prov-cd', proveedorNombre: 'Suministros Directos C.A.', moneda: 'USD' as const, total: 200 }],
      ]);

      const cola = construirColaPorHacer({
        empresaId: 'empresa-golden-touch',
        esGt: true,
        facturasBuzon: [buz],
        facturasCompras: [fcOc, fcServ, fcCompra],
        pendientesOrdenes: [],
        directosExtra,
        registradas: registradasVacias,
        practica: practicaDefecto,
      });

      const { comprasYServicios, buzon } = desglosarColaParaRegistro(cola, directosExtra);
      expect(comprasYServicios.length + buzon.length).toBe(cola.length);
      expect(comprasYServicios.map((x) => x.docKind).sort()).toEqual(['compra_directa', 'oc', 'servicio_directo']);
      const serv = comprasYServicios.find((x) => x.docKind === 'servicio_directo');
      expect(serv).toMatchObject({
        etiquetaTipo: 'Servicio',
        codigo: 'SD-001',
        proveedorId: 'prov-sd',
        adjuntoId: 'adj-sd-1',
      });
      expect(buzon).toHaveLength(1);
    });

    it('propaga analistaRaw desde directosExtra (actorNombre o actor) al desglosar', () => {
      const fcCompra = mockFacturaOrigen('cd-ana', {
        adjuntoId: 'adj-cd-ana',
        modulo: 'compra' as any,
        origen: { tipo: 'compra_directa', id: 'cd-ana' },
      });
      const fcServ = mockFacturaOrigen('sd-ana', {
        adjuntoId: 'adj-sd-ana',
        modulo: 'servicio' as any,
        origen: { tipo: 'servicio_directo', id: 'sd-ana' },
      });
      const directosExtra = new Map([
        ['cd-ana', { id: 'cd-ana', codigo: 'CD-9', proveedorNombre: 'Prov CD', moneda: 'USD' as const, total: 50, actor: 'comprasanalista9@gmail.com', actorNombre: 'KELVIN PEÑA' }],
        ['sd-ana', { id: 'sd-ana', codigo: 'SD-9', proveedorNombre: 'Prov SD', moneda: 'USD' as const, total: 80, actor: 'asistentecomprasgt2@gmail.com', actorNombre: null }],
      ]);

      const cola = construirColaPorHacer({
        empresaId: 'empresa-golden-touch',
        esGt: true,
        facturasBuzon: [],
        facturasCompras: [fcCompra, fcServ],
        pendientesOrdenes: [],
        directosExtra,
        registradas: registradasVacias,
        practica: practicaDefecto,
      });

      const { comprasYServicios } = desglosarColaParaRegistro(cola, directosExtra);
      expect(comprasYServicios.find((x) => x.docId === 'cd-ana')?.analistaRaw).toBe('KELVIN PEÑA');
      expect(comprasYServicios.find((x) => x.docId === 'sd-ana')?.analistaRaw).toBe('asistentecomprasgt2@gmail.com');
    });
  });
});

