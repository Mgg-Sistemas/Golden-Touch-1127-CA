/* ============================================================
   Golden Touch · Control de Maquinaria · Reportes para WhatsApp
   (26/10/2026)

   Generadores de texto formateado con negritas de WhatsApp (*negrita*),
   viñetas limpias y emojis estándar (sin el selector invisible U+FE0F
   que WhatsApp pierde o rompe).

   Cubre todos los movimientos clave:
   1. Solicitud / Orden de Servicio
   2. Reporte de Lavado de Equipo
   3. Reporte de Avería / Cambio de Estado de Equipo
   4. Solicitud de Compra de Repuestos para Equipo
   ============================================================ */
import { num as fmtNum } from '@/shared/lib/format';
import type { MaquinariaEquipo } from './maquinariaEquipos.repository';
import { estadoEfectivo, ESTADOS_EQUIPO, servicioPorId } from './flota';

/** Limpia cualquier selector invisible U+FE0F que descompone emojis en WhatsApp. */
const sinSelector = (s: string) => s.replace(/\uFE0F/g, '');

const fechaHoraVE = (d: Date = new Date()): string => {
  const f = new Intl.DateTimeFormat('es-VE', {
    timeZone: 'America/Caracas',
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true,
  }).format(d);
  return f.replace(/,\s*/, ' · ');
};

/* ── 1. Solicitud / Orden de Servicio ── */

export interface DatosServicioWhatsapp {
  codigo?: string | null;
  equipo: string;
  tipoEquipo?: string | null;
  marca?: string | null;
  modelo?: string | null;
  tipoServicio: string;
  urgencia?: 'normal' | 'urgente' | string | null;
  horasActuales?: number | null;
  kmActuales?: number | null;
  responsable?: string | null;
  solicitante?: string | null;
  descripcion?: string | null;
  repuestos?: Array<{
    nombre: string;
    cantidad: number;
    unidad?: string | null;
    a_comprar?: number | null;
  }>;
  fecha?: string | Date | null;
}

export function textoServicioWhatsapp(d: DatosServicioWhatsapp): string {
  const urgente = d.urgencia === 'urgente';
  const fechaStr = d.fecha ? fechaHoraVE(new Date(d.fecha)) : fechaHoraVE();
  const eqDetalle = [d.tipoEquipo, d.marca, d.modelo].filter(Boolean).join(' · ');

  const lineas: string[] = [
    sinSelector(`🔧 *GOLDEN TOUCH 1127 CA*`),
    sinSelector(`${urgente ? '🚨 *SOLICITUD DE SERVICIO URGENTE*' : '🛠️ *SOLICITUD DE SERVICIO*'}`),
    d.codigo ? `*Código:* ${d.codigo}` : '',
    `*Fecha:* ${fechaStr}`,
    '',
    sinSelector(`🚜 *EQUIPO:* ${d.equipo}`),
    eqDetalle ? `*Detalle:* ${eqDetalle}` : '',
    `*Tipo de servicio:* ${d.tipoServicio.toUpperCase()}`,
    d.horasActuales != null ? `*Horómetro actual:* ${fmtNum(d.horasActuales)} h` : '',
    d.kmActuales != null ? `*Kilometraje actual:* ${fmtNum(d.kmActuales)} km` : '',
    d.responsable ? `*Responsable / Mecánico:* ${d.responsable}` : '',
    d.solicitante ? `*Solicitado por:* ${d.solicitante}` : '',
  ].filter(Boolean);

  if (d.descripcion?.trim()) {
    lineas.push('');
    lineas.push(sinSelector(`📋 *DESCRIPCIÓN / TRABAJO A REALIZAR:*`));
    lineas.push(d.descripcion.trim());
  }

  if (d.repuestos && d.repuestos.length > 0) {
    lineas.push('');
    lineas.push(sinSelector(`🔩 *REPUESTOS / INSUMOS REQUERIDOS:*`));
    d.repuestos.forEach((r) => {
      const cant = `${fmtNum(r.cantidad)} ${r.unidad || 'und'}`;
      const compra = r.a_comprar != null && r.a_comprar > 0 ? ` (🛒 Comprar: ${fmtNum(r.a_comprar)})` : '';
      lineas.push(` • ${r.nombre}: *${cant}*${compra}`);
    });
  }

  lineas.push('');
  lineas.push(sinSelector(`_Enviado desde el Sistema Golden Touch_`));

  return lineas.join('\n');
}

