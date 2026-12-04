import { afterEach, describe, expect, it } from 'vitest';
import { setAutorizados } from '@/modules/usuarios/autorizados';
import { APROBADOR_JESUS_EMAIL, APROBADOR_LEYDIS_EMAIL, firmaFijaDeAprobador, puedeAprobarOc, puedeCancelarOc } from './aprobadoresOc';

describe('puedeCancelarOc · quién puede cancelar según la etapa', () => {
  afterEach(() => setAutorizados(null));

  it('antes de la firma del GG, Compras cancela (rol normal)', () => {
    for (const e of ['pendiente', 'aprobada', 'oc_creada', 'desistida_proveedor'])
      expect(puedeCancelarOc(e, 'compras', 'x@y.com'), e).toBe(true);
  });
  it('ya aprobada por el GG (espera método o confirmada pagar), solo quien está autorizado a aprobar OC', () => {
    setAutorizados([{ email: APROBADOR_LEYDIS_EMAIL, aprobar_oc: true, aprobar_salidas: false, firma: null, firma_w: null, firma_h: null }]);
    for (const e of ['confirmada_metodo', 'oc_aprobada']) {
      expect(puedeCancelarOc(e, 'compras', 'x@y.com'), e).toBe(false);
      expect(puedeCancelarOc(e, 'admin', 'x@y.com'), e).toBe(false);
      expect(puedeCancelarOc(e, 'compras', APROBADOR_LEYDIS_EMAIL), e).toBe(true);
    }
  });
  it('pagada, recibida o finalizada no se cancelan (ni el gerente)', () => {
    for (const e of ['pagada', 'recibida', 'finalizada', 'cancelada'])
      expect(puedeCancelarOc(e, 'admin', 'x@y.com'), e).toBe(false);
  });
  it('puedeAprobarOc: el rol solo no alcanza, hace falta estar en la lista', () => {
    expect(puedeAprobarOc('admin', null)).toBe(false);
    expect(puedeAprobarOc('compras', null)).toBe(false);
  });
  it('firmaFijaDeAprobador: otro usuario (ej. administrador) sin firma cargada queda en blanco (null)', () => {
    expect(firmaFijaDeAprobador(APROBADOR_JESUS_EMAIL)).toBe('gerente');
    expect(firmaFijaDeAprobador(APROBADOR_LEYDIS_EMAIL)).toBe('leydis');
    expect(firmaFijaDeAprobador(null)).toBe('gerente');
    expect(firmaFijaDeAprobador('administrador@goldentouch1127.com')).toBeNull();
  });
});
