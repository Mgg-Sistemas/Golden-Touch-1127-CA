/* ============================================================
   Golden Touch · Asignaciones · Reporte Dinámico
   Consulta bienes, dotación, líneas y vehículos asignados
   por persona/grupo, categoría, estado y rango de fechas.
   ============================================================ */

import {
  fechaDiaVE,
  fechaDisplayVE,
  type ConfigReporteDinamico,
  type FilaDinamica,
} from '@/shared/lib/reporteDinamicoGenerico';
import { listPersonal } from '@/modules/rrhh/personal.repository';
import { listAsignaciones } from './asignaciones.repository';
import { CATEGORIA } from './asignacionesReglas';

function fmtUsd(n: number): string {
  return `$ ${Number(n || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const CONFIG_REPORTE_ASIGNACIONES: ConfigReporteDinamico = {
  titulo: '📊 Reporte dinámico · Asignaciones',
  subtitulo: 'Bienes, equipos, dotación, líneas y vehículos asignados',
  nombreArchivo: 'asignaciones-dinamico',
  conRangoFechas: true,
  tituloGrupo: 'Asignado a',
  columnas: [
    { key: 'fecha', label: 'Fecha', defecto: true },
    { key: 'codigo', label: 'Código', defecto: true },
    { key: 'asignado', label: 'Asignado a', defecto: true },
    { key: 'categoria', label: 'Categoría', defecto: true },
    { key: 'descripcion', label: 'Descripción', defecto: true },
    { key: 'identificador', label: 'Serial / Placa / Línea', defecto: true },
    { key: 'cantidad', label: 'Cant.', defecto: true, align: 'right' },
    { key: 'valor', label: 'Valor Total (USD)', defecto: false, align: 'right' },
    { key: 'estado', label: 'Estado', defecto: true },
  ],
  filtros: [
    { key: 'asignado', label: 'Asignado a', placeholder: 'Todas las personas/grupos…' },
    { key: 'categoria', label: 'Categoría', placeholder: 'Todas las categorías…' },
    { key: 'estado', label: 'Estado', placeholder: 'Todos los estados…' },
  ],
  cargarFilas: async (): Promise<FilaDinamica[]> => {
    const [asigs, personal] = await Promise.all([
      listAsignaciones().catch(() => []),
      listPersonal(false).catch(() => []),
    ]);
    const pMap = new Map(
      personal.map((p) => [p.id, `${p.nombre ?? ''} ${p.apellido ?? ''}`.trim() || p.cedula || p.id]),
    );

    return asigs.map((a) => {
      const asignado = (pMap.get(a.personal_id) || a.destinatario_grupo || 'Sin asignar').trim();
      const cat = a.categoria_personalizada || CATEGORIA[a.categoria]?.label || a.categoria;
      const ident = [a.serial, a.placa, a.numero_linea, a.marca_modelo].filter(Boolean).join(' · ') || '—';
      const cant = Number(a.cantidad) || 1;
      const total = cant * (Number(a.valor_unitario) || 0);
      const fechaRaw = a.fecha || a.created_at;

      return {
        id: a.id,
        fechaDia: fechaDiaVE(fechaRaw),
        grupo: asignado,
        valores: {
          fecha: fechaDisplayVE(fechaRaw),
          codigo: a.codigo || '—',
          asignado,
          categoria: cat,
          descripcion: a.descripcion || '—',
          identificador: ident,
          cantidad: `${cant}${a.unidad ? ` ${a.unidad}` : ''}`,
          valor: fmtUsd(total),
          estado: a.estado,
        },
        filtros: {
          asignado,
          categoria: cat,
          estado: a.estado,
        },
        textoBusqueda: `${a.observacion ?? ''} ${ident} ${a.codigo ?? ''}`,
      };
    });
  },
  resumirKpis: (filas) => {
    const activas = filas.filter((f) => f.filtros?.estado === 'asignado' || f.filtros?.estado === 'activo').length;
    const devueltas = filas.filter((f) => f.filtros?.estado === 'devuelto').length;
    const personas = new Set(filas.map((f) => f.filtros?.asignado).filter(Boolean)).size;
    return [
      { label: 'Asignaciones', value: String(filas.length) },
      { label: 'Vigentes', value: String(activas) },
      { label: 'Devueltas', value: String(devueltas) },
      { label: 'Personas / Grupos', value: String(personas) },
    ];
  },
};