/* ── 2. Reporte de Lavado de Equipo ── */

export interface DatosLavadoWhatsapp {
  equipo: string;
  tipoEquipo?: string | null;
  tipoLavado: string;
  lavador?: string | null;
  responsable?: string | null;
  horasEquipo?: number | null;
  kmEquipo?: number | null;
  notas?: string | null;
  fecha?: string | Date | null;
}

export function textoLavadoWhatsapp(d: DatosLavadoWhatsapp): string {
  const fechaStr = d.fecha ? fechaHoraVE(new Date(d.fecha)) : fechaHoraVE();
  const lineas: string[] = [
    sinSelector(`🚿 *GOLDEN TOUCH 1127 CA*`),
    sinSelector(`✨ *REPORTE DE LAVADO DE EQUIPO*`),
    `*Fecha:* ${fechaStr}`,
    '',
    sinSelector(`🚜 *EQUIPO:* ${d.equipo}`),
    d.tipoEquipo ? `*Tipo:* ${d.tipoEquipo}` : '',
    `*Tipo de lavado:* ${d.tipoLavado.toUpperCase()}`,
    d.lavador ? `*Lavador:* ${d.lavador}` : '',
    d.responsable ? `*Registrado por:* ${d.responsable}` : '',
    d.horasEquipo != null ? `*Horas equipo:* ${fmtNum(d.horasEquipo)} h` : '',
    d.kmEquipo != null ? `*KM equipo:* ${fmtNum(d.kmEquipo)} km` : '',
  ].filter(Boolean);

  if (d.notas?.trim()) {
    lineas.push('');
    lineas.push(`*Observaciones:* ${d.notas.trim()}`);
  }

  lineas.push('');
  lineas.push(sinSelector(`_Enviado desde el Sistema Golden Touch_`));

  return lineas.join('\n');
}

/* ── 3. Reporte de Avería / Cambio de Estado ── */

export interface DatosAveriaEstadoWhatsapp {
  equipo: string;
  tipoEquipo?: string | null;
  estadoNuevo: string;
  estadoAnterior?: string | null;
  motivo: string;
  responsable?: string | null;
  horasActuales?: number | null;
  kmActuales?: number | null;
  ubicacion?: string | null;
  fecha?: string | Date | null;
}

export function textoAveriaEstadoWhatsapp(d: DatosAveriaEstadoWhatsapp): string {
  const fechaStr = d.fecha ? fechaHoraVE(new Date(d.fecha)) : fechaHoraVE();
  const esAveria = /averiada|parada|taller|espera/i.test(d.estadoNuevo);
  const icono = esAveria ? '⚠️' : '✅';
  const titulo = esAveria ? 'REPORTE DE AVERÍA / PARADA' : 'CAMBIO DE ESTADO DE EQUIPO';

  const lineas: string[] = [
    sinSelector(`🚨 *GOLDEN TOUCH 1127 CA*`),
    sinSelector(`${icono} *${titulo}*`),
    `*Fecha:* ${fechaStr}`,
    '',
    sinSelector(`🚜 *EQUIPO:* ${d.equipo}`),
    d.tipoEquipo ? `*Tipo:* ${d.tipoEquipo}` : '',
    `*Nuevo estado:* *${d.estadoNuevo.toUpperCase()}*`,
    d.estadoAnterior ? `*Estado anterior:* ${d.estadoAnterior.toUpperCase()}` : '',
    d.horasActuales != null ? `*Horómetro:* ${fmtNum(d.horasActuales)} h` : '',
    d.kmActuales != null ? `*Kilometraje:* ${fmtNum(d.kmActuales)} km` : '',
    d.ubicacion ? `*Ubicación:* ${d.ubicacion}` : '',
    d.responsable ? `*Reportado por:* ${d.responsable}` : '',
    '',
    sinSelector(`📋 *MOTIVO / FALLA DETECTADA:*`),
    d.motivo.trim(),
    '',
    sinSelector(`_Enviado desde el Sistema Golden Touch_`),
  ].filter(Boolean);

  return lineas.join('\n');
}

