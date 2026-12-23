/* ============================================================
   El TXT de «Confirmada pagar» se lee en un chat, no en el sistema.

   Eso lo vuelve un acuerdo con una persona del otro lado: cambia el formato y
   quien paga tiene que volver a aprender dónde mirar. Estos tests fijan la
   forma exacta, incluidos los emoji y los asteriscos de WhatsApp, para que un
   cambio accidental se note aquí y no en el teléfono de alguien.
   ============================================================ */
import { describe, it, expect } from 'vitest';
import type { Orden, Proveedor } from '@/shared/lib/types';
import { esCuentaCredito, fechaAprobacion, textoOrdenAprobacion, textoOrdenPagar } from './confirmadasPagarTxt';

const proveedor = { razon_social: 'MAXI SHOES' } as Proveedor;

const ordenBase = {
  oc_codigo: 'OC-2026-0130',
  total: 79,
  total_moneda: 'USD',
  finalidad: 'Dotación de calzado para motorizado (delivery). Para: Héctor Alagal.',
  metodo_pago: [
    { metodo: 'pago_movil', moneda: 'USD', monto: 79, datos: { banco: '0102', ci_rif: 'P1131881', telefono: '04249692172' } },
  ],
} as unknown as Orden;

describe('textoOrdenPagar', () => {
  it('sale exactamente con el formato acordado', () => {
    expect(textoOrdenPagar(ordenBase, proveedor)).toBe(
      [
        '💸 *ORDEN PARA PAGAR*',
        '',
        '🔹 *ORDEN:* OC-2026-0130',
        '🏭 *Proveedor:* MAXI SHOES',
        '🟢 *Requerimiento:* Normal',
        '📝 *Detalle:* Dotación de calzado para motorizado (delivery). Para: Héctor Alagal.',
        '💵 *Total:* $79,00',
        '',
        '💳 *Pago móvil:*',
        '* *Banco: Banco de Venezuela (0102)*',
        '* *Pasaporte: P-1131881*',
        '* *Tlf: 04249692172*',
        '',
        '🏢 GOLDEN TOUCH 1127 C.A.',
      ].join('\n'),
    );
  });

  it('urgente y monto en Bs a la tasa del día (29/10/2026)', () => {
    const urgente = { ...ordenBase, urgente: true } as unknown as Orden;
    const t = textoOrdenPagar(urgente, proveedor, undefined, 36.5);
    expect(t).toContain('🔹 *ORDEN:* OC-2026-0130\n🏭 *Proveedor:* MAXI SHOES\n🚨 *Requerimiento:* URGENTE\n');
    expect(t).toContain('💵 *Total:* $79,00\n💱 *Monto en Bs:* Bs 2.883,50 (tasa BCV 36,50)\n');
  });

  it('sin tasa o con la orden en Bs no sale el monto en Bs', () => {
    expect(textoOrdenPagar(ordenBase, proveedor)).not.toContain('Monto en Bs');
    const enBs = { ...ordenBase, total_moneda: 'Bs' } as unknown as Orden;
    expect(textoOrdenPagar(enBs, proveedor, undefined, 36.5)).not.toContain('Monto en Bs');
  });

  it('a crédito con abonos convierte el saldo, no el total', () => {
    const credito = { ...ordenBase, estado: 'cuenta_abierta', abonado_total: 29 } as unknown as Orden;
    expect(textoOrdenPagar(credito, proveedor, undefined, 40)).toContain('💱 *Monto en Bs:* Bs 2.000,00 (tasa BCV 40,00)');
  });

  it('una compra a crédito lleva su propio título', () => {
    const credito = { ...ordenBase, estado: 'cuenta_abierta' } as unknown as Orden;
    expect(textoOrdenPagar(credito, proveedor).startsWith('🧾 *COMPRA A CRÉDITO*\n\n')).toBe(true);
  });

  it('no usa emojis que necesiten el selector invisible (WhatsApp lo pierde)', () => {
    const completa = { ...ordenBase, notas: 'x', estado: 'cuenta_abierta', abonado_total: 10 } as unknown as Orden;
    expect(textoOrdenPagar(completa, proveedor)).not.toContain('\uFE0F');
    expect(textoOrdenPagar(completa, proveedor)).not.toContain('🗒');
  });

  it('con una sola pata NO repite el monto al lado del método', () => {
    // El total ya está arriba; repetirlo estorba.
    expect(textoOrdenPagar(ordenBase, proveedor)).toContain('💳 *Pago móvil:*\n');
  });

  it('con varias patas sí muestra cuánto va por cada una', () => {
    const partida = {
      ...ordenBase,
      total: 106,
      metodo_pago: [
        { metodo: 'divisas_efectivo', moneda: 'USD', monto: 100, datos: {} },
        { metodo: 'pago_movil', moneda: 'Bs', monto: 6, datos: { banco: '0134', ci_rif: 'V12345678', telefono: '04141234567' } },
      ],
    } as unknown as Orden;
    const txt = textoOrdenPagar(partida, proveedor);
    expect(txt).toContain('💳 *Divisas en efectivo:* USD 100,00');
    expect(txt).toContain('💳 *Pago móvil:* $6,00 a pagar en Bs a tasa BCV');
    expect(txt).toContain('* *Banco: Banesco (0134)*');
  });

  it('convierte a BCV solo el tramo en Bs de la OC-2026-0312', () => {
    const partida = { ...ordenBase, total: 7652.31, metodo_pago: [
      { metodo: 'binance_usdt', moneda: 'USDT', monto: 6596.82 },
      { metodo: 'transferencia', moneda: 'Bs', monto: 1055.49 },
    ] };
    const txt = textoOrdenPagar(partida, proveedor, undefined, 928.55);
    expect(txt).toContain('💳 *Binance (USDT):* USDT 6.596,82');
    expect(txt).toContain('💳 *Transferencia:* Bs 980.075,24 ($1.055,49 a tasa BCV 928,55)');
    expect(txt).not.toContain('Monto en Bs');
  });

  it('lleva la nota cuando la orden la tiene, debajo del detalle', () => {
    const conNota = { ...ordenBase, notas: 'Retirar en tienda, preguntar por Luis.' } as unknown as Orden;
    const txt = textoOrdenPagar(conNota, proveedor);
    expect(txt).toContain('📌 *Nota:* Retirar en tienda, preguntar por Luis.');
    // El orden importa: primero para qué se pide, después la aclaración, y
    // recién al final el dinero y por dónde se paga.
    expect(txt.indexOf('📝')).toBeLessThan(txt.indexOf('📌'));
    expect(txt.indexOf('📌')).toBeLessThan(txt.indexOf('💵'));
  });

  it('omite la nota cuando la orden no tiene ninguna', () => {
    expect(textoOrdenPagar(ordenBase, proveedor)).not.toContain('📌');
  });

  it('omite el detalle cuando la orden no tiene ninguno', () => {
    const sinDetalle = { ...ordenBase, finalidad: null, motivo: null, items: [] } as unknown as Orden;
    expect(textoOrdenPagar(sinDetalle, proveedor)).not.toContain('📝');
  });

  it('cae al motivo cuando no hay finalidad', () => {
    const conMotivo = { ...ordenBase, finalidad: null, motivo: 'Reposición de stock' } as unknown as Orden;
    expect(textoOrdenPagar(conMotivo, proveedor)).toContain('📝 *Detalle:* Reposición de stock');
  });

  it('avisa cuando todavía no se indicó el método de pago', () => {
    const sinMetodo = { ...ordenBase, metodo_pago: [] } as unknown as Orden;
    expect(textoOrdenPagar(sinMetodo, proveedor)).toContain('💳 *Método de pago:* (sin indicar)');
  });

  it('usa el total en divisa cuando la orden se paga en divisa', () => {
    const enDivisa = { ...ordenBase, pago_en_divisa: true, total: 3000, total_divisa: 79 } as unknown as Orden;
    expect(textoOrdenPagar(enDivisa, proveedor)).toContain('💵 *Total:* $79,00');
  });

  // ── Compras a crédito (cuenta abierta) ──────────────────────────────
  // Mandar el total de un crédito es mandar el número equivocado: lo que se paga
  // es el saldo. Estos tests fijan que la resta salga y salga bien.
  it('en una cuenta abierta con abonos manda lo abonado y el saldo', () => {
    const credito = { ...ordenBase, estado: 'cuenta_abierta', total: 1391.25, abonado_total: 400 } as unknown as Orden;
    const txt = textoOrdenPagar(credito, proveedor);
    expect(txt).toContain('💵 *Total:* $1.391,25');
    expect(txt).toContain('💰 *Abonado:* $400,00');
    expect(txt).toContain('🧾 *Saldo a pagar:* $991,25');
  });

  it('en una cuenta abierta sin abonos avisa que es a crédito y no resta nada', () => {
    const credito = { ...ordenBase, estado: 'cuenta_abierta', total: 756.44, abonado_total: 0 } as unknown as Orden;
    const txt = textoOrdenPagar(credito, proveedor);
    expect(txt).toContain('💵 *Total:* $756,44');
    expect(txt).toContain('🧾 *A crédito:* cuenta abierta, sin abonos todavía');
    expect(txt).not.toContain('💰 *Abonado:*');
  });

  it('el saldo nunca sale en negativo, aunque lo abonado pase el total', () => {
    const credito = { ...ordenBase, estado: 'cuenta_abierta', total: 100, abonado_total: 130 } as unknown as Orden;
    expect(textoOrdenPagar(credito, proveedor)).toContain('🧾 *Saldo a pagar:* $0,00');
  });

  it('una orden que no es a crédito no habla de saldos', () => {
    const txt = textoOrdenPagar(ordenBase, proveedor);
    expect(txt).not.toContain('Saldo a pagar');
    expect(txt).not.toContain('Abonado');
  });

  it('en cuentas a crédito muestra el método de pago cuando está indicado y omite "(sin indicar)" si falta', () => {
    const creditoConMetodo = {
      ...ordenBase,
      estado: 'cuenta_abierta',
      total: 1391.25,
      abonado_total: 400,
      metodo_pago: [
        { metodo: 'pago_movil', moneda: 'USD', monto: 79, datos: { banco: '0102', ci_rif: 'P1131881', telefono: '04249692172' } },
      ],
    } as unknown as Orden;
    const txt = textoOrdenPagar(creditoConMetodo, proveedor);
    expect(txt).toContain('💳 *Pago móvil:*');
    expect(txt).toContain('*Tlf: 04249692172*');

    const creditoSinAbonos = {
      ...ordenBase,
      condiciones_pago: 'credito',
      estado: 'cuenta_abierta',
      total: 1204.88,
      abonado_total: 0,
      metodo_pago: null,
    } as unknown as Orden;
    const txtSin = textoOrdenPagar(creditoSinAbonos, proveedor);
    expect(txtSin).not.toContain('💳');
    expect(txtSin).not.toContain('(sin indicar)');
  });

  it('esCuentaCredito detecta compras a credito por condicion, estado o abonos', () => {
    expect(esCuentaCredito({ condiciones_pago: 'credito' })).toBe(true);
    expect(esCuentaCredito({ estado: 'cuenta_abierta' })).toBe(true);
    expect(esCuentaCredito({ abonado_total: 50 })).toBe(true);
    expect(esCuentaCredito({ condiciones_pago: 'contado', estado: 'oc_aprobada', abonado_total: 0 })).toBe(false);
  });
});

