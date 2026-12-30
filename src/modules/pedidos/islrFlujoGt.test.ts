import { expect, it, vi } from 'vitest';
import type { Orden } from '@/shared/lib/types';
import { textoOrdenPagar } from './confirmadasPagarTxt';
import { calcularRetencionesCompras, columnasRetencionesCompras, uiInicialRetenciones } from './retencionesCompras';
import { islrCatalogoParaPago } from './islrCatalogoPago';
import { baseIslrDeServicios } from '@/modules/retenciones/baseIslrServicios';
import { calcularRetencionIslr, CONFIG_RETENCION_DEFECTO } from '@/modules/libroFiscal/retencionesCalculo';
import { conceptosIslrDecretoGt, type RetencionPracticada } from '@/modules/libroFiscal/retencionesFiscal.repository';
import { generarDocComprobanteRetencionPdf, valoresDeColumnas } from '@/modules/libroFiscal/comprobanteRetencionPdf';

vi.mock('@/shared/lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) },
}));

const servicio = {
  tipo: 'servicio', codigo: 'SS-PRUEBA-ISLR', oc_codigo: 'CS-PRUEBA-ISLR', total: 1160,
  total_moneda: 'Bs', estado: 'confirmada_pagar', condiciones_pago: 'contado',
  comprobante_tipo: 'factura', retencion_momento: 'antes_de_pagar',
  metodo_pago: [{ metodo: 'transferencia', moneda: 'Bs', monto: 0 }],
  items: [{ nombre: 'Reparación de prueba', cantidad: 1, precio: 1000, es_servicio: true,
    islr_sujeto: 3, islr_codigo: '055', islr_concepto: '9.11 · SERVICIOS' }],
} as unknown as Orden;
const producto = {
  ...servicio, tipo: 'producto', codigo: 'SP-PRUEBA-ISLR', oc_codigo: 'OC-PRUEBA-ISLR',
  items: [{ nombre: 'Repuesto de prueba', cantidad: 1, precio: 1000, es_servicio: false }],
} as Orden;

const mixta: Orden = {
  ...producto,
  oc_codigo: 'OC-PRUEBA-MIXTA',
  items: [
    { ...producto.items[0], precio: 600 },
    { ...servicio.items[0], precio: 400 },
  ],
};

it.each([
  { orden: servicio, baseEsperada: 1000, retenido: '20,00', neto: '1.020,00' },
  { orden: mixta, baseEsperada: 400, retenido: '8,00', neto: '1.032,00' },
])('$orden.oc_codigo muestra el mismo ISLR en WhatsApp y el comprobante', async ({ orden, baseEsperada, retenido, neto }) => {
  const catalogo = islrCatalogoParaPago(orden);
  expect(catalogo).toEqual({ estado: 'tasa_plana', porcentaje: 2, codigos: ['055'] });
  if (catalogo.estado !== 'tasa_plana') throw new Error('Falta tasa de catálogo');
  const baseIslr = baseIslrDeServicios(orden, 1000);
  expect(baseIslr).toBe(baseEsperada);
  const ui = uiInicialRetenciones({});
  ui.iva = { activa: true, manual: false, pct: '75', monto: '' };
  ui.islr = { activa: true, manual: false, pct: String(catalogo.porcentaje), monto: '' };
  const compra = calcularRetencionesCompras(ui, { baseImponible: 1000, baseIslr, iva: 160, igtf: 0 });
  const concepto = conceptosIslrDecretoGt().find(c => c.codigo === '055')!;
  const fiscal = calcularRetencionIslr({ montoPago: baseIslr, concepto, moneda: 'Bs' }, CONFIG_RETENCION_DEFECTO);
  expect(compra.islr).toEqual({ pct: fiscal.porcentaje, monto: fiscal.montoRetenido });
  expect(compra.iva).toEqual({ pct: 75, monto: 120 });
  const ordenMensaje = { ...orden, ...columnasRetencionesCompras(compra) };
  for (const version of ['corta','larga'] as const) {
    const mensaje = textoOrdenPagar(ordenMensaje, null, undefined, null, undefined, { version });
    expect(mensaje).toContain('Retención ISLR (2%)');
    expect(mensaje.split('\n').find(linea => linea.includes('Retención ISLR'))).toContain(`Bs ${retenido}`);
    expect(mensaje).toContain(`Bs ${neto}`);
  }

  const comprobante: RetencionPracticada = {
    ...fiscal, id: 'fiscal-prueba', tipo: 'islr', direccion: 'practicada', estado: 'registrada',
    numeroComprobante: 'PRUEBA-SIN-VALIDEZ', docKind: 'oc', docId: null, docCodigo: orden.oc_codigo!,
    facturaNumero: null, facturaControl: null, contraparteId: null, contraparteRif: null, conceptoId: concepto.id,
    facturaFecha: '2026-12-30', periodo: '202612', quincena: 2, moneda: 'Bs', conceptoCodigo: '055',
    conceptoNombre: 'SERVICIOS', contraparteNombre: 'Proveedor de prueba', contraparteSujeto: 'pj_domiciliada',
    facturaTotal: 1160, montoBs: fiscal.montoRetenido, tasa: null, createdAt: '2026-12-30T14:00:00Z',
    comprobantePath: null, comprobanteNombre: null, observacion: null, anulada: false,
    anuladaMotivo: null, declaradaEn: null, declaradaPor: null, actorName: null, updatedAt: null,
  };
  expect(valoresDeColumnas(comprobante)).toMatchObject({ pct: '2%', monto: `Bs ${retenido}`, concepto_codigo: '055' });
  const pdf = await generarDocComprobanteRetencionPdf(comprobante, CONFIG_RETENCION_DEFECTO, null,
    { incluirLogo: false, incluirFirma: false, incluirSello: false, incluirQr: false });
  expect(pdf.output()).toContain('2%');
  expect(pdf.output()).toContain(retenido);
});

it('la OC de solo productos tiene base ISLR cero y conserva IVA sin generar ISLR', () => {
  const ui = uiInicialRetenciones({ retencion_islr_pct: 2, retencion_islr_monto: 20, retencion_iva_pct: 75, retencion_iva_monto: 120 });
  const baseIslr = baseIslrDeServicios(producto, 1000);
  expect(baseIslr).toBe(0);
  expect(islrCatalogoParaPago(producto)).toEqual({ estado: 'sin_servicios' });
  const calculo = calcularRetencionesCompras(ui, { baseImponible: 1000, baseIslr, iva: 160, igtf: 0 });
  expect(calculo.islr).toEqual({ pct: 0, monto: 0 });
  expect(calculo.iva).toEqual({ pct: 75, monto: 120 });
  const mensaje = textoOrdenPagar({ ...producto, ...columnasRetencionesCompras(calculo) }, null);
  expect(mensaje).not.toContain('Retención ISLR');
  expect(mensaje).toContain('Retención IVA');
});
