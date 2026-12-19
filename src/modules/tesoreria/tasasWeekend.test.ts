import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockFrom = vi.fn();
const mockInvoke = vi.fn();

vi.mock('@/shared/lib/supabase', () => ({
  supabase: {
    from: (...args: unknown[]) => mockFrom(...args),
    functions: {
      invoke: (...args: unknown[]) => mockInvoke(...args),
    },
  },
}));

import { getTasaHoy, bustTasasCache } from './tasas.repository';
import { infoDiaBancario } from './calendarioBancario';

describe('Tasas cambiarias en fines de semana (lunes / mayor valor)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Sábado 19 de diciembre de 2026, 11:15 VE (15:15 UTC)
    vi.setSystemTime(new Date('2026-12-19T15:15:00Z'));
    bustTasasCache();
    mockFrom.mockReset();
    mockInvoke.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('identifica el sábado 2026-12-19 como día no hábil con fecha efectiva lunes 2026-12-21', () => {
    const info = infoDiaBancario('2026-12-19');
    expect(info.esBancario).toBe(true);
    expect(info.esFinDeSemana).toBe(true);
    expect(info.fechaEfectivaBcv).toBe('2026-12-21');
  });

  it('no se queda atrapado en tasa/snapshot del sábado y consulta tasa-bcv para obtener la del lunes', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'tasa_cambio') {
        return {
          select: () => ({
            in: () => ({
              order: () => ({
                limit: async () => ({
                  data: [
                    { fecha: '2026-12-19', moneda: 'USD', tasa: 940.77, fuente: 'bcv' },
                    { fecha: '2026-12-19', moneda: 'EUR', tasa: 1006.78, fuente: 'bcv' },
                  ],
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'config') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  value: { usd: 940.77, eur: 1006.78, fecha: '2026-12-19' },
                },
                error: null,
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
      };
    });

    mockInvoke.mockResolvedValue({
      data: { ok: true, usd: 947.4, eur: 1011.45, fecha: '2026-12-21' },
      error: null,
    });

    const res = await getTasaHoy();
    expect(mockInvoke).toHaveBeenCalledWith('tasa-bcv', { body: {} });
    expect(res.usd).toBe(947.4);
    expect(res.eur).toBe(1011.45);
    expect(res.fechaValor).toBe('2026-12-21');
    expect(res.esBancario).toBe(true);
  });

  it('toma la tasa del lunes si ya existe en tasa_cambio y conserva el mayor valor', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'tasa_cambio') {
        return {
          select: () => ({
            in: () => ({
              order: () => ({
                limit: async () => ({
                  data: [
                    { fecha: '2026-12-21', moneda: 'USD', tasa: 947.4, fuente: 'bcv' },
                    { fecha: '2026-12-21', moneda: 'EUR', tasa: 1011.45, fuente: 'bcv' },
                    { fecha: '2026-12-19', moneda: 'USD', tasa: 940.77, fuente: 'bcv' },
                    { fecha: '2026-12-19', moneda: 'EUR', tasa: 1006.78, fuente: 'bcv' },
                  ],
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
      };
    });

    const res = await getTasaHoy();
    expect(mockInvoke).not.toHaveBeenCalled();
    expect(res.usd).toBe(947.4);
    expect(res.eur).toBe(1011.45);
    expect(res.fechaValor).toBe('2026-12-21');
    expect(res.esBancario).toBe(true);
  });

  it('respeta el ajuste manual de EUR aunque USD siga siendo oficial BCV', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'tasa_cambio') {
        return {
          select: () => ({
            in: () => ({
              order: () => ({
                limit: async () => ({
                  data: [
                    { fecha: '2026-12-21', moneda: 'USD', tasa: 947.4, fuente: 'bcv' },
                    { fecha: '2026-12-21', moneda: 'EUR', tasa: 1011.45, fuente: 'bcv' },
                    { fecha: '2026-12-19', moneda: 'EUR', tasa: 1020.5, fuente: 'manual' },
                  ],
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
      };
    });

    const res = await getTasaHoy();
    expect(res.usd).toBe(947.4);
    expect(res.eur).toBe(1020.5);
  });
});
