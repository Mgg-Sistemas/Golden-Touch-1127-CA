import { fechaEnCaracas, formatoFechaCorta } from '@/shared/lib/recordatorioJornada';
import { ESTADOS_EQUIPO, ORDEN_ESTADOS } from './flota';
import type { MaquinariaEquipo } from './maquinariaEquipos.repository';
import type { MantenimientoMaquinaria } from './maquinariaMant.repository';
import type { EventoEstado, LavadoEquipo, OrdenServicio } from './flota.repository';

export type EquipoJornada = Pick<MaquinariaEquipo, 'id' | 'equipo' | 'placa' | 'propietario' | 'created_at' | 'created_by'>;
export interface LecturaJornada {
  id: string; equipo_id: string; fecha: string; created_at: string; horometro: number | null; kilometraje: number | null;
  nota: string | null; es_correccion: boolean; actor: string | null; actor_name: string | null;
}
export interface DatosJornadaMaquinaria {
  equipos: EquipoJornada[];
  mantenimientos: MantenimientoMaquinaria[];
  ordenes: OrdenServicio[];
  estados: EventoEstado[];
  lavados: LavadoEquipo[];
  lecturas: LecturaJornada[];
}
export const CATEGORIAS_JORNADA = {
  alta: 'Altas de equipos', mantenimiento: 'Mantenimientos', orden: 'Órdenes de servicio',
  estado: 'Cambios de estado', lectura: 'Lecturas', lavado: 'Lavados',
};
export type CategoriaJornada = keyof typeof CATEGORIAS_JORNADA;
export interface ActividadMaquinaria {
  id: string; equipoId: string; categoria: CategoriaJornada; instante: string; detalle: string; actor: string | null;
}
const limpio = (s?: string | null) => (s || '').replace(/[\r\n]+/g, ' ').trim();
const medidores = (r: { horometro: number | null; kilometraje: number | null }) => [
  r.horometro != null ? `Horómetro: ${Number(r.horometro).toLocaleString('es-VE')} h` : '',
  r.kilometraje != null ? `Odómetro: ${Number(r.kilometraje).toLocaleString('es-VE')} km` : '',
].filter(Boolean).join(' · ');
const tipoVisible = (s?: string | null) => limpio(s).replace(/_/g, ' ');

/** Actividad registrada en la jornada VE; las fechas operativas distintas se hacen visibles. */
export function actividadesDeJornada(datos: DatosJornadaMaquinaria, fecha: string): ActividadMaquinaria[] {
  const out: ActividadMaquinaria[] = [];
  const agregar = (a: ActividadMaquinaria, operativa?: string | null) => {
    if (fechaEnCaracas(a.instante) !== fecha) return;
    const diaOperacion = operativa?.includes('T') ? fechaEnCaracas(operativa) : operativa?.slice(0, 10);
    out.push({ ...a, detalle: [a.detalle, diaOperacion && diaOperacion !== fecha ? `Fecha de actividad: ${formatoFechaCorta(diaOperacion)}` : ''].filter(Boolean).join(' · ') });
  };
  for (const e of datos.equipos) agregar({ id: `alta:${e.id}`, equipoId: e.id, categoria: 'alta', instante: e.created_at, detalle: 'Equipo registrado en la flota', actor: e.created_by });
  for (const m of datos.mantenimientos) agregar({ id: `mantenimiento:${m.id}`, equipoId: m.equipo_id, categoria: 'mantenimiento', instante: m.created_at,
    detalle: ['Mantenimiento', (m.tipos?.length ? m.tipos : [m.tipo]).map(tipoVisible).filter(Boolean).join(', '), limpio(m.trabajo), limpio(m.pieza), medidores(m), m.mecanico ? `Mecánico: ${limpio(m.mecanico)}` : '', limpio(m.observacion)].filter(Boolean).join(' · '), actor: m.actor_name || m.created_by }, m.fecha);
  for (const o of datos.ordenes) {
    const base = `${o.codigo} · Estado actual: ${ORDEN_ESTADOS[o.estado]?.label || tipoVisible(o.estado)}`;
    const extra = [limpio(o.descripcion), o.responsable ? `Responsable: ${limpio(o.responsable)}` : ''].filter(Boolean).join(' · ');
    agregar({ id: `orden-alta:${o.id}`, equipoId: o.equipo_id, categoria: 'orden', instante: o.created_at, detalle: `Orden creada · ${base}${extra ? ` · ${extra}` : ''}`, actor: o.actor_name || o.created_by });
    if (o.cerrada_at) agregar({ id: `orden-cierre:${o.id}`, equipoId: o.equipo_id, categoria: 'orden', instante: o.cerrada_at, detalle: `Orden cerrada · ${base}${o.nota_cierre ? ` · ${limpio(o.nota_cierre)}` : ''}`, actor: null });
    // updated_at es la última modificación disponible; no se inventan transiciones intermedias.
    if (o.updated_at && fechaEnCaracas(o.updated_at) !== fechaEnCaracas(o.created_at) && (!o.cerrada_at || fechaEnCaracas(o.updated_at) !== fechaEnCaracas(o.cerrada_at))) {
      agregar({ id: `orden-cambio:${o.id}`, equipoId: o.equipo_id, categoria: 'orden', instante: o.updated_at, detalle: `Orden actualizada · ${base}${extra ? ` · ${extra}` : ''}`, actor: null });
    }
  }
  for (const e of datos.estados) agregar({ id: `estado:${e.id}`, equipoId: e.equipo_id, categoria: 'estado', instante: e.created_at,
    detalle: ['Estado', e.estado_anterior ? tipoVisible(e.estado_anterior) : '', ESTADOS_EQUIPO[e.estado]?.label || tipoVisible(e.estado), limpio(e.motivo), limpio(e.nota), e.material ? `Pendiente: ${limpio(e.material)}` : ''].filter(Boolean).join(' · '), actor: e.actor_name || e.actor });
  for (const l of datos.lecturas) agregar({ id: `lectura:${l.id}`, equipoId: l.equipo_id, categoria: 'lectura', instante: l.created_at,
    detalle: [l.es_correccion ? 'Corrección de lectura' : 'Lectura registrada', medidores(l), limpio(l.nota)].filter(Boolean).join(' · '), actor: l.actor_name || l.actor }, l.fecha);
  for (const l of datos.lavados) agregar({ id: `lavado:${l.id}`, equipoId: l.equipo_id, categoria: 'lavado', instante: l.created_at,
    detalle: ['Lavado', tipoVisible(l.tipo), l.responsable ? `Responsable: ${limpio(l.responsable)}` : '', medidores(l), limpio(l.nota)].filter(Boolean).join(' · '), actor: l.actor_name || l.actor }, l.fecha);
  return [...new Map(out.map((a) => [a.id, a])).values()].sort((a, b) => new Date(a.instante).getTime() - new Date(b.instante).getTime() || a.id.localeCompare(b.id));
}

