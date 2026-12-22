import { CargaModulo } from '@/shared/ui/CargaModulo';
import { FechaResumenRecepcion } from './FechaResumenRecepcion';
import { fechaRecepcionInput, fechaRecepcionIso, mostrarFechaRecepcion, type FechaResumenOrigen } from './fechaRecepcion';
import { numeroDocumentoRecepcion, numeroRecepcionActual, numeroRecepcionParaResumen } from './numeroRecepcion';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { descargarResumenRecepcionPdf, type ResumenRecepcionData } from './recepcionResumenPdf';
import { RecepcionGeneral, RecepcionWhatsapp } from './RecepcionGeneral';
import { resumirProcedencias, whatsappRecepcionIndividual, whatsappResumenRecepcion } from './resumenGeneralRecepcion';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Modal, ConfirmDialog } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { num } from '@/shared/lib/format';
import { useRealtime } from '@/shared/lib/useRealtime';
import { tasaActualAcopio } from '@/modules/acopio/caja.repository';
import { useSession } from '@/modules/auth/authStore';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import {
  listRecepciones, crearRecepcion, actualizarRecepcion, eliminarRecepcion,
  listAnalisis, crearAnalisis, actualizarAnalisisRow, eliminarAnalisis,
  listMinerales, addMineral, updateMineral, setMineralActivo,
  promElemento, promedioLote, nLecturas, LETRAS_LECTURA, labelLectura,
  listHumedadProv, crearHumedadProv, actualizarHumedadProv, eliminarHumedadProv,
  pctHumedadProv, mermaH2OProv, promedioHumedadProv,
  listHumedadFinal, mermaH2OFinal, pctHumedadFinal, mermaFinalProc, pctFinalProc,
  sincronizarHumedadFinalPorProcedencia, listProcedenciasConocidas,
  listProcedencias, crearProcedencia, renombrarProcedencia, eliminarProcedencia, type ProcedenciaRow,
  listBigbags, listBigbagsActivos, crearBigbag, actualizarBigbag, eliminarBigbag, totalesBigbags,
  TARA_TIPO, TIPO_LABEL, TIPO_SINGULAR, tipoValido, type TipoPesaje,
  guardarPesada, listPesadas, recomputarPesada, actualizarPesada, eliminarPesada,
  listConciliaciones, crearConciliacion, actualizarConciliacion, eliminarConciliacion, calcConciliacion,
  listTotales, crearTotales, actualizarTotales, eliminarTotales, calcTotales,
  listCierres, cerrarRecepcion, eliminarCierre, reabrirCierre, cierreTienePesosEnFoto,
  type RecepcionLab, type AnalisisRow, type AnalisisElemento, type AnalisisLab, type MineralLab,
  type HumedadProvRow, type HumedadFinalRow, type BigbagRow, type PesadaRow,
  type Conciliacion, type ConciliacionCentro, type TotalesDoc, type TotalCentro,
  type CierreRecepcion,
} from './recepciones.repository';

/** ISO → valor de <input type="datetime-local"> (hora local). */
function isoToLocal(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const off = d.getTimezoneOffset();
  const local = new Date(d.getTime() - off * 60000);
  return local.toISOString().slice(0, 16);
}
/** Valor de <input datetime-local> → ISO. */
function localToIso(v: string): string {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}
const fmt = (n: number | null | undefined) => (n == null ? '—' : Number(n).toLocaleString('es-VE', { maximumFractionDigits: 2 }));
/** Ley del mineral en porcentaje (2 decimales). */
const fmtPct = (n: number | null | undefined) =>
  (n == null ? '—' : `${Number(n).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`);
/** Humedad en porcentaje (2 decimales). */
const fmtH = (n: number | null | undefined) =>
  (n == null ? '—' : `${Number(n).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`);


