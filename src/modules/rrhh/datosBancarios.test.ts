import { describe, expect, it } from 'vitest';
import {
  cuentaValida,
  datosDeCuenta,
  direccionTronValida,
  errorCuenta,
  extraerDatosBinance,
  leerCuentas,
  leerDatosBinanceCuenta,
  telefonoValido,
  textoCuenta,
  tieneDatosBinance,
} from './datosBancarios';

describe('datos bancarios del trabajador', () => {
  it('teléfono de pago móvil 04xx', () => {
    expect(telefonoValido('0414-1234567')).toBe(true);
    expect(telefonoValido('+58 412 1234567')).toBe(true);
    expect(telefonoValido('0212-1234567')).toBe(false);
    expect(telefonoValido('0414123')).toBe(false);
  });

  it('cuenta de 20 dígitos que empieza por el banco', () => {
    expect(cuentaValida('0134-0000-00-0000000000', '0134')).toBe(true);
    expect(cuentaValida('0102000000000000000000', '0134')).toBe(false);
    expect(cuentaValida('013400000', '0134')).toBe(false);
  });

  it('dirección TRON', () => {
    expect(direccionTronValida('TJYeasTPa6gpEEfYqNnAXTqKMJdkzYvZPh')).toBe(true);
    expect(direccionTronValida('0xabc')).toBe(false);
    expect(direccionTronValida('TJYeasTPa6gpEEfYqNnAXTqKMJdkzYvZP0')).toBe(false); // 0 no es base58
  });

  it('errores por tipo', () => {
    expect(errorCuenta({ id: '1', tipo: 'pago_movil', banco: '0134', telefono: '04141234567', cedula: 'V-12345678' })).toBeNull();
    expect(errorCuenta({ id: '1', tipo: 'pago_movil', banco: '0134', telefono: '123', cedula: 'V-12345678' })).toMatch(/04xx/);
    expect(errorCuenta({ id: '2', tipo: 'binance', usuario: '' })).toMatch(/Binance/);
    expect(errorCuenta({ id: '3', tipo: 'trc20', direccion: 'TJYeasTPa6gpEEfYqNnAXTqKMJdkzYvZPh' })).toBeNull();
  });

  it('lee datos viejos o vacíos sin fallar', () => {
    expect(leerCuentas(null)).toEqual([]);
    expect(leerCuentas({})).toEqual([]);
    expect(leerCuentas({ cuentas: [{ id: 'a', tipo: 'binance', usuario: 'juan' }, 5, null] })).toHaveLength(1);
  });

  it('texto para copiar', () => {
    const t = textoCuenta({ id: '1', tipo: 'pago_movil', banco: '0134', telefono: '0414-1234567', cedula: 'V-12345678' });
    expect(t).toContain('Pago móvil (Bs)');
    expect(t).toContain('Banco: 0134 · Banesco');
    expect(t).toContain('Teléfono: 0414-1234567');
  });

  it('soporta los 5 campos estructurados de Binance y mantiene compatibilidad con usuario legado', () => {
    const binanceFull = {
      id: 'b1',
      tipo: 'binance' as const,
      binance_nombre: 'Juan Pérez',
      binance_correo: 'juan@gmail.com',
      binance_alias: 'juanp',
      binance_id: '1246752119',
      trc20: 'TJYeasTPa6gpEEfYqNnAXTqKMJdkzYvZPh',
    };
    expect(errorCuenta(binanceFull)).toBeNull();
    expect(errorCuenta({ ...binanceFull, trc20: 'invalida' })).toMatch(/TRC20/);
    expect(datosDeCuenta(binanceFull)).toEqual([
      { etiqueta: 'Nombre', valor: 'Juan Pérez' },
      { etiqueta: 'Correo', valor: 'juan@gmail.com' },
      { etiqueta: 'Alias', valor: 'juanp' },
      { etiqueta: 'ID', valor: '1246752119' },
      { etiqueta: 'TRC20', valor: 'TJYeasTPa6gpEEfYqNnAXTqKMJdkzYvZPh' },
    ]);

    // Compatibilidad con registros anteriores que solo tenían `usuario` y/o cuenta TRC20 aparte
    expect(leerDatosBinanceCuenta({ id: 'l1', tipo: 'binance', usuario: 'ana@gmail.com' }).correo).toBe('ana@gmail.com');
    expect(leerDatosBinanceCuenta({ id: 'l2', tipo: 'binance', usuario: '1246752119' }).id).toBe('1246752119');
    expect(leerDatosBinanceCuenta({ id: 'l3', tipo: 'binance', usuario: 'mi_alias' }).alias).toBe('mi_alias');

    const consolidado = extraerDatosBinance({
      cuentas: [
        { id: 'c1', tipo: 'binance', usuario: 'ana@gmail.com' },
        { id: 'c2', tipo: 'trc20', direccion: 'TJYeasTPa6gpEEfYqNnAXTqKMJdkzYvZPh' },
      ],
    });
    expect(consolidado.correo).toBe('ana@gmail.com');
    expect(consolidado.trc20).toBe('TJYeasTPa6gpEEfYqNnAXTqKMJdkzYvZPh');
    expect(tieneDatosBinance({ cuentas: [{ id: 'c1', tipo: 'pago_movil', banco: '0134' }] })).toBe(false);
    expect(tieneDatosBinance({ cuentas: [{ id: 'c1', tipo: 'binance', binance_id: '998877' }] })).toBe(true);
  });
});