describe('textoOrdenAprobacion (aviso al Gerente General)', () => {
  const pendiente = {
    ...ordenBase,
    estado: 'oc_creada',
    solicitante: 'JAIME CAMPO',
    unidad_solicitante: 'COCINA',
    metodo_pago: [],
    items: [
      { sku: 'A', nombre: 'HARINA', cantidad: 10, precio: 5, unidad: 'KG' },
      { sku: 'B', nombre: 'ACEITE', cantidad: 2, precio: 3, unidad: 'L', comprar: false },
    ],
  } as unknown as Orden;

  it('sale exactamente con el formato acordado', () => {
    expect(textoOrdenAprobacion(pendiente, proveedor)).toBe(
      [
        '⏳ *ORDEN PENDIENTE POR APROBAR*',
        '',
        '🔹 *ORDEN:* OC-2026-0130',
        '🏭 *Proveedor:* MAXI SHOES',
        '👤 *Solicita:* JAIME CAMPO · COCINA',
        '📝 *Detalle:* Dotación de calzado para motorizado (delivery). Para: Héctor Alagal.',
        '📦 *Cantidad de productos:* 1',
        '💵 *Total:* $79,00',
        '',
        '🏢 GOLDEN TOUCH 1127 C.A.',
      ].join('\n'),
    );
  });

  it('no habla del método de pago: todavía no se indica en esta etapa', () => {
    expect(textoOrdenAprobacion(pendiente, proveedor)).not.toContain('💳');
  });

  it('marca URGENTE, lleva la nota y dice solo cuántos productos son, sin nombrarlos', () => {
    const muchos = {
      ...pendiente, urgente: true, notas: 'Aprobar hoy',
      items: Array.from({ length: 13 }, (_, i) => ({ sku: 'S' + i, nombre: 'P' + i, cantidad: 1, precio: 1 })),
    } as unknown as Orden;
    const txt = textoOrdenAprobacion(muchos, proveedor);
    expect(txt).toContain('🚨 *URGENTE*');
    expect(txt).toContain('📌 *Nota:* Aprobar hoy');
    expect(txt).toContain('📦 *Cantidad de productos:* 13');
    expect(txt).not.toContain('P0');
    expect(txt).not.toContain('más…');
  });

  it('un servicio se titula Control de Servicio y no usa selectores de emoji', () => {
    const txt = textoOrdenAprobacion({ ...pendiente, tipo: 'servicio' } as unknown as Orden, proveedor);
    expect(txt.startsWith('⏳ *CONTROL DE SERVICIO PENDIENTE POR APROBAR*')).toBe(true);
    expect(txt).not.toContain('\uFE0F');
  });

  it('muestra anticipo a pagar y saldo restante posterior al anticipo sin darlo por abonado', () => {
    const conAbono = textoOrdenAprobacion({
      ...pendiente,
      tipo: 'servicio',
      total: 2000,
      abonado_total: 1400,
      anticipo_monto: 1400,
      anticipo_moneda: 'USD',
    } as unknown as Orden, proveedor);
    expect(conAbono).toContain('💵 *Total:* $2.000,00');
    expect(conAbono).toContain('💵 *Anticipo a pagar:* $1.400,00');
    expect(conAbono).toContain('🧾 *Saldo restante (posterior al anticipo):* $600,00');
    expect(conAbono).not.toContain('abonado');

    const soloAnticipo = textoOrdenAprobacion({
      ...pendiente,
      tipo: 'servicio',
      total: 2000,
      anticipo_monto: 1400,
      anticipo_moneda: 'USD',
    } as unknown as Orden, proveedor);
    expect(soloAnticipo).toContain('💵 *Anticipo a pagar:* $1.400,00');
    expect(soloAnticipo).toContain('🧾 *Saldo restante (posterior al anticipo):* $600,00');

    const conMetodo = textoOrdenAprobacion({
      ...pendiente,
      tipo: 'servicio',
      total: 2000,
      anticipo_monto: 1400,
      anticipo_moneda: 'USD',
      metodo_pago: [{ metodo: 'transferencia', monto: 2000, moneda: 'USD', datos: {} }],
    } as unknown as Orden, proveedor);
    expect(conMetodo).toContain('💳 *Transferencia');
  });
});