/* ── 4. Repuestos pedidos a Compras (Solicitud de Pedido SP-…, 30/10/2026) ── */

export interface DatosCompraRepuestosWhatsapp {
  ordenServicio?: string | null;
  /** Código de la Solicitud de Pedido (SP-…) que se abrió en Compras. */
  solicitudServicio?: string | null;
  equipo: string;
  piezas: Array<{ nombre: string; cantidad: number; unidad?: string | null }>;
  solicitante?: string | null;
  fecha?: string | Date | null;
}

export function textoCompraRepuestosWhatsapp(d: DatosCompraRepuestosWhatsapp): string {
  const fechaStr = d.fecha ? fechaHoraVE(new Date(d.fecha)) : fechaHoraVE();
  const lineas: string[] = [
    sinSelector(`🛒 *GOLDEN TOUCH 1127 CA*`),
    sinSelector(`🔧 *SOLICITUD DE SERVICIO · REPUESTOS*`),
    d.ordenServicio ? `*Orden de Servicio:* ${d.ordenServicio}` : '',
    d.solicitudServicio ? `*${d.solicitudServicio.startsWith('SS-') ? 'Solicitud de Servicio' : 'Solicitud de Pedido'}:* ${d.solicitudServicio}` : '',
    `*Fecha:* ${fechaStr}`,
    '',
    sinSelector(`🚜 *EQUIPO DESTINO:* ${d.equipo}`),
    d.solicitante ? `*Solicitado por:* ${d.solicitante}` : '',
    '',
    sinSelector(`🔩 *PIEZAS / INSUMOS A COMPRAR:*`),
  ].filter(Boolean);

  d.piezas.forEach((p) => {
    lineas.push(` • ${p.nombre}: *${fmtNum(p.cantidad)} ${p.unidad || 'und'}*`);
  });

  lineas.push('');
  lineas.push(sinSelector(`_Compras le pone a cada pieza el producto del inventario al cotizar_`));
  lineas.push(sinSelector(`_Enviado desde el Sistema Golden Touch_`));

  return lineas.join('\n');
}

/* ── 5. Ficha de Filtros y Repuestos del Equipo para Compras ── */

export interface DatosFichaFiltrosWhatsapp {
  equipo: string;
  tipo?: string | null;
  marca?: string | null;
  modelo?: string | null;
  motor?: string | null;
  horasActuales?: number | null;
  filtros: Array<{
    sistema: string;
    tipo: string;
    numeroParte?: string | null;
    equivalencias?: string[] | null;
    especificacion?: string | null;
  }>;
}

export function textoFichaFiltrosWhatsapp(d: DatosFichaFiltrosWhatsapp): string {
  const lineas: string[] = [
    sinSelector(`🔍 *GOLDEN TOUCH 1127 CA*`),
    sinSelector(`🚜 *FICHA DE FILTROS Y ESPECIFICACIONES*`),
    `*Equipo:* *${d.equipo}*`,
    [d.tipo, d.marca, d.modelo].filter(Boolean).join(' · '),
    d.motor ? `*Motor:* ${d.motor}` : '',
    d.horasActuales != null ? `*Horómetro actual:* ${fmtNum(d.horasActuales)} h` : '',
    '',
    sinSelector(`🏷️ *FILTROS Y NÚMEROS DE PARTE:*`),
  ].filter(Boolean);

  if (!d.filtros.length) {
    lineas.push(` • _Sin ficha de repuestos cargada aún_`);
  } else {
    d.filtros.forEach((f) => {
      const parte = f.numeroParte ? ` OEM: ${f.numeroParte}` : '';
      const equiv = f.equivalencias && f.equivalencias.length > 0 ? ` (Marcas: ${f.equivalencias.join(' · ')})` : '';
      const esp = f.especificacion ? ` [${f.especificacion}]` : '';
      lineas.push(` • *${f.tipo}:*${parte}${equiv}${esp}`);
    });
  }

  lineas.push('');
  lineas.push(sinSelector(`_Enviado desde el Sistema Golden Touch_`));
  return lineas.join('\n');
}

