import { describe, expect, it } from 'vitest';
import type { Producto } from '@/shared/lib/types';
import { esStockBajo, mensajeStockDiferencia, mensajeStockItem, mensajeStockTotal } from './mensajeStock';

function prod(over: Partial<Producto> = {}): Producto {
  return {
    id: 'p1',
    sku: 'VIV-001',
    nombre: 'ARROZ BLANCO',
    unidad: 'KG',
    stock: 10,
    stock_min: 20,
    precio: 1.5,
    estado: 'activo',
    ...over,
  } as Producto;
}

describe('mensajeStock', () => {
  const ahora = new Date('2026-12-22T15:30:00Z');

  it('detecta stock bajo en el 20% o menos del mínimo', () => {
    expect(esStockBajo(prod({ stock: 4, stock_min: 20 }))).toBe(true);
    expect(esStockBajo(prod({ stock: 5, stock_min: 20 }))).toBe(false);
    expect(esStockBajo(prod({ stock: 0, stock_min: 0 }))).toBe(false);
  });

  it('formatea mensaje individual con stock y estado', () => {
    const msg = mensajeStockItem(prod({ stock: 3, stock_min: 20 }), ahora);
    expect(msg).toContain('ARROZ BLANCO');
    expect(msg).toContain('VIV-001');
    expect(msg).toContain('3 KG');
    expect(msg).toContain('Bajo mínimo');
  });

  it('formatea reporte total con resumen y marca críticos', () => {
    const msg = mensajeStockTotal([
      prod({ id: '1', nombre: 'ARROZ', stock: 12, stock_min: 10 }),
      prod({ id: '2', nombre: 'POLLO', stock: 2, stock_min: 20 }),
      prod({ id: '3', nombre: 'ACEITE', stock: 0, stock_min: 10 }),
    ], { ahora });
    expect(msg).toContain('Stock actual · Cocina');
    expect(msg).toContain('Artículos: *3*');
    expect(msg).toContain('2 en nivel crítico');
    expect(msg).toContain('• ARROZ: *12 KG*');
    expect(msg).toContain('• POLLO: *2 KG* ⚠️');
    expect(msg).toContain('• ACEITE: *0 KG* ⚠️ (0)');
  });

  it('formatea aviso de diferencia entre sistema y existencia real', () => {
    const msg = mensajeStockDiferencia(prod({ stock: 10, unidad: 'KG' }), {
      cantidadReal: 6,
      nota: 'Se verificó en alacena',
      reportadoPor: 'Carlos Pérez',
      ahora,
    });
    expect(msg).toContain('Diferencia de stock');
    expect(msg).toContain('ARROZ BLANCO');
    expect(msg).toContain('VIV-001');
    expect(msg).toContain('10 KG');
    expect(msg).toContain('6 KG');
    expect(msg).toContain('Se verificó en alacena');
    expect(msg).toContain('Carlos Pérez');
  });
});