describe('quién solicitó, quién autorizó y el analista a cargo', () => {
  const personas = new Map([
    ['gerente@gt.com', 'JESUS LOZADA'],
    ['analista@gt.com', 'MARIA PEREZ'],
    ['pide@gt.com', 'JAIME CAMPO'],
  ]);
  const confirmada = {
    ...ordenBase,
    estado: 'oc_aprobada',
    solicitante: null,
    solicitante_email: 'pide@gt.com',
    unidad_solicitante: 'COCINA',
    oc_aprobada_por: 'gerente@gt.com',
    oc_creada_por: 'analista@gt.com',
  } as unknown as Orden;

  it('la orden por pagar dice quién solicita, quién autorizó y el analista de compras, tras el proveedor', () => {
    const txt = textoOrdenPagar(confirmada, proveedor, personas);
    expect(txt).toContain('👤 *Solicita:* JAIME CAMPO · COCINA');
    expect(txt).toContain('✅ *Autorizó:* JESUS LOZADA');
    expect(fechaAprobacion('2026-11-03T14:15:00Z')).toContain('03/11/2026');
    expect(fechaAprobacion(null)).toBeNull();
    expect(txt).toContain('🛒 *Analista encargado:* MARIA PEREZ');
    expect(txt.indexOf('🏭')).toBeLessThan(txt.indexOf('👤'));
    expect(txt.indexOf('✅')).toBeLessThan(txt.indexOf('💵'));
  });

  it('sin el mapa de personas nunca muestra el correo con @, sino Nombre y Apellido', () => {
    const txt = textoOrdenPagar(confirmada, proveedor);
    expect(txt).toContain('✅ *Autorizó:* GERENTE');
    expect(txt).not.toContain('@');
    expect(txt).not.toContain('gt.com');
  });

  it('reconoce aprobadores institucionales automáticamente', () => {
    const conJesus = { ...confirmada, oc_aprobada_por: 'touchgolden1127@gmail.com' } as unknown as Orden;
    const txtJesus = textoOrdenPagar(conJesus, proveedor);
    expect(txtJesus).toContain('✅ *Autorizó:* JESUS LOZADA');
    expect(txtJesus).not.toContain('touchgolden1127@gmail.com');

    const conLeydis = { ...confirmada, oc_aprobada_por: 'jhzgcontabilidad@gmail.com' } as unknown as Orden;
    const txtLeydis = textoOrdenPagar(conLeydis, proveedor);
    expect(txtLeydis).toContain('✅ *Autorizó:* LEYDIS RENGEL');
    expect(txtLeydis).not.toContain('jhzgcontabilidad@gmail.com');
  });

  it('el aviso de aprobación lleva quién solicita y el analista, pero no «Autorizó» (aún no se aprueba)', () => {
    const txt = textoOrdenAprobacion({ ...confirmada, estado: 'oc_creada' } as unknown as Orden, proveedor, personas);
    expect(txt).toContain('👤 *Solicita:* JAIME CAMPO · COCINA');
    expect(txt).toContain('🛒 *Analista encargado:* MARIA PEREZ');
    expect(txt).not.toContain('Autorizó');
  });
});

