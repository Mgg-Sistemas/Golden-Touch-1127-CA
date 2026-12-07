import { describe, expect, it, vi } from 'vitest';
import { previewPdf } from '@/shared/lib/reportePreview';
import type { MaquinariaEquipo } from './maquinariaEquipos.repository';
import {
  FILTRO_REPORTE_DINAMICO_INICIAL,
  ensamblarFichasReporteDinamico,
  extraerNumeroComprobanteTesoreria,
  formatearLineaFacturaRepuesto,
  type ContextoEnsamblajeBitacora,
} from './reporteDinamicoBitacora';
import { generarReporteDinamicoBitacoraPdf } from './reporteDinamicoBitacoraPdf';

vi.mock('@/shared/lib/reportePreview', () => ({ previewPdf: vi.fn() }));
vi.mock('@/shared/lib/pdfLogo', () => ({ loadLogoPdfEmpresa: async () => null, dibujarLogoPdf: vi.fn(), anchoLogoPdf: () => 20 }));

function crearContextoBase(): ContextoEnsamblajeBitacora {
  const eq1 = {
    id: 'eq-1',
    equipo: 'MACHITO BLANCO',
    marca: 'TOYOTA',
    modelo: 'LAND CRUISER',
    anio: 2022,
    tipo: 'VEHÍCULO',
    placa: 'AM643MA',
    serial: 'JTE123456',
    propietario: 'GOLDEN TOUCH 1127',
    ubicacion: 'MINA GOLDEN TOUCH',
    mantenimiento_cada_km: 5000,
    mantenimiento_base_km: 100000,
    activo: true,
  } as MaquinariaEquipo;

  const eq2 = {
    id: 'eq-2',
    equipo: 'CAMIONETA ENCAVA EP-1000',
    marca: 'ENCAVA',
    modelo: 'EP-1000',
    anio: 2026,
    tipo: 'PICK-UP',
    placa: 'A96BM3R',
    serial: 'LVAV2MBB3',
    propietario: 'MINERAL GROUP GUAYANA',
    ubicacion: 'LA GUAIRA',
    activo: true,
  } as MaquinariaEquipo;

  return {
    equipos: [eq1, eq2],
    mantenimientos: [
      {
        id: 'm-1',
        equipo_id: 'eq-1',
        fecha: '2026-11-30',
        tipo: 'reparacion',
        tipos: ['reparacion'],
        pieza: null,
        horometro: 526769,
        kilometraje: 103000,
        alerta_km: null,
        aceite_lts: null,
        refrigerante_lts: null,
        gasoil_lts: null,
        trabajo: 'RECONSTRUCCIÓN DE CAJA DE CAMBIOS',
        consumibles: null,
        mecanico: 'TALLER VOLTIO',
        ubicacion: 'MINA',
        observacion: 'Orden de servicio OS-2026-0014 · Solicitud de Servicio SS-2026-0093',
        created_by: 'maquinariamgg@gmail.com',
        actor_name: 'JOSE GREGORIO',
        created_at: '2026-11-30T15:00:00Z',
      },
    ],
    ordenesServicio: [
      {
        id: 'os-1',
        codigo: 'OS-2026-0014',
        equipo_id: 'eq-1',
        tipo: 'reparacion',
        urgencia: 'alta',
        intervenciones: [],
        trabajos: ['RECONSTRUCCIÓN DE CAJA DE CAMBIOS'],
        origen: 'externo',
        responsable: 'JOSE GREGORIO',
        descripcion: 'Reconstrucción completa',
        estado: 'realizada',
        repuestos: [],
        horometro: 526769,
        kilometraje: 103000,
        solicitud_salida_id: null,
        orden_compra_id: 'oc-1',
        estado_equipo_previo: null,
        nota_cierre: null,
        created_by: 'maquinariamgg@gmail.com',
        actor_name: 'JOSE GREGORIO',
        created_at: '2026-11-30T12:00:00Z',
        updated_at: null,
        cerrada_at: '2026-11-30T18:00:00Z',
        compras_notificada_at: null,
      },
    ],
    ordenesCompra: [
      {
        id: 'oc-1',
        codigo: 'SS-2026-0093',
        oc_codigo: 'CS-2026-0052',
        tipo: 'servicio',
        estado: 'pagada',
        solicitante: 'JOSE GREGORIO TORRES LOZADA',
        solicitante_email: 'maquinariamgg@gmail.com',
        oc_creada_por: 'analista1mgg@gmail.com',
        proveedor_id: 'prov-1',
        total: 1400,
        total_moneda: 'USD',
        created_at: '2026-11-30T13:00:00Z',
        pagada_en: '2026-12-03T18:57:00Z',
        caja_id: 'caja-1',
        caja_mov_id: 'mc-1',
        factura_path: 'oc-1/factura-0052.jpeg',
        factura_nombre: 'factura-0052.jpeg',
        comprobantes_pago: [{ path: 'oc-1/comp-0052.jpeg', nombre: 'comp-0052.jpeg' }],
        metodo_pago: [{ metodo: 'binance_usdt', moneda: 'USDT', monto: 1400, datos: { email_o_id: 'TFHbc5L' } }],
        items: [
          {
            nombre: 'GOMA DE PANEL',
            cantidad: 4,
            unidad: 'UND',
            precio: 3.4,
            precio_usd: 3.4,
            equipo_id: 'eq-1',
            categoria_servicio: 'REPUESTOS',
            pieza_maquinaria: true,
          },
          {
            nombre: 'JUEGO DE BRONCES',
            cantidad: 1,
            unidad: 'UND',
            precio: 1386.4,
            precio_usd: 1386.4,
            equipo_id: 'eq-1',
            categoria_servicio: 'REPUESTOS',
            pieza_maquinaria: true,
          },
        ],
      },
    ],
    serviciosDirectos: [
      {
        id: 'sd-1',
        codigo: 'SD-2026-0014',
        descripcion: 'SERVICIO DE RADIADOR',
        estado: 'finalizada',
        gasto: 120,
        moneda: 'USD',
        proveedor_nombre: 'RADIADORES CASTRO',
        equipo_id: 'eq-2',
        solicitante: 'EDINSON ANGULO',
        actor: 'analista2@gmail.com',
        actor_name: 'KATHERINNE',
        created_at: '2026-12-01T10:00:00Z',
        finalizada_at: '2026-12-01T14:00:00Z',
        caja_mov_id: 'mc-2',
        adjunto_path: 'sd-1/fac-radiador.pdf',
        adjunto_nombre: 'fac-radiador.pdf',
        items: [{ descripcion: 'MANTENIMIENTO DE RADIADOR', cantidad: 1, gasto: 120, equipo_id: 'eq-2', categoria: 'MANTENIMIENTO' }],
      },
    ],
    entregasAlmacen: [],
    movimientosCaja: [
      {
        id: 'mc-1',
        caja_id: 'caja-1',
        tipo: 'salida',
        monto: 1400,
        moneda: 'USDT',
        motivo: 'Pago OC CS-2026-0052 · pago: ID Binance NEVP · USDT',
        cuenta: 'USDT2',
        ref_orden_id: 'oc-1',
        at: '2026-12-03T18:57:11Z',
      },
      {
        id: 'mc-2',
        caja_id: 'caja-2',
        tipo: 'salida',
        monto: 120,
        moneda: 'Bs',
        motivo: 'Pago SD-2026-0014 · pago: Ref. Bs 4050 · Bs',
        cuenta: 'general',
        at: '2026-12-01T14:00:00Z',
      },
    ],
    cajasPorId: new Map([['caja-1', 'CAJA USDT'], ['caja-2', 'CAJA GENERAL BS']]),
    proveedoresPorId: new Map([['prov-1', 'REPUESTOS GUAYANA C.A.']]),
    lecturasPorEquipo: new Map(),
    resolverNombre: (guardado, correo) => {
      if (correo === 'analista1mgg@gmail.com') return 'JAVIER PEREZ';
      if (correo === 'analista2@gmail.com') return 'KATHERINNE LOPEZ';
      return guardado || correo || '';
    },
  };
}

