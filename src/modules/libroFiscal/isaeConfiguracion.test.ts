import { beforeEach, describe, expect, it, vi } from 'vitest';

const respuestas: { data: unknown; error: unknown }[] = [];
vi.mock('./disponibilidad', () => ({ tablaDisponible: async () => true }));
vi.mock('@/shared/lib/supabase', () => ({
  supabase: { from: () => {
    const respuesta = respuestas.shift();
    const consulta: object = new Proxy({}, { get: (_obj, key) => key === 'then'
      ? (resolve: (r: unknown) => unknown) => Promise.resolve(respuesta).then(resolve)
      : () => consulta });
    return consulta;
  } },
}));

import { conceptosLocales, getConfigRetencion } from './retencionesFiscal.repository';
import { calcularRetencionLocal, conceptoConAlicuotaEmpresa, configDesdeFicha } from './retencionesCalculo';

beforeEach(() => { respuestas.length = 0; });

describe('ISAE usa la tarifa que se ve en la ficha fiscal', () => {
  it('Golden Touch lee su ficha aunque el catálogo general tenga cero', async () => {
    respuestas.push({ data: { value: { municipal_alicuota: 0 } }, error: null });
    respuestas.push({ data: { alicuota_municipal: 1.5, municipio: 'Caroní' }, error: null });
    respuestas.push({ data: [], error: null });
    const config = await getConfigRetencion();
    const concepto = conceptoConAlicuotaEmpresa(conceptosLocales({ municipal_alicuota: 0 })[0], config);
    expect(concepto).toMatchObject({ porcentaje: 1.5, nombre: 'ISAE · Caroní' });
    expect(calcularRetencionLocal({ montoPago: 1000, concepto }, 'municipal').montoRetenido).toBe(15);
    // Otra empresa conserva su tarifa local, sin heredar la de GT.
    const otra = configDesdeFicha(config, { rif: 'J000000000', nombre: 'Otra empresa', alicuotaMunicipal: 2, municipio: 'Otro municipio' });
    expect(conceptoConAlicuotaEmpresa(concepto, otra)).toMatchObject({ porcentaje: 2, nombre: 'ISAE · Otro municipio' });
  });
});