export function RecepcionesPage() {
  const { user } = useSession();
  const { can, appUser } = usePermissions();
  const canWrite = can('recepciones', 'escritura');
  const actor = user?.email ?? 'sistema';
  const actorName = appUser?.nombre ?? null;

  const [filas, setFilas] = useState<RecepcionLab[]>([]);       // tabla de arriba (kg por cierre)
  const [analisis, setAnalisis] = useState<AnalisisRow[]>([]);  // tabla de abajo (análisis químicos)
  const [minerales, setMinerales] = useState<MineralLab[]>([]);
  const [humProv, setHumProv] = useState<HumedadProvRow[]>([]); // humedad provisional
  const [humFin, setHumFin] = useState<HumedadFinalRow[]>([]);  // humedad final
  const [concils, setConcils] = useState<Conciliacion[]>([]);   // conciliaciones (para Resúmenes)
  const [tots, setTots] = useState<TotalesDoc[]>([]);           // totales (Fe estéril)
  const [pesadasList, setPesadasList] = useState<PesadaRow[]>([]); // pesadas (bigbags)
  const [loading, setLoading] = useState(true);
  const [creando, setCreando] = useState(false);
  const [anadiendo, setAnadiendo] = useState(false);
  const [guardandoLab, setGuardandoLab] = useState(false);
  const [addProv, setAddProv] = useState(false);
  const [aBorrar, setABorrar] = useState<RecepcionLab | null>(null);
  const [anaBorrar, setAnaBorrar] = useState<AnalisisRow | null>(null);
  const [provBorrar, setProvBorrar] = useState<HumedadProvRow | null>(null);
  const [config, setConfig] = useState(false);
  const [pesos, setPesos] = useState(false);
  const [procCat, setProcCat] = useState(false);
  // Análisis por procedencia: catálogo + procedencia seleccionada (pestaña).
  const [catProc, setCatProc] = useState<ProcedenciaRow[]>([]);
  const [procAnaSel, setProcAnaSel] = useState('PERAMANAL');
  const [resumenOpen, setResumenOpen] = useState(false);
  const [generalOpen, setGeneralOpen] = useState(false);
  const [mensajeWhatsapp, setMensajeWhatsapp] = useState<string | null>(null);
  const [bigbagsActivos, setBigbagsActivos] = useState<BigbagRow[]>([]);
  const [concilOpen, setConcilOpen] = useState(false);
  const [totalesOpen, setTotalesOpen] = useState(false);
  const [cierresOpen, setCierresOpen] = useState(false);
  // Tasa actual del centro de acopio (fallback para Totales cuando la recepción no la trae).
  const [tasaAcopioLive, setTasaAcopioLive] = useState(0);
  useEffect(() => { tasaActualAcopio().then(setTasaAcopioLive).catch(() => setTasaAcopioLive(0)); }, []);

  // Espejo del análisis para leer el estado vigente desde onBlur sin closures viejos.
  const analisisRef = useRef<AnalisisRow[]>([]);
  analisisRef.current = analisis;

  const reload = useCallback(async () => {
    try {
      const [recs, anas, mins, hp, hf, cons, tt, pes, cproc, bigbags] = await Promise.all([
        listRecepciones(), listAnalisis(), listMinerales(true), listHumedadProv(), listHumedadFinal(),
        listConciliaciones(), listTotales(), listPesadas(), listProcedencias(), listBigbagsActivos(),
      ]);
      setFilas(recs); setAnalisis(anas); setMinerales(mins); setHumProv(hp); setHumFin(hf);
      setConcils(cons); setTots(tt); setPesadasList(pes); setCatProc(cproc);
      setBigbagsActivos(bigbags);
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudieron cargar las recepciones', 'error'); }
  }, []);

  useEffect(() => {
    let cancel = false;
    setLoading(true);
    reload().finally(() => { if (!cancel) setLoading(false); });
    return () => { cancel = true; };
  }, [reload]);

  useRealtime(['recepciones_lab', 'recepciones_analisis', 'recepciones_minerales', 'recepciones_humedad_prov', 'recepciones_humedad_final', 'recepciones_conciliaciones', 'recepciones_totales', 'recepciones_pesadas', 'recepciones_bigbags', 'recepciones_procedencias'], () => { void reload(); });

  // La Humedad Final se alimenta de los BIG BAGS por procedencia. El modal de pesos ya
  // sincroniza al editar, pero lo aseguramos también aquí: ante CUALQUIER cambio de bigbags
  // o pesadas (venga de donde venga, incluido otro usuario o al reabrir/restaurar) se
  // recalcula la Humedad Final. Loop-safe: el sync SOLO escribe en recepciones_humedad_final
  // (no en bigbags/pesadas), así que esta suscripción nunca se auto-dispara.
  const sincronizarHF = useCallback(async () => {
    try { await sincronizarHumedadFinalPorProcedencia({ actor, actorName }); } catch { /* la realtime refresca igual */ }
  }, [actor, actorName]);
  useEffect(() => { void sincronizarHF(); }, [sincronizarHF]);
  useRealtime(['recepciones_bigbags', 'recepciones_pesadas'], () => { void sincronizarHF(); });

  /* ── Resumen «hoja de recepción» (Resúmenes → PDF): toma los datos ya cargados
     (recepción/pesadas, conciliación, humedad, Fe y análisis) y arma la hoja clásica.
     Agregado sobre la recepción de trabajo actual. ── */
  const numeroActual = numeroRecepcionActual(concils, tots);
  const conciliacionResumen = concils.find((c) => c.numero === numeroActual);
  const totalesResumen = tots.find((t) => t.numero === numeroActual);
  const fechaOrigen: FechaResumenOrigen | null =
    conciliacionResumen ? { tipo: 'conciliacion', id: conciliacionResumen.id, fecha: conciliacionResumen.fecha }
      : totalesResumen ? { tipo: 'totales', id: totalesResumen.id, fecha: totalesResumen.fecha }
        : filas[0] ? { tipo: 'recepcion', id: filas[0].id, fecha: filas[0].fecha_hora } : null;
  const resumen = useMemo<ResumenRecepcionData>(() => {
    const r2 = (n: number) => Math.round(n * 100) / 100;
    const toN = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    const concil = concils.find((c) => c.numero === numeroActual) ?? null;              // conciliación más reciente
    const tot = tots.find((t) => t.numero === numeroActual) ?? null;                    // totales (Fe estéril)
    // Kg recibidos por Ops: el peso total conciliado, o la suma de las recepciones.
    const kgRecibidos = concil ? toN(concil.peso_kg_total) : filas.reduce((a, f) => a + toN(f.peso_kg), 0);
    const kgCentroAcopio = concil ? toN(concil.reportado) : kgRecibidos;
    const mermaNoLlego = concil ? toN(concil.no_llego) : 0;
    const pctNoLlego = concil ? toN(concil.porcentaje) : 0;
    // Merma humedad: % promedio del lote provisional aplicado a lo recibido.
    const humPct = promedioHumedadProv(humProv) ?? 0;
    const mermaHumedad = r2(kgRecibidos * humPct / 100);
    const kgSecos = r2(kgRecibidos - mermaHumedad);
    // Merma Fe: del documento de Totales (fe_esteril), tomada como merma.
    const mermaFe = tot ? Math.abs(toN(tot.fe_esteril)) : 0;
    const pctFe = kgSecos > 0 ? r2((mermaFe / kgSecos) * 100) : 0;
    const kgFinales = r2(kgSecos - mermaFe);
    // Tenor Sn: mineral Sn/casiterita, promedio del lote por cada lectura (A/B/C…).
    const snMin = minerales.find((m) => /sn|casiter|esta[nñ]o/i.test(m.nombre) || /sn|casiter/i.test(m.clave)) ?? minerales[0] ?? null;
    let tenores: number[] = [];
    let tenorProm = 0;
    if (snMin) {
      const esAbc = snMin.columnas === 'abc';
      if (esAbc) {
        const nl = nLecturas(snMin);
        tenores = LETRAS_LECTURA.slice(0, nl).map((L) => {
          const vals = analisis
            .map((row) => { const el = row.analisis?.[snMin.clave]; return el && typeof el === 'object' ? Number((el as AnalisisElemento)[L]) : NaN; })
            .filter((x) => Number.isFinite(x));
          return vals.length ? r2(vals.reduce((a, b) => a + b, 0) / vals.length) : NaN;
        }).filter((x) => Number.isFinite(x)) as number[];
      }
      tenorProm = promedioLote(analisis, snMin.clave, esAbc, nLecturas(snMin)) ?? (tenores.length ? r2(tenores.reduce((a, b) => a + b, 0) / tenores.length) : 0);
    }
    const kgNetoSn = r2(kgFinales * tenorProm / 100);
    // Encabezado: N° y fecha de la conciliación (o de la recepción más antigua).
    const numero = numeroActual ? String(numeroActual) : (filas[0] ? String(filas[0].item) : '');
    const fechaBase = concil?.fecha ?? tot?.fecha ?? filas[0]?.fecha_hora ?? new Date().toISOString();
    const fecha = mostrarFechaRecepcion(fechaBase);
    const procedencia = (concil?.centros?.map((c) => c.nombre).filter(Boolean).join(' · ')) || filas[0]?.procedencia || 'PERAMANAL';
    const nBigbags = pesadasList.reduce((a, p) => a + toN(p.n_bigbags), 0);
    return {
      numero, fecha, procedencia,
      obsBolsas: `Cantidad de bolsas: ${concil ? toN(concil.kg_bolsas) : 0}`,
      obsBigbags: nBigbags > 0 ? `se recepcionó en ${nBigbags} big bags` : '',
      kgCentroAcopio, mermaNoLlego, pctNoLlego, kgRecibidos,
      mermaHumedad, pctHumedad: humPct, kgSecos, mermaFe, pctFe, kgFinales,
      tenores, tenorProm, kgNetoSn,
      desgloseProc: humFin.filter((h) => h.auto).map((h) => ({
        procedencia: h.procedencia || '—',
        netoHumedo: toN(h.neto_humedo),
        recogido: toN(h.peso_recogido),
        merma: mermaFinalProc(h.neto_humedo ?? null, h.peso_recogido) ?? 0,
        pct: pctFinalProc(h.neto_humedo ?? null, h.peso_recogido) ?? 0,
      })),
    };
  }, [concils, tots, filas, humProv, minerales, analisis, pesadasList, humFin, numeroActual]);

  /* ── Tabla de arriba: recepciones (kg) ── */
  async function guardarCampo(id: string, patch: Parameters<typeof actualizarRecepcion>[1]) {
    try { await actualizarRecepcion(id, patch); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo guardar', 'error'); void reload(); }
  }
  async function nueva() {
    setCreando(true);
    try { await crearRecepcion({ actor, actorName }); await reload(); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo crear la recepción', 'error'); }
    finally { setCreando(false); }
  }
  async function borrar(f: RecepcionLab) {
    try { await eliminarRecepcion(f.id); setFilas((prev) => prev.filter((x) => x.id !== f.id)); toast('Recepción eliminada', 'success'); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo eliminar', 'error'); }
    finally { setABorrar(null); }
  }

  /* ── Tabla de abajo: análisis químicos (independiente) ── */
  function setCeldaAbc(id: string, key: string, sub: string, value: string) {
    setAnalisis((prev) => prev.map((r) => {
      if (r.id !== id) return r;
      const prevEl = (r.analisis?.[key] && typeof r.analisis[key] === 'object') ? r.analisis[key] as AnalisisElemento : {};
      const el: AnalisisElemento = { ...prevEl, [sub]: value === '' ? null : Number(value) };
      return { ...r, analisis: { ...r.analisis, [key]: el } };
    }));
  }
  function setCeldaUnica(id: string, key: string, value: string) {
    setAnalisis((prev) => prev.map((r) => (r.id === id ? { ...r, analisis: { ...r.analisis, [key]: value === '' ? null : Number(value) } } : r)));
  }
  async function guardarAnalisis(id: string) {
    const row = analisisRef.current.find((r) => r.id === id);
    if (!row) return;
    try { await actualizarAnalisisRow(id, { analisis: row.analisis }); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo guardar el análisis', 'error'); void reload(); }
  }
  // Guarda de una vez TODOS los análisis cargados (sin borrar lo recién ingresado).
  async function guardarTodoLab() {
    setGuardandoLab(true);
    try {
      for (const row of analisisRef.current) await actualizarAnalisisRow(row.id, { analisis: row.analisis });
      toast('Datos de laboratorio guardados', 'success');
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudieron guardar los datos', 'error'); void reload(); }
    finally { setGuardandoLab(false); }
  }
  async function nuevoAnalisis() {
    setAnadiendo(true);
    try { await crearAnalisis({ actor, actorName, procedencia: procSel }); await reload(); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo añadir el análisis', 'error'); }
    finally { setAnadiendo(false); }
  }
  async function borrarAnalisis(r: AnalisisRow) {
    try { await eliminarAnalisis(r.id); setAnalisis((prev) => prev.filter((x) => x.id !== r.id)); toast('Análisis eliminado', 'success'); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo eliminar', 'error'); }
    finally { setAnaBorrar(null); }
  }

  /* ── Humedad Provisional ── */
  async function nuevaProv() {
    setAddProv(true);
    try { await crearHumedadProv({ actor, actorName }); await reload(); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo agregar la fila', 'error'); }
    finally { setAddProv(false); }
  }
  async function guardarProv(id: string, patch: Parameters<typeof actualizarHumedadProv>[1]) {
    try { await actualizarHumedadProv(id, patch); await reload(); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo guardar', 'error'); void reload(); }
  }
  async function borrarProv(r: HumedadProvRow) {
    try { await eliminarHumedadProv(r.id); setHumProv((prev) => prev.filter((x) => x.id !== r.id)); toast('Fila eliminada', 'success'); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo eliminar', 'error'); }
    finally { setProvBorrar(null); }
  }

  /* ── Humedad Final: automática, una fila por procedencia (desde los pesos). ── */

  const pesoTotal = filas.reduce((a, f) => a + (Number(f.peso_kg) || 0), 0);
  // Tasa del centro de acopio para los Totales: la guardada en el cierre (recepción) o,
  // si no hay (recepciones previas a la columna), la tasa ACTUAL del acopio en vivo.
  const tasaRecep = [...filas].reverse().find((f) => f.tasa != null)?.tasa ?? null;
  const cajaTasa = tasaRecep ?? tasaAcopioLive;

  // Humedad provisional: promedio del lote (%) y merma total (suma).
  const provPctLote = promedioHumedadProv(humProv);
  const provMermaTotal = humProv.reduce((a, r) => a + (mermaH2OProv(r) ?? 0), 0);
  // Humedad final POR PROCEDENCIA (auto desde pesos): Merma = Neto húmedo − Peso seco final;
  // % Humedad final = Merma / Neto húmedo × 100. (Filas antiguas manuales: base = Peso KG.)
  const finRecogidoTotal = humFin.reduce((a, r) => a + (Number(r.peso_recogido) || 0), 0);
  const finNetoHumedoTotal = humFin.reduce((a, r) => a + (Number(r.neto_humedo) || 0), 0);
  const mermaFinDe = (r: HumedadFinalRow) => (r.auto ? mermaFinalProc(r.neto_humedo ?? null, r.peso_recogido) : mermaH2OFinal(pesoTotal, r.peso_recogido));
  const finMermaTotal = humFin.reduce((a, r) => a + (mermaFinDe(r) ?? 0), 0);
  const finPctLote = finNetoHumedoTotal > 0 ? (finMermaTotal / finNetoHumedoTotal) * 100 : null;
  // Desglose por procedencia para Totales: PESO (Kg) NETO HÚMEDO de cada procedencia
  // (el peso húmedo recepcionado, no el seco recogido), de las filas auto de Humedad Final.
  const desgloseProc = humFin.filter((r) => r.auto).map((r) => ({ procedencia: (r.procedencia || '—'), neto: Number(r.neto_humedo) || 0 }));
  // Para la CONCILIACIÓN se usa el PESO HÚMEDO TOTAL RECEPCIONADO (BRUTO, «Peso Kgs Total»):
  // es el peso tal como llegó (SIN restar la merma de humedad), igual que en los libros
  // (faltante = Peso Kg total − reportado por el centro). Desglose por procedencia = suma de
  // los pesos (peso_kg) de las recepciones de cada procedencia (suma = pesoTotal).
  const desgloseProcHumedo = (() => {
    const m = new Map<string, number>();
    for (const f of filas) { const p = (f.procedencia || '—'); m.set(p, (m.get(p) || 0) + (Number(f.peso_kg) || 0)); }
    return [...m].map(([procedencia, neto]) => ({ procedencia, neto }));
  })();

  // Análisis por procedencia: pestañas (catálogo + las presentes en los análisis) y la
  // procedencia efectiva seleccionada; solo se muestran/editan los análisis de esa procedencia.
  const procTabs = (() => {
    const s = new Set<string>();
    for (const p of catProc) { const nb = p.nombre.trim().toUpperCase(); if (nb) s.add(nb); }
    for (const a of analisis) s.add(a.procedencia?.trim().toUpperCase() || 'PERAMANAL');
    if (!s.size) s.add('PERAMANAL');
    return [...s].sort((a, b) => a.localeCompare(b, 'es-VE'));
  })();
  const procSel = procTabs.includes(procAnaSel) ? procAnaSel : (procTabs[0] ?? 'PERAMANAL');
  const analisisProc = analisis.filter((a) => (a.procedencia?.trim().toUpperCase() || 'PERAMANAL') === procSel);

  /**
   * Renderiza UN mineral como bloque vertical (tipo columna): título arriba y, debajo,
   * una mini-tabla con una fila por N° Análisis y las casillas A, B, C, D… (las que tenga
   * configuradas) + Prom. (= promedio de las casillas con dato). Pie con Promedio del lote.
   */
  function mineralBlock(m: MineralLab) {
    const abc = m.columnas === 'abc';
    const n = nLecturas(m);
    const letras = LETRAS_LECTURA.slice(0, n);
    const pl = promedioLote(analisisProc, m.clave, abc, n);
    return (
      <div key={m.id} className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: '.6rem', borderTop: `3px solid ${m.color || '#888'}` }}>
        <div style={{ fontWeight: 700, textAlign: 'center', padding: '.4rem .6rem', borderBottom: '1px solid var(--border, #2a2f3a)' }}>
          {m.nombre}{m.subtitulo ? <div className="muted" style={{ fontSize: '.66rem', fontWeight: 600 }}>{m.subtitulo}</div> : null}
        </div>
        <div className="table-wrap" style={{ overflowX: 'auto' }}>
          <table className="table" style={{ fontSize: '.8rem', whiteSpace: 'nowrap' }}>
            <thead>
              <tr>
                <th>N°</th>
                {abc && letras.map((L, i) => <th key={L} className="num">{labelLectura(i)}</th>)}
                <th className="num">Prom.</th>
              </tr>
            </thead>
            <tbody>
              {!analisisProc.length && (
                <tr><td colSpan={abc ? n + 2 : 2} className="muted" style={{ textAlign: 'center' }}>Sin análisis.</td></tr>
              )}
              {analisisProc.map((r) => {
                const prom = promElemento(r.analisis, m.clave, abc, n);
                const el = (r.analisis?.[m.clave] && typeof r.analisis[m.clave] === 'object') ? r.analisis[m.clave] as AnalisisElemento : {};
                const valUnica = (typeof r.analisis?.[m.clave] === 'number') ? r.analisis[m.clave] as number : '';
                return (
                  <tr key={r.id}>
                    <td className="mono" style={{ fontWeight: 700 }}>{r.n_analisis ?? '—'}</td>
                    {abc
                      ? letras.map((L) => (
                          <td key={L} className="num">
                            <input className="input mono" type="number" step="any" value={(el[L] ?? '') as number | ''} disabled={!canWrite}
                              onChange={(ev) => setCeldaAbc(r.id, m.clave, L, ev.target.value)} onBlur={() => void guardarAnalisis(r.id)}
                              style={{ width: '100%', minWidth: 96, textAlign: 'right' }} />
                          </td>
                        ))
                      : (
                          <td className="num">
                            <input className="input mono" type="number" step="any" value={valUnica ?? ''} disabled={!canWrite}
                              onChange={(ev) => setCeldaUnica(r.id, m.clave, ev.target.value)} onBlur={() => void guardarAnalisis(r.id)}
                              style={{ width: '100%', minWidth: 110, textAlign: 'right' }} />
                          </td>
                        )}
                    {abc && <td className="mono" style={{ fontWeight: 800, color: 'var(--primary-3)', textAlign: 'center' }}>{prom == null ? '—' : fmtPct(prom)}</td>}
                  </tr>
                );
              })}
            </tbody>
            {analisisProc.length > 0 && (
              <tfoot>
                <tr style={{ fontWeight: 800 }}>
                  <td colSpan={abc ? n + 2 : 2} style={{ textAlign: 'center' }}>
                    Promedio del lote <span className="mono" style={{ color: 'var(--primary-3)', marginLeft: '.35rem' }}>{pl == null ? '—' : fmtPct(pl)}</span>
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    );
  }

  /** Barra superior: gestiona los N° de análisis (editar el número y eliminar la fila). */
  function barraAnalisis() {
    return (
      <div className="card" style={{ padding: '.5rem .75rem', marginBottom: '.6rem' }}>
        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="muted" style={{ fontSize: '.78rem', fontWeight: 700 }}>Análisis de {procSel}:</span>
          {!analisisProc.length && <span className="muted" style={{ fontSize: '.78rem' }}>Ninguno. Usa «＋ Añadir valores».</span>}
          {analisisProc.map((r) => (
            <span key={r.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '.25rem', border: '1px solid var(--border, #2a2f3a)', borderRadius: 8, padding: '.1rem .35rem' }}>
              <span className="muted" style={{ fontSize: '.72rem' }}>N°</span>
              <input className="input mono" type="number" min={1} defaultValue={r.n_analisis ?? ''} disabled={!canWrite}
                onBlur={(e) => { const raw = e.target.value; const v = raw === '' ? null : Math.max(1, Math.round(Number(raw) || 1)); if (v !== r.n_analisis) void actualizarAnalisisRow(r.id, { n_analisis: v }).catch(() => void reload()); }}
                style={{ width: 56, textAlign: 'right' }} />
              <span className="muted" style={{ fontSize: '.72rem' }}>#</span>
              <input className="input" defaultValue={r.muestras ?? ''} disabled={!canWrite}
                onBlur={(e) => { const v = e.target.value.trim(); if (v !== (r.muestras ?? '')) void actualizarAnalisisRow(r.id, { muestras: v || null }).catch(() => void reload()); }}
                placeholder="34, 34, 645" title="N° de muestras/sobres (separados por coma)" style={{ width: 120 }} />
              {canWrite && <button className="btn btn-sm btn-ghost" title="Eliminar este análisis" onClick={() => setAnaBorrar(r)}>🗑</button>}
            </span>
          ))}
        </div>
      </div>
    );
  }

  // La tabla del laboratorio se muestra EN COLUMNA (cada mineral apilado uno bajo otro),
  // 5 de un lado y 5 del otro, para ver mejor los resultados sin scroll horizontal.
  const mitad = Math.ceil(minerales.length / 2);
  const colIzq = minerales.slice(0, mitad);
  const colDer = minerales.slice(mitad);
  const resumenGeneral = useMemo(() => resumirProcedencias(filas, analisis, humFin, minerales, catProc.map((p) => p.nombre), bigbagsActivos), [filas, analisis, humFin, minerales, catProc, bigbagsActivos]);

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.75rem', flexWrap: 'wrap', marginBottom: '.75rem' }}>
        <div>
          <h1 style={{ margin: 0 }}>📋 Recepciones</h1>
          <p className="muted hint" style={{ margin: '.2rem 0 0', fontSize: '.85rem' }}>
            Cada cierre de caja del Centro de Acopio genera una recepción con el saldo de KG de casiterita.
            El laboratorio carga aparte el análisis químico. <strong>No entra al inventario al cerrar la caja.</strong>
          </p>
        </div>
        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
          <button className="btn btn-ghost" onClick={() => setProcCat(true)} title="Catálogo de procedencias (agregar, renombrar, borrar)">
            🏷 Procedencias
          </button>
          <button className="btn btn-ghost" onClick={() => setPesos(true)} title="Pesos de bigbags (húmedos y secos)">
            ⚖ Añadir pesos
          </button>
          {canWrite && (
            <button className="btn btn-primary" onClick={() => void nueva()} disabled={creando}>
              {creando ? 'Creando…' : '＋ Nueva recepción'}
            </button>
          )}
        </div>
      </div>

      {/* Secciones (a definir): Conciliación · Totales · Resúmenes */}
      <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
        {([
          { key: 'conciliacion', label: '🔗 Conciliación' },
          { key: 'totales', label: '🧮 Totales' },
          { key: 'resumenes', label: '📊 Resúmenes' },
        ] as const).map((b) => (
          <button key={b.key} className="btn btn-primary"
            onClick={() => { if (b.key === 'conciliacion') setConcilOpen(true); else if (b.key === 'totales') setTotalesOpen(true); else setResumenOpen(true); }}>
            {b.label}
          </button>
        ))}
        <button className="btn btn-primary" onClick={() => setCierresOpen(true)} title="Ver el histórico de recepciones cerradas (con todos los detalles)">
          📚 Histórico de recepciones
        </button>
        <button className="btn btn-ghost" onClick={() => setGeneralOpen(true)} disabled={loading}>📥 Recepción General</button>
        <button className="btn" style={{ background: '#334155', color: '#fff', border: 'none' }} onClick={() => setCierresOpen(true)} title="Cerrar la recepción y guardar todo en el histórico">
          🔒 Cerrar recepción
        </button>
      </div>

      {resumenOpen && (
        <ResumenRecepcionModal resumen={resumen} fechaOrigen={fechaOrigen} canWrite={canWrite} onSaved={reload} onClose={() => setResumenOpen(false)} />
      )}
      {generalOpen && (
        <RecepcionGeneral
          filas={resumenGeneral}
          numero={numeroRecepcionParaResumen(concils, tots)}
          canWrite={canWrite}
          actor={actor}
          actorName={actorName}
          onReabierta={() => void reload()}
          onClose={() => setGeneralOpen(false)}
        />
      )}
      {mensajeWhatsapp && <RecepcionWhatsapp texto={mensajeWhatsapp} onClose={() => setMensajeWhatsapp(null)} />}

      {concilOpen && <ConciliacionModal numeroActual={numeroActual} onSaved={reload} canWrite={canWrite} actor={actor} actorName={actorName} pesoTotal={pesoTotal} pesoHumedoRecep={pesoTotal} desgloseProc={desgloseProcHumedo} onClose={() => setConcilOpen(false)} />}
      {totalesOpen && <TotalesModal numeroActual={numeroActual} onSaved={reload} canWrite={canWrite} actor={actor} actorName={actorName} pesoTotal={pesoTotal} netoHumedoTotal={finNetoHumedoTotal} desgloseProc={desgloseProc} cajaTasa={cajaTasa} mermaProvTotal={provMermaTotal} mermaFinalTotal={finMermaTotal} onClose={() => setTotalesOpen(false)} />}
      {cierresOpen && <CierresModal numeroActual={numeroActual} canWrite={canWrite} actor={actor} actorName={actorName} onCerrado={() => void reload()} onClose={() => setCierresOpen(false)} />}

      {loading ? (
        <CargaModulo tipo="tabla" etiqueta={"Cargando recepciones…"} />
      ) : (
        <>
          {/* ───────── Tabla 1: Recepciones (kg) ───────── */}
          <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: '1.25rem' }}>
            <div className="card-title" style={{ padding: '.6rem .85rem' }}>
              <span>Recepciones</span>
              <span className="muted mono">{num(filas.length)} recepción(es)</span>
            </div>
            {!filas.length ? (
              <EmptyState message="Aún no hay recepciones. Se crean al cerrar la caja del Centro de Acopio, o con «Nueva recepción»." icon="📋" />
            ) : (
            <div className="table-wrap" style={{ overflowX: 'auto' }}>
              <table className="table" style={{ fontSize: '.85rem' }}>
                <thead>
                  <tr>
                    <th>Ítem</th><th>Fecha y hora</th><th className="num">Peso KG</th><th>Procedencia</th><th>Resumen</th>{canWrite && <th></th>}
                  </tr>
                </thead>
                <tbody>
                  {filas.map((f) => (
                    <tr key={f.id}>
                      <td className="num">
                        <input className="input mono" type="number" min={1} defaultValue={f.item} disabled={!canWrite}
                          onBlur={(e) => { const v = Math.max(1, Math.round(Number(e.target.value) || 1)); if (v !== f.item) void guardarCampo(f.id, { item: v }); }}
                          style={{ width: 64, textAlign: 'right' }} />
                      </td>
                      <td>
                        <input className="input" type="datetime-local" defaultValue={isoToLocal(f.fecha_hora)} disabled={!canWrite}
                          onBlur={(e) => { if (e.target.value) void guardarCampo(f.id, { fecha_hora: localToIso(e.target.value) }); }}
                          style={{ width: 200 }} />
                      </td>
                      <td className="num">
                        <input className="input mono" type="number" min={0} step="any" defaultValue={f.peso_kg} disabled={!canWrite}
                          onBlur={(e) => { const v = Math.round(Math.max(0, Number(e.target.value) || 0) * 100) / 100; if (v !== Number(e.target.value)) e.target.value = String(v); if (v !== Number(f.peso_kg)) void guardarCampo(f.id, { peso_kg: v }); }}
                          style={{ width: 180, minWidth: 160, textAlign: 'right' }} />
                      </td>
                      <td>
                        <input className="input" defaultValue={f.procedencia} disabled={!canWrite}
                          onBlur={(e) => { const v = e.target.value.trim() || 'PERAMANAL'; if (v !== f.procedencia) void guardarCampo(f.id, { procedencia: v }); }}
                          style={{ width: 200 }} />
                      </td>
                      <td><button className="btn btn-sm btn-ghost" onClick={() => setMensajeWhatsapp(whatsappRecepcionIndividual(f))}>WhatsApp</button></td>
                      {canWrite && <td><button className="btn btn-sm btn-ghost" title="Eliminar recepción" onClick={() => setABorrar(f)}>🗑</button></td>}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ fontWeight: 700 }}>
                    <td colSpan={2} style={{ textAlign: 'right' }}>Total</td>
                    <td className="num mono">{fmt(pesoTotal)}</td>
                    <td colSpan={canWrite ? 3 : 2}></td>
                  </tr>
                </tfoot>
              </table>
            </div>
            )}
          </div>

          {/* ───────── Tabla 2: RECEPCIÓN GLOBAL LABORATORIO (análisis químicos, independientes) ───────── */}
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            {/* `card-title` no pinta nada: es la clase que en teléfono le da
                `flex-wrap: wrap` a la fila. Sin eso, los dos botones laterales
                se quedan con todo el ancho y el título del medio queda
                exprimido contra el borde. */}
            <div className="card-title" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.5rem', padding: '.55rem .85rem', borderBottom: '1px solid var(--border, #2a2f3a)' }}>
              <div style={{ minWidth: 150 }}>
                {canWrite && (
                  <button className="btn btn-sm btn-ghost" onClick={() => setConfig(true)} title="Agregar, editar u ocultar los minerales (columnas) del análisis">
                    ⚙ Configurar minerales
                  </button>
                )}
              </div>
              <div style={{ textAlign: 'center', flex: 1 }}>
                <div style={{ fontWeight: 700, letterSpacing: '.04em' }}>RECEPCIÓN GLOBAL LABORATORIO</div>
                <div className="muted" style={{ fontSize: '.72rem' }}>Todos los valores de minerales son leyes en porcentaje (%)</div>
              </div>
              <div style={{ minWidth: 150, textAlign: 'right', display: 'flex', gap: '.4rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                {canWrite && analisis.length > 0 && (
                  <button className="btn btn-sm btn-ghost" onClick={() => void guardarTodoLab()} disabled={guardandoLab}
                    title="Guardar todos los datos de laboratorio cargados">
                    {guardandoLab ? 'Guardando…' : '💾 Guardar datos'}
                  </button>
                )}
                {canWrite && (
                  <button className="btn btn-sm btn-primary" onClick={() => void nuevoAnalisis()} disabled={anadiendo}
                    title="Agregar una fila nueva de análisis químico (no afecta la tabla de recepciones)">
                    {anadiendo ? 'Añadiendo…' : '＋ Añadir valores'}
                  </button>
                )}
              </div>
            </div>

            {!minerales.length ? (
              <EmptyState message="No hay minerales configurados. Usa «Configurar minerales» para agregarlos." icon="⚗" />
            ) : (
              <div style={{ padding: '.6rem .75rem' }}>
                {/* Pestañas de procedencia: cada una tiene su propio set de análisis. */}
                <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '.55rem' }}>
                  <span className="muted" style={{ fontSize: '.72rem', fontWeight: 700 }}>Procedencia:</span>
                  {procTabs.map((p) => (
                    <button key={p} type="button" className={`btn btn-sm ${p === procSel ? 'btn-primary' : 'btn-ghost'}`}
                      onClick={() => setProcAnaSel(p)} style={{ padding: '.2rem .6rem' }}>{p}</button>
                  ))}
                  <span className="muted" style={{ fontSize: '.68rem' }}>· agrega procedencias en 🏷 Procedencias</span>
                </div>
                {barraAnalisis()}
                <div key={procSel} style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start', flexWrap: 'wrap' }}>
                  <div style={{ flex: '1 1 360px', minWidth: 0 }}>{colIzq.map(mineralBlock)}</div>
                  <div style={{ flex: '1 1 360px', minWidth: 0 }}>{colDer.map(mineralBlock)}</div>
                </div>
              </div>
            )}

            <div className="muted" style={{ fontSize: '.74rem', padding: '.5rem .75rem' }}>
              Prom. = promedio de las casillas con dato (si cargas 2 lecturas, divide entre 2). Promedio del lote = promedio de los Prom. de todos los análisis con valor.
              Esta tabla es <strong>independiente</strong> de la de recepciones: «＋ Añadir valores» agrega solo análisis químicos.
              Cada mineral se muestra en columna (uno bajo otro), 5 de un lado y 5 del otro. El N° de lecturas (A, B, C, D…) se ajusta por mineral en «⚙ Configurar minerales». Los cambios se guardan al salir de cada celda (tiempo real) o con «💾 Guardar datos».
            </div>
          </div>

          {/* ───────── Humedad: Provisional y Final (una al lado de la otra) ───────── */}
          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', marginTop: '1.25rem', alignItems: 'flex-start' }}>
            {/* Humedad Provisional */}
            <div className="card" style={{ padding: 0, overflow: 'hidden', flex: '1 1 460px', minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.5rem', padding: '.55rem .85rem', borderBottom: '1px solid var(--border, #2a2f3a)' }}>
                <span style={{ fontWeight: 700, letterSpacing: '.03em' }}>Humedad Provisional</span>
                {canWrite && (
                  <button className="btn btn-sm btn-primary" onClick={() => void nuevaProv()} disabled={addProv}
                    title="Agregar una fila a Humedad Provisional">
                    {addProv ? 'Añadiendo…' : '＋ Humedad Provisional'}
                  </button>
                )}
              </div>
              <div className="table-wrap" style={{ overflowX: 'auto' }}>
                <table className="table" style={{ fontSize: '.82rem', whiteSpace: 'nowrap' }}>
                  <thead>
                    <tr>
                      <th className="num">Peso (Gr) Húmedos</th>
                      <th className="num">Peso (Gr) seco</th>
                      <th className="num">% Humedad</th>
                      <th className="num">Merma peso H2O</th>
                      {canWrite && <th style={{ width: 34 }}></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {!humProv.length && (
                      <tr><td colSpan={canWrite ? 5 : 4} className="muted" style={{ textAlign: 'center' }}>
                        Sin filas. Usa «＋ Humedad Provisional».
                      </td></tr>
                    )}
                    {humProv.map((r) => {
                      const pct = pctHumedadProv(r);
                      const merma = mermaH2OProv(r);
                      return (
                        <tr key={r.id}>
                          <td className="num">
                            <input className="input mono" type="number" min={0} step="any" defaultValue={r.peso_humedo ?? ''} disabled={!canWrite}
                              onBlur={(e) => { const v = e.target.value === '' ? null : Math.max(0, Number(e.target.value) || 0); if (v !== r.peso_humedo) void guardarProv(r.id, { peso_humedo: v }); }}
                              style={{ width: 110, textAlign: 'right' }} />
                          </td>
                          <td className="num">
                            <input className="input mono" type="number" min={0} step="any" defaultValue={r.peso_seco ?? ''} disabled={!canWrite}
                              onBlur={(e) => { const v = e.target.value === '' ? null : Math.max(0, Number(e.target.value) || 0); if (v !== r.peso_seco) void guardarProv(r.id, { peso_seco: v }); }}
                              style={{ width: 110, textAlign: 'right' }} />
                          </td>
                          <td className="num mono" style={{ fontWeight: 700, color: 'var(--primary-3)' }}>{fmtH(pct)}</td>
                          <td className="num mono">{merma == null ? '—' : fmt(merma)}</td>
                          {canWrite && <td style={{ textAlign: 'center' }}><button className="btn btn-sm btn-ghost" title="Eliminar fila" onClick={() => setProvBorrar(r)}>🗑</button></td>}
                        </tr>
                      );
                    })}
                  </tbody>
                  {humProv.length > 0 && (
                    <tfoot>
                      <tr style={{ fontWeight: 700 }}>
                        <td colSpan={2} style={{ textAlign: 'right' }}>Promedio del lote</td>
                        <td className="num mono" style={{ fontWeight: 800 }}>{fmtH(provPctLote)}</td>
                        <td className="num mono" style={{ fontWeight: 800 }}>{fmt(provMermaTotal)}</td>
                        {canWrite && <td></td>}
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>

            {/* Humedad Final — automática, una fila por procedencia (desde los pesos) */}
            <div className="card" style={{ padding: 0, overflow: 'hidden', flex: '1 1 380px', minWidth: 0 }}>
              <div style={{ fontWeight: 800, letterSpacing: '.04em', textAlign: 'center', padding: '.5rem', borderBottom: '1px solid var(--border, #2a2f3a)' }}>Humedad Final</div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.5rem', padding: '.55rem .85rem', borderBottom: '1px solid var(--border, #2a2f3a)' }}>
                <span style={{ fontWeight: 800 }}>PESO (KG) <span className="muted" style={{ fontWeight: 400 }}>(TOTAL NETO SECO)</span></span>
                <span className="mono" style={{ fontWeight: 800, fontSize: '1.05rem' }}>{fmt(finRecogidoTotal)}</span>
              </div>
              <div className="table-wrap" style={{ overflowX: 'auto' }}>
                <table className="table" style={{ fontSize: '.82rem', whiteSpace: 'nowrap' }}>
                  <thead>
                    <tr>
                      <th>Procedencia</th>
                      <th className="num">Peso (Kg)<br />(neto húmedo)</th>
                      <th className="num">Peso (Kg) recogido<br />(seco)</th>
                      <th className="num">Merma peso H2O</th>
                      <th className="num">% Humedad final</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!humFin.length && (
                      <tr><td colSpan={5} className="muted" style={{ textAlign: 'center' }}>
                        Carga los pesos por procedencia: la Humedad Final se completa sola.
                      </td></tr>
                    )}
                    {humFin.map((r) => {
                      const merma = mermaFinDe(r);
                      const pct = r.auto ? pctFinalProc(r.neto_humedo ?? null, r.peso_recogido) : pctHumedadFinal(pesoTotal, r.peso_recogido);
                      return (
                        <tr key={r.id}>
                          <td style={{ fontWeight: 600 }}>{r.procedencia || <span className="muted">—</span>}</td>
                          <td className="num mono">{fmt(r.neto_humedo)}</td>
                          <td className="num mono">{fmt(r.peso_recogido)}</td>
                          <td className="num mono">{merma == null ? '—' : fmt(merma)}</td>
                          <td className="num mono" style={{ fontWeight: 700, color: 'var(--primary-3)' }}>{fmtH(pct)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  {humFin.length > 0 && (
                    <tfoot>
                      <tr style={{ fontWeight: 700 }}>
                        <td style={{ fontWeight: 800 }}>TOTAL</td>
                        <td className="num mono" style={{ fontWeight: 800 }}>{fmt(finNetoHumedoTotal)}</td>
                        <td className="num mono" style={{ fontWeight: 800 }}>{fmt(finRecogidoTotal)}</td>
                        <td className="num mono" style={{ fontWeight: 800 }}>{fmt(finMermaTotal)}</td>
                        <td className="num mono" style={{ fontWeight: 800 }}>{fmtH(finPctLote)}</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
              <div className="muted" style={{ fontSize: '.72rem', padding: '.5rem .75rem' }}>
                Se completa <strong>sola</strong> desde los pesos (una fila por procedencia). <strong>Merma peso H2O</strong> = Neto húmedo − Peso seco final ·
                <strong> % Humedad final</strong> = Merma / Neto húmedo × 100.
              </div>
            </div>
          </div>
        </>
      )}

      {aBorrar && (
        <ConfirmDialog
          title="Eliminar recepción"
          message={`¿Eliminar la recepción Ítem ${aBorrar.item} (${fmt(Number(aBorrar.peso_kg))} kg)?`}
          confirmText="Eliminar" danger
          onConfirm={() => void borrar(aBorrar)} onCancel={() => setABorrar(null)}
        />
      )}
      {anaBorrar && (
        <ConfirmDialog
          title="Eliminar análisis químico"
          message={`¿Eliminar el análisis N° ${anaBorrar.n_analisis ?? '—'}? Se borran sus leyes por elemento.`}
          confirmText="Eliminar" danger
          onConfirm={() => void borrarAnalisis(anaBorrar)} onCancel={() => setAnaBorrar(null)}
        />
      )}

      {provBorrar && (
        <ConfirmDialog
          title="Eliminar fila de Humedad Provisional"
          message="¿Eliminar esta fila de humedad provisional?"
          confirmText="Eliminar" danger
          onConfirm={() => void borrarProv(provBorrar)} onCancel={() => setProvBorrar(null)}
        />
      )}
      {config && <ConfigMineralesModal onClose={() => setConfig(false)} onChanged={reload} />}
      {pesos && <PesosBigbagsModal canWrite={canWrite} actor={actor} actorName={actorName} onClose={() => setPesos(false)} />}
      {procCat && <ProcedenciasCatalogoModal canWrite={canWrite} actor={actor} actorName={actorName} onClose={() => setProcCat(false)} />}
    </div>
  );
}

/* ───────────── Modal: Catálogo de procedencias (agregar / renombrar / borrar) ───────────── */
function ProcedenciasCatalogoModal({ canWrite, actor, actorName, onClose }: {
  canWrite: boolean; actor: string; actorName: string | null; onClose: () => void;
}) {
  const [rows, setRows] = useState<ProcedenciaRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [nueva, setNueva] = useState('');
  const [creando, setCreando] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [editVal, setEditVal] = useState('');
  const [aBorrar, setABorrar] = useState<ProcedenciaRow | null>(null);

  const cargar = useCallback(async () => {
    try { setRows(await listProcedencias()); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo cargar el catálogo', 'error'); }
  }, []);
  useEffect(() => { setLoading(true); cargar().finally(() => setLoading(false)); }, [cargar]);
  useRealtime(['recepciones_procedencias'], () => { void cargar(); });

  async function agregar() {
    const n = nueva.trim();
    if (!n) return;
    setCreando(true);
    try { await crearProcedencia({ nombre: n, actor, actorName }); setNueva(''); await cargar(); toast('Procedencia agregada', 'success'); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo agregar', 'error'); }
    finally { setCreando(false); }
  }
  async function guardarEdit(id: string) {
    try { await renombrarProcedencia(id, editVal); setEditId(null); await cargar(); toast('Procedencia actualizada', 'success'); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo renombrar', 'error'); }
  }
  async function borrar(r: ProcedenciaRow) {
    try { await eliminarProcedencia(r.id); setRows((prev) => prev.filter((x) => x.id !== r.id)); toast('Procedencia eliminada', 'success'); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo eliminar', 'error'); }
    finally { setABorrar(null); }
  }

  return (
    <Modal title="🏷 Catálogo de procedencias" size="md" onClose={onClose}
      footer={<button className="btn btn-primary" onClick={onClose}>Cerrar</button>}>
      <p className="muted" style={{ marginTop: 0, fontSize: '.85rem' }}>
        Estas procedencias aparecen en el desplegable de los pesos y del análisis. Se guardan en <strong>MAYÚSCULAS</strong>.
      </p>
      {canWrite && (
        <div style={{ display: 'flex', gap: '.4rem', marginBottom: '.75rem' }}>
          <input className="input" style={{ flex: 1 }} value={nueva} onChange={(e) => setNueva(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void agregar(); }} placeholder="Nueva procedencia (ej. COMERCIALIZACION EDINSON)" maxLength={80} />
          <button className="btn btn-primary" onClick={() => void agregar()} disabled={creando || !nueva.trim()}>
            {creando ? 'Añadiendo…' : '＋ Agregar'}
          </button>
        </div>
      )}
      {loading ? (
        <CargaModulo tipo="tarjetas" etiqueta={"Cargando…"} />
      ) : !rows.length ? (
        <div className="muted" style={{ padding: '1.25rem', textAlign: 'center', border: '1px dashed var(--border, #2a2f3a)', borderRadius: 'var(--r-md)' }}>
          Sin procedencias. Agrega la primera arriba.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '.4rem' }}>
          {rows.map((r) => (
            <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: '.5rem', padding: '.5rem .7rem', borderRadius: 'var(--r-md)', background: 'var(--bg-1, #141922)', border: '1px solid var(--border, #2a2f3a)' }}>
              <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, background: 'var(--brand, #ff8a00)', flex: '0 0 auto' }} />
              {editId === r.id ? (
                <input className="input" style={{ flex: 1 }} autoFocus value={editVal} onChange={(e) => setEditVal(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') void guardarEdit(r.id); if (e.key === 'Escape') setEditId(null); }} maxLength={80} />
              ) : (
                <span style={{ flex: 1, fontWeight: 600, letterSpacing: '.02em' }}>{r.nombre}</span>
              )}
              {canWrite && (editId === r.id ? (
                <>
                  <button className="btn btn-sm btn-primary" onClick={() => void guardarEdit(r.id)}>💾</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => setEditId(null)}>✕</button>
                </>
              ) : (
                <>
                  <button className="btn btn-sm btn-ghost" title="Renombrar" onClick={() => { setEditId(r.id); setEditVal(r.nombre); }}>✏</button>
                  <button className="btn btn-sm btn-ghost" title="Eliminar" style={{ color: 'var(--danger, #e5484d)' }} onClick={() => setABorrar(r)}>🗑</button>
                </>
              ))}
            </div>
          ))}
        </div>
      )}
      {aBorrar && (
        <ConfirmDialog
          title="Eliminar procedencia"
          message={`¿Eliminar la procedencia «${aBorrar.nombre}» del catálogo? No afecta las recepciones ya cargadas.`}
          confirmText="Eliminar" danger
          onConfirm={() => void borrar(aBorrar)} onCancel={() => setABorrar(null)}
        />
      )}
    </Modal>
  );
}

/* ───────────── Modal: Configurar minerales (columnas del laboratorio) ───────────── */
function ConfigMineralesModal({ onClose, onChanged }: { onClose: () => void; onChanged: () => void | Promise<void> }) {
  const [minerales, setMinerales] = useState<MineralLab[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [nombre, setNombre] = useState('');
  const [subtitulo, setSubtitulo] = useState('');
  const [columnas, setColumnas] = useState<'abc' | 'prom'>('abc');
  const [nLect, setNLect] = useState(3);
  const [color, setColor] = useState('#6db8ff');
  const [edit, setEdit] = useState<{ nombre: string; subtitulo: string; columnas: 'abc' | 'prom'; nLecturas: number; color: string }>({ nombre: '', subtitulo: '', columnas: 'abc', nLecturas: 3, color: '#6db8ff' });

  const cargar = useCallback(async () => {
    setLoading(true);
    try { setMinerales(await listMinerales(false)); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudieron cargar los minerales', 'error'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  async function agregar() {
    if (!nombre.trim()) { toast('Indica el nombre (mineral, letra o número).', 'error'); return; }
    setSaving(true);
    try {
      await addMineral({ nombre, subtitulo, columnas, n_lecturas: nLect, color });
      setNombre(''); setSubtitulo(''); setColumnas('abc'); setNLect(3); setColor('#6db8ff');
      await cargar(); await onChanged();
      toast('Mineral agregado', 'success');
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo agregar', 'error'); }
    finally { setSaving(false); }
  }
  function abrirEdicion(m: MineralLab) {
    setEditId(m.id);
    setEdit({ nombre: m.nombre, subtitulo: m.subtitulo ?? '', columnas: m.columnas, nLecturas: nLecturas(m), color: m.color });
  }
  async function guardarEdicion(id: string) {
    setSaving(true);
    try {
      await updateMineral(id, { nombre: edit.nombre, subtitulo: edit.subtitulo, columnas: edit.columnas, n_lecturas: edit.nLecturas, color: edit.color });
      setEditId(null); await cargar(); await onChanged();
      toast('Mineral actualizado', 'success');
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo guardar', 'error'); }
    finally { setSaving(false); }
  }
  async function toggleActivo(m: MineralLab) {
    try { await setMineralActivo(m.id, !m.activo); await cargar(); await onChanged(); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo cambiar', 'error'); }
  }

  return (
    <Modal title="⚙ Configurar minerales" size="xl" onClose={onClose}
      footer={<button className="btn btn-primary" onClick={onClose}>Cerrar</button>}>
      <div className="card" style={{ marginBottom: '1rem' }}>
        <div className="card-title" style={{ marginBottom: '.5rem' }}><span>Nuevo mineral / columna</span></div>
        <div className="form-grid">
          <div className="form-row">
            <label>Nombre</label>
            <input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Cu (Cobre), A, 1…" />
            <small className="muted">No hace falta que sea un mineral: puede ser una letra o un número.</small>
          </div>
          <div className="form-row">
            <label>Subtítulo (opcional)</label>
            <input className="input" value={subtitulo} onChange={(e) => setSubtitulo(e.target.value)} placeholder="Laboratorio…" />
          </div>
          <div className="form-row">
            <label>Columnas</label>
            <select className="select" value={columnas} onChange={(e) => setColumnas(e.target.value as 'abc' | 'prom')}>
              <option value="abc">A / B / C / … / Prom.</option>
              <option value="prom">Solo Prom.</option>
            </select>
          </div>
          {columnas === 'abc' && (
            <div className="form-row">
              <label>N° de lecturas (A, B, C, D…)</label>
              <input className="input mono" type="number" min={1} max={8} value={nLect}
                onChange={(e) => setNLect(Math.min(8, Math.max(1, Math.round(Number(e.target.value) || 1))))} />
              <small className="muted">Cantidad de casillas por análisis: {LETRAS_LECTURA.slice(0, nLect).map((_, i) => labelLectura(i)).join(' · ')}</small>
            </div>
          )}
          <div className="form-row">
            <label>Color</label>
            <input className="input" type="color" value={color} onChange={(e) => setColor(e.target.value)} style={{ height: 38, padding: 2 }} />
          </div>
        </div>
        <div style={{ marginTop: '.5rem' }}>
          <button className="btn btn-primary" onClick={() => void agregar()} disabled={saving}>＋ Agregar mineral</button>
        </div>
      </div>

      {loading ? (
        <CargaModulo tipo="tabla" etiqueta={"Cargando…"} />
      ) : (
        <div className="table-wrap">
          <table className="table" style={{ fontSize: '.85rem' }}>
            <thead>
              <tr><th>Orden</th><th>Mineral</th><th>Columnas</th><th>Estado</th><th></th></tr>
            </thead>
            <tbody>
              {minerales.map((m) => (
                editId === m.id ? (
                  <tr key={m.id}>
                    <td className="mono">{m.orden}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
                        <input className="input" value={edit.nombre} onChange={(e) => setEdit((p) => ({ ...p, nombre: e.target.value }))} style={{ width: 160 }} placeholder="Nombre" />
                        <input className="input" value={edit.subtitulo} onChange={(e) => setEdit((p) => ({ ...p, subtitulo: e.target.value }))} style={{ width: 160 }} placeholder="Subtítulo" />
                        <input className="input" type="color" value={edit.color} onChange={(e) => setEdit((p) => ({ ...p, color: e.target.value }))} style={{ width: 44, height: 34, padding: 2 }} />
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '.35rem', alignItems: 'center', flexWrap: 'wrap' }}>
                        <select className="select" value={edit.columnas} onChange={(e) => setEdit((p) => ({ ...p, columnas: e.target.value as 'abc' | 'prom' }))}>
                          <option value="abc">A/B/C/…/Prom.</option>
                          <option value="prom">Solo Prom.</option>
                        </select>
                        {edit.columnas === 'abc' && (
                          <input className="input mono" type="number" min={1} max={8} value={edit.nLecturas} title="N° de lecturas"
                            onChange={(e) => setEdit((p) => ({ ...p, nLecturas: Math.min(8, Math.max(1, Math.round(Number(e.target.value) || 1))) }))} style={{ width: 64 }} />
                        )}
                      </div>
                    </td>
                    <td><span className={`badge ${m.activo ? 'success' : ''}`}>{m.activo ? 'Activo' : 'Oculto'}</span></td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button className="btn btn-sm btn-primary" onClick={() => void guardarEdicion(m.id)} disabled={saving}>Guardar</button>{' '}
                      <button className="btn btn-sm btn-ghost" onClick={() => setEditId(null)} disabled={saving}>Cancelar</button>
                    </td>
                  </tr>
                ) : (
                  <tr key={m.id} style={{ opacity: m.activo ? 1 : 0.55 }}>
                    <td className="mono">{m.orden}</td>
                    <td>
                      <span style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3, background: m.color, marginRight: '.4rem', verticalAlign: 'middle' }} />
                      <strong>{m.nombre}</strong>{m.subtitulo ? <span className="muted"> · {m.subtitulo}</span> : null}
                    </td>
                    <td>{m.columnas === 'abc' ? `${LETRAS_LECTURA.slice(0, nLecturas(m)).map((_, i) => labelLectura(i)).join('/')}/Prom.` : 'Solo Prom.'}</td>
                    <td><span className={`badge ${m.activo ? 'success' : ''}`}>{m.activo ? 'Activo' : 'Oculto'}</span></td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button className="btn btn-sm btn-ghost" title="Editar" onClick={() => abrirEdicion(m)}>✎</button>{' '}
                      <button className="btn btn-sm btn-ghost" onClick={() => void toggleActivo(m)}>{m.activo ? 'Ocultar' : 'Mostrar'}</button>
                    </td>
                  </tr>
                )
              ))}
              {!minerales.length && <tr><td colSpan={5} className="muted" style={{ textAlign: 'center' }}>Sin minerales. Agrega el primero arriba.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}

/* ───────────── Modal: Añadir pesos (Bigbags · Pesos Húmedos / Pesos Secos) ───────────── */
function PesosBigbagsModal({ canWrite, actor, actorName, onClose }: {
  canWrite: boolean; actor: string; actorName: string | null; onClose: () => void;
}) {
  // vista: null = set de trabajo (sin guardar); o el id de una pesada del histórico.
  const [vista, setVista] = useState<string | null>(null);
  const [rows, setRows] = useState<BigbagRow[]>([]);
  const [pesadas, setPesadas] = useState<PesadaRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [nuevoTipo, setNuevoTipo] = useState<TipoPesaje>('bigbag');
  const [aBorrar, setABorrar] = useState<BigbagRow | null>(null);
  const [pesadaBorrar, setPesadaBorrar] = useState<PesadaRow | null>(null);
  const rowsRef = useRef<BigbagRow[]>([]);
  rowsRef.current = rows;
  const vistaRef = useRef<string | null>(null);
  vistaRef.current = vista;
  // Memoria de procedencias (combobox) y sincronización automática de Humedad Final.
  const [procMemoria, setProcMemoria] = useState<string[]>([]);
  const refrescarMemoria = useCallback(() => { listProcedenciasConocidas().then(setProcMemoria).catch(() => {}); }, []);
  useEffect(() => { refrescarMemoria(); }, [refrescarMemoria]);
  // Recalcula la Humedad Final por procedencia desde los pesos (automático, sin botón).
  const sincronizarHF = useCallback(async () => {
    try { await sincronizarHumedadFinalPorProcedencia({ actor, actorName }); } catch { /* la realtime igual refresca luego */ }
  }, [actor, actorName]);
  // Sincroniza al montar: así los pesos YA guardados (de pesadas activas) generan su
  // fila de Humedad Final aunque no se toque nada (antes quedaban sin reflejarse).
  useEffect(() => { void sincronizarHF(); }, [sincronizarHF]);

  const cargar = useCallback(async (v: string | null) => {
    try {
      const [bb, ps] = await Promise.all([listBigbags(v), listPesadas()]);
      setRows(bb); setPesadas(ps);
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudieron cargar los pesos', 'error'); }
  }, []);
  useEffect(() => { setLoading(true); cargar(vista).finally(() => setLoading(false)); }, [cargar, vista]);
  useRealtime(['recepciones_bigbags', 'recepciones_pesadas'], () => { void cargar(vistaRef.current); });

  // Si se está editando una pesada del histórico, al cambiar sus bigbags se recalcula su cabecera.
  async function trasEditarPesada() {
    if (vistaRef.current) { try { await recomputarPesada(vistaRef.current); } catch { /* noop */ } }
  }

  function setCampo(id: string, campo: 'procedencia' | 'peso_humedo' | 'peso_seco', value: string) {
    setRows((prev) => prev.map((r) => {
      if (r.id !== id) return r;
      if (campo === 'procedencia') return { ...r, procedencia: value };
      return { ...r, [campo]: value === '' ? null : Number(value) };
    }));
  }
  // Guarda el valor tecleado (los inputs son NO controlados para que el refresh de
  // realtime no pise lo que se está escribiendo). Actualiza también el estado para
  // recalcular tara/totales y persiste en la BD.
  async function guardarCampo(id: string, campo: 'procedencia' | 'peso_humedo' | 'peso_seco', raw: string) {
    setCampo(id, campo, raw);
    const patch = campo === 'procedencia'
      ? { procedencia: raw.trim() || null }
      : { [campo]: raw === '' ? null : Number(raw) } as { peso_humedo?: number | null; peso_seco?: number | null };
    try {
      await actualizarBigbag(id, patch); await trasEditarPesada(); await sincronizarHF();
      if (campo === 'procedencia') refrescarMemoria();
    }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo guardar', 'error'); void cargar(vistaRef.current); }
  }
  async function nuevo(soloSeco: boolean) {
    setAdding(true);
    try { await crearBigbag({ actor, actorName, pesadaId: vista, tipo: nuevoTipo, soloSeco }); await cargar(vista); await trasEditarPesada(); await sincronizarHF(); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo añadir', 'error'); }
    finally { setAdding(false); }
  }
  async function borrar(r: BigbagRow) {
    try { await eliminarBigbag(r.id); setRows((prev) => prev.filter((x) => x.id !== r.id)); await trasEditarPesada(); await sincronizarHF(); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo eliminar', 'error'); }
    finally { setABorrar(null); }
  }
  async function guardarPesos() {
    setSaving(true);
    try {
      const p = await guardarPesada({ actor, actorName });
      toast(`PESOS GUARDADOS DÍA ${fmtDia(p.fecha)}`, 'success');
      await cargar(null); setVista(null); await sincronizarHF();
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudieron guardar los pesos', 'error'); }
    finally { setSaving(false); }
  }
  async function borrarPesada(p: PesadaRow) {
    try {
      await eliminarPesada(p.id);
      if (vista === p.id) setVista(null);
      await cargar(vista === p.id ? null : vista); await sincronizarHF();
      toast('Pesada eliminada', 'success');
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo eliminar la pesada', 'error'); }
    finally { setPesadaBorrar(null); }
  }
  async function toggleConsumida(p: PesadaRow) {
    try { await actualizarPesada(p.id, { consumida: !p.consumida }); await cargar(vista); await sincronizarHF(); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo actualizar', 'error'); }
  }

  // Cambia la CATEGORÍA de una fila (por fila: un mismo pesaje mezcla los 3 tipos).
  async function setTipoRow(id: string, t: TipoPesaje) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, tipo: t } : r)));
    try { await actualizarBigbag(id, { tipo: t }); await trasEditarPesada(); await sincronizarHF(); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo cambiar la categoría', 'error'); void cargar(vistaRef.current); }
  }

  // Ordinal POR CATEGORÍA: el número se incrementa dentro de cada tipo (Bigbag 1, Saco 1…).
  const ordinal = new Map<string, number>();
  { const cont: Record<string, number> = {}; for (const r of rows) { const t = tipoValido(r.tipo); cont[t] = (cont[t] ?? 0) + 1; ordinal.set(r.id, cont[t]); } }

  // Totales: TARA por categoría (Σ por tipo); TOTAL NETO = suma + TARA. Permite negativos.
  const tot = totalesBigbags(rows);
  const formulaHum = tot.bigBagHumedo, formulaSec = tot.bigBagSeco;
  const netoHum = tot.netoHumedo, netoSec = tot.netoSeco;
  const pesadaActiva = vista ? pesadas.find((p) => p.id === vista) ?? null : null;

  /** Renderiza una tabla (húmedos o secos). `campo` = columna de peso editada. */
  function tabla(titulo: string, campo: 'peso_humedo' | 'peso_seco', formula: number, neto: number) {
    const filasVisibles = rows.map((row, index) => ({ row, index })).filter(({ row }) => campo === 'peso_seco' || !row.solo_seco);
    return (
      <div className="card" style={{ padding: 0, overflow: 'hidden', flex: '1 1 360px', minWidth: 0 }}>
        <div style={{ fontWeight: 800, letterSpacing: '.04em', textAlign: 'center', padding: '.5rem', borderBottom: '1px solid var(--border, #2a2f3a)' }}>{titulo}</div>
        <div className="table-wrap" style={{ overflowX: 'auto' }}>
          <table className="table" style={{ fontSize: '.82rem', whiteSpace: 'nowrap' }}>
            <thead>
              <tr><th className="num" style={{ width: 42 }}>Ítem</th><th>Procedencia</th><th className="num">Peso</th><th>Categoría</th>{canWrite && <th style={{ width: 30 }}></th>}</tr>
            </thead>
            <tbody>
              {!filasVisibles.length && <tr><td colSpan={canWrite ? 5 : 4} className="muted" style={{ textAlign: 'center' }}>Sin pesajes.</td></tr>}
              {filasVisibles.map(({ row: r, index: i }) => {
                const t = tipoValido(r.tipo);
                return (
                <tr key={r.id}>
                  <td className="num mono" style={{ fontWeight: 700, color: 'var(--muted, #8a93a3)' }}>{i + 1}</td>
                  <td>
                    <input key={`${r.id}-proc`} className="input" list="rec-proc-memoria" defaultValue={r.procedencia ?? ''} disabled={!canWrite}
                      onBlur={(e) => { const v = e.target.value.toUpperCase(); if (v !== e.target.value) e.target.value = v; if (v !== (r.procedencia ?? '')) void guardarCampo(r.id, 'procedencia', v); }}
                      placeholder="A, B, ALI…" style={{ width: 150 }} />
                  </td>
                  <td className="num">
                    <input key={`${r.id}-${campo}`} className="input mono" type="number" step="any" defaultValue={(r[campo] ?? '') as number | ''} disabled={!canWrite}
                      onBlur={(e) => { const raw = e.target.value; const cur = r[campo] == null ? '' : String(r[campo]); if (raw !== cur) void guardarCampo(r.id, campo, raw); }}
                      style={{ width: 110, textAlign: 'right' }} />
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '.35rem' }}>
                      <select className="select" value={t} disabled={!canWrite} onChange={(e) => void setTipoRow(r.id, e.target.value as TipoPesaje)} style={{ width: 140 }}>
                        {(['bigbag', 'saco', 'bolsa_hielo'] as TipoPesaje[]).map((k) => <option key={k} value={k}>{TIPO_LABEL[k]}</option>)}
                      </select>
                      <span className="mono muted" style={{ fontSize: '.78rem' }}>{TIPO_SINGULAR[t]} {ordinal.get(r.id)}</span>
                    </div>
                  </td>
                  {canWrite && <td style={{ textAlign: 'center' }}><button className="btn btn-sm btn-ghost" title="Eliminar pesaje" onClick={() => setABorrar(r)}>🗑</button></td>}
                </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr style={{ fontWeight: 700 }}>
                <td></td>
                <td></td>
                <td className="num mono" style={{ background: 'rgba(120,200,140,.25)', color: 'var(--danger, #e5484d)', fontWeight: 800 }}>{fmt(formula)}</td>
                <td style={{ color: 'var(--danger, #e5484d)', fontWeight: 800 }}>TARA ENVASES</td>
                {canWrite && <td></td>}
              </tr>
              <tr style={{ fontWeight: 800 }}>
                <td></td>
                <td></td>
                <td className="num mono">{fmt(neto)}</td>
                <td>TOTAL NETO</td>
                {canWrite && <td></td>}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    );
  }

  const fmtFecha = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' }); };
  const fmtDia = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit', year: 'numeric' }); };

  return (
    <Modal title="⚖ Añadir pesos — Bigbags" size="xl" onClose={onClose}
      footer={<button className="btn btn-primary" onClick={onClose}>Cerrar</button>}>
      {/* Memoria de procedencias (combobox): elige una ya usada o escribe una nueva. */}
      <datalist id="rec-proc-memoria">
        {procMemoria.map((p) => <option key={p} value={p} />)}
      </datalist>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.5rem', marginBottom: '.75rem', flexWrap: 'wrap' }}>
        <div className="muted" style={{ fontSize: '.8rem' }}>
          TARA por categoría (un pesaje mezcla los 3): BIG BAG ×{fmt(TARA_TIPO.bigbag)} · SACO ×{fmt(TARA_TIPO.saco)} · BOLSA DE HIELO ×{fmt(TARA_TIPO.bolsa_hielo)}. TOTAL NETO = suma de pesos − tara (permite negativos).
        </div>
        {canWrite && (
          <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            {/* Selector de categoría para la fila nueva: el número se incrementa por categoría */}
            <select className="select" value={nuevoTipo} onChange={(e) => setNuevoTipo(e.target.value as TipoPesaje)} style={{ width: 150 }} title="Categoría de la fila a añadir">
              {(['bigbag', 'saco', 'bolsa_hielo'] as TipoPesaje[]).map((t) => <option key={t} value={t}>{TIPO_LABEL[t]}</option>)}
            </select>
            <button className="btn btn-ghost" onClick={() => void nuevo(false)} disabled={adding}>
              + Añadir húmedo y seco
            </button>
            <button className="btn btn-primary" onClick={() => void nuevo(true)} disabled={adding}>
              + Añadir solo peso seco
            </button>
            {!vista && (
              <button className="btn btn-primary" onClick={() => void guardarPesos()} disabled={saving || !rows.length}>
                {saving ? 'Guardando…' : '💾 Guardar pesos'}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Banner de la vista activa */}
      <div className="card" style={{ padding: '.5rem .75rem', marginBottom: '.75rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.5rem', flexWrap: 'wrap', borderLeft: `3px solid ${vista ? 'var(--primary)' : 'var(--border, #2a2f3a)'}` }}>
        <span style={{ fontWeight: 700, fontSize: '.85rem' }}>
          {vista ? `📦 PESOS GUARDADOS DÍA ${pesadaActiva ? fmtDia(pesadaActiva.fecha) : '—'} · ${pesadaActiva ? fmtFecha(pesadaActiva.fecha) : ''}` : '📝 Pesada actual (sin guardar)'}
        </span>
        {vista && <button className="btn btn-sm btn-ghost" onClick={() => setVista(null)}>← Volver a pesada actual</button>}
      </div>

      {loading ? (
        <CargaModulo tipo="tabla" etiqueta={"Cargando…"} />
      ) : (
        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'flex-start' }}>
          {tabla('PESOS HÚMEDOS', 'peso_humedo', formulaHum, netoHum)}
          {tabla('PESOS SECOS', 'peso_seco', formulaSec, netoSec)}
        </div>
      )}

      {/* Histórico de pesadas guardadas (modificable) */}
      <div className="card" style={{ padding: 0, overflow: 'hidden', marginTop: '1.25rem' }}>
        <div className="card-title" style={{ padding: '.55rem .85rem' }}>
          <span>Históricos de pesadas guardadas</span>
          <span className="muted mono">{num(pesadas.length)} pesada(s)</span>
        </div>
        {!pesadas.length ? (
          <EmptyState message="Aún no hay pesadas guardadas. Carga bigbags y usa «Guardar pesos»." icon="📦" />
        ) : (
          <div className="table-wrap" style={{ overflowX: 'auto' }}>
            <table className="table" style={{ fontSize: '.82rem', whiteSpace: 'nowrap' }}>
              <thead>
                <tr>
                  <th>Fecha</th><th className="num">Bigbags</th>
                  <th className="num">Neto húmedo</th><th className="num">Neto seco</th>
                  <th>Estado</th>{canWrite && <th></th>}
                </tr>
              </thead>
              <tbody>
                {pesadas.map((p) => (
                  <tr key={p.id} style={{ background: vista === p.id ? 'var(--primary-soft, rgba(255,138,0,.10))' : undefined }}>
                    <td>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setVista(p.id)}
                        title="Ver y editar los detalles de este día"
                        style={{ fontWeight: 700, color: 'var(--primary-3, #ff8a00)', padding: '.1rem .2rem' }}>
                        PESOS GUARDADOS DÍA {fmtDia(p.fecha)}
                      </button>
                    </td>
                    <td className="num mono">{p.n_bigbags}</td>
                    <td className="num mono">{fmt(p.neto_humedo)}</td>
                    <td className="num mono">{fmt(p.neto_seco)}</td>
                    <td><span className={`badge ${p.consumida ? '' : 'success'}`}>{p.consumida ? 'Consumida' : 'Disponible'}</span></td>
                    {canWrite && (
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <button className="btn btn-sm btn-ghost" title="Editar esta pesada" onClick={() => setVista(p.id)}>✎ Editar</button>{' '}
                        <button className="btn btn-sm btn-ghost" title={p.consumida ? 'Marcar disponible' : 'Marcar consumida'} onClick={() => void toggleConsumida(p)}>
                          {p.consumida ? '↺ Disponible' : '✓ Consumida'}
                        </button>{' '}
                        <button className="btn btn-sm btn-ghost" title="Eliminar pesada" onClick={() => setPesadaBorrar(p)}>🗑</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {aBorrar && (
        <ConfirmDialog
          title={`Eliminar ${TIPO_SINGULAR[tipoValido(aBorrar.tipo)].toLowerCase()}`}
          message={`¿Eliminar el ${TIPO_SINGULAR[tipoValido(aBorrar.tipo)]} ${ordinal.get(aBorrar.id) ?? ''}? Se quita de ambas tablas (húmedos y secos).`}
          confirmText="Eliminar" danger
          onConfirm={() => void borrar(aBorrar)} onCancel={() => setABorrar(null)}
        />
      )}
      {pesadaBorrar && (
        <ConfirmDialog
          title="Eliminar pesada"
          message={`¿Eliminar la pesada del ${fmtFecha(pesadaBorrar.fecha)}? Se borran sus ${pesadaBorrar.n_bigbags} bigbag(s).`}
          confirmText="Eliminar" danger
          onConfirm={() => void borrarPesada(pesadaBorrar)} onCancel={() => setPesadaBorrar(null)}
        />
      )}
    </Modal>
  );
}

/* ───────────── Modal: Conciliación (vs Centros de Acopio) ───────────── */
const ROJO = { color: 'var(--danger, #e5484d)', fontWeight: 800 };
const VERDE_BG = { background: 'rgba(120,200,140,.22)' };

interface ConcilDraft {
  id: string | null;
  numero: number;
  fecha: string | null;
  peso_kg_total: number;
  kg_bolsas: number;
  muestras_lab: number;
  centros: ConciliacionCentro[];
  observacion: string;
}

function ConciliacionModal({ numeroActual, onSaved, canWrite, actor, actorName, pesoTotal, pesoHumedoRecep, desgloseProc, onClose }: {
  numeroActual: number | null; onSaved: () => Promise<void>;
  canWrite: boolean; actor: string; actorName: string | null; pesoTotal: number; pesoHumedoRecep: number; desgloseProc: Array<{ procedencia: string; neto: number }>; onClose: () => void;
}) {
  const [lista, setLista] = useState<Conciliacion[]>([]);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<'list' | 'form'>('list');
  const [draft, setDraft] = useState<ConcilDraft | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [aBorrar, setABorrar] = useState<Conciliacion | null>(null);

  const cargar = useCallback(async () => {
    try { setLista(await listConciliaciones()); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudieron cargar las conciliaciones', 'error'); }
  }, []);
  useEffect(() => { setLoading(true); cargar().finally(() => setLoading(false)); }, [cargar]);
  useRealtime(['recepciones_conciliaciones'], () => { void cargar(); });

  const fmtFecha = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' }); };

  function nueva() {
    const numero = numeroDocumentoRecepcion(numeroActual, lista);
    // Peso Kg Total = PESO HÚMEDO TOTAL RECEPCIONADO (bruto «Peso Kgs Total», SIN restar merma),
    // igual que en los libros: faltante = Peso Kg total − reportado por el centro.
    // Centro «Peramanal» = Saldo Kg de casiterita reportado por la caja del acopio (= peso de las recepciones del cierre).
    setDraft({ id: null, numero, fecha: fechaRecepcionInput(new Date().toISOString()), peso_kg_total: pesoHumedoRecep || 0, kg_bolsas: 0, muestras_lab: 0,
      centros: [{ nombre: 'Peramanal', kg: pesoTotal || null, categoria: null, entra_inventario: false, almacen: null }], observacion: '' });
    setMode('form');
  }
  // Si no hay conciliaciones guardadas, abrir directamente el formulario (no una lista vacía).
  const autoAbierto = useRef(false);
  useEffect(() => {
    if (!loading && !autoAbierto.current && canWrite && !lista.length) { autoAbierto.current = true; nueva(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, lista.length, canWrite]);
  function abrir(c: Conciliacion) {
    setDraft({ id: c.id, numero: c.numero, fecha: fechaRecepcionInput(c.fecha), peso_kg_total: Number(c.peso_kg_total) || 0, kg_bolsas: Number(c.kg_bolsas) || 0, muestras_lab: Number(c.muestras_lab) || 0, centros: c.centros.map((x) => ({ ...x })), observacion: c.observacion ?? '' });
    setMode('form');
  }
  function setLocal(patch: Partial<ConcilDraft>) { setDraft((p) => (p ? { ...p, ...patch } : p)); }
  function setCentro(i: number, campo: 'nombre' | 'kg', value: string) {
    setDraft((p) => p ? { ...p, centros: p.centros.map((x, j) => (j === i ? { ...x, [campo]: campo === 'kg' ? (value === '' ? null : Number(value)) : value } : x)) } : p);
  }
  function patchCentro(i: number, patch: Partial<ConciliacionCentro>) {
    setDraft((p) => p ? { ...p, centros: p.centros.map((x, j) => (j === i ? { ...x, ...patch } : x)) } : p);
  }
  function addCentro() { setDraft((p) => (p ? { ...p, centros: [...p.centros, { nombre: '', kg: null, categoria: null, entra_inventario: false, almacen: null }] } : p)); }
  function delCentro(i: number) { setDraft((p) => (p ? { ...p, centros: p.centros.filter((_, j) => j !== i) } : p)); }

  async function guardar() {
    const d = draft; if (!d) return;
    if ((!d.id || d.numero !== lista.find((f) => f.id === d.id)?.numero) &&
      !window.confirm(`¿Guardar la conciliación como recepción N.º ${d.numero}?`)) return;
    setGuardando(true);
    try {
      const campos = { fecha: fechaRecepcionIso(d.fecha ?? '', lista.find((f) => f.id === d.id)?.fecha), peso_kg_total: d.peso_kg_total, kg_bolsas: d.kg_bolsas, muestras_lab: d.muestras_lab, centros: d.centros, observacion: d.observacion };
      if (d.id) {
        await actualizarConciliacion(d.id, { numero: d.numero, ...campos });
        toast(`Conciliación N° ${d.numero} actualizada`, 'success');
      } else {
        await crearConciliacion({ numero: d.numero, actor, actorName, ...campos });
        toast(`Conciliación N° ${d.numero} guardada`, 'success');
      }
      await Promise.all([cargar(), onSaved()]);
      setMode('list'); setDraft(null);
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo guardar la conciliación', 'error'); }
    finally { setGuardando(false); }
  }
  async function borrar(c: Conciliacion) {
    try { await eliminarConciliacion(c.id); await cargar(); toast(`Conciliación N° ${c.numero} eliminada`, 'success'); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo eliminar', 'error'); }
    finally { setABorrar(null); }
  }

  const t = draft ? calcConciliacion(draft) : null;

  // Fila del RESUMEN: valor/input a la izquierda, etiqueta a la derecha.
  const resumenFila = (valor: ReactNode, label: ReactNode, opts?: { rojo?: boolean; verde?: boolean }) => (
    <tr>
      <td className="num mono" style={{ ...(opts?.verde ? VERDE_BG : {}), textAlign: 'right', width: 190, ...(opts?.rojo ? ROJO : { fontWeight: 700 }) }}>{valor}</td>
      <td style={opts?.rojo ? ROJO : { fontWeight: 700 }}>{label}</td>
    </tr>
  );

  const footer = mode === 'list' ? (
    <>
      <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
      {canWrite && <button className="btn btn-primary" onClick={nueva}>＋ Nueva conciliación</button>}
    </>
  ) : (
    <>
      <button className="btn btn-ghost" onClick={() => { setMode('list'); setDraft(null); }}>← Volver</button>
      {canWrite && <button className="btn btn-primary" onClick={() => void guardar()} disabled={guardando}>{guardando ? 'Guardando…' : 'GUARDAR CONCILIACIÓN'}</button>}
    </>
  );

  return (
    <Modal title={mode === 'list' ? '⚖ Conciliación de Centros de Acopio' : (draft?.id ? `Conciliación N° ${draft.numero}` : 'Nueva conciliación')} size="xl" onClose={onClose} footer={footer}>
      {mode === 'list' ? (
        loading ? <CargaModulo tipo="tabla" etiqueta={"Cargando…"} /> : !lista.length ? (
          <EmptyState message="Sin conciliaciones. Usa «＋ Nueva conciliación»." icon="⚖" />
        ) : (
          <div className="table-wrap" style={{ overflowX: 'auto' }}>
            <table className="table" style={{ fontSize: '.85rem' }}>
              <thead><tr>
                <th>N° Recepción</th><th>Fecha</th><th className="num">Reportado (KG)</th>
                <th className="num">Kg No Llegó</th><th className="num">% No Llegó</th>{canWrite && <th></th>}
              </tr></thead>
              <tbody>
                {lista.map((c) => (
                  <tr key={c.id} className="row-selectable" style={{ cursor: 'pointer' }} onClick={() => abrir(c)} title="Ver / editar">
                    <td className="mono" style={{ fontWeight: 700 }}>N° {c.numero}</td>
                    <td>{fmtFecha(c.fecha)}</td>
                    <td className="num mono">{fmt(c.reportado)}</td>
                    <td className="num mono" style={ROJO}>{fmt(c.no_llego)}</td>
                    <td className="num mono" style={ROJO}>{fmt(c.porcentaje)}%</td>
                    {canWrite && <td><button className="btn btn-sm btn-ghost" title="Eliminar" onClick={(e) => { e.stopPropagation(); setABorrar(c); }}>🗑</button></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : draft && (
        <div>
          <div className="form-row" style={{ maxWidth: 260, marginBottom: '1rem' }}>
            <label>N° de recepción</label>
            <input className="input mono" type="number" min={1} value={draft.numero} disabled={!canWrite}
              onChange={(e) => setLocal({ numero: Math.max(1, Math.round(Number(e.target.value) || 1)) })} />
          </div>
        <div className="form-row" style={{ maxWidth: 260 }}>
          <label>Fecha y hora de conciliación</label>
          <input className="input" type="datetime-local" value={(draft.fecha ?? '')} onChange={(e) => setLocal({ fecha: e.target.value })} disabled={!canWrite} />
        </div>

          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'flex-start' }}>
            {/* Centros de acopio */}
            <div className="card" style={{ flex: '1 1 380px', minWidth: 0, padding: 0, overflow: 'hidden' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.5rem', padding: '.5rem .75rem', borderBottom: '1px solid var(--border, #2a2f3a)' }}>
                <strong style={{ fontSize: '.85rem', letterSpacing: '.03em' }}>CENTROS DE ACOPIO</strong>
                {canWrite && <button className="btn btn-sm btn-ghost" onClick={addCentro}>＋ Añadir centro</button>}
              </div>
              <div className="table-wrap" style={{ overflowX: 'auto' }}>
                <table className="table" style={{ fontSize: '.82rem', whiteSpace: 'nowrap' }}>
                  <thead><tr><th className="num">Saldo (KG)</th><th>Centro de Acopio / Aliado</th><th>Categoría</th>{canWrite && <th style={{ width: 30 }}></th>}</tr></thead>
                  <tbody>
                    {!draft.centros.length && <tr><td colSpan={canWrite ? 4 : 3} className="muted" style={{ textAlign: 'center' }}>Sin centros. Usa «＋ Añadir centro».</td></tr>}
                    {draft.centros.map((ce, i) => {
                      const esResguardo = (ce.categoria ?? '') === 'RESGUARDO';
                      return (
                      <Fragment key={i}>
                        <tr>
                          <td className="num">
                            <input className="input mono" type="number" step="any" value={ce.kg ?? ''} disabled={!canWrite}
                              onChange={(e) => setCentro(i, 'kg', e.target.value)} placeholder="0,00" style={{ width: 120, textAlign: 'right' }} />
                          </td>
                          <td>
                            <input className="input" value={ce.nombre} disabled={!canWrite}
                              onChange={(e) => setCentro(i, 'nombre', e.target.value.toUpperCase())} placeholder="P-MGG… / Aliado" style={{ width: 220 }} />
                          </td>
                          <td>
                            <select className="select" value={ce.categoria ?? ''} disabled={!canWrite}
                              onChange={(e) => patchCentro(i, { categoria: e.target.value || null, ...(e.target.value !== 'RESGUARDO' ? { entra_inventario: false, almacen: null } : {}) })} style={{ width: 140 }}>
                              <option value="">— Normal —</option>
                              <option value="RESGUARDO">RESGUARDO</option>
                            </select>
                          </td>
                          {canWrite && <td style={{ textAlign: 'center' }}><button className="btn btn-sm btn-ghost" title="Quitar centro" onClick={() => delCentro(i)}>🗑</button></td>}
                        </tr>
                        {esResguardo && (
                          <tr>
                            <td colSpan={canWrite ? 4 : 3} style={{ background: 'var(--bg-1, #11151c)' }}>
                              <div style={{ display: 'flex', gap: '.75rem', flexWrap: 'wrap', alignItems: 'center', padding: '.25rem 0' }}>
                                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '.4rem', fontSize: '.8rem' }}>
                                  <input type="checkbox" checked={!!ce.entra_inventario} disabled={!canWrite}
                                    onChange={(e) => patchCentro(i, { entra_inventario: e.target.checked, almacen: e.target.checked ? 'General' : null })} />
                                  ¿Entran estos KG al inventario? <span className="muted">(sin tasa)</span>
                                </label>
                                {ce.entra_inventario && <span className="muted" style={{ fontSize: '.78rem' }}>→ Inventario General</span>}
                                {ce.inventario_aplicado && <span className="badge success" style={{ fontSize: '.7rem' }}>✓ Ingresado</span>}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Resumen */}
            <div className="card" style={{ flex: '1 1 380px', minWidth: 0, padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '.5rem .75rem', borderBottom: '1px solid var(--border, #2a2f3a)' }}><strong style={{ fontSize: '.85rem', letterSpacing: '.03em' }}>RESUMEN</strong></div>
              <table className="table" style={{ fontSize: '.85rem' }}>
                <tbody>
                  <tr>
                    <td className="num" style={{ width: 190 }}>
                      <input className="input mono" type="number" step="any" value={draft.peso_kg_total || ''} disabled={!canWrite}
                        onChange={(e) => setLocal({ peso_kg_total: e.target.value === '' ? 0 : Number(e.target.value) })} placeholder="Peso Kg Total" style={{ width: 160, textAlign: 'right' }} />
                    </td>
                    <td style={{ fontWeight: 700 }}>Peso Kg Total <span className="muted" style={{ fontWeight: 400 }}>(= Peso húmedo total recepcionado · bruto, sin merma)</span>
                      {canWrite && <div><button className="btn btn-sm btn-ghost" type="button" style={{ padding: '0 .3rem', fontSize: '.72rem' }} onClick={() => setLocal({ peso_kg_total: pesoHumedoRecep })}>↺ Usar peso húmedo total recepcionado ({fmt(pesoHumedoRecep)})</button></div>}
                    </td>
                  </tr>
                  {desgloseProc.length > 0 && (
                    <>
                      <tr><td colSpan={2} className="muted" style={{ fontSize: '.72rem', fontWeight: 700, paddingTop: '.5rem' }}>Desglose por procedencia <span style={{ fontWeight: 400 }}>(peso húmedo total recepcionado)</span></td></tr>
                      {desgloseProc.map((d) => (
                        <tr key={d.procedencia}>
                          <td className="num mono" style={{ textAlign: 'right', width: 190 }}>{fmt(d.neto)}</td>
                          <td className="muted" style={{ paddingLeft: '.6rem' }}>↳ {d.procedencia}</td>
                        </tr>
                      ))}
                    </>
                  )}
                  {resumenFila(fmt(t!.reportado), 'Kg Reportado por Centros de Acopio')}
                  {(() => {
                    // Diferencia = lo que llegó − lo reportado. Positivo → verde «Kg a favor»;
                    // negativo → rojo «Kg Faltante»; ~0 → neutro.
                    const dif = t!.faltante;
                    const cero = Math.abs(dif) < 0.005;
                    const favor = dif > 0;
                    const color = cero ? undefined : (favor ? 'var(--success, #22c55e)' : 'var(--danger, #e5484d)');
                    const label = cero ? 'Sin diferencia' : (favor ? 'Kg a favor' : 'Kg Faltante');
                    return (
                      <tr>
                        <td className="num mono" style={{ textAlign: 'right', width: 190, fontWeight: 800, color }}>{fmt(Math.abs(dif))}</td>
                        <td style={{ fontWeight: 800, color }}>{label}</td>
                      </tr>
                    );
                  })()}
                  <tr>
                    <td className="num" style={{ width: 190 }}>
                      <input className="input mono" type="number" step="any" value={draft.kg_bolsas || ''} disabled={!canWrite}
                        onChange={(e) => setLocal({ kg_bolsas: e.target.value === '' ? 0 : Number(e.target.value) })} placeholder="0,00" style={{ width: 160, textAlign: 'right' }} />
                    </td>
                    <td style={{ fontWeight: 700 }}>Kg Peso de Bolsas</td>
                  </tr>
                  <tr>
                    <td className="num" style={{ width: 190 }}>
                      <input className="input mono" type="number" step="any" value={draft.muestras_lab || ''} disabled={!canWrite}
                        onChange={(e) => setLocal({ muestras_lab: e.target.value === '' ? 0 : Number(e.target.value) })} placeholder="0,00" style={{ width: 160, textAlign: 'right' }} />
                    </td>
                    <td style={{ fontWeight: 700 }}>Muestras tomadas por Laboratorio MGG</td>
                  </tr>
                  {(() => {
                    // Kg No Llegó, con etiqueta según el signo de la diferencia:
                    //  · a favor (reportado > peso)  → «KG A FAVOR» en verde
                    //  · faltante (reportado < peso) → «KG FALTANTES» en rojo
                    const favor = t!.faltante > 0;
                    const cero = Math.abs(t!.faltante) < 0.005;
                    const color = cero ? undefined : (favor ? 'var(--success, #22c55e)' : 'var(--danger, #e5484d)');
                    const label = cero ? 'Kg No Llegó' : (favor ? 'KG A FAVOR' : 'KG FALTANTES');
                    return (
                      <tr>
                        <td className="num mono" style={{ ...VERDE_BG, textAlign: 'right', width: 190, fontWeight: 800, color }}>{fmt(t!.noLlego)}</td>
                        <td style={{ fontWeight: 800, color }}>{label}</td>
                      </tr>
                    );
                  })()}
                  {resumenFila(`${fmt(t!.porcentaje)}%`, '% de lo que no llegó (descontando bolsas y muestras)', { rojo: true, verde: true })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="form-row" style={{ marginTop: '1rem' }}>
            <label>Nota <span className="muted">(opcional)</span></label>
            <textarea className="input" rows={2} value={draft.observacion} disabled={!canWrite}
              onChange={(e) => setLocal({ observacion: e.target.value })} placeholder="Observaciones de la conciliación…" />
          </div>
          <div className="muted" style={{ fontSize: '.72rem', marginTop: '.4rem' }}>
            Diferencia = Reportado − Peso Kg total (+ «Kg a favor» verde / − «Kg Faltante» rojo) · Kg No Llegó = |Kg Faltante| + Peso de Bolsas + Muestras de Laboratorio; la etiqueta cambia según el signo: «KG A FAVOR» en verde si es positivo o «KG FALTANTES» en rojo si es negativo · % = No llegó / Reportado × 100. Se guarda con «GUARDAR CONCILIACIÓN».
          </div>
        </div>
      )}

      {aBorrar && (
        <ConfirmDialog
          title="Eliminar conciliación"
          message={`¿Eliminar la Conciliación N° ${aBorrar.numero}?`}
          confirmText="Eliminar" danger
          onConfirm={() => void borrar(aBorrar)} onCancel={() => setABorrar(null)}
        />
      )}
    </Modal>
  );
}

/* ───────────── Modal: Totales (precio de compra minas → recepcionada → costo final) ───────────── */
const fmt4 = (n: number | null | undefined) => (n == null ? '—' : Number(n).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

interface TotalesDraft {
  id: string | null; numero: number; fecha: string | null;
  centros: TotalCentro[]; gastos: number; pesos_kg: number;
  humedad_prov: number; humedad_final: number; fe_esteril: number; observacion: string;
}

function TotalesModal({ numeroActual, onSaved, canWrite, actor, actorName, pesoTotal, netoHumedoTotal, desgloseProc, cajaTasa, mermaProvTotal, mermaFinalTotal, onClose }: {
  numeroActual: number | null; onSaved: () => Promise<void>;
  canWrite: boolean; actor: string; actorName: string | null; pesoTotal: number; netoHumedoTotal: number; desgloseProc: Array<{ procedencia: string; neto: number }>; cajaTasa: number;
  /** Merma de peso H2O de la Humedad Provisional (suma del lote). */
  mermaProvTotal: number;
  /** Merma de peso H2O de la Humedad Final (suma del lote). */
  mermaFinalTotal: number;
  onClose: () => void;
}) {
  const [lista, setLista] = useState<TotalesDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<'list' | 'form'>('list');
  const [draft, setDraft] = useState<TotalesDraft | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [aBorrar, setABorrar] = useState<TotalesDoc | null>(null);

  const cargar = useCallback(async () => {
    try { setLista(await listTotales()); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudieron cargar los totales', 'error'); }
  }, []);
  useEffect(() => { setLoading(true); cargar().finally(() => setLoading(false)); }, [cargar]);
  useRealtime(['recepciones_totales'], () => { void cargar(); });

  const fmtFecha = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' }); };

  function nueva() {
    const numero = numeroDocumentoRecepcion(numeroActual, lista);
    // Primer centro tomado del cierre de caja: nombre Peramanal, Total SnO2 = Saldo Kg de
    // casiterita y Precio/Tasa = tasa del cierre.
    // Pesos Kg (base RECEPCIONADA) = NETO HÚMEDO recepcionado (p. ej. 2.570). Las mermas de
    // humedad (provisional/final) se RESTAN de aquí para llegar al costo final (seco).
    setDraft({ id: null, numero, fecha: fechaRecepcionInput(new Date().toISOString()), centros: [{ nombre: 'Peramanal', sno2: pesoTotal || null, precio: cajaTasa || null }], gastos: 0, pesos_kg: netoHumedoTotal || pesoTotal || 0, humedad_prov: 0, humedad_final: 0, fe_esteril: 0, observacion: '' });
    setMode('form');
  }
  // Si no hay totales guardados, abrir directamente el formulario (no una lista vacía).
  const autoAbierto = useRef(false);
  useEffect(() => {
    if (!loading && !autoAbierto.current && canWrite && !lista.length) { autoAbierto.current = true; nueva(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, lista.length, canWrite]);
  function abrir(d: TotalesDoc) {
    setDraft({ id: d.id, numero: d.numero, fecha: fechaRecepcionInput(d.fecha), centros: d.centros.map((x) => ({ ...x })), gastos: Number(d.gastos) || 0, pesos_kg: Number(d.pesos_kg) || 0, humedad_prov: Number(d.humedad_prov) || 0, humedad_final: Number(d.humedad_final) || 0, fe_esteril: Number(d.fe_esteril) || 0, observacion: d.observacion ?? '' });
    setMode('form');
  }
  function setLocal(patch: Partial<TotalesDraft>) { setDraft((p) => (p ? { ...p, ...patch } : p)); }
  function setCentro(i: number, campo: 'nombre' | 'sno2' | 'precio', value: string) {
    setDraft((p) => p ? { ...p, centros: p.centros.map((x, j) => (j === i ? { ...x, [campo]: campo === 'nombre' ? value : (value === '' ? null : Number(value)) } : x)) } : p);
  }
  function addCentro() { setDraft((p) => (p ? { ...p, centros: [...p.centros, { nombre: '', sno2: null, precio: null }] } : p)); }
  function delCentro(i: number) { setDraft((p) => (p ? { ...p, centros: p.centros.filter((_, j) => j !== i) } : p)); }

  // Humedad de Totales = calculada desde las mermas de peso H2O del lote (no se teclea):
  //  · HUMEDAD PROVISIONAL (LABORATORIO) = merma peso H2O de Humedad Provisional
  //  · HUMEDAD ADICIONAL (FINAL)         = merma H2O Provisional − merma H2O Final
  const round2t = (n: number) => Math.round(n * 100) / 100;
  const humProvCalc = round2t(mermaProvTotal);
  const humAdicCalc = round2t(mermaProvTotal - mermaFinalTotal);
  // Mantiene el borrador sincronizado con las mermas (para que el Total SnO2 final,
  // que suma humedad_prov + humedad_final, se recalcule en vivo y se guarde correcto).
  useEffect(() => {
    setDraft((p) => {
      if (!p) return p;
      if (p.humedad_prov === humProvCalc && p.humedad_final === humAdicCalc) return p;
      return { ...p, humedad_prov: humProvCalc, humedad_final: humAdicCalc };
    });
  }, [humProvCalc, humAdicCalc, mode]);

  // La BASE «RECEPCIONADA» (Pesos Kg) sigue el NETO HÚMEDO recepcionado en vivo (p. ej.
  // 2.570), para que el costo final = neto húmedo − humedad prov − humedad final − Fe estéril.
  // Si no hay datos vivos (doc histórico, recepción ya cerrada) se respeta lo guardado.
  useEffect(() => {
    if (!(netoHumedoTotal > 0)) return;
    setDraft((p) => {
      if (!p) return p;
      if (round2t(p.pesos_kg) === round2t(netoHumedoTotal)) return p;
      return { ...p, pesos_kg: netoHumedoTotal };
    });
  }, [netoHumedoTotal, mode]);

  async function guardar() {
    const d = draft; if (!d) return;
    if ((!d.id || d.numero !== lista.find((f) => f.id === d.id)?.numero) &&
      !window.confirm(`¿Guardar los totales como recepción N.º ${d.numero}?`)) return;
    setGuardando(true);
    try {
      const campos = { fecha: fechaRecepcionIso(d.fecha ?? '', lista.find((f) => f.id === d.id)?.fecha), centros: d.centros, gastos: d.gastos, pesos_kg: d.pesos_kg, humedad_prov: humProvCalc, humedad_final: humAdicCalc, fe_esteril: d.fe_esteril, observacion: d.observacion };
      if (d.id) { await actualizarTotales(d.id, { numero: d.numero, ...campos }); toast(`Totales N° ${d.numero} actualizados`, 'success'); }
      else { await crearTotales({ numero: d.numero, actor, actorName, ...campos }); toast(`Totales N° ${d.numero} guardados`, 'success'); }
      await Promise.all([cargar(), onSaved()]); setMode('list'); setDraft(null);
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudieron guardar los totales', 'error'); }
    finally { setGuardando(false); }
  }
  async function borrar(d: TotalesDoc) {
    try { await eliminarTotales(d.id); await cargar(); toast(`Totales N° ${d.numero} eliminados`, 'success'); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo eliminar', 'error'); }
    finally { setABorrar(null); }
  }

  const t = draft ? calcTotales(draft) : null;

  const bloque = (sno2: ReactNode, precio: ReactNode, moneda: ReactNode, label: string) => (
    <tr style={{ fontWeight: 800 }}>
      <td className="num mono">{sno2}</td><td className="num mono">{precio}</td><td className="num mono">{moneda}</td><td>{label}</td>{canWrite && <td></td>}
    </tr>
  );

  const footer = mode === 'list' ? (
    <>
      <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
      {canWrite && <button className="btn btn-primary" onClick={nueva}>＋ Nuevos totales</button>}
    </>
  ) : (
    <>
      <button className="btn btn-ghost" onClick={() => { setMode('list'); setDraft(null); }}>← Volver</button>
      {canWrite && <button className="btn btn-primary" onClick={() => void guardar()} disabled={guardando}>{guardando ? 'Guardando…' : 'GUARDAR TOTALES'}</button>}
    </>
  );

  return (
    <Modal title={mode === 'list' ? '🧮 Totales — Precio de compra' : (draft?.id ? `Totales N° ${draft.numero}` : 'Nuevos totales')} size="xl" onClose={onClose} footer={footer}>
      {mode === 'list' ? (
        loading ? <CargaModulo tipo="tabla" etiqueta={"Cargando…"} /> : !lista.length ? (
          <EmptyState message="Sin totales. Usa «＋ Nuevos totales»." icon="🧮" />
        ) : (
          <div className="table-wrap" style={{ overflowX: 'auto' }}>
            <table className="table" style={{ fontSize: '.85rem' }}>
              <thead><tr><th>N° Recepción</th><th>Fecha</th><th className="num">Total SnO2 (minas)</th><th className="num">Total Moneda</th><th className="num">Tasa final</th>{canWrite && <th></th>}</tr></thead>
              <tbody>
                {lista.map((d) => (
                  <tr key={d.id} className="row-selectable" style={{ cursor: 'pointer' }} onClick={() => abrir(d)} title="Ver / editar">
                    <td className="mono" style={{ fontWeight: 700 }}>N° {d.numero}</td>
                    <td>{fmtFecha(d.fecha)}</td>
                    <td className="num mono">{fmt(d.total_sno2_minas)}</td>
                    <td className="num mono">{fmt(d.total_moneda_minas)}</td>
                    <td className="num mono" style={{ fontWeight: 700 }}>${fmt4(d.tasa_final)}</td>
                    {canWrite && <td><button className="btn btn-sm btn-ghost" title="Eliminar" onClick={(e) => { e.stopPropagation(); setABorrar(d); }}>🗑</button></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : draft && t && (
        <div>
          <div className="form-row" style={{ maxWidth: 260, marginBottom: '1rem' }}>
            <label>N° de recepción</label>
            <input className="input mono" type="number" min={1} value={draft.numero} disabled={!canWrite}
              onChange={(e) => setLocal({ numero: Math.max(1, Math.round(Number(e.target.value) || 1)) })} />
          </div>
          <div className="form-row" style={{ maxWidth: 260, marginBottom: '1rem' }}>
            <label>Fecha y hora de totales</label>
            <input className="input" type="datetime-local" value={draft.fecha ?? ''} onChange={(e) => setLocal({ fecha: e.target.value })} disabled={!canWrite} />
          </div>

          <div className="table-wrap" style={{ overflowX: 'auto' }}>
            <table className="table" style={{ fontSize: '.82rem', whiteSpace: 'nowrap' }}>
              <thead><tr>
                <th className="num" style={{ minWidth: 120 }}>Total SnO2</th>
                <th className="num" style={{ minWidth: 110 }}>Precio / Tasa</th>
                <th className="num" style={{ minWidth: 130 }}>Total Moneda</th>
                <th>Centro de costo</th>{canWrite && <th style={{ width: 30 }}></th>}
              </tr></thead>
              <tbody>
                {!draft.centros.length && <tr><td colSpan={canWrite ? 5 : 4} className="muted" style={{ textAlign: 'center' }}>Sin centros. Usa «＋ Añadir centro».</td></tr>}
                {draft.centros.map((c, i) => {
                  const moneda = (Number(c.sno2) || 0) * (Number(c.precio) || 0);
                  return (
                    <tr key={i}>
                      <td className="num"><input className="input mono" type="number" step="any" value={c.sno2 ?? ''} disabled={!canWrite} onChange={(e) => setCentro(i, 'sno2', e.target.value)} placeholder="0,00" style={{ width: 110, textAlign: 'right' }} /></td>
                      <td className="num"><input className="input mono" type="number" step="any" value={c.precio ?? ''} disabled={!canWrite} onChange={(e) => setCentro(i, 'precio', e.target.value)} placeholder="0,0000" style={{ width: 100, textAlign: 'right' }} /></td>
                      <td className="num mono">{fmt(moneda)}</td>
                      <td><input className="input" value={c.nombre} disabled={!canWrite} onChange={(e) => setCentro(i, 'nombre', e.target.value.toUpperCase())} placeholder="LOS PIJIGUAOS / P-MGG…" style={{ width: 240 }} /></td>
                      {canWrite && <td style={{ textAlign: 'center' }}><button className="btn btn-sm btn-ghost" title="Quitar" onClick={() => delCentro(i)}>🗑</button></td>}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                {bloque(fmt(t.totalSnO2Minas), `$${fmt4(t.precioMinas)}`, fmt(t.totalMonedaMinas), 'PROMEDIO DE PRECIO DE COMPRA EN MINAS')}
                <tr style={{ fontWeight: 800 }}>
                  <td className="num">
                    <input className="input mono" type="number" step="any" value={draft.pesos_kg || ''} disabled={!canWrite} onChange={(e) => setLocal({ pesos_kg: e.target.value === '' ? 0 : Number(e.target.value) })} placeholder="Pesos Kg" style={{ width: 110, textAlign: 'right', ...VERDE_BG }} />
                  </td>
                  <td className="num mono">${fmt4(t.tasaRecep)}</td>
                  <td className="num mono">{fmt(t.totalMonedaRecep)}</td>
                  <td>PROMEDIO DE PRECIO DE COMPRA RECEPCIONADA
                    {canWrite && <button type="button" className="btn btn-sm btn-ghost" style={{ padding: '0 .3rem', fontSize: '.72rem', marginLeft: '.3rem' }} onClick={() => setLocal({ pesos_kg: netoHumedoTotal })}>↺ Neto húmedo ({fmt(netoHumedoTotal)})</button>}
                  </td>{canWrite && <td></td>}
                </tr>
                {desgloseProc.length > 0 && (
                  <>
                    <tr><td colSpan={5} className="muted" style={{ fontSize: '.72rem', fontWeight: 700, paddingTop: '.4rem' }}>Desglose por procedencia <span style={{ fontWeight: 400 }}>(Peso Kg · neto húmedo)</span></td></tr>
                    {desgloseProc.map((d) => (
                      <tr key={d.procedencia}>
                        <td className="num mono" style={{ textAlign: 'right' }}>{fmt(d.neto)}</td>
                        <td></td><td></td>
                        <td className="muted">↳ {d.procedencia}</td>
                        {canWrite && <td></td>}
                      </tr>
                    ))}
                  </>
                )}
                <tr>
                  <td className="num mono" style={{ textAlign: 'right', color: 'var(--danger)', fontWeight: 700 }} title="= Merma peso H2O de Humedad Provisional (calculado, no editable)">{fmt(humProvCalc)}</td>
                  <td></td><td></td>
                  <td style={ROJO}>HUMEDAD PROVISIONAL (LABORATORIO) <span className="muted" style={{ fontWeight: 400 }}>(= merma H2O provisional)</span></td>{canWrite && <td></td>}
                </tr>
                <tr>
                  <td className="num mono" style={{ textAlign: 'right', color: 'var(--danger)', fontWeight: 700 }} title="= Merma peso H2O de Humedad Provisional − Merma peso H2O de Humedad Final (calculado, no editable)">{fmt(humAdicCalc)}</td>
                  <td></td><td></td>
                  <td style={ROJO}>HUMEDAD ADICIONAL (FINAL) <span className="muted" style={{ fontWeight: 400 }}>(= merma H2O prov. − merma H2O final)</span></td>{canWrite && <td></td>}
                </tr>
                <tr>
                  <td className="num"><input className="input mono" type="number" step="any" value={draft.fe_esteril || ''} disabled={!canWrite} onChange={(e) => setLocal({ fe_esteril: e.target.value === '' ? 0 : Number(e.target.value) })} placeholder="0,00" style={{ width: 110, textAlign: 'right' }} /></td>
                  <td></td><td></td><td style={{ fontWeight: 700 }}>Fe estéril <span className="muted" style={{ fontWeight: 400 }}>(se resta)</span></td>{canWrite && <td></td>}
                </tr>
                {bloque(fmt(t.totalSnO2Final), `$${fmt4(t.tasaFinal)}`, fmt(t.totalMonedaFinal), 'PROMEDIO DE PRECIO DE COSTO FINAL')}
              </tfoot>
            </table>
          </div>
          {canWrite && <button className="btn btn-sm btn-ghost" style={{ marginTop: '.4rem' }} onClick={addCentro}>＋ Añadir centro</button>}

          <div className="form-row" style={{ marginTop: '1rem' }}>
            <label>Nota <span className="muted">(opcional)</span></label>
            <textarea className="input" rows={2} value={draft.observacion} disabled={!canWrite} onChange={(e) => setLocal({ observacion: e.target.value })} placeholder="Observaciones…" />
          </div>
          <div className="muted" style={{ fontSize: '.72rem', marginTop: '.4rem' }}>
            Total Moneda (centro) = Total SnO2 × Precio/Tasa · MINAS: SnO2 = Σ kg, Moneda = Σ(kg×precio), Precio = Moneda/SnO2 ·
            RECEPCIONADA: SnO2 = Pesos Kg, Moneda = Moneda de MINAS, Tasa = Moneda/Pesos Kg ·
            COSTO FINAL: SnO2 = Pesos Kg (neto húmedo) − Humedad Prov − Humedad Final − Fe estéril, Moneda = Moneda RECEPCIONADA, Tasa = Moneda/SnO2.
          </div>
        </div>
      )}

      {aBorrar && (
        <ConfirmDialog title="Eliminar totales" message={`¿Eliminar los Totales N° ${aBorrar.numero}?`} confirmText="Eliminar" danger
          onConfirm={() => void borrar(aBorrar)} onCancel={() => setABorrar(null)} />
      )}
    </Modal>
  );
}

/* ───────────── Modal: Cerrar recepción (histórico de TODOS los datos) ───────────── */
function CierresModal({ numeroActual, canWrite, actor, actorName, onCerrado, onClose }: {
  numeroActual: number | null;
  canWrite: boolean; actor: string; actorName: string | null;
  /** Se llama al cerrar una recepción: refresca la hoja de trabajo del padre (queda en blanco). */
  onCerrado?: () => void;
  onClose: () => void;
}) {
  const [mensajeWhatsapp, setMensajeWhatsapp] = useState<string | null>(null);
  const [lista, setLista] = useState<CierreRecepcion[]>([]);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<'list' | 'cerrar' | 'detalle'>('list');
  const [numero, setNumero] = useState(1);
  const [obs, setObs] = useState('');
  const [cerrando, setCerrando] = useState(false);
  const [ver, setVer] = useState<CierreRecepcion | null>(null);
  const [aBorrar, setABorrar] = useState<CierreRecepcion | null>(null);
  const [aReabrir, setAReabrir] = useState<CierreRecepcion | null>(null);
  const [motivoReabrir, setMotivoReabrir] = useState('');
  const [reabriendo, setReabriendo] = useState(false);

  const cargar = useCallback(async () => {
    try { setLista(await listCierres()); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudieron cargar los cierres', 'error'); }
  }, []);
  useEffect(() => { setLoading(true); cargar().finally(() => setLoading(false)); }, [cargar]);
  useRealtime(['recepciones_cierres'], () => { void cargar(); });

  const fmtFecha = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' }); };

  function abrirCerrar() { setNumero(numeroActual ?? lista.reduce((m, c) => Math.max(m, c.numero), 0) + 1); setObs(''); setMode('cerrar'); }
  async function confirmarCierre() {
    if (cerrando) return;
    const numeroConfirmado = numeroActual ?? numero;
    if (!window.confirm(`¿Cerrar la recepción N.º ${numeroConfirmado} y guardarla en el histórico?`)) return;
    setCerrando(true);
    try {
      const [conciliaciones, totales] = await Promise.all([listConciliaciones(), listTotales()]);
      const vigente = numeroRecepcionActual(conciliaciones, totales);
      if (vigente != null && vigente !== numeroConfirmado) {
        onCerrado?.();
        toast(`El número vigente cambió a ${vigente}. Confirma el cierre con el número actualizado.`, 'warning');
        return;
      }
      const c = await cerrarRecepcion({ numero: numeroConfirmado, actor, actorName, observacion: obs, almacen: 'General', subalmacen: null });
      await cargar(); setMode('list');
      // La foto quedó guardada en el histórico y los datos de trabajo se borraron:
      // refrescamos la hoja del padre para que quede EN BLANCO al instante.
      onCerrado?.();
      toast(`Recepción N° ${c.numero} cerrada. La hoja quedó en blanco; el histórico guardó todo.`, 'success');
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo cerrar la recepción', 'error'); }
    finally { setCerrando(false); }
  }
  async function borrar(c: CierreRecepcion) {
    try { await eliminarCierre(c.id); await cargar(); toast(`Cierre N° ${c.numero} eliminado`, 'success'); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo eliminar', 'error'); }
    finally { setABorrar(null); }
  }
  async function reabrir(c: CierreRecepcion) {
    const mot = motivoReabrir.trim();
    if (mot.length < 3) {
      toast('Debes indicar el motivo para volver a abrir la recepción.', 'warning');
      return;
    }
    setReabriendo(true);
    try {
      const { pesosRestaurados } = await reabrirCierre(c, { actor, actorName, motivo: mot });
      await cargar(); setVer(null); setAReabrir(null); setMotivoReabrir(''); setMode('list');
      // Los datos volvieron a la hoja de trabajo: la refrescamos en el padre.
      onCerrado?.();
      if (pesosRestaurados) {
        toast(`Recepción N° ${c.numero} reabierta (Motivo: ${mot}). Volvió a la hoja de trabajo para modificar.`, 'success');
      } else {
        // Foto vieja (cerrada antes de la foto de pesos): los bigbags/pesadas no estaban en la
        // foto y NO se pudieron restaurar. Se avisa para que se recarguen a mano.
        toast(`Recepción N° ${c.numero} reabierta, pero sus BIG BAGS/PESADAS no estaban en la foto (cierre de una versión anterior) y deberás recargarlos a mano.`, 'warning');
      }
    } catch (e) {
      // Los errores de Supabase (PostgrestError) NO son instancias de Error pero traen
      // `message`: mostramos el motivo real en vez del genérico para poder diagnosticar.
      const msg = e instanceof Error ? e.message
        : (e && typeof e === 'object' && 'message' in e && (e as { message?: unknown }).message)
          ? String((e as { message: unknown }).message)
          : 'No se pudo reabrir la recepción.';
      toast(msg, 'error');
    }
    finally { setReabriendo(false); }
  }

  const snap = (ver?.snapshot ?? {}) as Record<string, unknown>;
  const arr = (k: string): unknown[] => (Array.isArray(snap[k]) ? snap[k] as unknown[] : []);
  function compartirCierre(cierre: CierreRecepcion) {
    const filas = resumirProcedencias(
      arr('recepciones') as RecepcionLab[], arr('analisis') as AnalisisRow[],
      arr('humedad_final') as HumedadFinalRow[], arr('minerales') as MineralLab[],
      [], arr('bigbags') as BigbagRow[],
    );
    const total = (arr('totales') as TotalesDoc[]).find((t) => Number(t.numero) === Number(cierre.numero));
    setMensajeWhatsapp(whatsappResumenRecepcion(`RECEPCIÓN CERRADA N.º ${cierre.numero} · RESUMEN`, filas, cierre.observacion, total?.tasa_final));
  }

  const footer = mode === 'cerrar' ? (
    <>
      <button className="btn btn-ghost" onClick={() => setMode('list')}>← Volver</button>
      {canWrite && <button className="btn btn-primary" onClick={() => void confirmarCierre()} disabled={cerrando}>{cerrando ? 'Cerrando…' : '🔒 CERRAR RECEPCIÓN'}</button>}
    </>
  ) : mode === 'detalle' ? (
    <>
      <button className="btn btn-ghost" onClick={() => { setVer(null); setMode('list'); }}>← Volver</button>
      {ver && <button className="btn btn-ghost" onClick={() => compartirCierre(ver)}>💬 Resumen por WhatsApp</button>}
      {canWrite && ver && <button className="btn" style={{ background: 'var(--warning)', color: '#111', border: 'none' }} onClick={() => setAReabrir(ver)} disabled={reabriendo} title="Devolver esta recepción a la hoja de trabajo para modificarla (revierte su ingreso al inventario)">{reabriendo ? 'Reabriendo…' : '✏️ Reabrir / Modificar'}</button>}
    </>
  ) : (
    <>
      <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
      {canWrite && <button className="btn btn-primary" onClick={abrirCerrar}>🔒 Cerrar recepción</button>}
    </>
  );

  return (
    <Modal title={mode === 'cerrar' ? 'Cerrar recepción' : mode === 'detalle' ? `Recepción cerrada N° ${ver?.numero ?? ''}` : '🔒 Recepciones cerradas (histórico)'} size="xl" onClose={onClose} footer={footer}>
      {mode === 'list' && (
        loading ? <CargaModulo tipo="tabla" etiqueta={"Cargando…"} /> : !lista.length ? (
          <EmptyState message="Sin recepciones cerradas. Usa «🔒 Cerrar recepción»." icon="🔒" />
        ) : (
          <div className="table-wrap" style={{ overflowX: 'auto' }}>
            <table className="table" style={{ fontSize: '.85rem' }}>
              <thead><tr><th>N° Recepción</th><th>Fecha</th><th>Ingresos resguardo</th>{canWrite && <th></th>}</tr></thead>
              <tbody>
                {lista.map((c) => {
                  const ingArr = (c.snapshot as Record<string, unknown>).ingresos_resguardo;
                  const ing = Array.isArray(ingArr) ? ingArr.length : 0;
                  return (
                    <tr key={c.id} className="row-selectable" style={{ cursor: 'pointer' }} onClick={() => { setVer(c); setMode('detalle'); }} title="Ver detalle">
                      <td className="mono" style={{ fontWeight: 700 }}>N° {c.numero}</td>
                      <td>{fmtFecha(c.fecha)}</td>
                      <td className="mono">{ing}</td>
                      {canWrite && (
                        <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                          <button className="btn btn-sm btn-ghost" title="Reabrir recepción (con motivo)" onClick={() => { setMotivoReabrir(''); setAReabrir(c); }}>🔓 Reabrir</button>
                          <button className="btn btn-sm btn-ghost" title="Eliminar" onClick={() => setABorrar(c)}>🗑</button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      )}

      {mode === 'cerrar' && (
        <div>
          <div className="form-row" style={{ maxWidth: 260 }}>
            <label>N° de recepción</label>
            <input className="input mono" type="number" min={1} value={numeroActual ?? numero} readOnly={numeroActual != null} onChange={(e) => setNumero(Math.max(1, Math.round(Number(e.target.value) || 1)))} />
          </div>
          <div className="form-row" style={{ marginTop: '.75rem' }}>
            <label>Nota <span className="muted">(opcional)</span></label>
            <textarea className="input" rows={2} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Observaciones del cierre…" />
          </div>
          <div className="card" style={{ marginTop: '.75rem', borderColor: 'var(--warning)' }}>
            <small>Al cerrar se guarda una <strong>foto de todos los datos</strong> (recepciones, análisis, humedad, conciliación N° {numero} y totales N° {numero}). El <strong>NETO SECO</strong> de las pesadas disponibles ingresa al <strong>Inventario General</strong> (producto <strong>Casiterita</strong>) con la <strong>tasa final de Totales</strong>. Los centros <strong>RESGUARDO «entra al inventario»</strong> ingresan <strong>sin tasa</strong>.</small>
          </div>
        </div>
      )}

      {mode === 'detalle' && ver && (
        <div style={{ display: 'grid', gap: '.5rem' }}>
          <div className="detail-row"><div className="k">N° Recepción</div><div className="v mono">N° {ver.numero}</div></div>
          <div className="detail-row"><div className="k">Fecha de cierre</div><div className="v">{fmtFecha(ver.fecha)}</div></div>
          {ver.observacion && <div className="detail-row"><div className="k">Nota</div><div className="v">{ver.observacion}</div></div>}
          <div className="detail-row"><div className="k">Recepciones (kg)</div><div className="v mono">{arr('recepciones').length}</div></div>
          <div className="detail-row"><div className="k">Análisis químicos</div><div className="v mono">{arr('analisis').length}</div></div>
          <div className="detail-row"><div className="k">Conciliaciones</div><div className="v mono">{arr('conciliaciones').length}</div></div>
          <div className="detail-row"><div className="k">Totales</div><div className="v mono">{arr('totales').length}</div></div>

          {/* Resultados de laboratorio guardados al cerrar (Prom. por mineral) */}
          {arr('analisis').length > 0 && (() => {
            const mins = (arr('minerales') as MineralLab[]).filter((m) => m.activo !== false);
            const anas = arr('analisis') as Array<{ n_analisis: number | null; analisis: AnalisisLab }>;
            if (!mins.length) return null;
            return (
              <div className="card" style={{ padding: 0, overflow: 'hidden', marginTop: '.4rem' }}>
                <div className="card-title" style={{ padding: '.45rem .7rem' }}><span>🧪 Resultados de laboratorio (Prom. por mineral)</span></div>
                <div className="table-wrap" style={{ overflowX: 'auto' }}><table className="table" style={{ fontSize: '.8rem', whiteSpace: 'nowrap' }}>
                  <thead><tr><th>N° Análisis</th>{mins.map((m) => <th key={m.id} className="num">{m.nombre}</th>)}</tr></thead>
                  <tbody>
                    {anas.map((r, i) => (
                      <tr key={i}>
                        <td className="mono" style={{ fontWeight: 700 }}>{r.n_analisis ?? '—'}</td>
                        {mins.map((m) => { const p = promElemento(r.analisis, m.clave, m.columnas === 'abc', nLecturas(m)); return <td key={m.id} className="num mono">{p == null ? '—' : fmtPct(p)}</td>; })}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr style={{ fontWeight: 800 }}>
                    <td style={{ textAlign: 'right' }}>Promedio del lote</td>
                    {mins.map((m) => { const pl = promedioLote(anas, m.clave, m.columnas === 'abc', nLecturas(m)); return <td key={m.id} className="num mono" style={{ color: 'var(--primary-3)' }}>{pl == null ? '—' : fmtPct(pl)}</td>; })}
                  </tr></tfoot>
                </table></div>
              </div>
            );
          })()}

          {/* Humedad provisional guardada al cerrar */}
          {arr('humedad_prov').length > 0 && (() => {
            const filas = arr('humedad_prov') as Array<{ peso_humedo: number | null; peso_seco: number | null }>;
            const mermaTot = filas.reduce((a, r) => a + (mermaH2OProv(r) ?? 0), 0);
            return (
              <div className="card" style={{ padding: 0, overflow: 'hidden', marginTop: '.4rem' }}>
                <div className="card-title" style={{ padding: '.45rem .7rem' }}><span>💧 Humedad provisional</span></div>
                <div className="table-wrap" style={{ overflowX: 'auto' }}><table className="table" style={{ fontSize: '.8rem', whiteSpace: 'nowrap' }}>
                  <thead><tr><th className="num">Peso (Gr) Húmedos</th><th className="num">Peso (Gr) seco</th><th className="num">% Humedad</th><th className="num">Merma peso H2O</th></tr></thead>
                  <tbody>
                    {filas.map((r, i) => (
                      <tr key={i}>
                        <td className="num mono">{fmt(r.peso_humedo)}</td>
                        <td className="num mono">{fmt(r.peso_seco)}</td>
                        <td className="num mono" style={{ fontWeight: 700, color: 'var(--primary-3)' }}>{fmtH(pctHumedadProv(r))}</td>
                        <td className="num mono">{(() => { const m = mermaH2OProv(r); return m == null ? '—' : fmt(m); })()}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr style={{ fontWeight: 800 }}>
                    <td colSpan={2} style={{ textAlign: 'right' }}>Promedio del lote</td>
                    <td className="num mono">{fmtH(promedioHumedadProv(filas))}</td>
                    <td className="num mono">{fmt(mermaTot)}</td>
                  </tr></tfoot>
                </table></div>
              </div>
            );
          })()}

          {/* Humedad final guardada al cerrar (por procedencia) */}
          {arr('humedad_final').length > 0 && (() => {
            const filas = arr('humedad_final') as Array<{ peso_recogido: number | null; procedencia?: string | null; neto_humedo?: number | null; auto?: boolean | null }>;
            const pesoKgSnap = (arr('recepciones') as Array<{ peso_kg?: number | null }>).reduce((a, r) => a + (Number(r.peso_kg) || 0), 0);
            const mermaDe = (r: { peso_recogido: number | null; neto_humedo?: number | null; auto?: boolean | null }) =>
              (r.auto ? mermaFinalProc(r.neto_humedo ?? null, r.peso_recogido) : mermaH2OFinal(pesoKgSnap, r.peso_recogido));
            const recogidoTot = filas.reduce((a, r) => a + (Number(r.peso_recogido) || 0), 0);
            const netoHumTot = filas.reduce((a, r) => a + (Number(r.neto_humedo) || 0), 0);
            const mermaTot = filas.reduce((a, r) => a + (mermaDe(r) ?? 0), 0);
            const pctLote = netoHumTot > 0 ? (mermaTot / netoHumTot) * 100 : null;
            return (
              <div className="card" style={{ padding: 0, overflow: 'hidden', marginTop: '.4rem' }}>
                <div className="card-title" style={{ padding: '.45rem .7rem' }}><span>💧 Humedad final (por procedencia)</span></div>
                <div className="table-wrap" style={{ overflowX: 'auto' }}><table className="table" style={{ fontSize: '.8rem', whiteSpace: 'nowrap' }}>
                  <thead><tr><th>Procedencia</th><th className="num">Neto húmedo</th><th className="num">Peso (Kg) recogido</th><th className="num">Merma peso H2O</th><th className="num">% Humedad final</th></tr></thead>
                  <tbody>
                    {filas.map((r, i) => (
                      <tr key={i}>
                        <td style={{ fontWeight: 600 }}>{r.procedencia || <span className="muted">—</span>}</td>
                        <td className="num mono">{fmt(r.neto_humedo)}</td>
                        <td className="num mono">{fmt(r.peso_recogido)}</td>
                        <td className="num mono">{(() => { const m = mermaDe(r); return m == null ? '—' : fmt(m); })()}</td>
                        <td className="num mono" style={{ fontWeight: 700, color: 'var(--primary-3)' }}>{fmtH(r.auto ? pctFinalProc(r.neto_humedo ?? null, r.peso_recogido) : pctHumedadFinal(pesoKgSnap, r.peso_recogido))}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr style={{ fontWeight: 800 }}>
                    <td>TOTAL</td>
                    <td className="num mono">{fmt(netoHumTot)}</td>
                    <td className="num mono">{fmt(recogidoTot)}</td>
                    <td className="num mono">{fmt(mermaTot)}</td>
                    <td className="num mono">{fmtH(pctLote)}</td>
                  </tr></tfoot>
                </table></div>
              </div>
            );
          })()}

          {(() => {
            const ing = (snap as Record<string, unknown>).ingreso_casiterita as { almacen: string; kg: number; tasa: number } | null | undefined;
            return ing ? (
              <div className="detail-row"><div className="k">Neto seco → inventario</div>
                <div className="v mono">{fmt(ing.kg)} kg · {ing.almacen === 'General' ? 'Inventario General' : ing.almacen} · tasa {fmt4(ing.tasa)}</div></div>
            ) : null;
          })()}

          {arr('ingresos_resguardo').length > 0 && (
            <div className="card" style={{ padding: 0, overflow: 'hidden', marginTop: '.4rem' }}>
              <div className="card-title" style={{ padding: '.45rem .7rem' }}><span>Ingresos al inventario por RESGUARDO (sin tasa)</span></div>
              <div className="table-wrap"><table className="table" style={{ fontSize: '.82rem' }}>
                <thead><tr><th>Centro</th><th>Almacén</th><th className="num">KG</th></tr></thead>
                <tbody>
                  {(arr('ingresos_resguardo') as Array<{ centro: string; almacen: string; kg: number }>).map((g, i) => (
                    <tr key={i}><td>{g.centro || '—'}</td><td>{g.almacen === 'General' ? 'Inventario General' : g.almacen}</td><td className="num mono">{fmt(g.kg)}</td></tr>
                  ))}
                </tbody>
              </table></div>
            </div>
          )}
          <div className="muted" style={{ fontSize: '.72rem' }}>La foto guarda todos los datos de la recepción al momento del cierre.</div>
        </div>
      )}
      {mensajeWhatsapp && <RecepcionWhatsapp texto={mensajeWhatsapp} onClose={() => setMensajeWhatsapp(null)} />}

      {aBorrar && (
        <ConfirmDialog title="Eliminar cierre" message={`¿Eliminar el cierre de la Recepción N° ${aBorrar.numero}? (no revierte el inventario ya ingresado)`}
          confirmText="Eliminar" danger onConfirm={() => void borrar(aBorrar)} onCancel={() => setABorrar(null)} />
      )}
      {aReabrir && (
        <Modal
          title={`🔓 Reabrir Recepción N° ${aReabrir.numero}`}
          size="md"
          onClose={() => { if (!reabriendo) { setAReabrir(null); setMotivoReabrir(''); } }}
          footer={
            <>
              <button className="btn btn-ghost" disabled={reabriendo} onClick={() => { setAReabrir(null); setMotivoReabrir(''); }}>Cancelar</button>
              <button
                className="btn"
                style={{ background: 'var(--warning)', color: '#111', border: 'none', fontWeight: 700 }}
                disabled={reabriendo || motivoReabrir.trim().length < 3}
                onClick={() => void reabrir(aReabrir)}
              >
                {reabriendo ? 'Reabriendo…' : `🔓 Reabrir N° ${aReabrir.numero}`}
              </button>
            </>
          }
        >
          <p style={{ fontSize: '.86rem', marginTop: 0 }}>
            Se devolverán todos los datos de la <strong>Recepción N° {aReabrir.numero}</strong> a la hoja de trabajo para modificarla y se revertirá su ingreso al inventario (neto seco + resguardos). La hoja de trabajo actual debe estar vacía.
          </p>
          {!cierreTienePesosEnFoto(aReabrir) && (
            <div className="card" style={{ borderColor: 'var(--warning)', marginBottom: '.65rem', fontSize: '.8rem' }}>
              ⚠️ Esta recepción se cerró con una versión anterior y su foto no incluye los BIG BAGS/PESADAS; tendrás que recargarlos a mano.
            </div>
          )}
          <div className="form-row">
            <label>Motivo de reapertura <span style={{ color: 'var(--danger)' }}>*</span></label>
            <textarea
              className="input"
              rows={3}
              autoFocus
              value={motivoReabrir}
              onChange={(e) => setMotivoReabrir(e.target.value)}
              placeholder="Ej. Faltó cargar un pesaje / corrección de análisis / se cerró por error…"
            />
            <small className="muted">El motivo queda registrado en la auditoría y en el movimiento de reversión.</small>
          </div>
        </Modal>
      )}
    </Modal>
  );
}

/* ───────── Resumen «hoja de recepción» (Resúmenes → vista previa + PDF) ───────── */

function ResumenRecepcionModal({ resumen, fechaOrigen, canWrite, onSaved, onClose }: {
  resumen: ResumenRecepcionData; fechaOrigen: FechaResumenOrigen | null; canWrite: boolean;
  onSaved: () => Promise<void>; onClose: () => void;
}) {
  const kg = (n: number) => Number(n || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pc = (n: number) => `${Number(n || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
  const bd = '1px solid var(--border, #2a3240)';
  const cellL: CSSProperties = { border: bd, padding: '.45rem .6rem', fontWeight: 700 };
  const cellV: CSSProperties = { border: bd, padding: '.45rem .6rem', textAlign: 'center', fontWeight: 700, fontFamily: 'ui-monospace, monospace' };
  const cellO: CSSProperties = { border: bd, padding: '.45rem .6rem', fontSize: '.78rem', color: 'var(--muted, #9aa4b2)' };
  const merma: CSSProperties = { background: 'rgba(148,163,184,.08)' };
  return (
    <Modal
      title="📊 Resumen · Hoja de recepción"
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
          <button className="btn btn-primary" onClick={() => void descargarResumenRecepcionPdf(resumen)}>↓ PDF (vista previa)</button>
        </>
      }
    >
      {fechaOrigen && <FechaResumenRecepcion key={fechaOrigen.id + fechaOrigen.fecha} origen={fechaOrigen} canWrite={canWrite} onSaved={onSaved} />}
      <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: '.9rem' }}>
        <tbody>
          <tr><td style={cellL}>RECEPCIÓN#</td><td style={cellV} colSpan={3}>{resumen.numero || '—'}</td><td style={cellO}></td></tr>
          <tr><td style={cellL}>FECHA:</td><td style={cellV} colSpan={3}>{resumen.fecha || '—'}</td><td style={cellO}></td></tr>
          <tr><td style={cellL}>Procedencia C/A:</td><td style={{ ...cellV, fontWeight: 500 }} colSpan={3}>{resumen.procedencia || '—'}</td><td style={{ ...cellO, fontWeight: 700, textAlign: 'center', color: 'var(--text)' }}>Observaciones</td></tr>
          <tr><td style={cellL}>Kg neto Centro de Acopio:</td><td style={cellV} colSpan={3}>{kg(resumen.kgCentroAcopio)}</td><td style={cellO}>{resumen.obsBolsas}</td></tr>
          <tr><td style={{ ...cellL, ...merma, fontWeight: 500 }}>Merma no llegó</td><td style={{ ...cellV, ...merma, fontWeight: 500 }} colSpan={3}>{kg(resumen.mermaNoLlego)}</td><td style={{ ...cellO, ...merma }}>{pc(resumen.pctNoLlego)}</td></tr>
          <tr><td style={cellL}>Kg neto Recibidos por Ops:</td><td style={cellV} colSpan={3}>{kg(resumen.kgRecibidos)}</td><td style={cellO}>{resumen.obsBigbags}</td></tr>
          <tr><td style={{ ...cellL, ...merma, fontWeight: 500 }}>Merma humedad</td><td style={{ ...cellV, ...merma, fontWeight: 500 }} colSpan={3}>{kg(resumen.mermaHumedad)}</td><td style={{ ...cellO, ...merma }}>{pc(resumen.pctHumedad)}</td></tr>
          <tr><td style={cellL}>Kg neto Secos:</td><td style={cellV} colSpan={3}>{kg(resumen.kgSecos)}</td><td style={cellO}>Si el material viene seco se repite el paso de Ops</td></tr>
          <tr><td style={{ ...cellL, ...merma, fontWeight: 500 }}>Merma Fe</td><td style={{ ...cellV, ...merma, fontWeight: 500 }} colSpan={3}>{kg(resumen.mermaFe)}</td><td style={{ ...cellO, ...merma }}>{pc(resumen.pctFe)}</td></tr>
          <tr><td style={{ ...cellL, background: 'rgba(255,196,0,.14)' }}>Kg neto finales seco y limpio:</td><td style={{ ...cellV, background: 'rgba(255,196,0,.14)' }} colSpan={3}>{kg(resumen.kgFinales)}</td><td style={cellO}>Si el material viene sin Fe y limpio se repite el paso de Ops</td></tr>
          <tr>
            <td style={cellL}>Tenor Sn:</td>
            <td style={cellV} colSpan={3}>
              {resumen.tenores.length ? (
                <div style={{ display: 'flex', gap: '.4rem .9rem', justifyContent: 'center', flexWrap: 'wrap' }}>
                  {resumen.tenores.map((t, i) => (
                    <span key={i} title={`Muestra ${i + 1}`}>{kg(t)}</span>
                  ))}
                </div>
              ) : '—'}
            </td>
            <td style={cellO}>{resumen.tenorProm ? `Prom: ${kg(resumen.tenorProm)}` : ''}</td>
          </tr>
          <tr><td style={cellL}>Kg Neto de Sn:</td><td style={{ ...cellV, fontSize: '1.05rem' }} colSpan={3}>{kg(resumen.kgNetoSn)}</td><td style={cellO}></td></tr>
        </tbody>
      </table>
      {resumen.desgloseProc && resumen.desgloseProc.length > 0 && (
        <div style={{ marginTop: '.8rem' }}>
          <div style={{ fontWeight: 700, fontSize: '.85rem', marginBottom: '.35rem' }}>Desglose por procedencia <span className="muted" style={{ fontWeight: 400 }}>(Humedad Final)</span></div>
          <div className="table-wrap" style={{ overflowX: 'auto' }}>
            <table className="table" style={{ fontSize: '.8rem', whiteSpace: 'nowrap' }}>
              <thead><tr><th>Procedencia</th><th className="num">Neto húmedo</th><th className="num">Recogido (seco)</th><th className="num">Merma H2O</th><th className="num">% Humedad final</th></tr></thead>
              <tbody>
                {resumen.desgloseProc.map((x, i) => (
                  <tr key={i}>
                    <td style={{ fontWeight: 600 }}>{x.procedencia}</td>
                    <td className="num mono">{kg(x.netoHumedo)}</td>
                    <td className="num mono">{kg(x.recogido)}</td>
                    <td className="num mono">{kg(x.merma)}</td>
                    <td className="num mono" style={{ fontWeight: 700, color: 'var(--primary-3)' }}>{kg(x.pct)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <small className="muted" style={{ display: 'block', marginTop: '.6rem' }}>
        Se arma con los datos ya cargados: recepción/pesadas, conciliación, humedad, Fe (Totales) y análisis. El PDF abre en vista previa antes de descargar.
      </small>
    </Modal>
  );
}
