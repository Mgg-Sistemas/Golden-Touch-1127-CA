import { expect, it } from 'vitest';
import { documentoAbonoNomina, generarArchivoAbonosNomina, generarCsvAbonosParaExcel, generarExcelAbonosNomina, montoAbonoNominaBs, textoAbonosNomina } from './archivoAbonosNomina';

const abono = {
  tipoDocumento: 'V', numeroDocumento: '01234567', cuenta: '01630000000000000001',
  beneficiario: 'Persona Muñoz', montoBs: 1234.56,
};

it('conserva el orden, los ceros, la coma decimal y los mismos bytes en CSV y TXT', async () => {
  const esperado = 'Tipo Documento;Nro Documento;Cuenta;Nombre Beneficiario;Monto\r\nV;01234567;01630000000000000001;PERSONA MUÑOZ;1234,56\r\n';
  expect(textoAbonosNomina([abono])).toBe(esperado);
  for (const formato of ['csv', 'txt'] as const) {
    const bytes = await generarArchivoAbonosNomina([abono], formato).arrayBuffer();
    expect(new TextDecoder('windows-1252').decode(bytes)).toBe(esperado);
  }
  expect(documentoAbonoNomina('V-01.234.567')).toEqual({ tipoDocumento: 'V', numeroDocumento: '01234567' });
  expect(() => textoAbonosNomina([{ ...abono, cuenta: '01234567' }])).toThrow();
});

it('genera el Excel bancario con documento separado, cuenta de texto y monto numérico sin moneda', async () => {
  const XLSX = (await import('xlsx-js-style')).default;
  const excel = await generarExcelAbonosNomina([abono]);
  const libro = XLSX.read(await excel.arrayBuffer(), { type: 'array', cellNF: true });
  const hoja = libro.Sheets[libro.SheetNames[0]];
  expect(XLSX.utils.sheet_to_json(hoja, { header: 1 })).toEqual([
    ['Tipo Documento', 'Nro Documento', 'Cuenta', 'Nombre Beneficiario', 'Monto'],
    ['V', '01234567', '01630000000000000001', 'PERSONA MUÑOZ', 1234.56],
  ]);
  expect(hoja.C2).toMatchObject({ t: 's', z: '@' });
  expect(hoja.E2).toMatchObject({ t: 'n', z: '#,##0.00' });
});

it('conserva los ceros iniciales y los dos decimales al abrir el CSV de revisión en Excel', async () => {
  const csv = await generarCsvAbonosParaExcel([{ ...abono, montoBs: 285195 }]).bytes();
  expect([...csv.slice(0, 3)]).toEqual([239, 187, 191]);
  expect(new TextDecoder().decode(csv)).toBe(
    'Tipo Documento;Nro Documento;Cuenta;Nombre Beneficiario;Monto\r\n' +
    'V;"=""01234567""";"=""01630000000000000001""";PERSONA MUÑOZ;"=""285195,00"""\r\n',
  );
});

it('usa el pago registrado en Bs o el neto pendiente a la tasa de la nómina', () => {
  expect(montoAbonoNominaBs({ estado: 'pagada', moneda_pago: 'Bs', monto_pagado: 1234.56, neto_usd: 5 }, 100)).toBe(1234.56);
  expect(montoAbonoNominaBs({ estado: 'pagada', moneda_pago: 'USD', monto_pagado: 5, neto_usd: 5 }, 100)).toBe(0);
  expect(montoAbonoNominaBs({ estado: 'por_pagar', neto_usd: 2 }, 617.28)).toBe(1234.56);
});
