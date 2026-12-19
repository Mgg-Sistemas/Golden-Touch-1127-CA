// Golden Touch · Edge Function: tasa-bcv
// Trae la tasa oficial del BCV (USD y EUR) desde una API pública y la guarda
// en `tasa_cambio` (historial) + `config` (snapshot del día). Cache diario:
// si ya existe la del día y no se fuerza, la devuelve sin volver a consultar.
//
// Body opcional: { force?: boolean }
//   · force de un admin pleno: consulta siempre.
//   · force de cualquier otro: solo consulta si lo guardado tiene ≥ 10 min
//     (throttle en servidor); si no, devuelve lo guardado.
// Respuesta: { ok: true, usd: number, eur: number|null, fecha: 'YYYY-MM-DD', cached: boolean }
//
// Quién puede llamarla: ver _shared/tasas.ts (usuario activo, cron de servicio
// o —en transición— la anon con throttle).
//
// Env:
//   SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY (estándar)
//   BCV_API_URL (opcional; un endpoint con ambas) · BCV_USD_URL · BCV_EUR_URL
//   TASAS_CRON_SECRET · TASAS_EXIGIR_AUTH (ver _shared/tasas.ts)

import {
  CORS, json, identificarLlamador, forceDeAdmin, fetchT, leerPayload,
  esReciente, fechaHoyVE, round2, positivo,
} from '../_shared/tasas.ts';
import { fechaEfectivaBcv } from '../_shared/calendarioBancario.ts';

/** Extrae un precio numérico (> 0 y finito) de varias formas posibles del payload. */
function precio(monitor: unknown): number | null {
  if (monitor == null) return null;
  if (typeof monitor === 'object') {
    const m = monitor as Record<string, unknown>;
    return positivo(m.price ?? m.promedio ?? m.value ?? m.tasa);
  }
  return positivo(monitor);
}

/** Convierte un número con formato venezolano ("1.011,4472") a number. */
function parsearNumeroBcv(raw: string | undefined | null): number | null {
  if (!raw) return null;
  const limpio = raw.trim().replace(/\./g, '').replace(',', '.');
  return positivo(limpio);
}

