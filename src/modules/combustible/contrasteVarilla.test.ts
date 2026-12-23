import { describe, expect, it } from 'vitest';
import type { TanqueCombustible } from '@/shared/lib/types';
import {
  calcularContrasteVarilla,
  detectarTanqueMovilPorEquipo,
  litrosPorCmTanque,
  obtenerToleranciaVarillaCm,
} from './contrasteVarilla';

const tanque1 = (over: Partial<TanqueCombustible> = {}): TanqueCombustible => ({
  id: 't1',
  nombre: 'TANQUE #1',
  tipo: 'cilindrico_horizontal',
  es_movil: false,
  capacidad_litros: 36302,
  saldo_litros: 257,
  saldo_usd: 180,
  tasa_usd_litro: 0.7,
  ...over,
} as TanqueCombustible);

describe('contrasteVarilla', () => {
  it('usa 8 cm por defecto en Tanque #1, 4,5 cm (90 L) en Tanque #3 y permite override configurable', () => {
    const t3 = tanque1({ nombre: 'TANQUE #3 (Camión de Lubricación)', tipo: 'rectangular', es_movil: true, capacidad_litros: 1980 });
    expect(obtenerToleranciaVarillaCm(tanque1())).toBe(8);
    expect(litrosPorCmTanque(tanque1(), 8)).toBeCloseTo(375.94, 1);
    expect(obtenerToleranciaVarillaCm(t3)).toBe(4.5);
    expect(litrosPorCmTanque(t3, 4.5)).toBe(90);
    expect(obtenerToleranciaVarillaCm(tanque1({ tolerancia_varilla_cm: 10 }))).toBe(10);
  });

  it('devuelve null cuando el campo opcional queda vacío', () => {
    expect(calcularContrasteVarilla({ tanque: tanque1(), saldoPrevio: 257, litrosMovimiento: 10000, varillaCm: '' }))
      .toEqual({ ok: null, error: null });
  });

  it('detecta saldo en contra y marca alerta cuando residuo + faltante supera la tolerancia', () => {
    // 10.000 L en Tanque #1 ≈ 76,08 cm; esperado = 10.257 L; faltante ≈ 257 L; 257 + 257 = 514 > 375,94 L
    const r = calcularContrasteVarilla({
      tanque: tanque1(),
      saldoPrevio: 257,
      litrosMovimiento: 10000,
      varillaCm: 76.08,
    });
    expect(r.error).toBeNull();
    expect(r.ok?.estado).toBe('contra');
    expect(r.ok?.faltante).toBeGreaterThan(250);
    expect(r.ok?.superaTolerancia).toBe(true);
  });

  it('detecta saldo en contra dentro de tolerancia cuando residuo + faltante <= 375,94 L', () => {
    // 257 residuo + ~50 faltante = ~307 <= 375,94
    const r = calcularContrasteVarilla({
      tanque: tanque1(),
      saldoPrevio: 257,
      litrosMovimiento: 10000,
      varillaCm: 77.22,
    });
    expect(r.error).toBeNull();
    expect(r.ok?.estado).toBe('contra');
    expect(r.ok?.superaTolerancia).toBe(false);
  });

  it('detecta saldo a favor cuando la varilla supera el saldo esperado', () => {
    // 78 cm en Tanque #1 > 10.257 L (77,49 cm)
    const r = calcularContrasteVarilla({
      tanque: tanque1(),
      saldoPrevio: 257,
      litrosMovimiento: 10000,
      varillaCm: 78,
    });
    expect(r.error).toBeNull();
    expect(r.ok?.estado).toBe('favor');
    expect(r.ok?.sobrante).toBeGreaterThan(0);
    expect(r.ok?.superaTolerancia).toBe(false);
  });

  it('rechaza valores negativos', () => {
    const r = calcularContrasteVarilla({
      tanque: tanque1(),
      saldoPrevio: 257,
      litrosMovimiento: 10000,
      varillaCm: -2,
    });
    expect(r.ok).toBeNull();
    expect(r.error).toContain('negativa');
  });

  it('rechaza alturas que superan el máximo físico del tanque (ej. 2.000.000 cm)', () => {
    const r1 = calcularContrasteVarilla({
      tanque: tanque1(),
      saldoPrevio: 8107,
      litrosMovimiento: 10000,
      varillaCm: 2000000,
    });
    expect(r1.ok).toBeNull();
    expect(r1.error).toContain('238 cm');

    const rT3 = calcularContrasteVarilla({
      tanque: tanque1({ nombre: 'TANQUE #3', tipo: 'rectangular', capacidad_litros: 1980 }),
      saldoPrevio: 100,
      litrosMovimiento: 200,
      varillaCm: 120,
    });
    expect(rT3.ok).toBeNull();
    expect(rT3.error).toContain('99 cm');

    const rOk = calcularContrasteVarilla({
      tanque: tanque1(),
      saldoPrevio: 0,
      litrosMovimiento: 36302,
      varillaCm: 238,
    });
    expect(rOk.error).toBeNull();
    expect(rOk.ok?.cm).toBe(238);
  });

  it('no suma el saldo operativo normal al faltante cuando el tanque no estaba en zona de fondo', () => {
    // Caso real reportado: 8.107 L previos + 10.000 L entrada = 18.107 L esperados; varilla 78 cm = 10.349,08 L
    const r = calcularContrasteVarilla({
      tanque: tanque1(),
      saldoPrevio: 8107,
      litrosMovimiento: 10000,
      varillaCm: 78,
    });
    expect(r.error).toBeNull();
    expect(r.ok?.esResiduoFondo).toBe(false);
    expect(r.ok?.acumulado).toBe(r.ok?.faltante);
    expect(r.ok?.faltante).toBeCloseTo(7757.92, 1);
    expect(r.ok?.superaTolerancia).toBe(true);
  });

  it('soporta operación resta para el tanque origen en un traslado', () => {
    // 10.500 - 500 = 10.000 L esperados (≈ 76,08 cm); si la varilla da 75 cm (< 10.000 L) hay faltante
    const r = calcularContrasteVarilla({
      tanque: tanque1(),
      saldoPrevio: 10500,
      litrosMovimiento: 500,
      varillaCm: 75,
      operacion: 'resta',
    });
    expect(r.error).toBeNull();
    expect(r.ok?.operacion).toBe('resta');
    expect(r.ok?.saldoEsperado).toBe(10000);
    expect(r.ok?.estado).toBe('contra');
    expect(r.ok?.faltante).toBeGreaterThan(0);
  });

  it('detecta cuando se elige un tanque móvil en Surtir sin confundir equipos normales', () => {
    const tanques = [
      tanque1(),
      { id: 't3', nombre: 'TANQUE #3', tipo: 'rectangular', es_movil: true, capacidad_litros: 1980, saldo_litros: 257, saldo_usd: 180, tasa_usd_litro: 0.7 } as TanqueCombustible,
      { id: 'b1', nombre: 'BIDON 20L', tipo: 'rectangular', es_movil: true, capacidad_litros: 20, saldo_litros: 0, saldo_usd: 0, tasa_usd_litro: 0.7 } as TanqueCombustible,
    ];
    expect(detectarTanqueMovilPorEquipo('CAMIÓN DE SERVICIO FK617', tanques, 't1')?.id).toBe('t3');
    expect(detectarTanqueMovilPorEquipo('TANQUE #3', tanques, 't1')?.id).toBe('t3');
    expect(detectarTanqueMovilPorEquipo('EXCAVADORA CAT 320', tanques, 't1')).toBeNull();
    expect(detectarTanqueMovilPorEquipo('CAMIÓN DE SERVICIO FK617', tanques, 't3')).toBeNull();
  });
});