describe('textoOrdenPagar · retenciones por tipo (03/11/2026)', () => {
  const conRet = {
    ...ordenBase, total: 1194.8, comprobante_tipo: 'factura',
    retencion_iva_monto: 120, retencion_iva_pct: 75, retencion_islr_monto: 20, retencion_islr_pct: 2,
  } as unknown as Orden;
  it('ANTES de pagar: muestra cada retención y el neto, y convierte el neto a Bs', () => {
    const txt = textoOrdenPagar({ ...conRet, retencion_momento: 'antes_de_pagar' } as Orden, proveedor, undefined, 40);
    expect(txt).toContain('💵 *Total:* $1.194,80\n🔻 *Retención IVA (75%):* −$120,00 · Bs 4.800,00\n🔻 *Retención ISLR (2%):* −$20,00 · Bs 800,00\n✅ *Neto a pagar:* $1.054,80 · Bs 42.192,00\n');
    expect(txt).toContain('💱 *Monto en Bs:* Bs 42.192,00');
  });
  it('DESPUÉS de pagar: informa las retenciones y se paga completo', () => {
    const txt = textoOrdenPagar({ ...conRet, retencion_momento: 'despues_de_pagar' } as Orden, proveedor);
    expect(txt).toContain('🔻 *Retención IVA (75%):* −$120,00');
    expect(txt).toContain('🧾 *Se paga completo:* $1.194,80');
    expect(txt).not.toContain('Neto a pagar');
  });
  it('sin momento no salen retenciones', () => {
    expect(textoOrdenPagar(conRet, proveedor)).not.toContain('Retención IVA');
  });

  it('ejemplo real OC-2026-0215: total, retención antes de pagar y neto en $ y Bs a la tasa BCV', () => {
    const oc = {
      ...ordenBase,
      oc_codigo: 'OC-2026-0215',
      total: 168.78,
      total_moneda: 'USD',
      comprobante_tipo: 'factura',
      retencion_momento: 'antes_de_pagar',
      retencion_islr_monto: 2.91,
      retencion_islr_pct: 2,
    } as unknown as Orden;
    const txt = textoOrdenPagar(oc, { razon_social: 'PROVEIND, C.A.' } as Proveedor, undefined, 904.45);
    expect(txt).toContain('💵 *Total:* $168,78');
    expect(txt).toContain('🔻 *Retención ISLR (2%):* −$2,91 · Bs 2.631,95');
    expect(txt).toContain('✅ *Neto a pagar:* $165,87 · Bs 150.021,12');
    expect(txt).toContain('💱 *Monto en Bs:* Bs 150.021,12 (tasa BCV 904,45)');
  });
});

