/* ============================================================
   Golden Touch · Control de Maquinaria · Reporte de Cargas y Archivos
   Unifica documentos del expediente, adjuntos/fotos de bitácora,
   mantenimientos y fotos de órdenes de servicio para cotejar contra
   carpetas externas (Google Drive) por usuario, máquina (placa/serial)
   y rango de fechas.
   ============================================================ */

import { norm } from '@/shared/lib/texto';
import { extraerDocumentosDeTexto } from './bitacoraRepuestos';
import { tamanoLegible } from './maquinariaDocumentos';
import { TIPOS_MANTENIMIENTO, type MantenimientoMaquinaria } from './maquinariaMant.repository';
import type { MaquinariaEquipo } from './maquinariaEquipos.repository';
import type { DocumentoEquipo } from './maquinariaDocumentos.repository';
import type { FotoOrden } from './osFotos.repository';
import type { HistoricoBitacoraCrudo } from './reporteDinamicoBitacora';

export type OrigenCargaMaquinaria = 'documento' | 'bitacora_archivo' | 'os_foto' | 'mantenimiento' | 'historico';

export const ORIGENES_CARGA: { id: OrigenCargaMaquinaria; label: string; icon: string }[] = [
  { id: 'documento', label: 'Documento', icon: '📄' },
  { id: 'bitacora_archivo', label: 'Archivo bitácora', icon: '📎' },
  { id: 'os_foto', label: 'Foto OS', icon: '📷' },
  { id: 'mantenimiento', label: 'Mantenimiento', icon: '🔧' },
  { id: 'historico', label: 'Histórico SRV/COD', icon: '🗂' },
];

export interface CargaMaquinariaRow {
  id: string;
  origen: OrigenCargaMaquinaria;
  origenLabel: string;
  tieneArchivo: boolean;
  fechaIso: string;
  fechaDia: string;
  fechaDisplay: string;
  horaDisplay: string;
  equipoId: string;
  equipoNombre: string;
  equipoPlaca: string;
  equipoSerial: string;
  equipoEtiqueta: string;
  usuarioId: string;
  usuarioNombre: string;
  tipoRegistro: string;
  archivoNombre: string;
  detalle: string;
}

export interface OrdenServicioMin {
  id: string;
  codigo: string;
  equipo_id: string;
}

export interface FiltroCargasMaquinaria {
  desde?: string;
  hasta?: string;
  usuarios?: string[];
  equipos?: string[];
  origenes?: OrigenCargaMaquinaria[];
  soloConArchivo?: boolean;
  texto?: string;
}

export interface GrupoMaquinaCargas {
  equipoId: string;
  equipoNombre: string;
  equipoPlaca: string;
  equipoSerial: string;
  equipoEtiqueta: string;
  total: number;
  conArchivo: number;
  items: CargaMaquinariaRow[];
}

const TZ = 'America/Caracas';