describe('reporteDinamicoBitacora', () => {
  it('extrae el número de comprobante de Tesorería desde el motivo y correlativos', () => {
    expect(extraerNumeroComprobanteTesoreria([
      { id: '1', motivo: 'Pago OC CS-2026-0050 · pago: Ref. Bs 4050 · Bs' },
    ])).toBe('Ref. Bs 4050');

    expect(extraerNumeroComprobanteTesoreria([
      { id: '2', motivo: 'Pago OC CS-2026-0052 · pago: ID Binance NEVP · USDT' },
    ])).toBe('ID Binance NEVP');
  });

  it('formatea las líneas de repuestos estilo factura', () => {
    const linea = formatearLineaFacturaRepuesto({
      descripcion: 'Goma',
      cantidad: 4,
      unidad: 'und',
      precioUnitario: 3.4,
      subtotal: 13.6,
      moneda: 'USD',
      origen: 'compra',
    });
    expect(linea).toContain('- GOMA');
    expect(linea).toContain('4 UND');
    expect(linea).toContain('3,40');
    expect(linea).toContain('TOTAL');
    expect(linea).toContain('13,60');
  });

  it('cruza bitácora, compras y tesorería sin duplicar OS ya reflejadas', () => {
    const ctx = crearContextoBase();
    const fichas = ensamblarFichasReporteDinamico(ctx, {
      ...FILTRO_REPORTE_DINAMICO_INICIAL,
      tipoReporte: 'mantenimiento_servicio',
      alcance: 'todos',
    });
    expect(fichas).toHaveLength(2);
    const f1 = fichas.find((f) => f.equipo.id === 'eq-1')!;
    expect(f1.mantenimientos).toHaveLength(1);
    const m = f1.mantenimientos[0];
    expect(m.tipoMantenimiento).toBe('REPARACIÓN');
    expect(m.costoServicio).toBe(1400);
    expect(m.solicitadoPor).toBe('JOSE GREGORIO TORRES LOZADA');
    expect(m.analistaSolicitud).toBe('JAVIER PEREZ');
    expect(m.numeroComprobantePago).toBe('ID Binance NEVP');
    expect(m.facturas).toHaveLength(2);
    expect(f1.totalesMantPorMoneda).toEqual({ USD: 1400 });
  });

  it('arma el reporte de REPUESTOS E INSUMOS con proveedor, datos de pago, comprobante y totales', () => {
    const ctx = crearContextoBase();
    const fichas = ensamblarFichasReporteDinamico(ctx, {
      ...FILTRO_REPORTE_DINAMICO_INICIAL,
      tipoReporte: 'repuestos_insumos',
      alcance: 'equipo',
      equipoId: 'eq-1',
    });
    expect(fichas).toHaveLength(1);
    expect(fichas[0].repuestos).toHaveLength(1);
    const rep = fichas[0].repuestos[0];
    expect(rep.proveedor).toBe('REPUESTOS GUAYANA C.A.');
    expect(rep.numeroComprobantePago).toBe('ID Binance NEVP');
    expect(rep.items).toHaveLength(2);
    expect(rep.total).toBe(1400);
    expect(fichas[0].totalesRepPorMoneda).toEqual({ USD: 1400 });
  });

  it('genera PDF de MANTENIMIENTO Y SERVICIO con placa, solicitante, analista, comprobante y próximo mantenimiento', async () => {
    const ctx = crearContextoBase();
    const fichas = ensamblarFichasReporteDinamico(ctx, {
      ...FILTRO_REPORTE_DINAMICO_INICIAL,
      tipoReporte: 'mantenimiento_servicio',
      alcance: 'equipo',
      equipoId: 'eq-1',
      fechaProximoManual: '2026-12-30',
    });
    await generarReporteDinamicoBitacoraPdf({
      tipoReporte: 'mantenimiento_servicio',
      fichas,
      subtituloFiltros: 'MACHITO BLANCO · Todo el historial',
    });
    const [doc, nombre] = vi.mocked(previewPdf).mock.lastCall!;
    const out = doc.output();
    for (const esperado of [
      'MACHITO BLANCO',
      'AM643MA',
      'REPARACIÓN',
      'RECONSTRUCCIÓN DE CAJA DE CAMBIOS',
      'JOSE GREGORIO TORRES LOZADA',
      'JAVIER PEREZ',
      'ID Binance NEVP',
      'factura-0052.jpeg',
      'PRÓXIMO MANTENIMIENTO: 30/12/2026',
    ]) {
      expect(out).toContain(esperado);
    }
    expect(nombre).toContain('Mantenimiento y Servicio');
  });

  it('genera PDF de REPUESTOS E INSUMOS estilo factura con proveedor, ítems y totales', async () => {
    const ctx = crearContextoBase();
    const fichas = ensamblarFichasReporteDinamico(ctx, {
      ...FILTRO_REPORTE_DINAMICO_INICIAL,
      tipoReporte: 'repuestos_insumos',
      alcance: 'equipo',
      equipoId: 'eq-1',
    });
    await generarReporteDinamicoBitacoraPdf({
      tipoReporte: 'repuestos_insumos',
      fichas,
      subtituloFiltros: 'MACHITO BLANCO · Todo el historial',
    });
    const [doc, nombre] = vi.mocked(previewPdf).mock.lastCall!;
    const out = doc.output();
    for (const esperado of [
      'MACHITO BLANCO',
      'AM643MA',
      '- GOMA DE PANEL',
      'REPUESTOS GUAYANA C.A.',
      'ID Binance NEVP',
      'TOTAL REPUESTOS E INSUMOS',
    ]) {
      expect(out).toContain(esperado);
    }
    expect(nombre).toContain('Repuestos e Insumos');
  });
});
