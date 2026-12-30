/* ============================================================
   Golden Touch · Recursos Humanos · Motor del Reporte Moldeable
   (04/11/2026)

   Motor de datos PURO y SÍNCRONO para el reporte de RRHH y Nómina GT,
   calcado de la arquitectura de Combustible (reporteMoldeable.ts) y
   Tesorería (reporteTesoreriaMoldeable.ts).

   Características clave:
     · Multi-empresa nativo con selección por casillas (checks): GT, MTO y nóminas creadas.
     · Tres ámbitos completamente funcionales: Directorio General, Histórico Salarial e Histórico de Cargos.
     · Filtros y agrupación por Carga Familiar (Con hijos / Sin hijos / Dependientes).
     · Banner de KPIs de cabecera 100% dinámico generado estrictamente según las columnas marcadas.
     · Doble formato de presentación: Fichas Ejecutivas con métricas adaptables vs Tabla Tabular.
     · 100% determinista, libre de llamadas de red y testeable con Vitest.
   ============================================================ */

import type { EmpresaRrhh, Personal, PersonalFamiliar, PersonalSueldo } from '@/shared/lib/types';
import type { PersonalCargo } from './cargos';
import {
  PARENTESCOS,
  antiguedad,
  edad,
  hijosDe,
  labelEmpresa,
  labelEstadoCivil,
  labelGenero,
  labelParentesco,
} from './fichaPersonal';
import { datosDeCuenta, extraerDatosBinance, infoTipo, leerCuentas, tieneDatosBinance } from './datosBancarios';
import { leerFichaNominaPersonal } from './cargaMasivaNomina';
import { COLUMNAS_CUENTAS_BANCARIAS, columnasDeCuentas, cuentasParaReporte, filtrarCuentasReporte, type CuentaReporte, type FiltroCuentas } from './reporteCuentasBancarias';
import { GRADOS, normalizarTrabajo, resumenTrabajo } from './instruccionYTrabajo';
import { textoCondicion } from './saludPersonal';

/* ───────────── Tipos de configuración ───────────── */

/** Ámbitos del reporte de personal (Directorio actual, Datos Binance o históricos operativos). */
export type AmbitoReportePersonal =
  | 'directorio'
  | 'datos_binance'
  | 'historico_salarial'
  | 'historico_cargos';

/** Dimensión principal de agrupación de las filas. */
export type ModoAgrupacionPersonal =
  | 'departamento'
  | 'cargo'
  | 'empresa'
  | 'estado'
  | 'genero'
  | 'hijos'
  | 'antiguedad'
  | 'grado_instruccion'
  | 'detallado';

/** Criterio de ordenación de las filas en el reporte. */
export type CriterioOrdenPersonal =
  | 'sueldo_desc'
  | 'sueldo_asc'
  | 'alfabetico'
  | 'antiguedad_desc'
  | 'cedula';

/** Formato de presentación del reporte. */
export type FormatoPresentacionPersonal = 'fichas' | 'tabla';

/** Orientación de la hoja en PDF. */
export type OrientacionReportePersonal = 'vertical' | 'horizontal';

/** Filtro triestado: todos, sí, no. */
export type FiltroTriestado = 'todos' | 'si' | 'no';

export interface OpcionesReportePersonal {
  ambito: AmbitoReportePersonal;
  agrupacion: ModoAgrupacionPersonal;
  formato: FormatoPresentacionPersonal;
  orientacion: OrientacionReportePersonal;
  orden: CriterioOrdenPersonal;
  columnas: string[];

  // Filtros secundarios
  empresasSel?: string[];
  departamentosSel?: string[];
  cargosSel?: string[];
  estadosSel?: string[]; // 'activos' | 'inactivos'
  generosSel?: string[];
  hijosFiltro?: FiltroTriestado;
  soloConBinance?: boolean;
  incluirResumen: boolean;
}

/* ───────────── Fila normalizada ───────────── */

export interface FilaReportePersonal {
  id: string;
  ambito: AmbitoReportePersonal;

  // Identificación
  ficha_nro: string;
  nombre: string;
  apellido: string;
  nombre_completo: string;
  cedula: string;
  rif: string;
  nacionalidad: string;
  foto_url?: string | null;

  // Laboral y contractual
  empresa: EmpresaRrhh;
  empresa_nombre: string;
  cargo: string;
  departamento: string;
  activo: boolean;
  estado_texto: string;
  fecha_ingreso: string; // YYYY-MM-DD
  antiguedad_anos: number;
  antiguedad_meses: number;
  antiguedad_texto: string;
  carnet_vence: string;

  // Remuneración
  sueldo_base: number;
  sueldo_base_formato: string;
  /** Sueldo convertido a Bs con la tasa BCV del día (100 %). */
  sueldo_bs_100?: number;
  /** 20 % del sueldo en Bs (porción «sueldo» de la nómina). */
  sueldo_bs_20?: number;
  /** 80 % del sueldo en Bs (porción «bono» de la nómina). */
  sueldo_bs_80?: number;
  /** Tasa BCV usada para la conversión (Bs por 1 USD). */
  tasa_bs?: number | null;
  tasa_bs_fecha?: string | null;
  datos_pago: string;
  cuentasBancarias?: CuentaReporte[];

  // Datos Binance estructurados
  binance_nombre: string;
  binance_correo: string;
  binance_alias: string;
  binance_id: string;
  binance_trc20: string;
  tiene_binance: boolean;

  // Carga familiar e hijos
  tiene_hijos: boolean;
  hijos_texto: string;
  cantidad_hijos: number;
  carga_familiar_total: number;
  nombres_hijos: string;
  detalle_familiares: string;

  // Datos sociodemográficos y salud
  fecha_nacimiento: string;
  edad: number | null;
  genero: string;
  genero_texto: string;
  estado_civil: string;
  estado_civil_texto: string;
  grado_instruccion: string;
  grado_instruccion_texto: string;
  titulo_obtenido: string;
  trabajo_anterior: string;
  grupo_sanguineo: string;
  alergias: string;
  enfermedades: string;
  condicion_salud: string;

  // Contacto y ubicación
  telefono: string;
  correo: string;
  direccion: string;
  contacto_emergencia: string;
  parentesco_emergencia: string;
  telefono_emergencia: string;

  // Histórico Salarial operativo
  sueldo_anterior?: number | null;
  fecha_ultimo_aumento?: string | null;
  variacion_sueldo_usd?: number | null;
  variacion_sueldo_pct?: number | null;
  motivo_ultimo_aumento?: string | null;
  total_aumentos?: number;

  // Histórico de Cargos operativo
  cargo_anterior?: string | null;
  departamento_anterior?: string | null;
  fecha_cambio_cargo?: string | null;
  motivo_cambio_cargo?: string | null;
  tiempo_en_cargo_actual?: string | null;
  actor_name?: string | null;

  // Métricas de grupo (cuando la fila representa un grupo o consolidado)
  total_personas?: number;
  total_activos?: number;
  total_inactivos?: number;
  masa_salarial_usd?: number;
  sueldo_promedio_usd?: number;
  pct_personal_total?: number;
  pct_masa_salarial?: number;
}

/* ───────────── Métricas de tarjeta para Fichas Ejecutivas ───────────── */

export interface MetricaFichaPersonal {
  clave: string;
  etiqueta: string;
  valor: string;
  sub?: string;
  colorHex: string;
  colorRgb: [number, number, number];
}

/* ───────────── Tarjeta KPI Dinámica de Cabecera ───────────── */

export interface TarjetaKpiDinamica {
  id: string;
  titulo: string;
  valor: string;
  sub: string;
  colorHex: string;
  colorRgb: [number, number, number];
}

/* ───────────── Resumen y Totales de Cabecera ───────────── */

export interface ItemTopDepartamento {
  nombre: string;
  personal: number;
  masaSalarialUsd: number;
  porcentajePersonal: number;
}

export interface ResumenReportePersonal {
  totalPersonal: number;
  totalActivos: number;
  totalInactivos: number;
  masaSalarialTotalUsd: number;
  sueldoPromedioUsd: number;
  antiguedadPromedioAnos: number;
  edadPromedio: number | null;

  // Carga familiar
  conHijos: number;
  sinHijos: number;
  totalHijosRegistrados: number;

  // Sociodemográficos
  totalHombres: number;
  totalMujeres: number;
  totalOtroGenero: number;
  totalSinGenero: number;

  // Top Departamentos
  topDepartamentos: ItemTopDepartamento[];
  totalDepartamentos: number;
  totalEmpresas: number;
}

/* ───────────── Catálogo de Campos y Columnas ───────────── */

