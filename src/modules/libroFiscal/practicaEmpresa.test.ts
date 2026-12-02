import { describe, expect, it } from 'vitest';
import { calcularRetencionIva, CONFIG_RETENCION_DEFECTO } from './retencionesCalculo';
import { configConRegimenEfectivo, reconciliarPracticaEmpresa } from './practicaEmpresa';
import { impuestosVigentesDeCondiciones, type CondicionRegistrada } from './agenteCondiciones.repository';

const cond = (over: Partial<CondicionRegistrada>): CondicionRegistrada => ({
  id: 'c1',
  empresaId: 'empresa-mgg',
  impuestoClave: null,
  condicion: 'contribuyente_especial',
  valor: true,
  desde: '2026-10-01',
  hasta: null,
  motivo: 'Régimen fiscal',
  fuente: null,
  actualizadoEn: null,
  actualizadoPor: null,
  ...over,
});

describe('reconciliarPracticaEmpresa · coherencia Contribuyente Especial (MGG) vs Parámetros', () => {
  it('MGG Contribuyente Especial con solo IVA en BD igualmente practica ISLR, ISAE (MUNICIPAL) e IGTF', () => {
    const res = reconciliarPracticaEmpresa({
      rpcClaves: new Set(['IVA']),
      condiciones: [
        cond({ condicion: 'contribuyente_especial', impuestoClave: null, valor: true }),
        cond({ id: 'c2', condicion: 'agente_retencion', impuestoClave: 'IVA', valor: true }),
      ],
      esEspecialFicha: true,
      fecha: '2026-12-02',
    });
    expect(res).toEqual(new Set(['IVA', 'ISLR', 'MUNICIPAL', 'IGTF']));
  });

  it('respeta desactivación o activación explícita en Parámetros → Régimen (gobernanza)', () => {
    const res = reconciliarPracticaEmpresa({
      rpcClaves: new Set(['IVA']),
      condiciones: [
        cond({ condicion: 'contribuyente_especial', impuestoClave: null, valor: true }),
        cond({ id: 'c2', condicion: 'agente_retencion', impuestoClave: 'MUNICIPAL', valor: false }),
        cond({ id: 'c3', condicion: 'agente_retencion', impuestoClave: 'ESTADAL', valor: true }),
      ],
      esEspecialFicha: true,
      fecha: '2026-12-02',
    });
    expect(res?.has('MUNICIPAL')).toBe(false);
    expect(res?.has('ESTADAL')).toBe(true);
    expect(res?.has('ISLR')).toBe(true);
    expect(res?.has('IVA')).toBe(true);
  });

  it('Contribuyente Ordinario no retiene IVA ni percibe IGTF, pero conserva ISLR (Decreto 1.808)', () => {
    const res = reconciliarPracticaEmpresa({
      rpcClaves: new Set([]),
      condiciones: [],
      esEspecialFicha: false,
      fecha: '2026-12-02',
    });
    expect(res).toEqual(new Set(['ISLR']));
  });

  it('dos empresas ordinarias pueden diferenciarse explícitamente en ISAE / ISLR / Estadal mediante condiciones vigentes', () => {
    const condsEmpA: CondicionRegistrada[] = [
      cond({ id: 'a1', empresaId: 'emp-a', condicion: 'contribuyente_especial', impuestoClave: null, valor: false }),
      cond({ id: 'a2', empresaId: 'emp-a', condicion: 'agente_retencion', impuestoClave: 'ISLR', valor: true }),
      cond({ id: 'a3', empresaId: 'emp-a', condicion: 'agente_retencion', impuestoClave: 'MUNICIPAL', valor: true }),
      cond({ id: 'a4', empresaId: 'emp-a', condicion: 'agente_retencion', impuestoClave: 'IVA', valor: false }),
    ];
    const condsEmpB: CondicionRegistrada[] = [
      cond({ id: 'b1', empresaId: 'emp-b', condicion: 'contribuyente_especial', impuestoClave: null, valor: false }),
      cond({ id: 'b2', empresaId: 'emp-b', condicion: 'agente_retencion', impuestoClave: 'ISLR', valor: true }),
      cond({ id: 'b3', empresaId: 'emp-b', condicion: 'agente_retencion', impuestoClave: 'MUNICIPAL', valor: false }),
    ];

    expect(impuestosVigentesDeCondiciones(condsEmpA, false, '2026-12-02')).toEqual({
      ISLR: true,
      MUNICIPAL: true,
      IVA: false,
      IGTF: false,
      ESTADAL: false,
    });
    expect(impuestosVigentesDeCondiciones(condsEmpB, false, '2026-12-02')).toEqual({
      ISLR: true,
      MUNICIPAL: false,
      IVA: false,
      IGTF: false,
      ESTADAL: false,
    });

    expect(reconciliarPracticaEmpresa({ rpcClaves: new Set(['ISLR']), condiciones: condsEmpA, esEspecialFicha: false, fecha: '2026-12-02' }))
      .toEqual(new Set(['ISLR', 'MUNICIPAL']));
    expect(reconciliarPracticaEmpresa({ rpcClaves: new Set(['ISLR', 'MUNICIPAL']), condiciones: condsEmpB, esEspecialFicha: false, fecha: '2026-12-02' }))
      .toEqual(new Set(['ISLR']));
  });

  it('configConRegimenEfectivo habilita calcularRetencionIva cuando la empresa es Especial aunque la base GT sea Ordinario', () => {
    // Base GT es Ordinario (esContribuyenteEspecial = false)
    expect(calcularRetencionIva({ baseImponible: 1000, ivaFactura: 160 }, CONFIG_RETENCION_DEFECTO).montoRetenido).toBe(0);

    const efectiva = configConRegimenEfectivo(
      CONFIG_RETENCION_DEFECTO,
      (tipo) => tipo === 'iva' || tipo === 'islr' || tipo === 'municipal' || tipo === 'igtf',
      true,
    );
    expect(efectiva.esContribuyenteEspecial).toBe(true);
    expect(efectiva.esAgenteRetencionIva).toBe(true);
    expect(efectiva.retieneMunicipal).toBe(true);
    expect(calcularRetencionIva({ baseImponible: 1000, ivaFactura: 160 }, efectiva).montoRetenido).toBe(120);
  });
});
