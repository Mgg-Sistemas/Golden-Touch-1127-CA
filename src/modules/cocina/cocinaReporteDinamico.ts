/* ============================================================
   Golden Touch · Cocina · Reporte Dinámico
   Consulta movimientos de alimentación (desayuno, almuerzo, cena,
   etc.), platos, ítems consumidos, costo, origen y responsable.
   ============================================================ */

import {
  fechaDiaVE,
  fechaDisplayVE,
  type ConfigReporteDinamico,
  type FilaDinamica,
} from '@/shared/lib/reporteDinamicoGenerico';
import { listMovimientosCocina } from './cocina.repository';

function fmtUsd(n: number): string {
  return `$ ${Number(n || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const CONFIG_REPORTE_COCINA: ConfigReporteDinamico = {
  titulo: '📊 Reporte dinámico · Cocina',
  subtitulo: 'Movimientos de alimentación, platos servidos, insumos y costos',
  nombreArchivo: 'cocina-dinamico',
  conRangoFechas: true,
  tituloGrupo: 'Tipo de comida',
  columnas: [
    { key: 'fecha', label: 'Fecha', defecto: true },
    { key: 'codigo', label: 'Código', defecto: true },
    { key: 'tipo', label: 'Tipo de comida', defecto: true },
    { key: 'platos', label: 'Platos', defecto: true, align: 'right' },
    { key: 'items', label: 'Víveres / Ítems', defecto: true },
    { key: 'costo', label: 'Valor Total', defecto: true, align: 'right' },
    { key: 'origen', label: 'Origen', defecto: false },
    { key: 'responsable', label: 'Registrado por', defecto: true },
    { key: 'verificado', label: 'Verificado', defecto: false },
  ],
  filtros: [
    { key: 'tipo', label: 'Tipo de comida', placeholder: 'Todos los tipos…' },
    { key: 'origen', label: 'Origen', placeholder: 'Todos los orígenes…' },
    { key: 'responsable', label: 'Registrado por', placeholder: 'Todos los usuarios…' },
    { key: 'verificado', label: 'Estado verificación', placeholder: 'Todos…' },
  ],
  cargarFilas: async (): Promise<FilaDinamica[]> => {
    const movs = await listMovimientosCocina();
    return movs.map((m) => {
      const fechaRaw = m.at || m.created_at;
      const tipo = String(m.tipo_comida || 'comida').toUpperCase();
      const origen = m.origen === 'telefono' ? 'Teléfono' : 'PC';
      const responsable = (m.actor_name || m.actor || 'Usuario').trim();
      const verificado = m.verificado_at ? 'Verificado' : 'Pendiente';
      const itemsTxt = Array.isArray(m.items) && m.items.length
        ? m.items.map((it) => `${it.nombre} (${it.cantidad} ${it.unidad || ''})`.trim()).join(', ')
        : (m.nota || '—');

      return {
        id: m.id,
        fechaDia: fechaDiaVE(fechaRaw),
        grupo: tipo,
        valores: {
          fecha: fechaDisplayVE(fechaRaw),
          codigo: m.codigo || '—',
          tipo,
          platos: String(m.platos ?? 0),
          items: itemsTxt,
          costo: fmtUsd(Number(m.valor_total || 0)),
          origen,
          responsable,
          verificado,
        },
        filtros: {
          tipo,
          origen,
          responsable,
          verificado,
        },
        textoBusqueda: `${m.nota ?? ''} ${itemsTxt}`,
      };
    });
  },
  resumirKpis: (filas) => {
    const platos = filas.reduce((acc, f) => acc + (Number(f.valores.platos) || 0), 0);
    const tipos = new Set(filas.map((f) => f.filtros?.tipo).filter(Boolean)).size;
    return [
      { label: 'Movimientos', value: String(filas.length) },
      { label: 'Total platos', value: platos.toLocaleString('es-VE') },
      { label: 'Tipos de comida', value: String(tipos) },
    ];
  },
};