/* ── 6. Reporte de Estado y Mantenimiento de Máquina / Vehículo ── */

export interface DatosEstadoEquipoWhatsapp {
  equipo: string;
  tipo?: string | null;
  marca?: string | null;
  modelo?: string | null;
  estado: string;
  encargado?: string | null;
  horometro?: number | null;
  kilometraje?: number | null;
  horasFaltantes?: number | null;
  nivelAviso?: 'ok' | 'proximo' | 'vencido' | string | null;
  unidadAviso?: 'h' | 'km' | null;
}

export function textoEstadoEquipoWhatsapp(d: DatosEstadoEquipoWhatsapp): string {
  const lineas: string[] = [
    sinSelector(`🚜 *GOLDEN TOUCH 1127 CA*`),
    sinSelector(`📋 *ESTADO DE MÁQUINA / VEHÍCULO*`),
    `*Equipo:* *${d.equipo}*`,
    [d.tipo, d.marca, d.modelo].filter(Boolean).join(' · '),
    d.encargado ? `*Encargado responsable:* 👤 ${d.encargado}` : '',
    `*Condición actual:* ${d.estado.toUpperCase()}`,
    '',
    sinSelector(`⏱️ *LECTURAS Y HORAS DE SERVICIO:*`),
  ].filter(Boolean);

  if (d.horometro != null) lineas.push(` • Horómetro: *${fmtNum(d.horometro)} h*`);
  if (d.kilometraje != null) lineas.push(` • Kilometraje: *${fmtNum(d.kilometraje)} km*`);

  if (d.nivelAviso === 'vencido' && d.horasFaltantes != null) {
    lineas.push(` • ⛔ *Mantenimiento VENCIDO por:* ${fmtNum(Math.abs(d.horasFaltantes))} ${d.unidadAviso || 'h'}`);
  } else if (d.nivelAviso === 'proximo' && d.horasFaltantes != null) {
    lineas.push(` • ⚠️ *Próximo mantenimiento en:* ${fmtNum(d.horasFaltantes)} ${d.unidadAviso || 'h'}`);
  } else if (d.horasFaltantes != null) {
    lineas.push(` • 🟢 *Faltan para mantenimiento:* ${fmtNum(d.horasFaltantes)} ${d.unidadAviso || 'h'}`);
  } else {
    lineas.push(` • _Sin intervalo de mantenimiento asignado_`);
  }

  lineas.push('');
  lineas.push(sinSelector(`_Generado desde la vista móvil de Golden Touch_`));
  return lineas.join('\n');
}

/* ── 7. Alerta de mantenimiento próximo / vencido con la respuesta del encargado ── */

export interface DatosAlertaMantenimientoWhatsapp {
  equipo: string;
  placa?: string | null;
  nivel: 'proximo' | 'vencido';
  unidad: 'h' | 'km';
  /** Lectura vigente del contador (horómetro en h, odómetro en km). */
  lectura: number | null;
  /** Frecuencia del servicio (cada N h / km). */
  frecuencia: number | null;
  /** Lo que resta para el servicio (negativo = ya pasado). */
  restante: number | null;
  decision: 'hara' | 'no_hara' | 'ya_realizado';
  mensaje: string;
  responsable: string;
  /** ISO o dd/mm/aaaa: si ya viene como dd/mm/aaaa se usa tal cual. */
  fecha: string;
}

const fechaAlerta = (f: string): string => {
  if (/^\d{2}\/\d{2}\/\d{4}/.test(f)) return f;
  const d = new Date(f);
  return Number.isNaN(d.getTime()) ? f : fechaHoraVE(d);
};