function fechaPartesVE(iso: string | null | undefined): { dia: string; fechaDisplay: string; horaDisplay: string } {
  if (!iso) return { dia: '', fechaDisplay: '—', horaDisplay: '—' };
  const s = String(iso).trim();
  // Si viene solo fecha YYYY-MM-DD, evitar desfase de zona horaria usando mediodía.
  const dt = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T12:00:00-04:00`) : new Date(s);
  if (Number.isNaN(dt.getTime())) return { dia: '', fechaDisplay: s, horaDisplay: '—' };
  const dia = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(dt);
  const fechaDisplay = new Intl.DateTimeFormat('es-VE', {
    timeZone: TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(dt);
  const horaDisplay = /^\d{4}-\d{2}-\d{2}$/.test(s)
    ? '—'
    : new Intl.DateTimeFormat('es-VE', {
        timeZone: TZ,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(dt);
  return { dia, fechaDisplay, horaDisplay };
}

export function formatearEtiquetaMaquina(eq: Pick<MaquinariaEquipo, 'equipo' | 'placa' | 'serial'> | undefined): {
  nombre: string;
  placa: string;
  serial: string;
  etiqueta: string;
} {
  if (!eq) {
    return { nombre: 'Equipo sin registro', placa: '—', serial: '—', etiqueta: 'Equipo sin registro' };
  }
  const nombre = (eq.equipo || 'Sin nombre').trim();
  const placa = (eq.placa ?? '').trim() || '—';
  const serial = (eq.serial ?? '').trim() || '—';
  const extras: string[] = [];
  if (placa !== '—') extras.push(`Placa: ${placa}`);
  if (serial !== '—') extras.push(`Serial: ${serial}`);
  const etiqueta = extras.length ? `${nombre} · ${extras.join(' · ')}` : nombre;
  return { nombre, placa, serial, etiqueta };
}

function nombreArchivoDeRuta(path: string | null | undefined): string {
  const clean = String(path ?? '').split('?')[0];
  const seg = clean.split('/').pop() ?? '';
  return seg || 'archivo';
}

function labelTipoMantenimiento(m: MantenimientoMaquinaria): string {
  const lista = Array.isArray(m.tipos) && m.tipos.length ? m.tipos : m.tipo ? [m.tipo] : [];
  if (!lista.length) return 'Mantenimiento';
  return lista
    .map((t) => TIPOS_MANTENIMIENTO.find((x) => x.value === t)?.label ?? t)
    .join(', ');
}

export interface FuentesCargasMaquinaria {
  equipos: MaquinariaEquipo[];
  documentos: DocumentoEquipo[];
  mantenimientos: MantenimientoMaquinaria[];
  osFotos: FotoOrden[];
  ordenesServicio: OrdenServicioMin[];
  historicos?: HistoricoBitacoraCrudo[];
  resolverUsuario?: (userId: string | null | undefined, nombreFallback?: string | null) => string;
}

/**
 * Construye la lista unificada de cargas/archivos de Maquinaria ordenada de más reciente a más antigua.
 */
export function construirCargasMaquinaria(fuentes: FuentesCargasMaquinaria): CargaMaquinariaRow[] {
  const eqMap = new Map<string, MaquinariaEquipo>();
  for (const eq of fuentes.equipos) eqMap.set(eq.id, eq);

  const osMap = new Map<string, OrdenServicioMin>();
  for (const os of fuentes.ordenesServicio) osMap.set(os.id, os);

  const resolverUser = (uid: string | null | undefined, nom?: string | null): { id: string; nombre: string } => {
    const id = (uid ?? '').trim() || '—sistema—';
    const nombre = (fuentes.resolverUsuario ? fuentes.resolverUsuario(uid, nom) : (nom ?? '').trim()) || 'Usuario';
    return { id, nombre };
  };

  const rows: CargaMaquinariaRow[] = [];

  // 1. Documentos del expediente del equipo
  for (const d of fuentes.documentos) {
    const eq = formatearEtiquetaMaquina(eqMap.get(d.equipo_id));
    const u = resolverUser(d.subido_por, d.subido_por_nombre);
    const fechaIso = d.updated_at || d.created_at;
    const f = fechaPartesVE(fechaIso);
    const archivo = (d.archivo ?? '').trim() || nombreArchivoDeRuta(d.path) || d.nombre;
    const detPartes = [`Espacio ${d.espacio}`];
    if (d.tamano) detPartes.push(tamanoLegible(d.tamano));
    rows.push({
      id: `doc-${d.id}`,
      origen: 'documento',
      origenLabel: 'Documento',
      tieneArchivo: true,
      fechaIso,
      fechaDia: f.dia,
      fechaDisplay: f.fechaDisplay,
      horaDisplay: f.horaDisplay,
      equipoId: d.equipo_id,
      equipoNombre: eq.nombre,
      equipoPlaca: eq.placa,
      equipoSerial: eq.serial,
      equipoEtiqueta: eq.etiqueta,
      usuarioId: u.id,
      usuarioNombre: u.nombre,
      tipoRegistro: d.nombre || 'Documento',
      archivoNombre: archivo,
      detalle: detPartes.join(' · '),
    });
  }

  // 2. Mantenimientos y sus archivos adjuntos (fotos + documentos en observación)
  for (const m of fuentes.mantenimientos) {
    const eq = formatearEtiquetaMaquina(eqMap.get(m.equipo_id));
    const u = resolverUser(m.created_by, m.actor_name);
    const fechaIso = m.created_at || m.fecha;
    const f = fechaPartesVE(fechaIso);
    const tipoLabel = labelTipoMantenimiento(m);

    const fotos = Array.isArray(m.fotos) ? m.fotos : [];
    const docsObs = extraerDocumentosDeTexto(m.observacion).documentos;
    const tieneAdjuntos = fotos.length > 0 || docsObs.length > 0;

    fotos.forEach((foto, idx) => {
      const archivo = (foto.filename ?? '').trim() || nombreArchivoDeRuta(foto.path);
      const detPartes = [tipoLabel, m.trabajo || null, m.numero_factura ? `Fact. ${m.numero_factura}` : null].filter(Boolean);
      rows.push({
        id: `mant-foto-${m.id}-${idx}`,
        origen: 'bitacora_archivo',
        origenLabel: 'Archivo bitácora',
        tieneArchivo: true,
        fechaIso,
        fechaDia: f.dia,
        fechaDisplay: f.fechaDisplay,
        horaDisplay: f.horaDisplay,
        equipoId: m.equipo_id,
        equipoNombre: eq.nombre,
        equipoPlaca: eq.placa,
        equipoSerial: eq.serial,
        equipoEtiqueta: eq.etiqueta,
        usuarioId: u.id,
        usuarioNombre: u.nombre,
        tipoRegistro: `Bitácora · ${tipoLabel}`,
        archivoNombre: archivo,
        detalle: detPartes.join(' · ') || 'Adjunto de bitácora',
      });
    });

    docsObs.forEach((doc, idx) => {
      const archivo = (doc.nombre ?? '').trim() || nombreArchivoDeRuta(doc.path);
      const detPartes = [tipoLabel, m.trabajo || null, m.numero_factura ? `Fact. ${m.numero_factura}` : null].filter(Boolean);
      rows.push({
        id: `mant-doc-${m.id}-${idx}`,
        origen: 'bitacora_archivo',
        origenLabel: 'Archivo bitácora',
        tieneArchivo: true,
        fechaIso,
        fechaDia: f.dia,
        fechaDisplay: f.fechaDisplay,
        horaDisplay: f.horaDisplay,
        equipoId: m.equipo_id,
        equipoNombre: eq.nombre,
        equipoPlaca: eq.placa,
        equipoSerial: eq.serial,
        equipoEtiqueta: eq.etiqueta,
        usuarioId: u.id,
        usuarioNombre: u.nombre,
        tipoRegistro: `${doc.tipo === 'factura' ? 'Factura' : 'Adjunto'} bitácora`,
        archivoNombre: archivo,
        detalle: detPartes.join(' · ') || 'Documento adjunto',
      });
    });

    // Registro propio de mantenimiento (siempre visible cuando no se filtra "solo con archivo")
    const detMant = [
      m.trabajo || null,
      m.pieza ? `Pieza: ${m.pieza}` : null,
      m.numero_factura ? `Fact. ${m.numero_factura}` : null,
      m.mecanico ? `Mec.: ${m.mecanico}` : null,
    ].filter(Boolean);
    rows.push({
      id: `mant-${m.id}`,
      origen: 'mantenimiento',
      origenLabel: 'Mantenimiento',
      tieneArchivo: tieneAdjuntos,
      fechaIso,
      fechaDia: f.dia,
      fechaDisplay: f.fechaDisplay,
      horaDisplay: f.horaDisplay,
      equipoId: m.equipo_id,
      equipoNombre: eq.nombre,
      equipoPlaca: eq.placa,
      equipoSerial: eq.serial,
      equipoEtiqueta: eq.etiqueta,
      usuarioId: u.id,
      usuarioNombre: u.nombre,
      tipoRegistro: tipoLabel,
      archivoNombre: tieneAdjuntos ? `${fotos.length + docsObs.length} adjunto(s) arriba` : '— (sin archivo)',
      detalle: detMant.join(' · ') || 'Registro en bitácora',
    });
  }

  // 3. Fotos de Órdenes de Servicio
  for (const foto of fuentes.osFotos) {
    const os = osMap.get(foto.orden_id);
    const equipoId = os?.equipo_id ?? '';
    const eq = formatearEtiquetaMaquina(eqMap.get(equipoId));
    const u = resolverUser(foto.subido_por, foto.subido_por_nombre);
    const f = fechaPartesVE(foto.created_at);
    const detPartes = [os?.codigo ? `Orden ${os.codigo}` : null, `Foto #${foto.orden}`, foto.tamano ? tamanoLegible(foto.tamano) : null].filter(Boolean);
    rows.push({
      id: `os-foto-${foto.id}`,
      origen: 'os_foto',
      origenLabel: 'Foto OS',
      tieneArchivo: true,
      fechaIso: foto.created_at,
      fechaDia: f.dia,
      fechaDisplay: f.fechaDisplay,
      horaDisplay: f.horaDisplay,
      equipoId,
      equipoNombre: eq.nombre,
      equipoPlaca: eq.placa,
      equipoSerial: eq.serial,
      equipoEtiqueta: eq.etiqueta,
      usuarioId: u.id,
      usuarioNombre: u.nombre,
      tipoRegistro: os?.codigo ? `OS ${os.codigo}` : 'Orden de Servicio',
      archivoNombre: (foto.nombre ?? '').trim() || nombreArchivoDeRuta(foto.path),
      detalle: detPartes.join(' · '),
    });
  }

  // 4. Históricos cargados en Bitácora (Mantenimiento/Servicio SRV y Repuestos/Insumos COD)
  // El rango de fecha consulta cuándo el analista cargó el registro (`created_at`), no la fecha histórica del servicio.
  for (const h of fuentes.historicos ?? []) {
    const eq = formatearEtiquetaMaquina(eqMap.get(h.equipo_id));
    const u = resolverUser(h.created_by, h.actor_name);
    const fechaCargaIso = h.created_at || h.updated_at || h.fecha;
    const f = fechaPartesVE(fechaCargaIso);
    const esRepuestos = h.tipo_reporte === 'repuestos_insumos';
    const tieneArchivo = Boolean((h.factura_nombre ?? '').trim() || (h.factura_path ?? '').trim());
    const archivoNombre = (h.factura_nombre ?? '').trim()
      || (h.factura_path ? nombreArchivoDeRuta(h.factura_path) : '— (sin archivo)');
    const fechaHistFmt = h.fecha ? fechaPartesVE(h.fecha).fechaDisplay : null;
    const detPartes = [
      h.codigo || null,
      fechaHistFmt ? `Fecha del ${esRepuestos ? 'insumo' : 'mant.'}: ${fechaHistFmt}` : null,
      h.servicio_realizado || null,
      h.numero_factura ? `Fact. ${h.numero_factura}` : null,
      h.proveedor || h.taller_o_mecanico || null,
    ].filter(Boolean);
    rows.push({
      id: `hist-${h.id}`,
      origen: 'historico',
      origenLabel: esRepuestos ? 'Histórico COD' : 'Histórico SRV',
      tieneArchivo,
      fechaIso: fechaCargaIso,
      fechaDia: f.dia,
      fechaDisplay: f.fechaDisplay,
      horaDisplay: f.horaDisplay,
      equipoId: h.equipo_id,
      equipoNombre: eq.nombre,
      equipoPlaca: eq.placa,
      equipoSerial: eq.serial,
      equipoEtiqueta: eq.etiqueta,
      usuarioId: u.id,
      usuarioNombre: u.nombre,
      tipoRegistro: esRepuestos
        ? `Histórico Repuestos${h.codigo ? ` (${h.codigo})` : ''}`
        : `Histórico Mant./Serv.${h.codigo ? ` (${h.codigo})` : ''}`,
      archivoNombre,
      detalle: detPartes.join(' · ') || 'Histórico cargado en bitácora',
    });
  }

  rows.sort((a, b) => (b.fechaIso || '').localeCompare(a.fechaIso || ''));
  return rows;
}