/** Extrae USD, EUR y Fecha Valor (YYYY-MM-DD) desde el HTML oficial del BCV. */
function parsearHtmlBcv(html: string): { usd: number | null; eur: number | null; fechaValor: string | null } | null {
  const mUsd = html.match(/id=["']dolar["'][\s\S]{0,900}?<strong[^>]*>\s*([\d.,]+)\s*<\/strong>/i);
  const mEur = html.match(/id=["']euro["'][\s\S]{0,900}?<strong[^>]*>\s*([\d.,]+)\s*<\/strong>/i);
  const mFecha = html.match(/Fecha\s*Valor\s*:[\s\S]{0,220}?content=["'](\d{4}-\d{2}-\d{2})/i);

  const usd = parsearNumeroBcv(mUsd?.[1]);
  const eur = parsearNumeroBcv(mEur?.[1]);
  const fechaValor = mFecha?.[1] ?? null;

  if (usd == null && eur == null) return null;
  return { usd, eur, fechaValor };
}

/** Extrae YYYY-MM-DD de campos de fecha en APIs JSON (ej. fechaActualizacion). */
function fechaIsoDeApi(monitor: unknown): string | null {
  if (!monitor || typeof monitor !== 'object') return null;
  const m = monitor as Record<string, unknown>;
  const raw = m.fechaActualizacion ?? m.fecha ?? m.date ?? m.updatedAt;
  if (typeof raw !== 'string') return null;
  const match = raw.match(/(\d{4}-\d{2}-\d{2})/);
  return match?.[1] ?? null;
}

interface CandidatoTasa {
  usd: number;
  eur: number | null;
  fecha: string | null;
  origen: 'bcv-web' | 'dolarapi';
}

function elegirMejorCandidato(
  candidatos: CandidatoTasa[],
  esBancario: boolean,
): CandidatoTasa | null {
  if (!candidatos.length) return null;
  if (candidatos.length === 1) return candidatos[0];

  const ordenado = [...candidatos].sort((a, b) => {
    // 1) Si ambos traen fecha, la más reciente manda (ej. lunes 2026-12-21 > viernes 2026-12-18)
    if (a.fecha && b.fecha && a.fecha !== b.fecha) {
      return b.fecha.localeCompare(a.fecha);
    }
    // 2) En fines de semana/feriados o misma fecha, priorizar mayor valor
    if (esBancario && b.usd !== a.usd) {
      return b.usd - a.usd;
    }
    // 3) Si empatan, preferir la web oficial del BCV
    if (a.origen !== b.origen) return a.origen === 'bcv-web' ? -1 : 1;
    return b.usd - a.usd;
  });

  const ganador = ordenado[0];
  if (ganador.eur == null) {
    const conEur = ordenado.find((c) => c.eur != null);
    if (conEur) return { ...ganador, eur: conEur.eur };
  }
  return ganador;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const llamador = await identificarLlamador(req);
  if (llamador instanceof Response) return llamador;
  const supabase = llamador.db;

  const payload = await leerPayload<{ force?: boolean }>(req);
  const forzarAdmin = forceDeAdmin(llamador, payload);
  const pideForce = payload.force === true;

  const fechaHoy = fechaHoyVE();
  const infoBancario = fechaEfectivaBcv(fechaHoy);
  // Cuando sea feriado bancario o fin de semana, la tasa rige para el próximo día hábil (ej: martes)
  const fecha = infoBancario.fecha;

  // 1) Cache: la del día/fecha valor (sin force) o lo guardado hace < 10 min (force de no-admin).
  if (!forzarAdmin) {
    const { data: cfg, error: cfgErr } = await supabase
      .from('config').select('value, updated_at').eq('key', 'tesoreria.tasa_hoy').maybeSingle();
    if (cfgErr) console.error('tasa-bcv: leer config', cfgErr);
    const v = cfg?.value as { usd?: number; eur?: number; fecha?: string } | undefined;
    if (v && typeof v.usd === 'number') {
      const delDia = infoBancario.esBancario
        ? v.fecha === fecha
        : (v.fecha === fecha || v.fecha === fechaHoy);
      const reciente = esReciente(cfg?.updated_at ? { at: String(cfg.updated_at) } : null);
      if (delDia && (!pideForce || reciente)) {
        return json({
          ok: true,
          usd: v.usd,
          eur: v.eur ?? null,
          fecha: v.fecha ?? fecha,
          esBancario: infoBancario.esBancario,
          proximoDiaHabil: infoBancario.fecha,
          motivoBancario: infoBancario.motivo,
          cached: true,
        });
      }
    }
  }

  // 2) Consultar BCV oficial (web directa) y API pública en paralelo.
  //    En fines de semana/feriados el BCV publica la tasa del próximo día hábil (lunes)
  //    con "Fecha Valor" adelantada, mientras ve.dolarapi.com suele quedarse con la del viernes.
  const bcvWebUrl = Deno.env.get('BCV_WEB_URL') ?? 'https://www.bcv.org.ve/';
  const usdUrl = Deno.env.get('BCV_USD_URL') ?? 'https://ve.dolarapi.com/v1/dolares/oficial';
  const eurUrl = Deno.env.get('BCV_EUR_URL') ?? 'https://ve.dolarapi.com/v1/euros/oficial';
  const singleUrl = Deno.env.get('BCV_API_URL'); // opcional: un endpoint con ambas
  let usd: number | null = null;
  let eur: number | null = null;
  let fechaFuente: string | null = null;
  try {
    if (singleUrl) {
      const resp = await fetchT(singleUrl, { headers: { accept: 'application/json' } });
      if (!resp.ok) return json({ error: `API BCV respondió HTTP ${resp.status}` }, 502);
      const data = await resp.json() as Record<string, unknown>;
      const monitors = ((data?.monitors ?? data) ?? {}) as Record<string, unknown>;
      usd = precio(monitors.usd) ?? precio(data?.usd);
      eur = precio(monitors.eur) ?? precio(data?.eur);
    } else {
      const [webRes, apiRes] = await Promise.allSettled([
        (async (): Promise<CandidatoTasa | null> => {
          const res = await fetchT(bcvWebUrl, {
            headers: {
              'user-agent': 'Mozilla/5.0 (compatible; GoldenTouchBot/1.0)',
              accept: 'text/html,application/xhtml+xml',
            },
          });
          if (!res.ok) return null;
          const html = await res.text();
          const parsed = parsearHtmlBcv(html);
          if (!parsed || parsed.usd == null) return null;
          return {
            usd: parsed.usd,
            eur: parsed.eur,
            fecha: parsed.fechaValor,
            origen: 'bcv-web',
          };
        })(),
        (async (): Promise<CandidatoTasa | null> => {
          const [ru, re] = await Promise.all([
            fetchT(usdUrl, { headers: { accept: 'application/json' } }),
            fetchT(eurUrl, { headers: { accept: 'application/json' } }).catch(() => null),
          ]);
          if (!ru.ok) return null;
          const uJson = await ru.json().catch(() => null);
          const uVal = precio(uJson);
          if (uVal == null) return null;
          let eVal: number | null = null;
          if (re && re.ok) eVal = precio(await re.json().catch(() => null));
          return {
            usd: uVal,
            eur: eVal,
            fecha: fechaIsoDeApi(uJson),
            origen: 'dolarapi',
          };
        })(),
      ]);

      const candidatos: CandidatoTasa[] = [];
      if (webRes.status === 'fulfilled' && webRes.value) candidatos.push(webRes.value);
      if (apiRes.status === 'fulfilled' && apiRes.value) candidatos.push(apiRes.value);

      const mejor = elegirMejorCandidato(candidatos, infoBancario.esBancario);
      if (!mejor) return json({ error: 'No se pudo obtener una tasa válida del BCV' }, 502);
      usd = mejor.usd;
      eur = mejor.eur;
      fechaFuente = mejor.fecha;
    }
  } catch (e) {
    console.error('tasa-bcv: consultar API', e);
    return json({ error: 'No se pudo contactar la API del BCV' }, 502);
  }
  // Validación final en TODAS las rutas: finito y > 0.
  if (positivo(usd) == null) return json({ error: 'La API no devolvió la tasa USD del BCV' }, 502);
  usd = round2(usd as number);
  eur = positivo(eur) != null ? round2(eur as number) : null;

  // En fines de semana/feriados, evitar degradar una tasa ya guardada para el próximo día hábil
  // si la fuente consultada solo devolvió una fecha atrasada (ej. viernes) o un valor menor.
  if (infoBancario.esBancario) {
    const { data: existentes } = await supabase
      .from('tasa_cambio')
      .select('moneda, tasa, fuente')
      .eq('fecha', fecha)
      .eq('fuente', 'bcv')
      .in('moneda', ['USD', 'EUR']);
    const exUsd = (existentes ?? []).find((r) => r.moneda === 'USD');
    const exEur = (existentes ?? []).find((r) => r.moneda === 'EUR');
    if (exUsd && Number(exUsd.tasa) > usd && (!fechaFuente || fechaFuente < fecha)) {
      usd = round2(Number(exUsd.tasa));
      if (exEur && Number(exEur.tasa) > (eur ?? 0)) {
        eur = round2(Number(exEur.tasa));
      }
    }
  }

  // 3) Guardar en historial (upsert por fecha+moneda+fuente).
  const fechasAGuardar = new Set<string>([fecha]);
  if (infoBancario.esBancario) {
    fechasAGuardar.add(fechaHoy);
  }

  const filas: Array<{ fecha: string; moneda: string; tasa: number; fuente: string }> = [];
  for (const f of fechasAGuardar) {
    filas.push({ fecha: f, moneda: 'USD', tasa: usd, fuente: 'bcv' });
    if (eur != null) filas.push({ fecha: f, moneda: 'EUR', tasa: eur, fuente: 'bcv' });
  }

  const { error: upErr } = await supabase.from('tasa_cambio').upsert(filas, { onConflict: 'fecha,moneda,fuente' });
  if (upErr) {
    console.error('tasa-bcv: guardar historial', upErr);
    return json({ error: 'No se pudo guardar el historial' }, 500);
  }

  // 4) Snapshot del día en config (con fecha efectiva y metadata bancaria).
  const configValue = {
    usd,
    eur,
    fecha,
    esBancario: infoBancario.esBancario,
    proximoDiaHabil: infoBancario.fecha,
    motivoBancario: infoBancario.motivo,
    fechaCalendario: fechaHoy,
  };

  const { error: cfgUpErr } = await supabase.from('config').upsert(
    { key: 'tesoreria.tasa_hoy', value: configValue, updated_at: new Date().toISOString() },
    { onConflict: 'key' },
  );
  if (cfgUpErr) {
    console.error('tasa-bcv: guardar snapshot del día', cfgUpErr);
    return json({ error: 'No se pudo guardar la tasa del día' }, 500);
  }

  return json({
    ok: true,
    usd,
    eur,
    fecha,
    esBancario: infoBancario.esBancario,
    proximoDiaHabil: infoBancario.fecha,
    motivoBancario: infoBancario.motivo,
    cached: false,
  });
});
