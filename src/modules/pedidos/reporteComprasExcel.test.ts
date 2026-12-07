/* ============================================================
   El Excel «Compras por estado» se arma con ExcelJS (para colores y
   bordes como los demás Excel del sistema). Aquí se vuelve a leer el
   archivo generado y se comprueba lo que el usuario verá: título,
   encabezado, un bloque por estado, subtotales y total general.
   ============================================================ */
import { describe, it, expect } from 'vitest';
import type { EstadoOrden, Orden } from '@/shared/lib/types';
import { construirReporteComprasExcel } from './reporteComprasExcel';

const orden = (estado: EstadoOrden, patch: Record<string, unknown> = {}): Orden => ({
  id: patch.oc_codigo ?? crypto.randomUUID(),
  codigo: 'SP-2026-0001',
  oc_codigo: 'OC-2026-0001',
  estado,
  total: 100,
  total_moneda: null,
  notas: 'SOLICITUD DE SACOS MINEROS',
  items: [{ nombre: 'Saco', cantidad: 1, precio: 100 }],
  historial: [],
  solicitante_email: 'x@y.z',
  proveedor_id: null,
  created_at: '2026-10-01T00:00:00Z',
  ...patch,
} as unknown as Orden);

async function leer(bytes: ArrayBuffer) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes);
  return wb.worksheets[0];
}

describe('construirReporteComprasExcel', () => {
  it('arma la hoja con título, encabezado y solo los bloques de crédito y por pagar', async () => {
    const bytes = await construirReporteComprasExcel({
      ordenes: [
        orden('oc_creada', { oc_codigo: 'OC-1', total: 100 }),
        orden('cuenta_abierta', { oc_codigo: 'OC-2', total: 1000, abonado_total: 250 }),
        orden('confirmada_metodo', { oc_codigo: 'OC-3', total: 50 }),
        orden('oc_aprobada', { oc_codigo: 'OC-4', total: 3600, total_moneda: 'Bs' }),
      ],
      tasa: 36,
      generadoEn: '2026-10-19T12:00:00Z',
    });
    expect(bytes.byteLength).toBeGreaterThan(0);

    const ws = await leer(bytes);
    expect(String(ws.getCell('A1').value)).toContain('COMPRAS POR ESTADO');
    expect(ws.getCell('A4').value).toBe('TIPO');
    expect(ws.getCell('D4').value).toBe('MONTO $');
    expect(ws.getCell('E4').value).toBe('MONTO Bs');
    // Solo dos columnas de monto: no hay una tercera repitiendo el mismo número.
    expect(ws.getCell('F4').value).toBeNull();

    const codigos = ws.getColumn(2).values.map((v) => String(v ?? ''));
    expect(codigos).toContain('OC-2');
    expect(codigos).toContain('OC-4');
    expect(codigos).not.toContain('OC-1');
    expect(codigos).not.toContain('OC-3');

    const textos = ws.getColumn(1).values.map((v) => String(v ?? ''));
    expect(textos).toContain('CUENTAS A CRÉDITO (1)');
    expect(textos).toContain('POR PAGAR (1)');
    expect(textos).not.toContain('POR INDICAR MÉTODO DE PAGO (1)');
  });

  it('en la celda de la OC a crédito va el saldo, no el total', async () => {
    const ws = await leer(await construirReporteComprasExcel({
      ordenes: [orden('cuenta_abierta', { oc_codigo: 'OC-2', total: 1000, abonado_total: 250 })],
      tasa: 36,
    }));
    const fila = ws.getColumn(2).values.findIndex((v) => v === 'OC-2');
    expect(fila).toBeGreaterThan(0);
    expect(ws.getCell(fila, 4).value).toBe(750);
    expect(ws.getCell(fila, 5).value).toBe(27000);
  });

  it('el total general suma $ y Bs convirtiendo a la tasa BCV', async () => {
    const ws = await leer(await construirReporteComprasExcel({
      ordenes: [
        orden('cuenta_abierta', { oc_codigo: 'OC-1', total: 100, abonado_total: 0 }),
        orden('oc_aprobada', { oc_codigo: 'OC-4', total: 3600, total_moneda: 'Bs' }),
      ],
      tasa: 36,
    }));
    const filaTotal = ws.getColumn(1).values.findIndex((v) => v === 'TOTAL GENERAL');
    expect(filaTotal).toBeGreaterThan(0);
    expect(ws.getCell(filaTotal, 1).value).toBe('TOTAL GENERAL');
    // 100 $ + 3600 Bs/36 = 100 $ → 200 $; 3600 + 100·36 = 7200 Bs.
    expect(ws.getCell(filaTotal, 4).value).toBe(200);
    expect(ws.getCell(filaTotal, 5).value).toBe(7200);
  });

  it('sin tasa no rompe: deja en blanco la columna de la otra moneda', async () => {
    const ws = await leer(await construirReporteComprasExcel({
      ordenes: [orden('oc_aprobada', { oc_codigo: 'OC-4', total: 3600, total_moneda: 'Bs' })],
      tasa: 0,
    }));
    const fila = ws.getColumn(2).values.findIndex((v) => v === 'OC-4');
    // Sin tasa, el monto queda en su moneda (Bs) y la otra va vacía (no se inventa un 0).
    expect(ws.getCell(fila, 5).value).toBe(3600);
    expect(ws.getCell(fila, 4).value).toBe('');
  });
});