/**
 * Texto de la alerta de mantenimiento (26/10/2026). La primera línea cambia según el nivel:
 * «ALERTA MANTENIMIENTO - RETRASADO» (vencido) o «ALERTA MANTENIMIENTO - PRÓXIMO».
 * Vencido → «pasado por N h»; próximo → «faltan N h».
 */
export function textoAlertaMantenimientoWhatsapp(d: DatosAlertaMantenimientoWhatsapp): string {
  const vencido = d.nivel === 'vencido';
  const u = d.unidad;
  const lecturaLinea = d.lectura == null
    ? ''
    : u === 'h' ? `⏱ Horómetro: ${fmtNum(d.lectura)} h` : `🛣 Kilometraje: ${fmtNum(d.lectura)} km`;
  const cada = d.frecuencia != null
    ? `Servicio cada ${fmtNum(d.frecuencia)} ${u}`
    : `Servicio por ${u === 'h' ? 'horas' : 'kilómetros'}`;
  const resto = d.restante == null
    ? ''
    : vencido ? `pasado por ${fmtNum(Math.abs(d.restante))} ${u}` : `faltan ${fmtNum(d.restante)} ${u}`;

  const lineas: string[] = [
    sinSelector(vencido ? '🚨 *ALERTA MANTENIMIENTO - RETRASADO*' : '⚠️ *ALERTA MANTENIMIENTO - PRÓXIMO*'),
    sinSelector(`🚜 Equipo: ${d.equipo}${d.placa ? ` · Placa ${d.placa}` : ''}`),
    sinSelector(lecturaLinea),
    sinSelector(`🔧 ${cada}${resto ? ` · ${resto}` : ''}`),
    sinSelector(`📅 ${fechaAlerta(d.fecha)}`),
    sinSelector(
      d.decision === 'ya_realizado'
        ? '🎉 Decisión: YA SE REALIZÓ el mantenimiento (contador reiniciado)'
        : d.decision === 'hara'
          ? '✅ Decisión: SÍ se hará el mantenimiento'
          : '❌ Decisión: NO se hará el mantenimiento',
    ),
    sinSelector(`📝 Mensaje: ${d.mensaje.trim()}`),
    sinSelector(`👤 Responsable: ${d.responsable}`),
  ].filter(Boolean);

  lineas.push('');
  lineas.push(sinSelector(`_Enviado desde el Sistema Golden Touch_`));
  return lineas.join('\n');
}

/* ── 7. Reporte General de Flota / Equipos para WhatsApp ── */

export interface DatosReporteFlotaWhatsapp {
  equipos: MaquinariaEquipo[];
  categoriaSel?: string;
  tipoSel?: string;
  propietarioSel?: string;
  ubicacionesSel?: string[];
  estatusSel?: string;
  modoAgrupacion?: 'empresa' | 'ubicacion' | 'ninguno';
  contextoMap?: Map<string, {
    horometro?: number | null;
    kilometraje?: number | null;
    encargado?: string | null;
    avisoServicio?: string | null;
  }>;
}

/**
 * Genera el mensaje estructurado de WhatsApp para el reporte de equipos/flota.
 * Directo, simple de leer, organizado y neutro, con emojis estándar.
 */