describe('textoOrdenPagar · SP con OC y versiones larga / corta (07/12/2026)', () => {
  const personas = new Map([
    ['wendy@gt.com', 'WENDY LOZADA'],
    ['kelvin@gt.com', 'KELVIN PEÑA'],
  ]);
  const ordenCompleta = {
    codigo: 'SP-2026-0297',
    oc_codigo: 'OC-2026-0331',
    solicitante: 'KEIMER VALERO',
    unidad_solicitante: 'MANTENIMIENTO Y LUBRICACION',
    oc_aprobada_por: 'wendy@gt.com',
    oc_aprobada_en: '2026-12-07T13:12:00Z',
    oc_creada_por: 'kelvin@gt.com',
    urgente: false,
    modalidad_entrega: 'delivery',
    notas: 'SOLICITADO PARA EL D9R · 1 GOMA DE PANEL DE RADIADOR.',
    total: 60.32,
    total_moneda: 'USD',
    proveedor_id: 'p2',
    metodo_pago: [
      { metodo: 'transferencia', moneda: 'USD', monto: 60.32, datos: { nombre: 'MANGUERAS Y CORREAS PUERTO ORDAZ, C.A', ci: 'J500971800', banco: '0134', cuenta: '01340456914561057929' } },
    ],
  } as unknown as Orden;
  const prov = { id: 'p2', razon_social: 'MANGUERAS Y CORREAS PUERTO ORDAZ, C.A.', rif: 'J-50097180-0' } as Proveedor;
  const ofertas = [
    { id: 'of1', proveedor_id: 'p1', precio_total: 74.24, registrada_en: '2026-12-07T10:00:00Z', estado: 'descartada' },
    { id: 'of2', proveedor_id: 'p2', precio_total: 60.32, registrada_en: '2026-12-07T10:05:00Z', estado: 'aceptada', decidida_por_email: 'kelvin@gt.com' },
  ] as never[];
  const cotOpts = { ofertas, nombreProveedor: (id: string) => (id === 'p1' ? 'MANGUERAS SAN FELIX' : prov.razon_social) };

  it('versión larga incluye SP + OC, Autorizó, Aprobada el, Entrega y Cotizaciones recibidas', () => {
    const largo = textoOrdenPagar(ordenCompleta, prov, personas, 936.35, cotOpts, { version: 'larga' });
    expect(largo).toContain('📄 *Solicitud:* SP-2026-0297\n🔹 *ORDEN:* OC-2026-0331');
    expect(largo).toContain('✅ *Autorizó:* WENDY LOZADA');
    expect(largo).toContain('📅 *Aprobada el:*');
    expect(largo).toContain('🚚 *Entrega:* Delivery');
    expect(largo).toContain('📊 *COTIZACIONES RECIBIDAS (2):*');
    expect(largo).toContain('💵 *Total:* $60,32\n💱 *Monto en Bs:* Bs 56.480,63 (tasa BCV 936,35)');
    expect(largo).not.toContain('\uFE0F');
  });

  it('versión corta sale limpia (SP, OC, Solicitado por, Autorizado por, Requerimiento, Nota, Total, Monto en Bs, espacio y datos de pago en negrita)', () => {
    const corto = textoOrdenPagar(ordenCompleta, prov, personas, 936.35, cotOpts, { version: 'corta' });
    expect(corto).toBe([
      '💸 *ORDEN PARA PAGAR*',
      '',
      '📄 *Solicitud:* SP-2026-0297',
      '🔹 *ORDEN:* OC-2026-0331',
      '👤 *Solicitado por:* KEIMER VALERO · MANTENIMIENTO Y LUBRICACION',
      '✅ *Autorizado por:* WENDY LOZADA',
      '🟢 *Requerimiento:* Normal',
      '📌 *Nota:* SOLICITADO PARA EL D9R · 1 GOMA DE PANEL DE RADIADOR.',
      '',
      '💵 *Total:* $60,32',
      '💱 *Monto en Bs:* Bs 56.480,63 (tasa BCV 936,35)',
      '',
      '💳 *Transferencia:*',
      '* *Titular: MANGUERAS Y CORREAS PUERTO ORDAZ, C.A*',
      '* *RIF: J-50097180-0*',
      '* *Banco: Banesco (0134)*',
      '* *Cuenta: 01340456914561057929*',
      '',
      '🏢 GOLDEN TOUCH 1127 C.A.',
    ].join('\n'));
    expect(corto).not.toContain('Proveedor:');
    expect(corto).not.toContain('Analista encargado:');
    expect(corto).not.toContain('Aprobada el');
    expect(corto).not.toContain('Entrega:');
    expect(corto).not.toContain('COTIZACIONES RECIBIDAS');
    expect(corto).not.toContain('\uFE0F');
  });

  it('usa la tasa USDT/Binance de la oferta aceptada en vez de BCV en ORDEN PARA PAGAR', () => {
    const ofertaUsdt = {
      id: 'of-usdt',
      orden_id: ordenCompleta.id,
      proveedor_id: prov.id,
      precio_total: 50,
      estado: 'aceptada',
      ficha: {
        tasa_cotizacion: {
          tipo: 'usdt',
          tasa_aplicada: 1062.75,
          tasa_usdt: 1062.75,
          tasa_usd_bcv: 939.76,
        },
      },
    } as unknown as import('@/shared/lib/types').OfertaProveedor;

    const ordenServicio = {
      ...ordenCompleta,
      codigo: 'SS-2026-0105',
      oc_codigo: 'CS-2026-0063',
      total: 50,
      total_divisa: 50,
      pago_en_divisa: true,
    };

    const txt = textoOrdenPagar(ordenServicio, prov, personas, 939.76, {
      ofertas: [ofertaUsdt],
      nombreProveedor: () => prov.razon_social,
    });
    expect(txt).toContain('💵 *Total:* $50,00');
    expect(txt).toContain('💱 *Tasa USDT:* 1.062,75');
    expect(txt).toContain('💱 *Monto en Bs:* Bs 53.137,50 (tasa USDT 1.062,75)');
    expect(txt).not.toContain('Tasa BCV');
    expect(txt).not.toContain('tasa BCV');
  });
});

