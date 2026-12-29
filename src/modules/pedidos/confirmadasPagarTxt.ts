import { lineasBinanceWhatsapp, pagoSoloDivisaOBinance } from '@/shared/lib/binanceWhatsapp';
import { lineasAnticipoWhatsapp } from './formatoAnticipo';
import { resumenTasaGuardada } from './tasaCotizacion';
/* ============================================================
   Golden Touch · Pedidos · Exportar «Confirmada pagar» a TXT

   Una orden ya confirmada para pagar, en texto plano: se copia y se pega en
   un chat. El botón vive en el pie del detalle de la OC, al lado de «OC PDF».

   POR QUÉ TXT Y NO PDF: el PDF es para imprimir y archivar; esto es para
   MANDAR la instrucción de pago. Un texto se copia, se corrige y se reenvía.

   EL FORMATO ES PARA WHATSAPP, NO PARA EL BLOC DE NOTAS.
   Antes esto se escribía en monoespaciado, con etiquetas alineadas a un ancho
   fijo y líneas de guiones para separar. Se veía bien en el Bloc de notas y
   mal donde de verdad se usa: WhatsApp usa tipografía proporcional, así que
   la alineación por espacios se desarma, y en un teléfono cada línea larga se
   parte sola. Ahora se escribe con el marcado de WhatsApp —`*negrita*`— y un
   emoji por campo, que es lo que hace que se lea de un vistazo en el chat.

   TAMBIÉN SIRVE PARA LAS COMPRAS A CRÉDITO (cuenta abierta). Ahí el total no
   es lo que se paga hoy: se agregan lo abonado y el saldo, que es el número que
   de verdad se manda. Sin eso el mensaje diría de más.

   QUÉ LLEVA: la orden, el proveedor, para qué se pide, la nota, cuánto, y por
   dónde se paga. Nada más. No lleva la lista de productos a propósito: quien
   paga necesita a quién, cuánto y por dónde; el detalle de qué se compró vive
   en la OC y en su PDF, que es donde se revisa.
   ============================================================ */
import { documentoIdentidad } from '@/shared/lib/rif';
import type { OfertaProveedor, Orden, PagoMetodo, Proveedor } from '@/shared/lib/types';
import { MODALIDADES_ENTREGA } from '@/shared/lib/types';
import { labelMetodoPago } from './pedidos.repository';
import { lineasCotizacionesAprobacion } from './cotizacionesAprobacion';
import { BANCOS_VE } from '@/shared/lib/bancos';
import { leerRetencionesCompras, lineasRetencion, netoAPagarCompras, pctTexto, type CamposRetencionesCompras } from './retencionesCompras';
import { resolverInfoCredito } from './creditoVencimiento';

