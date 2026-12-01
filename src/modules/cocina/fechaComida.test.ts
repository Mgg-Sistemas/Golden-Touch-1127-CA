import { describe, it, expect } from 'vitest';
import {
  avisoFueraDelCiclo, fechaComidaEnCiclo, fueraDelCiclo, notaConFechaOriginal, type VentanaMercado,
} from './fechaComida';

const mercado: VentanaMercado = { numero: 'MK-2026-0002', inicio_at: '2026-09-15T12:47:21Z' };

describe('fecha de la comida contra el mercado abierto', () => {
  it('dentro del ciclo no avisa', () => {
    expect(fueraDelCiclo('2026-09-15', mercado)).toBeNull();
    expect(fueraDelCiclo('2026-09-21', mercado)).toBeNull();
    expect(fueraDelCiclo('2026-10-06', mercado)).toBeNull();
  });

  it('el día anterior a la apertura ya es «antes»', () => {
    expect(fueraDelCiclo('2026-09-14', mercado)).toBe('antes');
  });

  it('el caso real: las comidas del 13 y 14/09 cargadas el 19', () => {
    expect(fueraDelCiclo('2026-09-13', mercado)).toBe('antes');
    expect(fueraDelCiclo('2026-09-14', mercado)).toBe('antes');
  });

  it('el mercado abierto no tiene fin: pasados los 21 días sigue siendo del ciclo (cierre manual, 27/10/2026)', () => {
    expect(fueraDelCiclo('2026-10-07', mercado)).toBeNull();
    expect(fueraDelCiclo('2026-10-27', mercado)).toBeNull();
    expect(fueraDelCiclo('2027-01-15', mercado)).toBeNull();
  });

  it('sin mercado abierto no hay con qué comparar', () => {
    expect(fueraDelCiclo('2026-09-13', null)).toBeNull();
    expect(fueraDelCiclo('', mercado)).toBeNull();
  });
});

describe('el aviso', () => {
  it('el de «antes» nombra el riesgo del doble descuento', () => {
    const t = avisoFueraDelCiclo('antes', mercado);
    expect(t).toContain('MK-2026-0002');
    expect(t).toContain('15/09/2026');
    expect(t).toContain('dos veces');
  });

  it('sin caso no hay texto', () => {
    expect(avisoFueraDelCiclo(null, mercado)).toBe('');
    expect(avisoFueraDelCiclo('antes', null)).toBe('');
  });
});

describe('fechaComidaEnCiclo y notaConFechaOriginal', () => {
  it('con forzarEnCiclo, una comida de día anterior al mercado abierto se ubica en inicio_at + 1s', () => {
    expect(fechaComidaEnCiclo('2026-11-25T16:00:00.000Z', '2026-11-26T16:19:04.914Z', { forzarEnCiclo: true }))
      .toBe('2026-11-26T16:19:05.914Z');
    expect(fechaComidaEnCiclo('2026-11-27T16:00:00.000Z', '2026-11-26T16:19:04.914Z', { forzarEnCiclo: true }))
      .toBe('2026-11-27T16:00:00.000Z');
  });

  it('sin forzarEnCiclo, respeta día anterior pero ajusta el mismo día antes de la apertura', () => {
    expect(fechaComidaEnCiclo('2026-09-29T16:00:00.000Z', '2026-09-29T16:08:17.517Z'))
      .toBe('2026-09-29T16:08:18.517Z');
    expect(fechaComidaEnCiclo('2026-09-27T16:00:00.000Z', '2026-09-29T16:08:17.517Z'))
      .toBe('2026-09-27T16:00:00.000Z');
  });

  it('anota la fecha original en la nota sin duplicarla', () => {
    expect(notaConFechaOriginal(null, '2026-11-25T16:00:00.000Z', 'MK-2026-0007'))
      .toBe('Fecha original 25/11/2026 · ubicada en el mercado MK-2026-0007');
    const conTexto = notaConFechaOriginal('ENVIADO', '2026-11-24T16:00:00.000Z', 'MK-2026-0007');
    expect(conTexto).toBe('ENVIADO (fecha original 24/11/2026 · ubicada en el mercado MK-2026-0007)');
    expect(notaConFechaOriginal(conTexto, '2026-11-24T16:00:00.000Z', 'MK-2026-0007')).toBe(conTexto);
  });
});