export function textoReporteFlotaWhatsapp(d: DatosReporteFlotaWhatsapp): string {
  const equipos = d.equipos || [];
  const fecha = fechaHoraVE(new Date());

  // Conteo de estados efectivos
  let op = 0;
  let tal = 0;
  let ave = 0;
  let esp = 0;
  let ret = 0;

  for (const eq of equipos) {
    const st = estadoEfectivo(eq);
    if (st === 'operativa') op++;
    else if (st === 'taller' || st === 'repuestos') tal++;
    else if (st === 'averiada' || st === 'parada') ave++;
    else if (st === 'retirada') ret++;
    else esp++;
  }

  const tituloPrincipal = d.tipoSel && d.tipoSel !== 'todos'
    ? (d.tipoSel === '__sin__' ? '🚜 *Reporte de Equipos Sin Tipo Asignado*' : `🚜 *Reporte de ${d.tipoSel.toUpperCase()}*`)
    : (d.categoriaSel && d.categoriaSel !== 'todas'
      ? `🚜 *Reporte de ${d.categoriaSel.toUpperCase()}*`
      : '🚜 *Reporte de Flota y Maquinaria*');

  const lineas: string[] = [
    sinSelector(tituloPrincipal),
    sinSelector(`_GOLDEN TOUCH 1127 C.A. · ${fecha}_`),
    '',
    sinSelector(`📊 *Resumen de Flota (${equipos.length} equipo${equipos.length === 1 ? '' : 's'}):*`),
    sinSelector(`• ✅ Operativas: ${op}`),
    sinSelector(`• 🔧 En taller / Mantenimiento: ${tal}`),
    sinSelector(`• 🔴 Averiadas / Paradas: ${ave}`),
    sinSelector(`• ⏳ En espera / Por confirmar: ${esp}`),
  ];

  if (ret > 0) {
    lineas.push(sinSelector(`• ⬛ Retiradas: ${ret}`));
  }

  // Filtros aplicados si alguno está activo
  const filtros: string[] = [];
  if (d.tipoSel && d.tipoSel !== 'todos') filtros.push(d.tipoSel === '__sin__' ? 'Sin tipo asignado' : `Tipo: ${d.tipoSel.toUpperCase()}`);
  if (d.categoriaSel && d.categoriaSel !== 'todas') filtros.push(`Categoría: ${d.categoriaSel.toUpperCase()}`);
  if (d.propietarioSel && d.propietarioSel !== 'todos') filtros.push(`Propietario: ${d.propietarioSel}`);
  if (d.estatusSel && d.estatusSel !== 'todos') filtros.push(`Estatus: ${d.estatusSel.toUpperCase()}`);
  if (d.ubicacionesSel && d.ubicacionesSel.length > 0 && !d.ubicacionesSel.includes('__ninguna__')) {
    filtros.push(`Ubicaciones seleccionadas (${d.ubicacionesSel.length})`);
  }
  if (filtros.length > 0) {
    lineas.push('');
    lineas.push(sinSelector(`🔍 _Filtros activos: ${filtros.join(' · ')}_`));
  }

  lineas.push('');
  lineas.push(sinSelector('📋 *Listado de Equipos:*'));

  const LIMITE = 35;
  const mostrar = equipos.slice(0, LIMITE);

  mostrar.forEach((eq, idx) => {
    const ctx = d.contextoMap?.get(eq.id);
    const st = estadoEfectivo(eq);
    const stLabel = ESTADOS_EQUIPO[st]?.label || eq.status || 'Operativa';
    const stIcon = ESTADOS_EQUIPO[st]?.icon || '•';

    const detalles: string[] = [];
    if (eq.marca || eq.modelo) detalles.push([eq.marca, eq.modelo].filter(Boolean).join(' '));
    if (eq.placa) detalles.push(`Placa ${eq.placa}`);
    if (ctx?.horometro != null) detalles.push(`⏱ ${fmtNum(ctx.horometro)} h`);
    else if (ctx?.kilometraje != null) detalles.push(`🛣 ${fmtNum(ctx.kilometraje)} km`);
    if (eq.ubicacion) detalles.push(`📍 ${eq.ubicacion}`);

    const detStr = detalles.length ? ` · ${detalles.join(' · ')}` : '';
    lineas.push(sinSelector(`${idx + 1}. *${eq.equipo.toUpperCase()}* — ${stIcon} ${stLabel}${detStr}`));
  });

  if (equipos.length > LIMITE) {
    lineas.push(sinSelector(`_… y ${equipos.length - LIMITE} equipo(s) más en el PDF adjunto._`));
  }

  lineas.push('');
  lineas.push(sinSelector('_Enviado desde el Sistema Golden Touch_'));

  return lineas.join('\n');
}

/* ── 8. Servicio / Mantenimiento YA REALIZADO (directo a Bitácora, sin enviar a Compras) ── */