export function filtrarCargasMaquinaria(
  rows: CargaMaquinariaRow[],
  f: FiltroCargasMaquinaria,
): CargaMaquinariaRow[] {
  const usuariosSet = f.usuarios?.length ? new Set(f.usuarios) : null;
  const equiposSet = f.equipos?.length ? new Set(f.equipos) : null;
  const origenesSet = f.origenes?.length ? new Set(f.origenes) : null;
  const q = norm(f.texto ?? '');

  return rows.filter((r) => {
    if (f.desde && r.fechaDia && r.fechaDia < f.desde) return false;
    if (f.hasta && r.fechaDia && r.fechaDia > f.hasta) return false;
    if (usuariosSet && !usuariosSet.has(r.usuarioId)) return false;
    if (equiposSet && !equiposSet.has(r.equipoId)) return false;
    if (origenesSet && !origenesSet.has(r.origen)) return false;
    if (f.soloConArchivo && (!r.tieneArchivo || r.origen === 'mantenimiento')) return false;
    if (q) {
      const hay = norm(
        `${r.equipoEtiqueta} ${r.archivoNombre} ${r.tipoRegistro} ${r.usuarioNombre} ${r.detalle}`,
      );
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function agruparCargasPorMaquina(rows: CargaMaquinariaRow[]): GrupoMaquinaCargas[] {
  const map = new Map<string, GrupoMaquinaCargas>();
  for (const r of rows) {
    const key = r.equipoId || r.equipoEtiqueta;
    let g = map.get(key);
    if (!g) {
      g = {
        equipoId: r.equipoId,
        equipoNombre: r.equipoNombre,
        equipoPlaca: r.equipoPlaca,
        equipoSerial: r.equipoSerial,
        equipoEtiqueta: r.equipoEtiqueta,
        total: 0,
        conArchivo: 0,
        items: [],
      };
      map.set(key, g);
    }
    g.total += 1;
    if (r.tieneArchivo && r.origen !== 'mantenimiento') g.conArchivo += 1;
    g.items.push(r);
  }
  return Array.from(map.values()).sort((a, b) => a.equipoNombre.localeCompare(b.equipoNombre, 'es'));
}

export function exportarCargasCsv(rows: CargaMaquinariaRow[]): string {
  const esc = (v: string) => {
    const s = String(v ?? '');
    return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ['Fecha', 'Hora', 'Máquina', 'Placa', 'Serial', 'Origen', 'Tipo / Documento', 'Nombre de Archivo', 'Cargado por', 'Detalle'];
  const lines = [header.map(esc).join(';')];
  for (const r of rows) {
    lines.push([
      r.fechaDisplay,
      r.horaDisplay,
      r.equipoNombre,
      r.equipoPlaca,
      r.equipoSerial,
      r.origenLabel,
      r.tipoRegistro,
      r.archivoNombre,
      r.usuarioNombre,
      r.detalle,
    ].map(esc).join(';'));
  }
  return '\uFEFF' + lines.join('\r\n');
}