for (const estado of ['confirmada_pagar', 'cuenta_abierta'] as const) {
  it('muestra solo el campo Binance elegido para un servicio ' + estado, () => {
    const patch = { tipo: 'servicio', estado, metodo_pago: [{ metodo: 'binance_usdt', moneda: 'USDT', monto: 0, datos: { nombre: 'PERSONA DE PRUEBA', correo: 'prueba@example.test', alias: 'ALIAS_PRUEBA', id: '123456', trc20: 'DIRECCION_DE_PRUEBA', binance_whatsapp: 'trc20' } }] } as Partial<Orden>;
    const mensaje = textoOrdenPagar({ ...ordenBase, ...patch }, proveedor);
    expect(mensaje).toContain('Binance (USDT)');
    expect(mensaje).toContain('TRC20: DIRECCION_DE_PRUEBA');
    for (const oculto of ['PERSONA DE PRUEBA', 'prueba@example.test', 'ALIAS_PRUEBA', 'ID: 123456']) {
      expect(mensaje).not.toContain(oculto);
    }
  });
}

it('conserva el método de la cuenta a crédito aunque tenga un anticipo pendiente', () => {
  const mensaje = textoOrdenPagar({
    ...ordenBase, tipo: 'servicio', estado: 'cuenta_abierta',
    anticipo_por_pagar: { metodo: 'efectivo_usd', monto: 20, moneda: 'USD', monto_aplicado: 20, moneda_orden: 'USD', abonado_base: 0 },
  }, proveedor);
  expect(mensaje).toContain('Pago móvil');
  expect(mensaje).toContain('Anticipo pendiente de Tesorería');
});

it.each(['binance_usdt', 'divisas_efectivo'])('omite el equivalente en bolívares cuando se paga con %s', (metodo) => {
  for (const tipo of ['compra', 'servicio'] as const) {
    for (const estado of ['confirmada_pagar', 'cuenta_abierta'] as const) {
      for (const version of ['corta', 'larga'] as const) {
        const orden = {
          tipo, estado, total: 100, abonado_total: estado === 'cuenta_abierta' ? 25 : 0,
          metodo_pago: [{ metodo, moneda: 'USD', monto: 0, datos: {} }],
        } as Partial<Orden>;
        const mensaje = textoOrdenPagar({ ...ordenBase, ...orden }, proveedor, undefined, 40, undefined, { version });
        expect(mensaje).toContain('*Total:* $100,00');
        expect(mensaje).not.toMatch(/Bs 4\.000,00|Bs 3\.000,00|Bs 1\.000,00/);
      }
    }
  }
});