export interface CampoColumnaPersonal {
  clave: string;
  etiqueta: string;
  descripcion?: string;
  categoria: 'identificacion' | 'laboral' | 'remuneracion' | 'familia' | 'demografia' | 'contacto' | 'historico';
  anchoPdf: number;
  anchoExcel: number;
  alineacion: 'left' | 'right' | 'center';
  formato?: 'texto' | 'numero' | 'moneda' | 'moneda_bs' | 'fecha';
}

export const CAMPOS_REPORTE_PERSONAL: CampoColumnaPersonal[] = [
  // Identificación
  { clave: 'ficha_nro', etiqueta: 'Ficha N°', categoria: 'identificacion', anchoPdf: 16, anchoExcel: 10, alineacion: 'center', formato: 'texto' },
  { clave: 'nombre_completo', etiqueta: 'Nombres y Apellidos', categoria: 'identificacion', anchoPdf: 48, anchoExcel: 28, alineacion: 'left', formato: 'texto' },
  { clave: 'cedula', etiqueta: 'Cédula', categoria: 'identificacion', anchoPdf: 24, anchoExcel: 14, alineacion: 'center', formato: 'texto' },
  { clave: 'rif', etiqueta: 'RIF', categoria: 'identificacion', anchoPdf: 24, anchoExcel: 15, alineacion: 'center', formato: 'texto' },
  { clave: 'nacionalidad', etiqueta: 'Nacionalidad', categoria: 'identificacion', anchoPdf: 22, anchoExcel: 14, alineacion: 'left', formato: 'texto' },

  // Laboral
  { clave: 'empresa', etiqueta: 'Empresa / Nómina', categoria: 'laboral', anchoPdf: 28, anchoExcel: 18, alineacion: 'left', formato: 'texto' },
  { clave: 'cargo', etiqueta: 'Cargo', categoria: 'laboral', anchoPdf: 38, anchoExcel: 24, alineacion: 'left', formato: 'texto' },
  { clave: 'departamento', etiqueta: 'Departamento', categoria: 'laboral', anchoPdf: 34, anchoExcel: 22, alineacion: 'left', formato: 'texto' },
  { clave: 'estado_texto', etiqueta: 'Estado', categoria: 'laboral', anchoPdf: 18, anchoExcel: 12, alineacion: 'center', formato: 'texto' },
  { clave: 'fecha_ingreso', etiqueta: 'Fecha Ingreso', categoria: 'laboral', anchoPdf: 22, anchoExcel: 14, alineacion: 'center', formato: 'fecha' },
  { clave: 'antiguedad_texto', etiqueta: 'Antigüedad', categoria: 'laboral', anchoPdf: 24, anchoExcel: 15, alineacion: 'left', formato: 'texto' },
  { clave: 'carnet_vence', etiqueta: 'Venc. Carnet', categoria: 'laboral', anchoPdf: 22, anchoExcel: 14, alineacion: 'center', formato: 'fecha' },

  // Remuneración
  { clave: 'sueldo_base', etiqueta: 'Sueldo Base ($ USD)', categoria: 'remuneracion', anchoPdf: 26, anchoExcel: 16, alineacion: 'right', formato: 'moneda' },
  { clave: 'sueldo_bs_20', etiqueta: 'Sueldo 20% (Bs · tasa día)', categoria: 'remuneracion', anchoPdf: 26, anchoExcel: 17, alineacion: 'right', formato: 'moneda_bs', descripcion: '20 % del sueldo mensual convertido a Bs con la tasa BCV del día.' },
  { clave: 'sueldo_bs_80', etiqueta: 'Sueldo 80% (Bs · tasa día)', categoria: 'remuneracion', anchoPdf: 26, anchoExcel: 17, alineacion: 'right', formato: 'moneda_bs', descripcion: '80 % del sueldo mensual convertido a Bs con la tasa BCV del día.' },
  { clave: 'sueldo_bs_100', etiqueta: 'Sueldo 100% (Bs · tasa día)', categoria: 'remuneracion', anchoPdf: 26, anchoExcel: 17, alineacion: 'right', formato: 'moneda_bs', descripcion: 'Sueldo mensual completo convertido a Bs con la tasa BCV del día.' },
  { clave: 'datos_pago', etiqueta: 'Método / Datos de Pago', categoria: 'remuneracion', anchoPdf: 44, anchoExcel: 32, alineacion: 'left', formato: 'texto' },
  ...COLUMNAS_CUENTAS_BANCARIAS.map(columna => ({
    ...columna, categoria: 'remuneracion' as const, anchoPdf: columna.anchoExcel * 1.5, alineacion: 'left' as const, formato: 'texto' as const,
  })),
  { clave: 'binance_nombre', etiqueta: 'Nombre (Binance)', categoria: 'remuneracion', anchoPdf: 34, anchoExcel: 24, alineacion: 'left', formato: 'texto' },
  { clave: 'binance_correo', etiqueta: 'Correo (Binance)', categoria: 'remuneracion', anchoPdf: 40, anchoExcel: 28, alineacion: 'left', formato: 'texto' },
  { clave: 'binance_alias', etiqueta: 'Alias (Binance)', categoria: 'remuneracion', anchoPdf: 26, anchoExcel: 18, alineacion: 'left', formato: 'texto' },
  { clave: 'binance_id', etiqueta: 'ID (Binance)', categoria: 'remuneracion', anchoPdf: 24, anchoExcel: 16, alineacion: 'center', formato: 'texto' },
  { clave: 'binance_trc20', etiqueta: 'TRC20', categoria: 'remuneracion', anchoPdf: 48, anchoExcel: 38, alineacion: 'left', formato: 'texto' },

  // Carga familiar e hijos
  { clave: 'hijos_texto', etiqueta: 'Hijos / Carga', categoria: 'familia', anchoPdf: 24, anchoExcel: 15, alineacion: 'center', formato: 'texto' },
  { clave: 'cantidad_hijos', etiqueta: 'Cant. Hijos', categoria: 'familia', anchoPdf: 18, anchoExcel: 12, alineacion: 'right', formato: 'numero' },
  { clave: 'carga_familiar_total', etiqueta: 'Carga Familiar Total', categoria: 'familia', anchoPdf: 20, anchoExcel: 14, alineacion: 'right', formato: 'numero' },
  { clave: 'nombres_hijos', etiqueta: 'Detalle Hijos', categoria: 'familia', anchoPdf: 40, anchoExcel: 30, alineacion: 'left', formato: 'texto' },
  { clave: 'detalle_familiares', etiqueta: 'Detalle Carga Familiar', categoria: 'familia', anchoPdf: 44, anchoExcel: 32, alineacion: 'left', formato: 'texto' },

  // Demografía y Salud
  { clave: 'fecha_nacimiento', etiqueta: 'Fecha de Nacimiento', categoria: 'demografia', anchoPdf: 22, anchoExcel: 14, alineacion: 'center', formato: 'fecha' },
  { clave: 'edad', etiqueta: 'Edad', categoria: 'demografia', anchoPdf: 14, anchoExcel: 8, alineacion: 'right', formato: 'numero' },
  { clave: 'genero_texto', etiqueta: 'Género', categoria: 'demografia', anchoPdf: 18, anchoExcel: 12, alineacion: 'center', formato: 'texto' },
  { clave: 'estado_civil_texto', etiqueta: 'Estado Civil', categoria: 'demografia', anchoPdf: 22, anchoExcel: 14, alineacion: 'center', formato: 'texto' },
  { clave: 'grado_instruccion_texto', etiqueta: 'Grado Instrucción', categoria: 'demografia', anchoPdf: 26, anchoExcel: 18, alineacion: 'left', formato: 'texto' },
  { clave: 'titulo_obtenido', etiqueta: 'Título / Especialidad', categoria: 'demografia', anchoPdf: 32, anchoExcel: 22, alineacion: 'left', formato: 'texto' },
  { clave: 'trabajo_anterior', etiqueta: 'Trabajo Anterior', categoria: 'demografia', anchoPdf: 40, anchoExcel: 28, alineacion: 'left', formato: 'texto' },
  { clave: 'grupo_sanguineo', etiqueta: 'Grupo Sangre', categoria: 'demografia', anchoPdf: 16, anchoExcel: 10, alineacion: 'center', formato: 'texto' },
  { clave: 'alergias', etiqueta: 'Alergias', categoria: 'demografia', anchoPdf: 28, anchoExcel: 20, alineacion: 'left', formato: 'texto' },
  { clave: 'enfermedades', etiqueta: 'Enfermedad / Condición', categoria: 'demografia', anchoPdf: 30, anchoExcel: 22, alineacion: 'left', formato: 'texto' },
  { clave: 'condicion_salud', etiqueta: 'Condición Médica', categoria: 'demografia', anchoPdf: 30, anchoExcel: 20, alineacion: 'left', formato: 'texto' },

  // Contacto y Ubicación
  { clave: 'telefono', etiqueta: 'Teléfono', categoria: 'contacto', anchoPdf: 24, anchoExcel: 15, alineacion: 'center', formato: 'texto' },
  { clave: 'correo', etiqueta: 'Correo', categoria: 'contacto', anchoPdf: 36, anchoExcel: 25, alineacion: 'left', formato: 'texto' },
  { clave: 'direccion', etiqueta: 'Dirección', categoria: 'contacto', anchoPdf: 44, anchoExcel: 30, alineacion: 'left', formato: 'texto' },
  { clave: 'contacto_emergencia', etiqueta: 'Contacto Emergencia', categoria: 'contacto', anchoPdf: 32, anchoExcel: 22, alineacion: 'left', formato: 'texto' },
  { clave: 'parentesco_emergencia', etiqueta: 'Parentesco Emergencia', categoria: 'contacto', anchoPdf: 24, anchoExcel: 16, alineacion: 'center', formato: 'texto' },
  { clave: 'telefono_emergencia', etiqueta: 'Tlf. Emergencia', categoria: 'contacto', anchoPdf: 24, anchoExcel: 15, alineacion: 'center', formato: 'texto' },

  // Histórico Salarial y de Cargos
  { clave: 'sueldo_anterior', etiqueta: 'Sueldo Anterior ($)', categoria: 'historico', anchoPdf: 24, anchoExcel: 16, alineacion: 'right', formato: 'moneda' },
  { clave: 'fecha_ultimo_aumento', etiqueta: 'Fecha Cambio Sueldo', categoria: 'historico', anchoPdf: 22, anchoExcel: 14, alineacion: 'center', formato: 'fecha' },
  { clave: 'variacion_sueldo_usd', etiqueta: 'Diferencia Sueldo ($)', categoria: 'historico', anchoPdf: 22, anchoExcel: 15, alineacion: 'right', formato: 'moneda' },
  { clave: 'variacion_sueldo_pct', etiqueta: 'Variación Sueldo (%)', categoria: 'historico', anchoPdf: 20, anchoExcel: 14, alineacion: 'right', formato: 'numero' },
  { clave: 'motivo_ultimo_aumento', etiqueta: 'Motivo Cambio Sueldo', categoria: 'historico', anchoPdf: 34, anchoExcel: 24, alineacion: 'left', formato: 'texto' },
  { clave: 'cargo_anterior', etiqueta: 'Cargo Anterior', categoria: 'historico', anchoPdf: 32, anchoExcel: 22, alineacion: 'left', formato: 'texto' },
  { clave: 'departamento_anterior', etiqueta: 'Depto. Anterior', categoria: 'historico', anchoPdf: 30, anchoExcel: 20, alineacion: 'left', formato: 'texto' },
  { clave: 'fecha_cambio_cargo', etiqueta: 'Fecha Cambio Cargo', categoria: 'historico', anchoPdf: 22, anchoExcel: 14, alineacion: 'center', formato: 'fecha' },
  { clave: 'motivo_cambio_cargo', etiqueta: 'Motivo Cambio Cargo', categoria: 'historico', anchoPdf: 34, anchoExcel: 24, alineacion: 'left', formato: 'texto' },
  { clave: 'actor_name', etiqueta: 'Registrado Por', categoria: 'historico', anchoPdf: 26, anchoExcel: 18, alineacion: 'left', formato: 'texto' },
];