/** Número con separador de miles VE y dos decimales, sin símbolo. */
function num(n: number | null | undefined): string {
  return (Number(n) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Monto de la orden: el dólar va con símbolo pegado, como se escribe en el chat. */
function monto(n: number | null | undefined, moneda?: string | null): string {
  if (moneda === 'Bs') return `Bs ${num(n)}`;
  if (!moneda || moneda === 'USD') return `$${num(n)}`;
  return `${moneda} ${num(n)}`;
}

/** Compras guarda el reparto en dólares y registra aparte la moneda de pago. */
function montoPata(m: PagoMetodo, tasaUsd: number): string {
  const importe = Number(m.monto);
  if (!(importe > 0)) return '';
  if (m.moneda === 'Bs') {
    return tasaUsd > 0 && Number.isFinite(tasaUsd)
      ? `Bs ${num(Math.round(importe * tasaUsd * 100) / 100)} ($${num(importe)} a tasa BCV ${numTasa(tasaUsd)})`
      : `$${num(importe)} a pagar en Bs a tasa BCV`;
  }
  return `${m.moneda || 'USD'} ${num(importe)}`;
}

/**
 * Banco como lo pide quien paga: el nombre primero y el código entre
 * paréntesis. En la app se muestra al revés («0102 · Banco de Venezuela»)
 * porque ahí se elige de una lista ordenada por código; aquí se lee, no se
 * busca, y el nombre es lo que se reconoce.
 */
function banco(codigo: string | null | undefined): string {
  if (!codigo) return '—';
  const b = BANCOS_VE.find((x) => x.codigo === codigo);
  return b ? `${b.nombre} (${b.codigo})` : codigo;
}

import { nombrePersonaCompras } from './personasCompras';

/** Nombre de quien hizo algo: Nombre y Apellido legible para humanos (nunca correo con @). */
function nombreDe(identificador: string | null | undefined, personas?: Map<string, string>): string {
  return nombrePersonaCompras(identificador, personas);
}

/**
 * Quiénes intervinieron en la orden, uno por renglón y solo los que se conocen:
 * quien hace la solicitud, quien autorizó (el Gerente General o Jefa de administración al aprobar la OC) y el
 * analista de compras encargado (el que elaboró la OC o indicó el método de pago).
 * Se muestra siempre Nombre y Apellido, nunca correo electrónico.
 */
/** Fecha y hora de aprobación en hora de Venezuela (dd/mm/aaaa hh:mm a. m.). */
export function fechaAprobacion(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('es-VE', {
    timeZone: 'America/Caracas', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true,
  });
}

function lineasPersonas(o: Orden, personas: Map<string, string> | undefined, conAutorizo: boolean): string[] {
  const L: string[] = [];
  const unidad = o.unidad_solicitante?.trim();
  const solRaw = o.solicitante?.trim() || o.solicitante_email?.trim();
  const solNombre = solRaw ? nombrePersonaCompras(solRaw, personas) : '';
  const solicita = [solNombre, unidad].filter(Boolean).join(' · ');
  if (solicita) L.push(`👤 *Solicita:* ${solicita}`);
  if (conAutorizo) {
    const autorizo = nombreDe(o.oc_aprobada_por || o.aprobada_por, personas);
    if (autorizo) L.push(`✅ *Autorizó:* ${autorizo}`);
    // 03/11/2026: cuándo se aprobó la orden (lo pidió la usuaria para la orden pendiente por pagar).
    const aprobada = fechaAprobacion(o.oc_aprobada_en || o.aprobada_en);
    if (aprobada) L.push(`📅 *Aprobada el:* ${aprobada}`);
  }
  const analistaRaw = o.oc_creada_por || o.oc_emitida_por || o.metodo_pago_por;
  if (analistaRaw) {
    const analista = nombreDe(analistaRaw, personas);
    if (analista) L.push(`🛒 *Analista encargado:* ${analista}`);
  }
  return L;
}

/**
 * El «para qué» de la solicitud. Se resuelve igual que en el PDF de la orden
 * —primero la finalidad de la orden, si no las de sus renglones, si no el
 * motivo— para que los dos documentos digan lo mismo.
 */
function descripcionDe(o: Orden): string {
  const propia = o.finalidad?.trim();
  if (propia) return propia;
  const deItems = Array.from(new Set((o.items ?? []).map((it) => (it.finalidad ?? '').trim()).filter(Boolean)));
  if (deItems.length) return deItems.join(' · ');
  return o.motivo?.trim() || '';
}

/**
 * Los datos para pagarle, uno por viñeta. Van desplegados y no en una línea
 * separada por «·» porque el que paga los copia de a uno —el número de
 * cuenta, el teléfono— y buscarlos dentro de un renglón largo es pedir error.
 */
function lineasDatosPago(metodo: string, d: Record<string, string> | undefined, rifProveedor?: string | null): string[] {
  const dd = d ?? {};
  const par = (etiqueta: string, valor?: string | null): string[] =>
    valor?.trim() ? [`* *${etiqueta}: ${valor.trim()}*`] : [];
  // 04/11/2026: «RIF: J-50046044-9» o «CI: V-12345678», con su letra (ver documentoIdentidad).
  const doc = (valor?: string | null): string[] => {
    const x = documentoIdentidad(valor, rifProveedor);
    return x ? [`* *${x.etiqueta}: ${x.valor}*`] : [];
  };

  if (metodo === 'pago_movil') {
    return [
      ...par('Banco', dd.banco ? banco(dd.banco) : ''),
      ...doc(dd.ci_rif),
      ...par('Tlf', dd.telefono),
    ];
  }
  if (metodo === 'transferencia') {
    return [
      ...par('Titular', dd.nombre),
      ...doc(dd.ci),
      ...par('Banco', dd.banco ? banco(dd.banco) : ''),
      ...par('Cuenta', dd.cuenta),
    ];
  }
  if (metodo === 'zelle') {
    return [...par('Titular', dd.nombre), ...par('Correo', dd.email)];
  }
  if (metodo === 'binance_usdt') {
    return lineasBinanceWhatsapp(dd);
  }
  // Efectivo y «otro» no llevan datos: no hay a dónde transferir.
  return [];
}

/** Tasa como la publica el BCV: al menos 2 decimales, hasta 4. */
function numTasa(t: number): string {
  return t.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

/**
 * «💱 Monto en Bs: Bs 2.883,50 (tasa BCV 36,50)». Solo para montos en dólares
 * (USD/USDT) y con tasa conocida; si la orden ya es en Bs no hay nada que convertir.
 */
export function lineaMontoBs(
  montoUsd: number,
  moneda: string,
  tasaUsd?: number | null,
  esTasaOc: boolean | string = false,
): string | null {
  const t = Number(tasaUsd) || 0;
  if (t <= 0 || !(moneda === 'USD' || moneda === 'USDT')) return null;
  const bs = Math.round((Number(montoUsd) || 0) * t * 100) / 100;
  const etiqueta = typeof esTasaOc === 'string' && esTasaOc
    ? esTasaOc
    : esTasaOc ? 'tasa' : 'tasa BCV';
  return `💱 *Monto en Bs:* Bs ${num(bs)} (${etiqueta} ${numTasa(t)})`;
}

/**
 * Resuelve la tasa efectiva y su etiqueta para el mensaje de pago:
 * 1) `tasa_oc` explícita en la oferta aceptada u orden.
 * 2) Tasa de cotización guardada en la oferta aceptada (ej. USDT / Binance o Acordada).
 * 3) Tasa BCV del día (`tasaUsd`).
 */
export function resolverTasaOrdenPagar(
  orden: Orden,
  ofertas?: OfertaProveedor[],
  tasaUsdBcv?: number | null,
): { tasa: number | null; etiqueta: boolean | string } {
  const aceptada = ofertas?.find((of) => of.estado === 'aceptada');
  const tasaOc = Number(
    (aceptada as unknown as { ficha?: { tasa_oc?: number | null } } | undefined)?.ficha?.tasa_oc
    ?? (orden as unknown as { ficha?: { tasa_oc?: number | null } })?.ficha?.tasa_oc,
  );
  if (Number.isFinite(tasaOc) && tasaOc > 0) {
    return { tasa: tasaOc, etiqueta: true };
  }
  const resumen = aceptada
    ? resumenTasaGuardada({
        metadata: aceptada.ficha?.tasa_cotizacion ?? null,
        monedaLegado: aceptada.moneda_cotizacion,
        tasaUsdBcv: aceptada.tasa_usd_bcv ?? tasaUsdBcv ?? null,
        tasaEurBcv: aceptada.tasa_eur_bcv ?? null,
      })
    : null;
  if (resumen && resumen.tasaAplicada > 0 && resumen.tipo !== 'usd_bcv') {
    const etiqueta = resumen.tipo === 'usdt'
      ? 'tasa USDT'
      : resumen.tipo === 'acordada'
        ? 'tasa Acordada'
        : 'tasa EUR BCV';
    return { tasa: resumen.tasaAplicada, etiqueta };
  }
  return { tasa: tasaUsdBcv ?? null, etiqueta: false };
}

/**
 * Determina si la orden corresponde a una cuenta a crédito (abonos abiertos).
 * En estas órdenes no se muestra método de pago: se pagan mediante abonos en Tesorería.
 */
export function esCuentaCredito(orden: Partial<Pick<Orden, 'condiciones_pago' | 'estado' | 'abonado_total'>>): boolean {
  return orden.condiciones_pago === 'credito'
    || orden.estado === 'cuenta_abierta'
    || (Number(orden.abonado_total) || 0) > 0;
}

/**
 * Línea de vigencia / vencimiento de crédito en negrita para el mensaje de WhatsApp.
 */
export function lineaVigenciaCredito(orden: Orden): string | null {
  const info = resolverInfoCredito(orden);
  if (!info.esCredito && !info.fechaVencimiento && !info.dias) return null;
  if (info.fechaVencimientoFmt) {
    let estado = '';
    if (info.diasRestantes !== null) {
      if (info.diasRestantes < 0) {
        const abs = Math.abs(info.diasRestantes);
        estado = ` (*Vencido hace ${abs} ${abs === 1 ? 'día' : 'días'}*)`;
      } else if (info.diasRestantes === 0) {
        estado = ' (*Vence HOY*)';
      } else if (info.diasRestantes <= 2) {
        estado = ` (*Vence en ${info.diasRestantes} ${info.diasRestantes === 1 ? 'día' : 'días'}*)`;
      } else {
        estado = ` (faltan ${info.diasRestantes} días)`;
      }
    }
    const plazo = info.dias ? ` · Plazo: *${info.dias} días*` : '';
    return `📅 *Vigencia del crédito:* *${info.fechaVencimientoFmt}*${estado}${plazo}`;
  }
  if (info.dias) {
    return `📅 *Vigencia del crédito:* *${info.dias} días*`;
  }
  return null;
}

export type VersionWhatsappPagar = 'larga' | 'corta';

/**
 * El cuerpo de una orden, en el marcado de WhatsApp.
 * Se exporta para poder fijarlo con tests: el formato es un acuerdo con quien
 * lo lee del otro lado del chat, así que un cambio accidental se tiene que
 * notar aquí y no en el teléfono de alguien.
 *
 * `version`:
 * - `'larga'` (defecto): completa, con Autorizó, fecha de aprobación, Entrega y Cotizaciones recibidas.
 * - `'corta'`: concisa para pago rápido (SP/OC, proveedor, solicita, analista, requerimiento, nota, totales y datos de pago).
 */
export function textoOrdenPagar(
  o: Orden, proveedor: Proveedor | null, personas?: Map<string, string>, tasaUsd?: number | null,
  /** 04/11/2026: las cotizaciones de la solicitud, como en el aviso de aprobación. */
  cotizaciones?: { ofertas: OfertaProveedor[]; nombreProveedor: (proveedorId: string) => string | null | undefined },
  opts?: { version?: VersionWhatsappPagar; solicitudCodigo?: string | null; islrFiscalBs?: number },
): string {
  const L: string[] = [];
  const version: VersionWhatsappPagar = opts?.version ?? 'larga';
  const esCorta = version === 'corta';
  const moneda = o.pago_en_divisa ? 'USD' : (o.total_moneda || 'USD');
  const soloDivisa = pagoSoloDivisaOBinance(o.metodo_pago);
  const esCredito = esCuentaCredito(o);
  const ordenCodigo = (o.oc_codigo || o.codigo || '—').trim();
  const solCodigo = (opts?.solicitudCodigo ?? o.codigo ?? '').trim();

  // Título y pie como el aviso de Combustible: el chat es un grupo de trabajo y el
  // mensaje tiene que decir de entrada qué es y de dónde viene.
  L.push(esCredito ? '🧾 *COMPRA A CRÉDITO*' : '💸 *ORDEN PARA PAGAR*', '');
  // Indicar SP/SS con su respectiva OC/CS cuando ambos códigos están presentes y difieren.
  if (solCodigo && o.oc_codigo && solCodigo !== ordenCodigo) {
    L.push(`📄 *Solicitud:* ${solCodigo}`);
  }
  L.push(`🔹 *ORDEN:* ${ordenCodigo}`);
  if (!esCorta) {
    L.push(`🏭 *Proveedor:* ${proveedor?.razon_social?.trim() || '—'}`);
    L.push(...lineasPersonas(o, personas, true));
  } else {
    const unidad = o.unidad_solicitante?.trim();
    const solRaw = o.solicitante?.trim() || o.solicitante_email?.trim();
    const solNombre = solRaw ? nombrePersonaCompras(solRaw, personas) : '';
    const solicita = [solNombre, unidad].filter(Boolean).join(' · ');
    if (solicita) L.push(`👤 *Solicitado por:* ${solicita}`);
    const autorizo = nombreDe(o.oc_aprobada_por || o.aprobada_por, personas);
    if (autorizo) L.push(`✅ *Autorizado por:* ${autorizo}`);
  }
  // Tipo de requerimiento, siempre (29/10/2026): quien paga ordena por urgencia.
  L.push(o.urgente ? '🚨 *Requerimiento:* URGENTE' : '🟢 *Requerimiento:* Normal');
  // 05/11/2026 (como MGG): quién entrega la orden una vez pagada (solo en versión larga).
  if (!esCorta && o.modalidad_entrega) L.push(`🚚 *Entrega:* ${MODALIDADES_ENTREGA.find((x) => x.key === o.modalidad_entrega)?.label ?? o.modalidad_entrega}`);
  if (o.retencion_momento === 'antes_de_pagar') L.push('🔻 *Retención:* ANTES de pagar (se paga el neto)');
  else if (o.retencion_momento === 'despues_de_pagar') L.push('🔺 *Retención:* DESPUÉS de pagar (se paga completo)');
  // El detalle solo si existe (en versión corta, si ya hay nota no se duplica).
  const descripcion = descripcionDe(o);
  const nota = o.notas?.trim();
  if (descripcion && (!esCorta || !nota)) L.push(`📝 *Detalle:* ${descripcion}`);
  // 📌 y no 🗒: ese es símbolo de TEXTO y necesita el selector invisible U+FE0F, que WhatsApp pierde.
  if (nota) L.push(`📌 *Nota:* ${nota}`);
  const vigencia = lineaVigenciaCredito(o);
  if (vigencia) L.push(vigencia);
  const totalOrden = Number(o.pago_en_divisa && o.total_divisa != null ? o.total_divisa : o.total) || 0;
  const tasaResuelta = resolverTasaOrdenPagar(o, cotizaciones?.ofertas, tasaUsd);
  const etiquetaCot = typeof tasaResuelta.etiqueta === 'string' && tasaResuelta.etiqueta
    ? tasaResuelta.etiqueta.replace(/^tasa\s+/i, 'Tasa ')
    : tasaResuelta.etiqueta === true
      ? 'Tasa'
      : 'Tasa BCV';
  // Las cotizaciones y cuál escogió el analista (04/11/2026), solo en versión larga.
  const lineasCotPagar = !esCorta && cotizaciones
    ? lineasCotizacionesAprobacion(o, cotizaciones.ofertas, {
        ...cotizaciones,
        personas,
        tasaUsd: tasaResuelta.tasa ?? tasaUsd,
        tasaEtiqueta: etiquetaCot,
        soloDivisa,
      })
    : [];
  if (lineasCotPagar.length) L.push('', ...lineasCotPagar, '');
  else if (esCorta) L.push('');
  const tNum = Number(tasaResuelta.tasa) || 0;
  const conBs = (valUsd: number) => {
    if (!soloDivisa && tNum > 0 && (moneda === 'USD' || moneda === 'USDT')) {
      const bs = Math.round((Number(valUsd) || 0) * tNum * 100) / 100;
      return ` · Bs ${num(bs)}`;
    }
    return '';
  };

  L.push(`💵 *Total:* ${monto(totalOrden, moneda)}`);
  // Retenciones por tipo que indicó Compras (03/11/2026). ANTES de pagar: bajan el monto
  // (neto a pagar). DESPUÉS: se informan y se paga el total completo.
  // 13/11/2026: se indican en $ y Bs si hay tasa, e incluyen todos los impuestos retenidos.
  const ret = leerRetencionesCompras(o as Orden & CamposRetencionesCompras);
  if (ret && !esCredito) {
    for (const r of lineasRetencion(ret)) {
      L.push(`🔻 *Retención ${r.corta}${r.pct > 0 ? ` (${pctTexto(r.pct)})` : ''}:* −${monto(r.monto, moneda)}${r.tipo === 'islr' && opts?.islrFiscalBs != null && !soloDivisa && moneda !== 'Bs' ? ' · Bs ' + num(opts.islrFiscalBs) : conBs(r.monto)}`);
    }
    if (ret.momento === 'antes_de_pagar') {
      const neto = netoAPagarCompras(totalOrden, ret.total);
      L.push(`✅ *Neto a pagar:* ${monto(neto, moneda)}${conBs(neto)}`);
    } else {
      L.push(`🧾 *Se paga completo:* ${monto(totalOrden, moneda)}${conBs(totalOrden)} (retenciones después del pago)`);
    }
  }
  // Lo que se paga en bolívares a la tasa BCV del día (29/10/2026). En crédito con
  // abonos se convierte el saldo, que es lo que de verdad se manda a pagar.
  const aPagar = esCredito && (Number(o.abonado_total) || 0) > 0
    ? Math.max(0, totalOrden - (Number(o.abonado_total) || 0))
    : ret && !esCredito && ret.momento === 'antes_de_pagar' ? netoAPagarCompras(totalOrden, ret.total)
    : totalOrden;
  const lineaBs = lineaMontoBs(aPagar, moneda, tasaResuelta.tasa, tasaResuelta.etiqueta);
  const metodos = (o.metodo_pago ?? []) as PagoMetodo[];
  if (!soloDivisa && lineaBs && (esCredito || metodos.length <= 1)) L.push(lineaBs);

  // A CRÉDITO: el total no es lo que hay que pagar hoy. Una cuenta abierta se salda
  // por abonos, así que mandar solo el total es mandar el número equivocado: quien
  // recibe el mensaje paga de más o vuelve a preguntar. Se dice cuánto se abonó y
  // cuánto queda. Sin abonos todavía no hay resta que mostrar, pero igual se avisa
  // que es a crédito para que nadie lo lea como un pago único.
  // El método de la cuenta y el del anticipo se muestran por separado.
  if (esCredito) {
    const abonado = Number(o.abonado_total) || 0;
    if (abonado > 0) {
      const saldo = Math.max(0, Math.round((totalOrden - abonado) * 100) / 100);
      L.push(`💰 *Abonado:* ${monto(abonado, moneda)}${conBs(abonado)}`);
      L.push(`🧾 *Saldo a pagar:* ${monto(saldo, moneda)}${conBs(saldo)}`);
    } else {
      L.push('🧾 *A crédito:* cuenta abierta, sin abonos todavía');
    }
    if (metodos.length) {
      const partido = metodos.length > 1;
      L.push('');
      for (const m of metodos) {
        const importe = partido ? montoPata(m, tNum) : '';
        L.push(`💳 *${m.metodo === 'binance_usdt' ? 'Binance (USDT)' : labelMetodoPago(m.metodo)}:*${importe ? ` ${importe}` : ''}`);
        L.push(...lineasDatosPago(m.metodo, m.datos, proveedor?.rif));
      }
    }
  } else {
    // Espacio en blanco entre Monto en Bs / Total y el bloque del método de pago.
    L.push('');
    if (!metodos.length) {
      L.push('💳 *Método de pago:* (sin indicar)');
    } else {
      // Con una sola pata el monto ya está en el total y repetirlo estorba. Con
      // varias hace falta: es lo que dice cuánto va por cada lado.
      const partido = metodos.length > 1;
      for (const m of metodos) {
        const importe = partido ? montoPata(m, tNum) : '';
        L.push(`💳 *${m.metodo === 'binance_usdt' ? 'Binance (USDT)' : labelMetodoPago(m.metodo)}:*${importe ? ` ${importe}` : ''}`);
        L.push(...lineasDatosPago(m.metodo, m.datos, proveedor?.rif));
      }
    }
  }
  L.push(...lineasAnticipoWhatsapp(o.anticipo_por_pagar, Number(o.abonado_total) || 0, Math.max(0, totalOrden - (Number(o.abonado_total) || 0))));
  L.push('', '🏢 GOLDEN TOUCH 1127 C.A.');
  return L.join('\n');
}


/**
 * El aviso para el Gerente General: la orden ya tiene proveedor elegido y espera su
 * aprobación. Lleva lo que se necesita para decidir —quién pide, a quién se le compra,
 * qué y cuánto cuesta— y nada del pago, que todavía no se indica en esta etapa.
 */
export function textoOrdenAprobacion(
  o: Orden, proveedor: Proveedor | null, personas?: Map<string, string>,
  /** Todas las cotizaciones de la solicitud (02/11/2026): numeradas, en $ y Bs, la elegida
   *  y qué analista la escogió. Sin ofertas el aviso sale como antes. */
  cotizaciones?: {
    ofertas: OfertaProveedor[];
    nombreProveedor: (proveedorId: string) => string | null | undefined;
    tasaUsd?: number | null;
    version?: VersionWhatsappPagar;
  },
): string {
  const L: string[] = [];
  const moneda = o.pago_en_divisa ? 'USD' : (o.total_moneda || 'USD');
  const esServicio = o.tipo === 'servicio';

  L.push(`⏳ *${esServicio ? 'CONTROL DE SERVICIO' : 'ORDEN'} PENDIENTE POR APROBAR*`, '');
  L.push(`🔹 *ORDEN:* ${o.oc_codigo || o.codigo || '—'}`);
  L.push(`🏭 *Proveedor:* ${proveedor?.razon_social?.trim() || '—'}`);
  L.push(...lineasPersonas(o, personas, false));
  if (o.urgente) L.push('🚨 *URGENTE*');
  const descripcion = descripcionDe(o);
  if (descripcion) L.push(`📝 *Detalle:* ${descripcion}`);

  const items = (o.items ?? []).filter((it) => it.comprar !== false);
  // Solo CUÁNTOS productos son, no cuáles (pedido del usuario 20/10/2026): el gerente decide
  // con quién, para qué y por cuánto; qué se compró se revisa en la OC.
  if (items.length) L.push(`📦 *Cantidad de productos:* ${items.length}`);

  const nota = o.notas?.trim();
  if (nota) L.push(`📌 *Nota:* ${nota}`);
  const vigencia = lineaVigenciaCredito(o);
  if (vigencia) L.push(vigencia);
  const lineasCot = cotizaciones && cotizaciones.version !== 'corta'
    ? lineasCotizacionesAprobacion(o, cotizaciones.ofertas, { ...cotizaciones, personas, soloDivisa: pagoSoloDivisaOBinance(o.metodo_pago) })
    : [];
  if (lineasCot.length) L.push('', ...lineasCot, '');
  const totalOrden = Number(o.pago_en_divisa && o.total_divisa != null ? o.total_divisa : o.total) || 0;
  L.push(`💵 *Total:* ${monto(totalOrden, moneda)}`);

  const abonado = Number(o.abonado_total) || 0;
  const anticipoReg = Number(o.anticipo_monto) || 0;
  const saldoActual = Math.max(0, Math.round((totalOrden - abonado) * 100) / 100);
  if (o.anticipo_por_pagar) {
    L.push(...lineasAnticipoWhatsapp(o.anticipo_por_pagar, abonado, saldoActual));
  } else if (abonado > 0 || anticipoReg > 0) {
    const montoAnt = anticipoReg > 0 ? anticipoReg : abonado;
    const monAnt = o.anticipo_moneda === 'Bs' ? 'Bs' : (moneda.toUpperCase() === 'BS' ? 'Bs' : 'USD');
    L.push(`💵 *Anticipo a pagar:* ${monto(montoAnt, monAnt)}`);
    if (monAnt === (moneda.toUpperCase() === 'BS' ? 'Bs' : 'USD')) {
      const rest = Math.max(0, Math.round((totalOrden - montoAnt) * 100) / 100);
      L.push(`🧾 *Saldo restante (posterior al anticipo):* ${monto(rest, moneda)}`);
    }
  }

  const metodos = Array.isArray(o.metodo_pago) ? o.metodo_pago : [];
  if (metodos.length && !o.anticipo_por_pagar) {
    const partido = metodos.length > 1;
    L.push('');
    for (const m of metodos) {
      const importe = partido ? montoPata(m, totalOrden) : '';
      L.push(`💳 *${m.metodo === 'binance_usdt' ? 'Binance (USDT)' : labelMetodoPago(m.metodo)}:*${importe ? ` ${importe}` : ''}`);
      L.push(...lineasDatosPago(m.metodo, m.datos, proveedor?.rif));
    }
  }

  L.push('', '🏢 GOLDEN TOUCH 1127 C.A.');
  return L.join('\n');
}