export function armarReporteDiarioMaquinaria(datos: DatosJornadaMaquinaria, fecha: string, equipoId = '', categorias: ReadonlySet<CategoriaJornada> = new Set(Object.keys(CATEGORIAS_JORNADA) as CategoriaJornada[])): { texto: string; registros: number; equipos: number } {
  const actividades = actividadesDeJornada(datos, fecha).filter((a) => (!equipoId || a.equipoId === equipoId) && categorias.has(a.categoria));
  const ids = [...new Set(actividades.map((a) => a.equipoId))];
  const equipos = new Map(datos.equipos.map((e) => [e.id, e]));
  const lineas = ['📲 *REPORTE DEL DÍA · CONTROL DE MAQUINARIA Y VEHÍCULOS*', `📅 ${formatoFechaCorta(fecha)} · Jornada Venezuela`,
    '📝 Actividad registrada en el sistema durante la jornada.', `🚜 Equipos con actividad: ${ids.length} · Eventos: ${actividades.length}`,
    equipoId ? `🔎 Equipo: ${limpio(equipos.get(equipoId)?.equipo) || 'Equipo seleccionado'}` : '🔎 Todos los equipos',
    `📋 Incluye: ${[...categorias].map((c) => CATEGORIAS_JORNADA[c]).join(', ') || 'ninguna categoría'}`];
  for (const c of Object.keys(CATEGORIAS_JORNADA) as CategoriaJornada[]) {
    const n = actividades.filter((a) => a.categoria === c).length;
    if (n) lineas.push(`📌 ${CATEGORIAS_JORNADA[c]}: ${n}${c === 'orden' ? ' eventos' : ''}`);
  }
  if (!actividades.length) lineas.push('', '✅ Sin actividad registrada para la fecha y los filtros seleccionados.');
  for (const id of ids) {
    const e = equipos.get(id);
    lineas.push('', `🚜 *${limpio(e?.equipo) || 'Equipo no disponible'}*${e?.placa ? ` · ${limpio(e.placa)}` : ''}${e?.propietario ? ` · ${limpio(e.propietario)}` : ''}`);
    for (const a of actividades.filter((x) => x.equipoId === id)) {
      const hora = new Intl.DateTimeFormat('es-VE', { timeZone: 'America/Caracas', hour: '2-digit', minute: '2-digit' }).format(new Date(a.instante));
      lineas.push(`🕒 ${hora} · ${a.detalle}${a.actor ? ` · Registrado por: ${limpio(a.actor)}` : ''}`);
    }
  }
  return { texto: lineas.join('\n'), registros: actividades.length, equipos: ids.length };
}
