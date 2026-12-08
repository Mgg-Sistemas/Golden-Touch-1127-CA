export type AreaOperativaGt =
  | 'TODAS'
  | 'PEDIDOS_COMPRAS'
  | 'RETENCIONES_FISCAL'
  | 'ADMINISTRACION_DOCS'
  | 'INVENTARIO_RECEPCIONES'
  | 'COMBUSTIBLE_FLOTA'
  | 'PRODUCCION_ACOPIO'
  | 'RRHH_COCINA'
  | 'TESORERIA_TASAS'
  | 'SISTEMA_SEGURIDAD';

export interface AreaInfoGt {
  id: AreaOperativaGt;
  label: string;
  descripcion: string;
}

export const AREAS_OPERATIVAS_GT: AreaInfoGt[] = [
  { id: 'TODAS', label: 'Todo el sistema', descripcion: 'Todas las áreas de Golden Touch 1127, C.A.' },
  { id: 'PEDIDOS_COMPRAS', label: '🛒 Pedidos, Compras y Delivery', descripcion: 'SP, cotizaciones, aprobación, compra directa y delivery' },
  { id: 'RETENCIONES_FISCAL', label: '🧾 Retenciones y Libro Fiscal', descripcion: 'ISLR, ISAE, IVA, Buzón móvil, reintegros y SENIAT' },
  { id: 'ADMINISTRACION_DOCS', label: '💼 Administración y Documentos', descripcion: 'Carpetas fiscales, vencimientos, calendarios y parafiscales' },
  { id: 'INVENTARIO_RECEPCIONES', label: '📦 Inventario, Depósitos y Recepciones', descripcion: 'Inventario General, Mina, Reutilizables, Dañados y salidas' },
  { id: 'COMBUSTIBLE_FLOTA', label: '⛽ Combustible y Maquinaria', descripcion: 'Tanques, surtidor, mermas, horómetro y mantenimiento' },
  { id: 'PRODUCCION_ACOPIO', label: '⛏️ Producción y Acopio PERAMANAL', descripcion: 'Frentes, producción, casiterita y puente Los Pinos' },
  { id: 'RRHH_COCINA', label: '👥 RRHH, Carnet y Cocina', descripcion: 'Personal, nómina, carnet QR, asistencias y comidas' },
  { id: 'TESORERIA_TASAS', label: '🏦 Tesorería, Ventas y Tasas', descripcion: 'Cajas, bancos, tasa BCV, feriados SUDEBAN y conciliación' },
  { id: 'SISTEMA_SEGURIDAD', label: '⚙️ Sistema, Usuarios y Auditoría', descripcion: 'Accesos, huella, permisos, respaldo y auditoría inmutable' },
];

export interface PasoGuia {
  numero: number;
  titulo: string;
  detalle: string;
  boton?: string;
}

export interface GuiaPasoAPaso {
  id: string;
  titulo: string;
  area: AreaOperativaGt;
  rolRequerido: string;
  rutaMenu: string;
  rutaDirecta?: string;
  resumen: string;
  pasos: PasoGuia[];
  resultado: string;
  revertir: string;
  palabrasClave: string[];
}

export interface PreguntaFrecuente {
  id: string;
  pregunta: string;
  area: AreaOperativaGt;
  respuestaCorta: string;
  causaRaiz: string;
  accionSolucion: string;
  rutaRecomendada?: string;
  textoRuta?: string;
  palabrasClave: string[];
}
