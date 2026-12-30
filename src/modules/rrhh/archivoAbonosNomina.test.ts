import { expect, it } from 'vitest';
import { activoParaAbono, documentoAbonoNomina, generarArchivoAbonosNomina, generarCsvAbonosParaExcel, generarExcelAbonosNomina, montoAbonoNominaBs, resolverTitularAbonoNomina, textoAbonosNomina } from './archivoAbonosNomina';

const abono = {
  tipoDocumento: 'V', numeroDocumento: '01234567', cuenta: '01630000000000000001',
  beneficiario: 'Persona Muñoz', montoBs: 1234.56,
};

it('exporta el documento del titular de la cuenta elegida junto con el monto del abono', () => {
  const cuenta = '01630000000000000001';
  const { titular } = resolverTitularAbonoNomina(cuenta, [
    { tipo: 'transferencia', cuenta: '01630000000000000002', titular: 'Otro Titular', cedula: 'V-11111111' },
    { tipo: 'transferencia', cuenta: '0163-0000-0000-0000-0001', titular: 'Titular de Prueba', cedula: 'J-01234567-8' },
  ]);
  expect(titular).toEqual({ tipoDocumento: 'J', numeroDocumento: '012345678', cuenta, beneficiario: 'Titular de Prueba' });
  expect(textoAbonosNomina([{ ...titular!, montoBs: 5000000 }])).toContain('J;012345678;01630000000000000001;TITULAR DE PRUEBA;5.000.000,00\r\n');
});

it('rechaza una cuenta sin titular verificable o con titulares contradictorios', () => {
  const cuenta = '01630000000000000001';
  const registrada = { tipo: 'transferencia', cuenta, titular: 'Titular de Prueba', cedula: 'V-12345678' };
  expect(resolverTitularAbonoNomina(cuenta, []).error).toContain('titular');
  expect(resolverTitularAbonoNomina(cuenta, [{ ...registrada, cedula: null }]).error).toContain('titular');
  expect(resolverTitularAbonoNomina(cuenta, [registrada, { ...registrada, cedula: 'V-87654321' }]).error).toContain('distintos');
  expect(resolverTitularAbonoNomina(null, [registrada]).titular?.numeroDocumento).toBe('12345678');
});

it('conserva el orden, los ceros, la coma decimal y los mismos bytes en CSV y TXT', async () => {
  const esperado = 'Tipo Documento;Nro Documento;Cuenta;Nombre Beneficiario;Monto\r\nV;01234567;01630000000000000001;PERSONA MUÑOZ;1.234,56\r\n';
  expect(textoAbonosNomina([abono])).toBe(esperado);
  for (const formato of ['csv', 'txt'] as const) {
    const bytes = await generarArchivoAbonosNomina([abono], formato).arrayBuffer();
    expect(new TextDecoder('windows-1252').decode(bytes)).toBe(esperado);
  }
  expect(documentoAbonoNomina('V-01.234.567')).toEqual({ tipoDocumento: 'V', numeroDocumento: '01234567' });
  expect(() => textoAbonosNomina([{ ...abono, cuenta: '01234567' }])).toThrow();
});

it('genera las cinco columnas de Excel como texto, con miles y decimales en el monto', async () => {
  const XLSX = (await import('xlsx-js-style')).default;
  const excel = await generarExcelAbonosNomina([abono]);
  const libro = XLSX.read(await excel.arrayBuffer(), { type: 'array', cellNF: true });
  const hoja = libro.Sheets[libro.SheetNames[0]];
  expect(XLSX.utils.sheet_to_json(hoja, { header: 1 })).toEqual([
    ['Tipo Documento', 'Nro Documento', 'Cuenta', 'Nombre Beneficiario', 'Monto'],
    ['V', '01234567', '01630000000000000001', 'PERSONA MUÑOZ', '1.234,56'],
  ]);
  for (const columna of ['A', 'B', 'C', 'D', 'E']) expect(hoja[`${columna}2`]).toMatchObject({ t: 's', z: '@' });
});

it('conserva los ceros iniciales y los dos decimales al abrir el CSV de revisión en Excel', async () => {
  const csv = await generarCsvAbonosParaExcel([{ ...abono, montoBs: 285195 }]).bytes();
  expect([...csv.slice(0, 3)]).toEqual([239, 187, 191]);
  expect(new TextDecoder().decode(csv)).toBe(
    'Tipo Documento;Nro Documento;Cuenta;Nombre Beneficiario;Monto\r\n' +
    'V;"=""01234567""";"=""01630000000000000001""";PERSONA MUÑOZ;"=""285.195,00"""\r\n',
  );
});

it('usa el pago registrado en Bs o el neto pendiente a la tasa de la nómina', () => {
  expect(montoAbonoNominaBs({ estado: 'pagada', moneda_pago: 'Bs', monto_pagado: 1234.56, neto_usd: 5 }, 100)).toBe(1234.56);
  expect(montoAbonoNominaBs({ estado: 'pagada', moneda_pago: 'USD', monto_pagado: 5, neto_usd: 5 }, 100)).toBe(0);
  expect(montoAbonoNominaBs({ estado: 'por_pagar', neto_usd: 2 }, 617.28)).toBe(1234.56);
});

it('usa la tarjeta de transferencia principal o única aunque la cuenta antigua sea otra', () => {
  const tarjeta = { tipo: 'transferencia', cuenta: abono.cuenta, cedula: 'V01234567', titular: abono.beneficiario };
  const anterior = { ...tarjeta, cuenta: '01020000000000000002', titular: 'Otro Titular', cedula: 'V12345678' };
  for (const cuentas of [[tarjeta], [anterior, { ...tarjeta, principal: true }]]) {
    const { titular } = resolverTitularAbonoNomina(anterior.cuenta, cuentas);
    const montoBs = montoAbonoNominaBs({ estado: 'por_pagar', neto_usd: 100 }, 12.3456);
    expect({ ...titular, montoBs }).toEqual(abono);
  }
  expect(resolverTitularAbonoNomina(null, [tarjeta, anterior]).error).toContain('principal');
  expect(resolverTitularAbonoNomina(anterior.cuenta, [anterior, { ...tarjeta, principal: true, cedula: null }]).error).toContain('titular');
});

it('solo incorpora fichas activas al archivo bancario', () => {
  expect([{ activo: false }, null, { activo: true }, undefined].filter(activoParaAbono)).toEqual([{ activo: true }]);
});
