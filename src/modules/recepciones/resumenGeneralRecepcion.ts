import { EMPRESA_NOMBRE } from '@/shared/lib/empresa';
import { nLecturas, pctFinalProc, promedioLote, tipoValido, totalesBigbags, type AnalisisRow, type BigbagRow, type HumedadFinalRow, type MineralLab, type RecepcionLab } from './recepciones.repository';

export const kgRecepcion = (n: number) => n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const procedenciaRecepcion = (nombre?: string | null) => nombre?.trim().toUpperCase() || 'PERAMANAL';

export interface ResumenProcedencia {
  nombre: string;
  recepciones: RecepcionLab[];
  recibido: number;
  humedo: number;
  seco: number;
  brutoHumedo: number;
  brutoSeco: number;
  bultosHum: number;
  bultosSec: number;
  tasas: number[];
  lecturas: number;
  tenor: number | null;
  humedad: number | null;
  tieneDatos: boolean;
}

export function resumirProcedencias(filas: RecepcionLab[], analisis: AnalisisRow[], humedad: HumedadFinalRow[], minerales: MineralLab[], catalogo: string[] = [], bigbags: BigbagRow[] = []): ResumenProcedencia[] {
  const pesajes = humedad.filter((h) => h.auto || h.procedencia?.trim());
  const conPeso = bigbags.filter((b) => b.peso_humedo != null || b.peso_seco != null);
  const nombres = new Set([...catalogo, ...filas.map((f) => f.procedencia), ...analisis.map((a) => a.procedencia), ...pesajes.map((h) => h.procedencia), ...conPeso.map((b) => b.procedencia)].map(procedenciaRecepcion));
  const mineralSn = minerales.find((m) => /^(sn|esta[nñ]o)\b/i.test(m.clave) || /^sn\b|esta[nñ]o/i.test(m.nombre));
  return [...nombres].sort((a, b) => a.localeCompare(b, 'es-VE', { numeric: true })).map((nombre) => {
    const recepciones = filas.filter((f) => procedenciaRecepcion(f.procedencia) === nombre);
    const lecturas = analisis.filter((a) => procedenciaRecepcion(a.procedencia) === nombre);
    const pesos = pesajes.filter((h) => procedenciaRecepcion(h.procedencia) === nombre);
    const recibido = recepciones.reduce((sum, f) => sum + Number(f.peso_kg || 0), 0);
    const bultos = conPeso.filter((b) => procedenciaRecepcion(b.procedencia) === nombre);
    const pesado = totalesBigbags(bultos);
    const humedo = bultos.length ? pesado.netoHumedo : pesos.reduce((sum, h) => sum + Number(h.neto_humedo || 0), 0);
    const seco = bultos.length ? pesado.netoSeco : pesos.reduce((sum, h) => sum + Number(h.peso_recogido || 0), 0);
    const bolsas = bultos.filter((b) => tipoValido(b.tipo) === 'bigbag');
    return {
      nombre, recepciones, recibido, humedo, seco, lecturas: lecturas.length,
      brutoHumedo: pesado.sumaHumedo, brutoSeco: pesado.sumaSeco,
      bultosHum: bolsas.filter((b) => b.peso_humedo != null).length,
      bultosSec: bolsas.filter((b) => b.peso_seco != null).length,
      tasas: [...new Set(recepciones.map((f) => Number(f.tasa)).filter((t) => t > 0))],
      tenor: mineralSn ? promedioLote(lecturas, mineralSn.clave, mineralSn.columnas === 'abc', nLecturas(mineralSn)) : null,
      humedad: seco > 0 ? pctFinalProc(humedo, seco) : null,
      tieneDatos: Boolean(recibido || humedo || seco || lecturas.length),
    };
  });
}

export function totalesRecepcion(filas: ResumenProcedencia[]) {
  return filas.reduce((t, f) => ({
    cantidad: t.cantidad + f.recepciones.length,
    recibido: t.recibido + f.recibido, humedo: t.humedo + f.humedo, seco: t.seco + f.seco,
  }), { cantidad: 0, recibido: 0, humedo: 0, seco: 0 });
}

export function whatsappResumenRecepcion(titulo: string, filas: ResumenProcedencia[], nota?: string | null, tasaFinal?: number | null) {
  const t = totalesRecepcion(filas);
  return [
    `📥 *${titulo}*`, '',
    `📦 *Recepciones:* ${t.cantidad}`,
    `⚖ *Total recibido:* ${kgRecepcion(t.recibido)} kg`,
    `💧 *Neto húmedo:* ${kgRecepcion(t.humedo)} kg`,
    `☀ *Neto seco:* ${kgRecepcion(t.seco)} kg`,
    ...(Number(tasaFinal) > 0 ? [`💵 *Tasa final:* USD ${kgRecepcion(Number(tasaFinal))}/kg`] : []),
    ...filas.flatMap((f) => [
      '', `🔹 *${f.nombre}*`,
      `${f.recepciones.length} recepciones · ${kgRecepcion(f.recibido)} kg recibidos · ${kgRecepcion(f.seco)} kg neto seco`,
      ...(f.bultosHum || f.bultosSec ? [`🧺 Big Bags pesados · húmedo ${f.bultosHum} · seco ${f.bultosSec}`] : []),
      ...(f.brutoHumedo || f.brutoSeco ? [`⚖ Peso bruto · húmedo ${kgRecepcion(f.brutoHumedo)} kg · seco ${kgRecepcion(f.brutoSeco)} kg`] : []),
      ...(f.tasas.length ? [`💵 Tasa de recepción · ${f.tasas.map((tasa) => `USD ${kgRecepcion(tasa)}/kg`).join(' · ')}`] : []),
      ...(f.lecturas ? [`🧪 ${f.lecturas} análisis${f.tenor == null ? '' : ` · Sn promedio ${kgRecepcion(f.tenor)} %`}`] : []),
      ...(f.humedad == null ? [] : [`💧 Humedad final ${kgRecepcion(f.humedad)} %`]),
    ]),
    ...(nota ? ['', `📝 *Nota:* ${nota}`] : []),
    '', `🏢 ${EMPRESA_NOMBRE}`,
  ].join('\n');
}

export function whatsappRecepcionIndividual(fila: RecepcionLab) {
  return [
    `📥 *RECEPCIÓN DE CASITERITA N.º ${fila.item} · RESUMEN*`, '',
    `🏷 *Procedencia:* ${procedenciaRecepcion(fila.procedencia)}`,
    `📅 *Fecha:* ${new Date(fila.fecha_hora).toLocaleString('es-VE', { timeZone: 'America/Caracas', dateStyle: 'short', timeStyle: 'short' })}`,
    `⚖ *Peso recibido:* ${kgRecepcion(Number(fila.peso_kg))} kg`,
    ...(Number(fila.tasa) > 0 ? [`💵 *Tasa de recepción:* USD ${kgRecepcion(Number(fila.tasa))}/kg`] : []),
    ...(fila.caja_numero ? [`📋 *Caja:* ${fila.caja_numero}`] : []),
    ...(fila.observacion ? [`📝 *Nota:* ${fila.observacion}`] : []),
    '', `🏢 ${EMPRESA_NOMBRE}`,
  ].join('\n');
}