/** Presets de columnas por defecto según el modo de agrupación. */
export const CAMPOS_POR_DEFECTO_POR_MODO: Record<ModoAgrupacionPersonal, string[]> = {
  departamento: ['nombre_completo', 'cedula', 'cargo', 'sueldo_base', 'antiguedad_texto', 'hijos_texto', 'estado_texto'],
  cargo: ['nombre_completo', 'cedula', 'departamento', 'sueldo_base', 'antiguedad_texto', 'hijos_texto', 'estado_texto'],
  empresa: ['nombre_completo', 'cedula', 'departamento', 'cargo', 'sueldo_base', 'antiguedad_texto', 'estado_texto'],
  estado: ['nombre_completo', 'cedula', 'departamento', 'cargo', 'empresa', 'sueldo_base', 'fecha_ingreso'],
  genero: ['nombre_completo', 'cedula', 'departamento', 'cargo', 'edad', 'hijos_texto', 'sueldo_base'],
  hijos: ['nombre_completo', 'cedula', 'departamento', 'cargo', 'cantidad_hijos', 'nombres_hijos', 'sueldo_base'],
  antiguedad: ['nombre_completo', 'cedula', 'departamento', 'cargo', 'fecha_ingreso', 'antiguedad_texto', 'sueldo_base'],
  grado_instruccion: ['nombre_completo', 'cedula', 'departamento', 'cargo', 'titulo_obtenido', 'sueldo_base'],
  detallado: ['ficha_nro', 'nombre_completo', 'cedula', 'rif', 'departamento', 'cargo', 'empresa', 'sueldo_base', 'antiguedad_texto', 'hijos_texto', 'telefono', 'estado_texto'],
};

export const CAMPOS_BINANCE_PERSONAL: string[] = [
  'binance_nombre',
  'binance_correo',
  'binance_alias',
  'binance_id',
  'binance_trc20',
];

export const CAMPOS_DISPONIBLES_BINANCE: string[] = [
  ...CAMPOS_BINANCE_PERSONAL,
  'nombre_completo',
  'cedula',
  'empresa',
];

/** Presets de columnas por defecto según el ámbito. */
export const CAMPOS_POR_DEFECTO_POR_AMBITO: Record<AmbitoReportePersonal, string[]> = {
  directorio: ['nombre_completo', 'cedula', 'rif', 'cargo', 'departamento', 'empresa', 'sueldo_base', 'antiguedad_texto', 'hijos_texto', 'estado_texto'],
  datos_binance: [...CAMPOS_BINANCE_PERSONAL],
  historico_salarial: ['nombre_completo', 'cargo', 'departamento', 'sueldo_anterior', 'sueldo_base', 'variacion_sueldo_usd', 'variacion_sueldo_pct', 'fecha_ultimo_aumento', 'motivo_ultimo_aumento', 'empresa'],
  historico_cargos: ['nombre_completo', 'cargo_anterior', 'cargo', 'departamento', 'fecha_cambio_cargo', 'motivo_cambio_cargo', 'actor_name', 'empresa'],
};

export const CAMPOS_PRINCIPALES_PERSONAL: string[] = [
  'nombre_completo',
  'cedula',
  'cargo',
  'departamento',
  'empresa',
  'sueldo_base',
  'antiguedad_texto',
  'hijos_texto',
  'estado_texto',
];

/* ───────────── Helpers de Normalización y Formato ───────────── */

const txt = (v: string | null | undefined): string => (v ?? '').replace(/\s+/g, ' ').trim();

const fmtFecha = (f: string | null | undefined): string => {
  const d = String(f ?? '').slice(0, 10);
  return d.length === 10 ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '';
};