/** Traduce las intervenciones seleccionadas y piezas usadas a los códigos `tipo` / `tipos` de `maquinaria_mantenimientos`. */
export function tiposBitacoraDeIntervenciones(
  intervenciones: string[],
  piezas: Array<{ nombre: string }> = [],
): string[] {
  const out: string[] = [];
  const push = (t: string) => { if (t && !out.includes(t)) out.push(t); };
  for (const id of intervenciones) {
    const s = servicioPorId(id);
    if (s?.bitacora) push(s.bitacora);
    if (id === 'aceite') push('cambio_filtro');
  }
  const nombresTxt = piezas.map((p) => (p.nombre ?? '').toLowerCase()).join(' ');
  if (/\bfiltros?\b/.test(nombresTxt)) push('cambio_filtro');
  if (/\bmangueras?\b/.test(nombresTxt)) push('cambio_manguera');
  if (!out.length) push('servicio');
  return out;
}

export interface DatosMantenimientoBitacoraWhatsapp {
  equipo: string;
  tipoEquipo?: string | null;
  marca?: string | null;
  modelo?: string | null;
  placa?: string | null;
  fechaServicio: string; // YYYY-MM-DD
  intervenciones: string[];
  horasActuales?: number | null;
  kmActuales?: number | null;
  responsable?: string | null;
  registradoPor?: string | null;
  descripcion: string;
  repuestos?: Array<{
    nombre: string;
    cantidad: number;
    unidad?: string | null;
  }>;
  fotosCount?: number;
}

export function textoMantenimientoBitacoraWhatsapp(d: DatosMantenimientoBitacoraWhatsapp): string {
  const partesFecha = /^(\d{4})-(\d{2})-(\d{2})/.exec(d.fechaServicio.trim());
  const fechaServicioLegible = partesFecha ? `${partesFecha[3]}/${partesFecha[2]}/${partesFecha[1]}` : d.fechaServicio;
  const eqDetalle = [d.tipoEquipo, d.marca, d.modelo, d.placa ? `Placa ${d.placa}` : null].filter(Boolean).join(' · ');
  const etiquetasInterv = d.intervenciones
    .map((id) => servicioPorId(id)?.label ?? id)
    .filter(Boolean)
    .join(', ');

  const lineas: string[] = [
    sinSelector('🔧 *GOLDEN TOUCH 1127 CA*'),
    sinSelector('📒 *SERVICIO / MANTENIMIENTO REGISTRADO EN BITÁCORA*'),
    `*Fecha del servicio:* ${fechaServicioLegible}`,
    '',
    sinSelector(`🚜 *EQUIPO:* ${d.equipo}`),
    eqDetalle ? `*Detalle:* ${eqDetalle}` : '',
    etiquetasInterv ? `*Intervención:* ${etiquetasInterv.toUpperCase()}` : '',
    d.horasActuales != null ? `*Horómetro:* ${fmtNum(d.horasActuales)} h` : '',
    d.kmActuales != null ? `*Kilometraje:* ${fmtNum(d.kmActuales)} km` : '',
    d.responsable ? `*Responsable / Mecánico:* ${d.responsable}` : '',
    d.registradoPor ? `*Registrado por:* ${d.registradoPor}` : '',
  ].filter(Boolean);

  if (d.descripcion?.trim()) {
    lineas.push('');
    lineas.push(sinSelector('📋 *TRABAJO / MANTENIMIENTO REALIZADO:*'));
    lineas.push(d.descripcion.trim());
  }

  if (d.repuestos && d.repuestos.length > 0) {
    lineas.push('');
    lineas.push(sinSelector('🔩 *REPUESTOS / PIEZAS UTILIZADAS:*'));
    d.repuestos.forEach((r) => {
      lineas.push(` • ${r.nombre}: *${fmtNum(r.cantidad)} ${r.unidad || 'und'}*`);
    });
  }

  if ((d.fotosCount ?? 0) > 0) {
    lineas.push('');
    lineas.push(sinSelector(`📷 *Fotos de soporte en bitácora:* ${d.fotosCount}`));
  }

  lineas.push('');
  lineas.push(sinSelector('_(Registro histórico de bitácora · No requiere gestión de Compras)_'));
  lineas.push(sinSelector('_Enviado desde el Sistema Golden Touch_'));

  return lineas.join('\n');
}

