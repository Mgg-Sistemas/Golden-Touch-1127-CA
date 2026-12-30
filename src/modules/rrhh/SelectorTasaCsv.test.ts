import { expect, it } from 'vitest';
import { importeCsv, leerTasaCsv } from './SelectorTasaCsv';
import { textoAbonosNomina } from './archivoAbonosNomina';

it('mantiene el pago original y recalcula desde la base solo cuando se elige una tasa', () => {
  expect(importeCsv(123.45, 0, null)).toBe(123.45);
  expect(importeCsv(123.45, 300, 950.65)).toBe(285195);
  expect(importeCsv(123.45, 1, 1.005)).toBe(1.01);
  expect(importeCsv(123.45, 0, 1)).toBe(0);
  expect(importeCsv(123.45, 1, 0)).toBe(0);
});
it('valida la entrada de tasas positivas', () => {
  for (const texto of ['', '0', '-1', '1,2,3', '1e2', '1.2.3', '1,000.30', 'Infinity']) expect(leerTasaCsv(texto)).toBe(0);
  for (const texto of ['1.050,34', '1050.34', '1050,34']) expect(leerTasaCsv(texto)).toBe(1050.34);
});
it('mantiene el formato bancario en texto plano con la tasa seleccionada', () => {
  const montoBs = importeCsv(125, 100.25, leerTasaCsv('1.050,34'));
  expect(textoAbonosNomina([{ tipoDocumento: 'V', numeroDocumento: '12345678', cuenta: '01020000000000000001', beneficiario: 'Prueba', montoBs }]))
    .toContain('V;12345678;01020000000000000001;PRUEBA;105.296,59\r\n');
});

it('prorratea solo el sueldo mensual en la descarga con tasa original o elegida', () => {
  expect(importeCsv(285195, 300, null, 'mensual')).toBe(142597.5);
  expect(importeCsv(285195, 300, 1050.34, 'mensual')).toBe(157551);
  expect(importeCsv(125.01, 1, null, 'mensual')).toBe(62.51);
  expect(importeCsv(125.01, 1, null, 'recibo')).toBe(125.01);
  expect(importeCsv(125.01, 1, 150, 'recibo')).toBe(150);
  expect(importeCsv(285195, 300, 0, 'mensual')).toBe(0);
});