/** Redondeo a 2 decimales. */
export function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/** Formatea montos en moneda estadounidense: $ 1.250,00 */
export function formatearUsd(monto: number): string {
  return `$ ${Number(monto || 0).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/** Formatea montos en bolívares: Bs 125.000,00 */
export function formatearBs(monto: number): string {
  return `Bs ${Number(monto || 0).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Sueldo mensual en Bs a la tasa BCV del día y sus porciones 20 / 80 / 100 %.
 * El 100 % es el sueldo completo convertido; el 20 % y el 80 % salen de ese
 * total (no de redondeos distintos) para que la suma cuadre en la nómina.
 */
export function sueldosEnBs(sueldoUsd: number, tasaBs: number) {
  const tasa = Math.max(0, Number(tasaBs) || 0);
  const total = round2((Number(sueldoUsd) || 0) * tasa);
  return {
    p20: round2(total * 0.2),
    p80: round2(total * 0.8),
    p100: total,
  };
}

/** Formatea `personal.datos_pago` en texto legible para impresión/exportación (evita `{}` o JSON crudo). */
export function formatearDatosPagoPersonal(datosPago: unknown): string {
  if (!datosPago) return '';
  if (typeof datosPago === 'string') {
    const limpio = datosPago.trim();
    return limpio && limpio !== '{}' ? limpio : '';
  }
  const cuentas = leerCuentas(datosPago);
  if (cuentas.length > 0) {
    const ordenadas = [...cuentas].sort((a, b) => Number(!!b.principal) - Number(!!a.principal));
    return ordenadas
      .map((c) => {
        const info = infoTipo(c.tipo);
        const marca = ordenadas.length > 1 && c.principal ? ' (Principal)' : '';
        const detalle = datosDeCuenta(c)
          .map((d) => `${d.etiqueta}: ${d.valor}`)
          .join(' · ');
        return detalle ? `${info.label} (${info.moneda})${marca}: ${detalle}` : `${info.label} (${info.moneda})${marca}`;
      })
      .join(' | ');
  }
  if (typeof datosPago === 'object') {
    const entradas = Object.entries(datosPago as Record<string, unknown>)
      .filter(([k, v]) => k !== 'cuentas' && v != null && v !== '' && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'))
      .map(([k, v]) => `${k}: ${String(v).trim()}`);
    return entradas.join(' · ');
  }
  return '';
}

/**
 * Normaliza una entidad de Personal y su carga familiar en una fila plana.
 */
export function normalizarPersonal(
  p: Personal,
  familiaresMap?: Map<string, PersonalFamiliar[]>,
  ambito: AmbitoReportePersonal = 'directorio',
): FilaReportePersonal {
  const fam = familiaresMap?.get(p.id) ?? [];
  const hijos = hijosDe(fam);
  const tieneHijos = hijos.length > 0;
  const antig = antiguedad(p.fecha_ingreso);
  const antigAnios = antig?.anios ?? 0;
  const antigMeses = antig?.meses ?? 0;
  const antigTexto = antig?.texto ?? 'Recién ingresado';
  const edadCalculada = edad(p.fecha_nacimiento);
  const sueldo = round2(Number(p.sueldo_base) || 0);

  const nombres = txt(p.nombre);
  const apellidos = txt(p.apellido);
  const nombreCompleto = [nombres, apellidos].filter(Boolean).join(' ') || txt(p.cedula) || 'Sin nombre';

  const nombresHijos = hijos
    .map((h) => {
      const e = edad(h.fecha_nacimiento);
      return e !== null ? `${txt(h.nombre)} (${e}a)` : txt(h.nombre);
    })
    .filter(Boolean)
    .join(' · ');

  const detalleFamiliares = fam
    .map((f) => {
      const nom = txt(f.nombre);
      const par = labelParentesco(f.parentesco);
      const e = edad(f.fecha_nacimiento);
      const sufijo = e !== null ? `${par}, ${e}a` : par;
      return nom ? `${nom} (${sufijo})` : sufijo;
    })
    .filter(Boolean)
    .join(' · ');

  const claveInst = txt(p.grado_instruccion);
  const gInst = GRADOS.find((g) => g.value === claveInst)?.label ?? claveInst;
  const trabNorm = normalizarTrabajo({
    empresa: p.trabajo_anterior_empresa,
    cargo: p.trabajo_anterior_cargo,
    duracion: p.trabajo_anterior_duracion,
    sueldo: p.trabajo_anterior_sueldo,
  });
  const baseTrab = resumenTrabajo(trabNorm);
  const sueldoTrabTxt =
    trabNorm.sueldo != null && trabNorm.sueldo > 0
      ? `$ ${Number.isInteger(trabNorm.sueldo) ? String(trabNorm.sueldo) : trabNorm.sueldo.toFixed(2).replace('.', ',')}`
      : '';
  const trabajoAnterior = [baseTrab, sueldoTrabTxt].filter(Boolean).join(' · ');
  const alergiasTxt = p.tiene_alergias == null ? '' : textoCondicion(p.tiene_alergias, p.alergias_detalle);
  const enfermedadesTxt = p.tiene_enfermedad == null ? '' : textoCondicion(p.tiene_enfermedad, p.enfermedad_detalle);
  const salud = [
    p.tiene_alergias ? `Alergia: ${txt(p.alergias_detalle) || 'Sí'}` : null,
    p.tiene_enfermedad ? `Condición: ${txt(p.enfermedad_detalle) || 'Sí'}` : null,
  ].filter(Boolean).join(' · ') || (p.tiene_alergias === false && p.tiene_enfermedad === false ? 'Sin alergias ni enfermedades' : '');

  const parentescoRaw = txt(p.contacto_emergencia_parentesco);
  const parentescoEmergencia = parentescoRaw
    ? (PARENTESCOS.find((x) => x.valor === parentescoRaw)?.label ?? parentescoRaw)
    : '';
  const binance = extraerDatosBinance(p.datos_pago);
  const cuentasBancarias = ambito === 'directorio' ? cuentasParaReporte(p.datos_pago, datos => {
    const ficha = leerFichaNominaPersonal(datos);
    return { numero: ficha.cuenta_bancaria_nomina, tipo: ficha.tipo_cuenta_nomina };
  }) : [];

  return {
    id: p.id,
    ambito,

    // Identificación
    ficha_nro: txt(p.ficha_nro),
    nombre: nombres,
    apellido: apellidos,
    nombre_completo: nombreCompleto,
    cedula: txt(p.cedula),
    rif: txt(p.rif),
    nacionalidad: txt(p.nacionalidad),
    foto_url: p.foto_path || null,

    // Laboral
    empresa: p.empresa || 'GT',
    empresa_nombre: labelEmpresa(p.empresa),
    cargo: txt(p.cargo) || 'Sin cargo asignado',
    departamento: txt(p.departamento) || 'Sin departamento',
    activo: !!p.activo,
    estado_texto: p.activo ? 'Activo' : 'Inactivo',
    fecha_ingreso: fmtFecha(p.fecha_ingreso),
    antiguedad_anos: antigAnios,
    antiguedad_meses: antigMeses,
    antiguedad_texto: antigTexto,
    carnet_vence: fmtFecha(p.carnet_vence),

    // Remuneración
    sueldo_base: sueldo,
    sueldo_base_formato: formatearUsd(sueldo),
    datos_pago: formatearDatosPagoPersonal(p.datos_pago),
    cuentasBancarias,
    ...columnasDeCuentas(cuentasBancarias),

    // Datos Binance
    binance_nombre: binance.nombre,
    binance_correo: binance.correo,
    binance_alias: binance.alias,
    binance_id: binance.id,
    binance_trc20: binance.trc20,
    tiene_binance: tieneDatosBinance(p.datos_pago),

    // Carga familiar e hijos
    tiene_hijos: tieneHijos,
    hijos_texto: tieneHijos ? `${hijos.length} hijo(s)` : 'Sin hijos',
    cantidad_hijos: hijos.length,
    carga_familiar_total: fam.length,
    nombres_hijos: nombresHijos,
    detalle_familiares: detalleFamiliares,

    // Sociodemográficos
    fecha_nacimiento: fmtFecha(p.fecha_nacimiento),
    edad: edadCalculada,
    genero: p.genero || '',
    genero_texto: labelGenero(p.genero) || 'No especificado',
    estado_civil: p.estado_civil || '',
    estado_civil_texto: labelEstadoCivil(p.estado_civil) || 'No especificado',
    grado_instruccion: claveInst,
    grado_instruccion_texto: gInst || 'No especificado',
    titulo_obtenido: txt(p.titulo_obtenido),
    trabajo_anterior: trabajoAnterior,
    grupo_sanguineo: txt(p.grupo_sanguineo),
    alergias: alergiasTxt,
    enfermedades: enfermedadesTxt,
    condicion_salud: salud,

    // Contacto
    telefono: txt(p.telefono),
    correo: txt(p.correo),
    direccion: txt(p.direccion),
    contacto_emergencia: txt(p.contacto_emergencia),
    parentesco_emergencia: parentescoEmergencia,
    telefono_emergencia: txt(p.telefono_emergencia),

    // Campos históricos preparados
    sueldo_anterior: null,
    fecha_ultimo_aumento: null,
    variacion_sueldo_usd: null,
    variacion_sueldo_pct: null,
    motivo_ultimo_aumento: null,
    total_aumentos: 0,
    cargo_anterior: null,
    departamento_anterior: null,
    fecha_cambio_cargo: null,
    motivo_cambio_cargo: null,
    tiempo_en_cargo_actual: null,
    actor_name: null,
  };
}

/**
 * Normaliza el listado de cambios de sueldo en filas del reporte.
 */
export function normalizarHistoricoSalarial(
  cambios: PersonalSueldo[],
  personasMap: Map<string, Personal>,
  familiaresMap?: Map<string, PersonalFamiliar[]>,
): FilaReportePersonal[] {
  return cambios.map((c) => {
    const p = personasMap.get(c.personal_id) ?? ({
      id: c.personal_id,
      nombre: 'Trabajador',
      apellido: 'Registrado',
      empresa: 'GT',
      activo: true,
      sueldo_base: c.sueldo_nuevo,
      created_at: c.created_at,
    } as Personal);

    const filaBase = normalizarPersonal(p, familiaresMap, 'historico_salarial');
    const ant = c.sueldo_anterior != null ? Number(c.sueldo_anterior) : null;
    const nvo = Number(c.sueldo_nuevo) || 0;
    const delta = ant != null ? round2(nvo - ant) : null;
    const pct = ant != null && ant > 0 ? round2(((nvo - ant) / ant) * 100) : null;

    return {
      ...filaBase,
      id: c.id,
      sueldo_base: nvo,
      sueldo_base_formato: formatearUsd(nvo),
      sueldo_anterior: ant,
      fecha_ultimo_aumento: fmtFecha(c.fecha),
      variacion_sueldo_usd: delta,
      variacion_sueldo_pct: pct,
      motivo_ultimo_aumento: txt(c.motivo) || (c.historico ? 'Registro histórico' : 'Cambio de sueldo'),
    };
  });
}

/**
 * Normaliza el listado de cambios de cargo en filas del reporte.
 */
export function normalizarHistoricoCargos(
  cambios: PersonalCargo[],
  personasMap: Map<string, Personal>,
  familiaresMap?: Map<string, PersonalFamiliar[]>,
): FilaReportePersonal[] {
  return cambios.map((c) => {
    const p = personasMap.get(c.personal_id) ?? ({
      id: c.personal_id,
      nombre: 'Trabajador',
      apellido: 'Registrado',
      empresa: 'GT',
      activo: true,
      sueldo_base: 0,
      created_at: c.created_at,
    } as Personal);

    const filaBase = normalizarPersonal(p, familiaresMap, 'historico_cargos');

    return {
      ...filaBase,
      id: c.id,
      cargo: txt(c.cargo_nuevo) || filaBase.cargo,
      cargo_anterior: txt(c.cargo_anterior) || 'Sin cargo previo',
      departamento: txt(c.departamento_nuevo) || filaBase.departamento,
      departamento_anterior: txt(c.departamento_anterior) || null,
      fecha_cambio_cargo: fmtFecha(c.fecha),
      motivo_cambio_cargo: txt(c.motivo) || 'Cambio de cargo registrado',
      actor_name: txt(c.actor_name) || null,
    };
  });
}

/* ───────────── Filtrado en Memoria ───────────── */

export function filtrarFilasPersonal(
  filas: FilaReportePersonal[],
  opciones: Pick<
    OpcionesReportePersonal,
    'empresasSel' | 'departamentosSel' | 'cargosSel' | 'estadosSel' | 'generosSel' | 'hijosFiltro' | 'soloConBinance'
  > & { filtroCuentas?: FiltroCuentas },
): FilaReportePersonal[] {
  const empSet = opciones.empresasSel && opciones.empresasSel.length > 0 ? new Set(opciones.empresasSel) : null;
  const depSet = opciones.departamentosSel && opciones.departamentosSel.length > 0 ? new Set(opciones.departamentosSel) : null;
  const carSet = opciones.cargosSel && opciones.cargosSel.length > 0 ? new Set(opciones.cargosSel) : null;
  const genSet = opciones.generosSel && opciones.generosSel.length > 0 ? new Set(opciones.generosSel) : null;
  const estSet = opciones.estadosSel && opciones.estadosSel.length > 0 ? new Set(opciones.estadosSel) : null;
  const hijosFiltro = opciones.hijosFiltro ?? 'todos';

  return filas.filter((f) => {
    if (empSet?.has('__ninguno__') || depSet?.has('__ninguno__') || carSet?.has('__ninguno__')) {
      return false;
    }

    if (empSet && !empSet.has(f.empresa)) return false;
    if (depSet && !depSet.has(f.departamento)) return false;
    if (carSet && !carSet.has(f.cargo)) return false;
    if (genSet && !genSet.has(f.genero || 'sin_genero')) return false;

    if (estSet) {
      const estadoClave = f.activo ? 'activos' : 'inactivos';
      if (!estSet.has(estadoClave)) return false;
    }

    if (hijosFiltro === 'si' && !f.tiene_hijos) return false;
    if (hijosFiltro === 'no' && f.tiene_hijos) return false;
    if (opciones.soloConBinance && !f.tiene_binance) return false;
    if (opciones.filtroCuentas && Object.values(opciones.filtroCuentas).some(valor => valor.trim()) &&
        !filtrarCuentasReporte(f.cuentasBancarias ?? [], opciones.filtroCuentas).length) return false;

    return true;
  });
}

/* ───────────── Agrupación y Procesamiento de Reporte ───────────── */

export interface GrupoFilasPersonal {
  clave: string;
  titulo: string;
  subtitulo?: string;
  filas: FilaReportePersonal[];
  totalPersonas: number;
  totalActivos: number;
  totalInactivos: number;
  masaSalarialUsd: number;
  sueldoPromedioUsd: number;
  pctPersonalTotal: number;
  pctMasaSalarial: number;
}

export interface ResultadoProcesamientoPersonal {
  filasPlanasyOrdenadas: FilaReportePersonal[];
  grupos: GrupoFilasPersonal[];
  resumen: ResumenReportePersonal;
}

/**
 * Ordena un conjunto de filas según el criterio elegido.
 */
export function ordenarFilasPersonal(filas: FilaReportePersonal[], orden: CriterioOrdenPersonal): FilaReportePersonal[] {
  const copia = [...filas];
  switch (orden) {
    case 'sueldo_desc':
      return copia.sort((a, b) => b.sueldo_base - a.sueldo_base || a.nombre_completo.localeCompare(b.nombre_completo, 'es'));
    case 'sueldo_asc':
      return copia.sort((a, b) => a.sueldo_base - b.sueldo_base || a.nombre_completo.localeCompare(b.nombre_completo, 'es'));
    case 'antiguedad_desc':
      return copia.sort((a, b) => {
        const delta = (b.antiguedad_anos * 12 + b.antiguedad_meses) - (a.antiguedad_anos * 12 + a.antiguedad_meses);
        return delta !== 0 ? delta : a.nombre_completo.localeCompare(b.nombre_completo, 'es');
      });
    case 'cedula':
      return copia.sort((a, b) => a.cedula.localeCompare(b.cedula, 'es', { numeric: true }));
    case 'alfabetico':
    default:
      return copia.sort((a, b) => a.nombre_completo.localeCompare(b.nombre_completo, 'es', { sensitivity: 'base' }));
  }
}

/**
 * Procesa y agrupa las filas de personal calculando subtotales, promedios y KPIs.
 */
export function procesarFilasReportePersonal(
  filasFiltradas: FilaReportePersonal[],
  agrupacion: ModoAgrupacionPersonal,
  orden: CriterioOrdenPersonal = 'alfabetico',
): ResultadoProcesamientoPersonal {
  const totalPersonal = filasFiltradas.length;
  let totalActivos = 0;
  let totalInactivos = 0;
  let masaSalarialTotalUsd = 0;
  let sumaEdades = 0;
  let cantConEdad = 0;
  let sumaMesesAntig = 0;
  let conHijos = 0;
  let sinHijos = 0;
  let totalHijosRegistrados = 0;
  let totalHombres = 0;
  let totalMujeres = 0;
  let totalOtroGenero = 0;
  let totalSinGenero = 0;

  const deptoMap = new Map<string, { personal: number; masa: number }>();
  const empresasSet = new Set<string>();

  for (const f of filasFiltradas) {
    if (f.activo) totalActivos++; else totalInactivos++;
    masaSalarialTotalUsd += f.sueldo_base;
    sumaMesesAntig += f.antiguedad_anos * 12 + f.antiguedad_meses;

    if (f.edad !== null) {
      sumaEdades += f.edad;
      cantConEdad++;
    }

    if (f.tiene_hijos) {
      conHijos++;
      totalHijosRegistrados += f.cantidad_hijos;
    } else {
      sinHijos++;
    }

    if (f.genero === 'M') totalHombres++;
    else if (f.genero === 'F') totalMujeres++;
    else if (f.genero) totalOtroGenero++;
    else totalSinGenero++;

    empresasSet.add(f.empresa);

    const d = f.departamento || 'Sin departamento';
    const regDepto = deptoMap.get(d) ?? { personal: 0, masa: 0 };
    regDepto.personal++;
    regDepto.masa += f.sueldo_base;
    deptoMap.set(d, regDepto);
  }

  const sueldoPromedioUsd = totalActivos > 0
    ? round2(masaSalarialTotalUsd / totalActivos)
    : (totalPersonal > 0 ? round2(masaSalarialTotalUsd / totalPersonal) : 0);

  const antiguedadPromedioAnos = totalPersonal > 0
    ? round2(sumaMesesAntig / totalPersonal / 12)
    : 0;

  const edadPromedio = cantConEdad > 0
    ? Math.round(sumaEdades / cantConEdad)
    : null;

  const topDepartamentos: ItemTopDepartamento[] = Array.from(deptoMap.entries())
    .map(([nombre, stat]) => ({
      nombre,
      personal: stat.personal,
      masaSalarialUsd: round2(stat.masa),
      porcentajePersonal: totalPersonal > 0 ? round2((stat.personal / totalPersonal) * 100) : 0,
    }))
    .sort((a, b) => b.personal - a.personal || b.masaSalarialUsd - a.masaSalarialUsd);

  const resumen: ResumenReportePersonal = {
    totalPersonal,
    totalActivos,
    totalInactivos,
    masaSalarialTotalUsd: round2(masaSalarialTotalUsd),
    sueldoPromedioUsd,
    antiguedadPromedioAnos,
    edadPromedio,
    conHijos,
    sinHijos,
    totalHijosRegistrados,
    totalHombres,
    totalMujeres,
    totalOtroGenero,
    totalSinGenero,
    topDepartamentos,
    totalDepartamentos: deptoMap.size,
    totalEmpresas: empresasSet.size,
  };

  // Agrupamiento
  const mapaGrupos = new Map<string, { titulo: string; subtitulo?: string; filas: FilaReportePersonal[] }>();

  const resolverClaveYEtiqueta = (f: FilaReportePersonal): { clave: string; titulo: string; subtitulo?: string } => {
    switch (agrupacion) {
      case 'departamento':
        return { clave: f.departamento, titulo: f.departamento.toUpperCase() };
      case 'cargo':
        return { clave: f.cargo, titulo: f.cargo.toUpperCase() };
      case 'empresa':
        return { clave: f.empresa, titulo: f.empresa_nombre.toUpperCase(), subtitulo: `Nómina ${f.empresa}` };
      case 'estado':
        return { clave: f.estado_texto, titulo: f.activo ? 'PERSONAL ACTIVO' : 'PERSONAL INACTIVO' };
      case 'genero':
        return { clave: f.genero || 'sin_genero', titulo: f.genero_texto.toUpperCase() };
      case 'hijos':
        return { clave: f.tiene_hijos ? 'con_hijos' : 'sin_hijos', titulo: f.tiene_hijos ? 'CON HIJOS A CARGO' : 'SIN HIJOS A CARGO' };
      case 'antiguedad': {
        const anos = f.antiguedad_anos;
        if (anos < 1) return { clave: 'menos_1', titulo: 'MENOS DE 1 AÑO DE ANTIGÜEDAD' };
        if (anos <= 3) return { clave: '1_a_3', titulo: 'DE 1 A 3 AÑOS DE ANTIGÜEDAD' };
        if (anos <= 5) return { clave: '3_a_5', titulo: 'DE 3 A 5 AÑOS DE ANTIGÜEDAD' };
        return { clave: 'mas_5', titulo: 'MÁS DE 5 AÑOS DE ANTIGÜEDAD' };
      }
      case 'grado_instruccion':
        return { clave: f.grado_instruccion || 'sin_grado', titulo: f.grado_instruccion_texto.toUpperCase() };
      case 'detallado':
      default:
        return { clave: 'general', titulo: 'REGISTROS DETALLADOS' };
    }
  };

  for (const f of filasFiltradas) {
    const { clave, titulo, subtitulo } = resolverClaveYEtiqueta(f);
    const g = mapaGrupos.get(clave) ?? { titulo, subtitulo, filas: [] };
    g.filas.push(f);
    mapaGrupos.set(clave, g);
  }

  const grupos: GrupoFilasPersonal[] = Array.from(mapaGrupos.entries()).map(([clave, g]) => {
    const filasOrdenadas = ordenarFilasPersonal(g.filas, orden);
    let grupoMasa = 0;
    let grupoActivos = 0;
    let grupoInactivos = 0;

    for (const f of filasOrdenadas) {
      grupoMasa += f.sueldo_base;
      if (f.activo) grupoActivos++; else grupoInactivos++;
    }

    const pctPersonal = totalPersonal > 0 ? round2((filasOrdenadas.length / totalPersonal) * 100) : 0;
    const pctMasa = masaSalarialTotalUsd > 0 ? round2((grupoMasa / masaSalarialTotalUsd) * 100) : 0;

    for (const f of filasOrdenadas) {
      f.total_personas = filasOrdenadas.length;
      f.pct_personal_total = pctPersonal;
      f.pct_masa_salarial = pctMasa;
    }

    return {
      clave,
      titulo: g.titulo,
      subtitulo: g.subtitulo,
      filas: filasOrdenadas,
      totalPersonas: filasOrdenadas.length,
      totalActivos: grupoActivos,
      totalInactivos: grupoInactivos,
      masaSalarialUsd: round2(grupoMasa),
      sueldoPromedioUsd: grupoActivos > 0 ? round2(grupoMasa / grupoActivos) : (filasOrdenadas.length > 0 ? round2(grupoMasa / filasOrdenadas.length) : 0),
      pctPersonalTotal: pctPersonal,
      pctMasaSalarial: pctMasa,
    };
  });

  grupos.sort((a, b) => b.totalPersonas - a.totalPersonas || a.titulo.localeCompare(b.titulo, 'es'));
  const filasPlanasyOrdenadas = grupos.flatMap((g) => g.filas);

  return {
    filasPlanasyOrdenadas,
    grupos,
    resumen,
  };
}

/* ───────────── Generación Dinámica de Métricas para Fichas Ejecutivas ───────────── */

/**
 * Devuelve hasta 4 métricas visuales para la tarjeta ejecutiva, basándose
 * estrictamente en las columnas seleccionadas por el usuario.
 */
export function obtenerMetricasFichaPersonal(
  f: FilaReportePersonal,
  columnasSeleccionadas: string[],
): MetricaFichaPersonal[] {
  const metricas: MetricaFichaPersonal[] = [];
  const cols = new Set(columnasSeleccionadas);

  // 1. Sueldo Base (USD)
  if (cols.has('sueldo_base')) {
    metricas.push({
      clave: 'sueldo_base',
      etiqueta: 'SUELDO ($)',
      valor: f.sueldo_base > 0 ? f.sueldo_base_formato : 'No asignado',
      sub: f.activo ? 'Vigente mensual' : 'Inactivo',
      colorHex: f.sueldo_base > 0 ? '#22c55e' : '#94a3b8',
      colorRgb: f.sueldo_base > 0 ? [34, 197, 94] : [148, 163, 184],
    });
  }

  // 1b. Sueldo en Bs a la tasa del día (porcentajes marcados)
  const columnasBs = [
    { clave: 'sueldo_bs_20', pct: '20', valor: f.sueldo_bs_20 ?? 0 },
    { clave: 'sueldo_bs_80', pct: '80', valor: f.sueldo_bs_80 ?? 0 },
    { clave: 'sueldo_bs_100', pct: '100', valor: f.sueldo_bs_100 ?? 0 },
  ].filter((c) => cols.has(c.clave));
  if (columnasBs.length) {
    const tasaTxt = f.tasa_bs && f.tasa_bs > 0
      ? `Tasa BCV ${f.tasa_bs_fecha ? `(${f.tasa_bs_fecha}) ` : ''}Bs ${Number(f.tasa_bs).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/$`
      : 'Sin tasa del día disponible';
    metricas.push({
      clave: 'sueldo_bs',
      etiqueta: `SUELDO ${columnasBs.map((c) => `${c.pct}%`).join(' / ')} (BS)`,
      valor: formatearBs(columnasBs[0].valor),
      sub: `${columnasBs.map((c) => `${c.pct}%: ${formatearBs(c.valor)}`).join(' · ')} · ${tasaTxt}`,
      colorHex: '#0ea5e9',
      colorRgb: [14, 165, 233],
    });
  }

  // 2. Variación Salarial / Diferencia (Histórico Salarial)
  if ((cols.has('variacion_sueldo_usd') || cols.has('variacion_sueldo_pct') || cols.has('sueldo_anterior'))) {
    const delta = f.variacion_sueldo_usd;
    const txtValor = delta != null
      ? (delta >= 0 ? `+$ ${delta.toLocaleString('es-VE')}` : `-$ ${Math.abs(delta).toLocaleString('es-VE')}`)
      : (f.sueldo_anterior != null ? `$ ${f.sueldo_anterior.toLocaleString('es-VE')}` : 'Sin ajuste previo');
    const txtSub = f.variacion_sueldo_pct != null
      ? `${f.variacion_sueldo_pct >= 0 ? '+' : ''}${f.variacion_sueldo_pct.toFixed(1)}% (${f.motivo_ultimo_aumento || 'Ajuste'})`
      : (f.motivo_ultimo_aumento || 'Histórico');

    metricas.push({
      clave: 'variacion_sueldo',
      etiqueta: cols.has('variacion_sueldo_usd') ? 'VARIACIÓN ($)' : 'SUELDO ANT.',
      valor: txtValor,
      sub: txtSub,
      colorHex: delta != null && delta >= 0 ? '#10b981' : (delta != null ? '#ef4444' : '#94a3b8'),
      colorRgb: delta != null && delta >= 0 ? [16, 185, 129] : [148, 163, 184],
    });
  }

  // 3. Cargo Anterior / Motivo Cambio (Histórico de Cargos)
  if ((cols.has('cargo_anterior') || cols.has('motivo_cambio_cargo') || cols.has('fecha_cambio_cargo'))) {
    metricas.push({
      clave: 'cargo_anterior',
      etiqueta: 'CARGO PREVIO',
      valor: f.cargo_anterior || 'Sin cargo previo',
      sub: f.fecha_cambio_cargo ? `Rige: ${f.fecha_cambio_cargo}` : (f.motivo_cambio_cargo || 'Histórico'),
      colorHex: '#f97316',
      colorRgb: [249, 115, 22],
    });
  }

  // 4. Antigüedad / Fecha Ingreso
  if ((cols.has('antiguedad_texto') || cols.has('fecha_ingreso'))) {
    metricas.push({
      clave: 'antiguedad',
      etiqueta: 'ANTIGÜEDAD',
      valor: f.antiguedad_texto || 'Sin calcular',
      sub: f.fecha_ingreso ? `Ingreso: ${f.fecha_ingreso}` : 'Sin fecha registrada',
      colorHex: '#f59e0b',
      colorRgb: [245, 158, 11],
    });
  }

  // 5. Carga Familiar / Hijos
  if ((cols.has('hijos_texto') || cols.has('cantidad_hijos') || cols.has('nombres_hijos'))) {
    metricas.push({
      clave: 'hijos',
      etiqueta: 'CARGA FAMILIAR',
      valor: f.tiene_hijos ? `${f.cantidad_hijos} hijo(s)` : 'Sin hijos',
      sub: f.carga_familiar_total > f.cantidad_hijos
        ? `${f.carga_familiar_total} dependientes`
        : (f.tiene_hijos ? 'Padre / Madre' : 'Sin dependientes'),
      colorHex: '#a855f7',
      colorRgb: [168, 85, 247],
    });
  }

  // 6. Edad / Sociodemográfico
  if ((cols.has('edad') || cols.has('fecha_nacimiento') || cols.has('genero_texto'))) {
    metricas.push({
      clave: 'edad',
      etiqueta: 'EDAD / GÉNERO',
      valor: f.edad !== null ? `${f.edad} años` : 'Sin registrar',
      sub: `${f.genero_texto} · ${f.estado_civil_texto}`,
      colorHex: f.edad !== null ? '#06b6d4' : '#94a3b8',
      colorRgb: f.edad !== null ? [6, 182, 212] : [148, 163, 184],
    });
  }

  // 7. Teléfono / Contacto
  if ((cols.has('telefono') || cols.has('correo'))) {
    metricas.push({
      clave: 'contacto',
      etiqueta: 'CONTACTO',
      valor: f.telefono || 'Sin teléfono',
      sub: f.correo || 'Sin correo registrado',
      colorHex: f.telefono ? '#3b82f6' : '#94a3b8',
      colorRgb: f.telefono ? [59, 130, 246] : [148, 163, 184],
    });
  }

  // 8. Grado de Instrucción
  if ((cols.has('grado_instruccion_texto') || cols.has('titulo_obtenido'))) {
    metricas.push({
      clave: 'instruccion',
      etiqueta: 'INSTRUCCIÓN',
      valor: f.grado_instruccion_texto || 'No especificado',
      sub: f.titulo_obtenido || 'Sin título asentado',
      colorHex: '#8b5cf6',
      colorRgb: [139, 92, 246],
    });
  }

  // 9. RIF / Nacionalidad
  if (cols.has('rif') || cols.has('nacionalidad')) {
    metricas.push({
      clave: 'rif',
      etiqueta: 'RIF / NACIONALIDAD',
      valor: f.rif || 'Sin RIF',
      sub: f.nacionalidad || 'Sin nacionalidad',
      colorHex: f.rif ? '#0ea5e9' : '#94a3b8',
      colorRgb: f.rif ? [14, 165, 233] : [148, 163, 184],
    });
  }

  // 10. Contacto de Emergencia
  if (cols.has('contacto_emergencia') || cols.has('telefono_emergencia') || cols.has('parentesco_emergencia')) {
    const subEmerg = [f.parentesco_emergencia, f.telefono_emergencia].filter(Boolean).join(' · ') || 'Sin teléfono emergencia';
    metricas.push({
      clave: 'emergencia',
      etiqueta: 'EMERGENCIA',
      valor: f.contacto_emergencia || 'Sin contacto',
      sub: subEmerg,
      colorHex: f.contacto_emergencia ? '#f43f5e' : '#94a3b8',
      colorRgb: f.contacto_emergencia ? [244, 63, 94] : [148, 163, 184],
    });
  }

  // 11. Salud y Grupo Sanguíneo
  if (cols.has('grupo_sanguineo') || cols.has('alergias') || cols.has('enfermedades') || cols.has('condicion_salud')) {
    metricas.push({
      clave: 'salud',
      etiqueta: 'SALUD / SANGRE',
      valor: f.grupo_sanguineo ? `Sangre ${f.grupo_sanguineo}` : (f.condicion_salud || 'Sin novedad'),
      sub: f.condicion_salud || 'Sin condiciones registradas',
      colorHex: '#14b8a6',
      colorRgb: [20, 184, 166],
    });
  }

  // 12. Datos de Pago / Trabajo Anterior
  if (cols.has('datos_pago')) {
    metricas.push({
      clave: 'datos_pago',
      etiqueta: 'DATOS DE PAGO',
      valor: f.datos_pago || 'Sin cuentas registradas',
      sub: 'Método bancario',
      colorHex: f.datos_pago ? '#10b981' : '#94a3b8',
      colorRgb: f.datos_pago ? [16, 185, 129] : [148, 163, 184],
    });
  }
  const datosBancarios = columnasDeCuentas(f.cuentasBancarias ?? []);
  for (const { clave, etiqueta } of COLUMNAS_CUENTAS_BANCARIAS) {
    if (!cols.has(clave)) continue;
    metricas.push({
      clave, etiqueta, valor: datosBancarios[clave] || '—', sub: '',
      colorHex: '#10b981', colorRgb: [16, 185, 129],
    });
  }
  if (cols.has('binance_nombre') || cols.has('binance_correo') || cols.has('binance_alias') || cols.has('binance_id') || cols.has('binance_trc20')) {
    metricas.push({
      clave: 'binance',
      etiqueta: 'DATOS BINANCE',
      valor: f.binance_correo || f.binance_id || f.binance_alias || f.binance_nombre || 'Sin registro',
      sub: f.binance_trc20 ? `TRC20: ${f.binance_trc20}` : (f.binance_id ? `ID: ${f.binance_id}` : 'Cuenta USDT'),
      colorHex: f.tiene_binance ? '#eab308' : '#94a3b8',
      colorRgb: f.tiene_binance ? [234, 179, 8] : [148, 163, 184],
    });
  }
  if (cols.has('trabajo_anterior')) {
    metricas.push({
      clave: 'trabajo_anterior',
      etiqueta: 'TRABAJO ANTERIOR',
      valor: f.trabajo_anterior || 'Sin experiencia previa',
      sub: 'Referencia laboral',
      colorHex: '#64748b',
      colorRgb: [100, 116, 139],
    });
  }

  // Fallback si ninguna columna típica de métricas fue marcada: Estatus o indicador sutil
  if (metricas.length === 0) {
    metricas.push({
      clave: 'estado',
      etiqueta: 'ESTATUS',
      valor: cols.has('estado_texto') ? f.estado_texto : '—',
      sub: cols.has('estado_texto') ? f.empresa_nombre : 'Columna no seleccionada',
      colorHex: f.activo ? '#10b981' : '#ef4444',
      colorRgb: f.activo ? [16, 185, 129] : [239, 68, 68],
    });
  }

  return metricas;
}

/* ───────────── Generación Dinámica de Tarjetas KPI de Cabecera ───────────── */

/**
 * Calcula hasta 4 tarjetas de resumen para la cabecera del reporte (en pantalla, PDF y Excel),
 * respondiendo ESTRICTAMENTE a las columnas seleccionadas por el usuario.
 */
export function calcularKpisCabeceraDinamicos(
  filas: FilaReportePersonal[],
  resumen: ResumenReportePersonal,
  columnasMarcadas: string[],
  ambito: AmbitoReportePersonal,
): TarjetaKpiDinamica[] {
  const cols = new Set(columnasMarcadas);
  const tarjetas: TarjetaKpiDinamica[] = [];

  // 0. Modo exclusivo Datos Binance: KPIs limpios sin sueldos
  if (ambito === 'datos_binance') {
    const conTrc = filas.filter((f) => !!f.binance_trc20).length;
    const conId = filas.filter((f) => !!f.binance_id).length;
    const conCorreo = filas.filter((f) => !!f.binance_correo).length;
    return [
      {
        id: 'total_binance',
        titulo: 'REGISTROS BINANCE',
        valor: `${filas.length} pers.`,
        sub: `${filas.filter((f) => f.tiene_binance).length} con datos cargados`,
        colorHex: '#eab308',
        colorRgb: [234, 179, 8],
      },
      {
        id: 'con_correo',
        titulo: 'CON CORREO',
        valor: `${conCorreo}`,
        sub: 'Correos Binance',
        colorHex: '#0ea5e9',
        colorRgb: [14, 165, 233],
      },
      {
        id: 'con_id',
        titulo: 'CON ID BINANCE',
        valor: `${conId}`,
        sub: 'IDs registrados',
        colorHex: '#22c55e',
        colorRgb: [34, 197, 94],
      },
      {
        id: 'con_trc20',
        titulo: 'CON TRC20',
        valor: `${conTrc}`,
        sub: 'Billeteras TRON',
        colorHex: '#a855f7',
        colorRgb: [168, 85, 247],
      },
    ];
  }

  // 1. Conteo de filas (Siempre presente)
  if (ambito === 'historico_cargos') {
    tarjetas.push({
      id: 'total_cargos',
      titulo: 'CAMBIOS DE CARGO',
      valor: `${filas.length} reg.`,
      sub: `${new Set(filas.map((f) => f.nombre_completo)).size} personas alcanzadas`,
      colorHex: '#ff8a00',
      colorRgb: [255, 138, 0],
    });
  } else if (ambito === 'historico_salarial') {
    tarjetas.push({
      id: 'total_sueldos',
      titulo: 'AJUSTES SALARIALES',
      valor: `${filas.length} reg.`,
      sub: `${new Set(filas.map((f) => f.nombre_completo)).size} trabajadores con historial`,
      colorHex: '#ff8a00',
      colorRgb: [255, 138, 0],
    });
  } else {
    tarjetas.push({
      id: 'total_personal',
      titulo: 'TOTAL PERSONAL',
      valor: `${resumen.totalPersonal} pers.`,
      sub: cols.has('estado_texto')
        ? `${resumen.totalActivos} activos · ${resumen.totalInactivos} inactivos`
        : 'Plantilla de nómina',
      colorHex: '#ff8a00',
      colorRgb: [255, 138, 0],
    });
  }

  // 2. Masa Salarial ($ USD) - SOLO SI se marcaron columnas de dinero/sueldo
  if (cols.has('sueldo_base') || cols.has('sueldo_anterior') || cols.has('variacion_sueldo_usd')) {
    tarjetas.push({
      id: 'masa_salarial',
      titulo: ambito === 'directorio' ? 'MASA SALARIAL ($)' : 'MONTO TOTAL ($)',
      valor: `$ ${resumen.masaSalarialTotalUsd.toLocaleString('es-VE', { minimumFractionDigits: 2 })}`,
      sub: `Promedio: $ ${resumen.sueldoPromedioUsd.toFixed(2)} USD`,
      colorHex: '#22c55e',
      colorRgb: [34, 197, 94],
    });
  }

  // 3. Variación de Sueldo (%) en histórico salarial
  if (ambito === 'historico_salarial' && (cols.has('variacion_sueldo_pct') || cols.has('variacion_sueldo_usd'))) {
    const aumentosValidos = filas.filter((f) => f.variacion_sueldo_pct != null && f.variacion_sueldo_pct > 0);
    const promPct = aumentosValidos.length > 0
      ? aumentosValidos.reduce((acc, f) => acc + (f.variacion_sueldo_pct || 0), 0) / aumentosValidos.length
      : 0;
    tarjetas.push({
      id: 'variacion_promedio',
      titulo: 'AUMENTO PROMEDIO',
      valor: `+${promPct.toFixed(1)}%`,
      sub: `${aumentosValidos.length} aumentos con incremento`,
      colorHex: '#10b981',
      colorRgb: [16, 185, 129],
    });
  }

  // 4. Antigüedad Promedio - SOLO SI se marcaron antigüedad o fecha de ingreso
  if (cols.has('antiguedad_texto') || cols.has('fecha_ingreso')) {
    tarjetas.push({
      id: 'antiguedad',
      titulo: 'ANTIGÜEDAD PROMEDIO',
      valor: `${resumen.antiguedadPromedioAnos.toFixed(1)} años`,
      sub: 'Permanencia media',
      colorHex: '#f59e0b',
      colorRgb: [245, 158, 11],
    });
  }

  // 5. Carga Familiar - SOLO SI se marcaron columnas de hijos o familia
  if (cols.has('hijos_texto') || cols.has('cantidad_hijos') || cols.has('nombres_hijos')) {
    tarjetas.push({
      id: 'carga_familiar',
      titulo: 'CARGA FAMILIAR',
      valor: `${resumen.conHijos} con hijos`,
      sub: `${resumen.totalHijosRegistrados} hijo(s) registrados`,
      colorHex: '#a855f7',
      colorRgb: [168, 85, 247],
    });
  }

  // 6. Edad Promedio - SOLO SI se marcó edad o fecha de nacimiento
  if ((cols.has('edad') || cols.has('fecha_nacimiento')) && tarjetas.length < 4) {
    tarjetas.push({
      id: 'edad',
      titulo: 'EDAD PROMEDIO',
      valor: resumen.edadPromedio !== null ? `${resumen.edadPromedio} años` : 'Sin registrar',
      sub: 'Demografía media',
      colorHex: '#06b6d4',
      colorRgb: [6, 182, 212],
    });
  }

  // 7. Departamentos Representados - Si se marcó departamento
  if (cols.has('departamento') && tarjetas.length < 4) {
    tarjetas.push({
      id: 'departamentos',
      titulo: 'DEPARTAMENTOS',
      valor: `${resumen.totalDepartamentos} áreas`,
      sub: resumen.topDepartamentos[0]?.nombre ? `Mayor: ${resumen.topDepartamentos[0].nombre}` : 'Áreas de trabajo',
      colorHex: '#3b82f6',
      colorRgb: [59, 130, 246],
    });
  }

  // 8. Distribución Género - Si se marcó género
  if (cols.has('genero_texto') && tarjetas.length < 4) {
    tarjetas.push({
      id: 'genero',
      titulo: 'GÉNERO',
      valor: `${resumen.totalHombres} H · ${resumen.totalMujeres} M`,
      sub: resumen.totalSinGenero > 0 ? `${resumen.totalSinGenero} sin indicar` : '100% clasificado',
      colorHex: '#ec4899',
      colorRgb: [236, 72, 153],
    });
  }

  // 9. Empresas / Nóminas - Si se marcó empresa
  if (cols.has('empresa') && tarjetas.length < 4) {
    tarjetas.push({
      id: 'empresa',
      titulo: 'NÓMINAS',
      valor: `${resumen.totalEmpresas} empresas`,
      sub: 'Grupo Golden Touch',
      colorHex: '#6366f1',
      colorRgb: [99, 102, 241],
    });
  }

  // Fallbacks sutiles si hay menos de 4 tarjetas porque el usuario desmarcó columnas
  if (tarjetas.length < 4 && !cols.has('sueldo_base') && ambito === 'directorio') {
    tarjetas.push({
      id: 'no_sueldo',
      titulo: 'SUELDOS ($)',
      valor: '—',
      sub: 'Columna no seleccionada',
      colorHex: '#64748b',
      colorRgb: [100, 116, 139],
    });
  }
  if (tarjetas.length < 4 && !cols.has('antiguedad_texto') && !cols.has('fecha_ingreso')) {
    tarjetas.push({
      id: 'no_antiguedad',
      titulo: 'ANTIGÜEDAD',
      valor: '—',
      sub: 'Columna no seleccionada',
      colorHex: '#64748b',
      colorRgb: [100, 116, 139],
    });
  }
  if (tarjetas.length < 4 && !cols.has('hijos_texto') && !cols.has('cantidad_hijos')) {
    tarjetas.push({
      id: 'no_familia',
      titulo: 'CARGA FAMILIAR',
      valor: '—',
      sub: 'Columna no seleccionada',
      colorHex: '#64748b',
      colorRgb: [100, 116, 139],
    });
  }

  return tarjetas.slice(0, 4);
}
