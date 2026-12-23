/* ============================================================
   Golden Touch · Combustible · Modal Calculadora de Cubicación
   Adaptada para PC (2 columnas ejecutivas) y Móvil (compacto 2x2):
     · 1. Selección rápida del tanque (TANQUE #1, #2, #3, GEP-150).
     · 2. Modo bidireccional: Varilla (cm) → Litros  |  Litros (L) → Varilla (cm).
     · 3. Resultado en vivo con silueta animada del tanque, barra de nivel,
          estado, m³, porcentaje y tabulador filtrable cm ↔ Litros.
   ============================================================ */

import { useMemo, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import type { TanqueCombustible } from '@/shared/lib/types';
import './calculadoraCubicacion.css';
import {
  calcularAlturaPorLitros,
  calcularCubicacionTanque,
  detectarClaveTanque,
  generarTablaVarilla,
  LISTA_CLAVES_CALCULADORA,
  TANQUES_CALCULADORA,
  type ClaveTanqueCalculadora,
} from './calculadoraCubicacion';

type ModoEntrada = 'cm' | 'litros';

function fmtNum(n: number | null | undefined, dec = 2): string {
  return (Number(n) || 0).toLocaleString('es-VE', {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  });
}

function fmtCm(n: number): string {
  return Number.isInteger(Math.round(n * 10) / 10)
    ? fmtNum(n, 0)
    : fmtNum(n, 1);
}

/** Silueta SVG en vivo del tanque (cilíndrico horizontal o rectangular). */
function TanqueNivelVisual({
  tipo,
  pct,
  color,
}: {
  tipo: 'cilindrico_horizontal' | 'rectangular';
  pct: number;
  color: string;
}) {
  const nivel = Math.min(100, Math.max(0, pct));
  const yClip = 100 - nivel;
  const idClip = tipo === 'cilindrico_horizontal' ? 'cub-clip-cil' : 'cub-clip-rect';

  return (
    <div className="cub-visual" aria-hidden="true">
      {tipo === 'cilindrico_horizontal' ? (
        <svg viewBox="0 0 120 84" className="cub-svg">
          <defs>
            <clipPath id={idClip}>
              <rect x="0" y={(yClip / 100) * 68 + 8} width="120" height="76" />
            </clipPath>
          </defs>
          <rect
            x="10" y="8" width="100" height="68" rx="34" ry="34"
            fill="rgba(255,255,255,0.04)"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="2.5"
          />
          <g clipPath={`url(#${idClip})`}>
            <rect
              x="12" y="10" width="96" height="64" rx="32" ry="32"
              fill={color}
              fillOpacity="0.82"
              style={{ transition: 'all .25s ease' }}
            />
            <rect
              x="12" y={(yClip / 100) * 68 + 8} width="96" height="2.5"
              fill="#ffffff"
              fillOpacity="0.55"
            />
          </g>
          <line x1="60" y1="8" x2="60" y2="76" stroke="rgba(255,255,255,0.12)" strokeDasharray="3 3" strokeWidth="1" />
        </svg>
      ) : (
        <svg viewBox="0 0 120 84" className="cub-svg">
          <defs>
            <clipPath id={idClip}>
              <rect x="0" y={(yClip / 100) * 68 + 8} width="120" height="76" />
            </clipPath>
          </defs>
          <rect
            x="14" y="8" width="92" height="68" rx="10" ry="10"
            fill="rgba(255,255,255,0.04)"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="2.5"
          />
          <g clipPath={`url(#${idClip})`}>
            <rect
              x="16" y="10" width="88" height="64" rx="8" ry="8"
              fill={color}
              fillOpacity="0.82"
              style={{ transition: 'all .25s ease' }}
            />
            <rect
              x="16" y={(yClip / 100) * 68 + 8} width="88" height="2.5"
              fill="#ffffff"
              fillOpacity="0.55"
            />
          </g>
          <line x1="14" y1="42" x2="106" y2="42" stroke="rgba(255,255,255,0.10)" strokeDasharray="3 3" strokeWidth="1" />
        </svg>
      )}
      <span className="cub-visual-pct" style={{ color }}>{fmtNum(pct, 1)}%</span>
    </div>
  );
}

export function CalculadoraCubicacionModal({
  tanqueInicial,
  tanques = [],
  onClose,
}: {
  tanqueInicial?: string | null;
  tanques?: TanqueCombustible[];
  onClose: () => void;
}) {
  const claveDefecto = useMemo(() => detectarClaveTanque(tanqueInicial), [tanqueInicial]);
  const [tanqueClave, setTanqueClave] = useState<ClaveTanqueCalculadora>(claveDefecto);
  const [modo, setModo] = useState<ModoEntrada>('cm');
  const [valorStr, setValorStr] = useState<string>('10');
  const [verTabulador, setVerTabulador] = useState(false);
  const [filtroTabulador, setFiltroTabulador] = useState('');

  const tanqueDb = useMemo(
    () => tanques.find((t) => detectarClaveTanque(t.nombre) === tanqueClave) ?? null,
    [tanques, tanqueClave],
  );

  const infoTanque = TANQUES_CALCULADORA[tanqueClave];
  const maxValor = modo === 'cm' ? infoTanque.altura200Cm : Math.round(infoTanque.capacidad100Litros * 2 * 100) / 100;
  const rawTrim = String(valorStr).trim().replace(',', '.');
  const parsedVal = rawTrim === '' ? 0 : Number(rawTrim);

  const errorCampo = useMemo(() => {
    if (rawTrim !== '' && !Number.isFinite(parsedVal)) {
      return 'Ingresa un número válido.';
    }
    if (parsedVal < 0) {
      return modo === 'cm'
        ? 'La altura en varilla no puede ser negativa.'
        : 'La cantidad en litros no puede ser negativa.';
    }
    if (parsedVal > maxValor) {
      return modo === 'cm'
        ? `Máximo permitido para ${infoTanque.nombre}: ${fmtNum(maxValor, 0)} cm (200%).`
        : `Máximo permitido para ${infoTanque.nombre}: ${fmtNum(maxValor, 0)} L (200%).`;
    }
    return null;
  }, [rawTrim, parsedVal, modo, maxValor, infoTanque.nombre]);

  const valorSeguro = errorCampo ? Math.min(maxValor, Math.max(0, Number.isFinite(parsedVal) ? parsedVal : 0)) : parsedVal;

  // Cálculo instantáneo en la dirección elegida
  const res = useMemo(() => (
    modo === 'cm'
      ? calcularCubicacionTanque(tanqueClave, valorSeguro, tanqueDb)
      : calcularAlturaPorLitros(tanqueClave, valorSeguro, tanqueDb)
  ), [modo, tanqueClave, valorSeguro, tanqueDb]);

  // Cambiar de modo conservando la equivalencia actual (sin perder el dato)
  function cambiarModo(nuevoModo: ModoEntrada) {
    if (nuevoModo === modo) return;
    if (nuevoModo === 'litros') {
      setValorStr(res.volumenLitros > 0 ? String(Math.round(res.volumenLitros * 100) / 100) : '0');
    } else {
      setValorStr(res.alturaCm > 0 ? String(Math.round(res.alturaCm * 10) / 10) : '0');
    }
    setModo(nuevoModo);
  }

  // Atajos adaptados al modo y capacidad del tanque
  const pasos = useMemo(() => {
    if (modo === 'cm') return [-10, -5, -1, 1, 5, 10];
    return infoTanque.capacidad100Litros >= 5000
      ? [-1000, -500, -100, 100, 500, 1000]
      : [-100, -50, -10, 10, 50, 100];
  }, [modo, infoTanque.capacidad100Litros]);

  function ajustarValor(delta: number) {
    setValorStr((prev) => {
      const actual = Number(String(prev).replace(',', '.')) || 0;
      const prox = Math.min(maxValor, Math.max(0, Math.round((actual + delta) * 100) / 100));
      return String(prox);
    });
  }

  // Tabulador de varilla
  const tablaVarilla = useMemo(
    () => (verTabulador ? generarTablaVarilla(tanqueClave, res.altura200Cm) : []),
    [tanqueClave, verTabulador, res.altura200Cm],
  );

  const tablaFiltrada = useMemo(() => {
    const f = filtroTabulador.trim();
    if (!f) return tablaVarilla;
    return tablaVarilla.filter((row) => String(row.cm).includes(f) || fmtNum(row.litros).includes(f));
  }, [tablaVarilla, filtroTabulador]);

  async function copiarResumen() {
    const texto = `${res.tanqueNombre} · Varilla: ${fmtCm(res.alturaCm)} cm (${fmtNum(res.alturaM, 2)} m) · Volumen: ${fmtNum(res.volumenLitros)} L (${fmtNum(res.nivelPct * 100, 1)}%) · Estado: ${res.estado}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(texto);
      } else {
        const ta = document.createElement('textarea');
        ta.value = texto;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      toast('Cubicación copiada al portapapeles', 'success');
    } catch {
      toast('No se pudo copiar automáticamente', 'error');
    }
  }

  const pctReal = res.nivelPct * 100;
  const pctVisual = Math.min(100, Math.max(0, pctReal));
  const esSobre = res.nivelPct > 1.0005;
  const esLleno = !esSobre && Math.abs(res.nivelPct - 1) <= 0.0005;
  const esAlto = !esSobre && res.nivelPct >= 0.9;
  const colorNivel = esSobre
    ? 'var(--danger, #ef4444)'
    : esLleno
      ? 'var(--success, #22c55e)'
      : esAlto
        ? 'var(--warning, #f59e0b)'
        : 'var(--primary, #f59e0b)';
  const estadoCorto = esSobre ? 'SUPERA 100%' : esLleno ? 'LLENO 100%' : 'NORMAL';

  return (
    <Modal
      title="📐 Calculadora de cubicación"
      size="lg"
      className="comb-modal comb-modal-lg"
      onClose={onClose}
      footer={
        <div className="cub-footer">
          <button
            type="button"
            className="btn btn-ghost cub-btn-copiar"
            disabled={!!errorCampo}
            onClick={() => void copiarResumen()}
            title={errorCampo ? 'Corrige el valor antes de copiar' : 'Copiar resumen en texto para WhatsApp o notas'}
          >
            📋 Copiar resultado
          </button>
          <button type="button" className="btn btn-primary cub-btn-cerrar" onClick={onClose}>
            Cerrar
          </button>
        </div>
      }
    >
      <div className="cub-root">
        {/* 1. Selector de tanque (4 col. en PC, 2x2 compacto en móvil) */}
        <section className="cub-sec">
          <div className="cub-sec-head">
            <span className="cub-step">1</span>
            <span className="cub-sec-title">Selecciona el tanque</span>
            <span className="cub-spec-inline" title={res.tanqueDescripcion}>
              {infoTanque.tipoGeometria === 'cilindrico_horizontal' ? 'Cilíndrico' : 'Rectangular'}
              {infoTanque.radioM ? ` · D=${fmtNum(infoTanque.radioM * 2, 2)} m` : ''}
              {infoTanque.largoM ? ` · L=${fmtNum(infoTanque.largoM, 2)} m` : ''}
            </span>
          </div>

          <div className="cub-tanks" role="radiogroup" aria-label="Tanques">
            {LISTA_CLAVES_CALCULADORA.map((k) => {
              const info = TANQUES_CALCULADORA[k];
              const activo = tanqueClave === k;
              return (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={activo}
                  className={`cub-tank-card${activo ? ' is-active' : ''}`}
                  onClick={() => setTanqueClave(k)}
                >
                  <div className="cub-tank-name">{info.nombre}</div>
                  <div className="cub-tank-meta">
                    <span>{fmtNum(info.capacidad100Litros, 0)} L</span>
                    <span aria-hidden="true">·</span>
                    <span>{info.altura100Cm} cm</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Área principal: 2 columnas en PC, flujo compacto vertical en móvil */}
        <div className="cub-workspace">
          {/* 2. Entrada (cm ↔ Litros) */}
          <section className="cub-panel cub-input-panel">
            <div className="cub-sec-head">
              <span className="cub-step">2</span>
              <span className="cub-sec-title">Ingresa el dato</span>
              <span className="cub-equiv">
                {modo === 'cm'
                  ? `Equiv.: ${fmtNum(res.alturaM, 2)} m`
                  : `Equiv.: ${fmtNum(res.volumenM3, 3)} m³`}
              </span>
            </div>

            <div className="cub-mode-toggle" role="tablist" aria-label="Tipo de medida a ingresar">
              <button
                type="button"
                role="tab"
                aria-selected={modo === 'cm'}
                className={`cub-mode-btn${modo === 'cm' ? ' is-active' : ''}`}
                onClick={() => cambiarModo('cm')}
              >
                📏 Varilla (cm)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={modo === 'litros'}
                className={`cub-mode-btn${modo === 'litros' ? ' is-active' : ''}`}
                onClick={() => cambiarModo('litros')}
              >
                ⛽ Litros (L)
              </button>
            </div>

            <div className="cub-input-wrap">
              <input
                id="cub-input-principal"
                type="number"
                inputMode="decimal"
                min={0}
                max={maxValor}
                step="any"
                className={`cub-input mono${errorCampo ? ' is-invalid' : ''}`}
                value={valorStr}
                onChange={(e) => setValorStr(e.target.value)}
                placeholder={modo === 'cm' ? 'Ej: 85' : 'Ej: 5000'}
                aria-label={modo === 'cm' ? 'Altura leída en varilla en centímetros' : 'Cantidad en litros'}
                aria-invalid={!!errorCampo}
                autoFocus
              />
              <span className="cub-input-unit">{modo === 'cm' ? 'cm' : 'L'}</span>
            </div>
            {errorCampo && (
              <div className="cub-input-error" role="alert">
                ⚠ {errorCampo}
              </div>
            )}

            <div className="cub-chips">
              {pasos.map((d) => (
                <button
                  key={d}
                  type="button"
                  className="cub-chip"
                  onClick={() => ajustarValor(d)}
                  title={`${d > 0 ? 'Sumar' : 'Restar'} ${Math.abs(d)} ${modo === 'cm' ? 'cm' : 'L'}`}
                >
                  {d > 0 ? `+${d}` : d}
                </button>
              ))}
              <button
                type="button"
                className="cub-chip cub-chip-clear"
                onClick={() => setValorStr('0')}
                title="Poner en 0"
              >
                Limpiar
              </button>
            </div>
          </section>

          {/* 3. Resultado en vivo (Hero) */}
          <section
            className="cub-panel cub-result-panel"
            style={{ '--cub-accent': colorNivel } as React.CSSProperties}
            aria-live="polite"
          >
            <div className="cub-result-head">
              <div className="cub-result-eyebrow">
                <span className="cub-step is-result">3</span>
                <span>{modo === 'cm' ? 'Volumen calculado' : 'Altura en varilla'}</span>
              </div>
              <span className="cub-status-pill" style={{ color: colorNivel, borderColor: colorNivel }}>
                {estadoCorto}
              </span>
            </div>

            <div className="cub-result-main">
              <div className="cub-result-numbers">
                {modo === 'cm' ? (
                  <>
                    <div className="cub-big-line">
                      <span className="cub-big-val mono" style={{ color: colorNivel }}>
                        {fmtNum(res.volumenLitros)}
                      </span>
                      <span className="cub-big-unit">L</span>
                    </div>
                    <div className="cub-sub-val">
                      ≈ {fmtNum(res.volumenM3, 3)} m³ · con <strong>{fmtCm(res.alturaCm)} cm</strong> de varilla
                    </div>
                  </>
                ) : (
                  <>
                    <div className="cub-big-line">
                      <span className="cub-big-val mono" style={{ color: colorNivel }}>
                        {fmtNum(res.alturaCm, 1)}
                      </span>
                      <span className="cub-big-unit">cm</span>
                    </div>
                    <div className="cub-sub-val">
                      ≈ {fmtNum(res.alturaM, 2)} m · para <strong>{fmtNum(res.volumenLitros)} L</strong>
                    </div>
                  </>
                )}
              </div>
              <TanqueNivelVisual
                tipo={infoTanque.tipoGeometria}
                pct={pctReal}
                color={colorNivel}
              />
            </div>

            <div className="cub-bar-wrap">
              <div className="cub-bar-labels">
                <span>Nivel: <strong>{fmtNum(pctReal, 1)} %</strong></span>
                <span>Cap. 100%: <strong>{fmtNum(res.capacidad100Litros, 0)} L</strong></span>
              </div>
              <div className="cub-bar-track">
                <div
                  className="cub-bar-fill"
                  style={{ width: `${pctVisual}%`, background: colorNivel }}
                />
              </div>
            </div>

            <div className="cub-specs">
              <div>
                <span>h 100%</span>
                <strong>{res.altura100Cm} cm</strong>
              </div>
              <div>
                <span>h máx (200%)</span>
                <strong>{res.altura200Cm} cm</strong>
              </div>
              <div>
                <span>Geometría</span>
                <strong>{infoTanque.tipoGeometria === 'cilindrico_horizontal' ? 'Cilíndrico' : 'Rectangular'}</strong>
              </div>
            </div>
            {esSobre && (
              <div className="cub-over-note">
                ⚠ Supera la capacidad nominal; cálculo extrapolado linealmente hasta 200%.
              </div>
            )}
          </section>
        </div>

        {/* 4. Tabulador desplegable (cm ↔ Litros) */}
        <section className="cub-tabulador-sec">
          <button
            type="button"
            className="cub-tabulador-toggle"
            onClick={() => setVerTabulador((v) => !v)}
            aria-expanded={verTabulador}
          >
            <span>{verTabulador ? '▲' : '▼'} Tabulador de varilla (cm ↔ Litros)</span>
            <span className="cub-tabulador-hint">{infoTanque.nombre}</span>
          </button>

          {verTabulador && (
            <div className="cub-tabulador-body">
              <div className="cub-tabulador-search">
                <input
                  type="text"
                  className="input input-sm"
                  placeholder="Buscar cm o litros…"
                  value={filtroTabulador}
                  onChange={(e) => setFiltroTabulador(e.target.value)}
                />
                {filtroTabulador && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setFiltroTabulador('')}
                  >
                    ✕
                  </button>
                )}
              </div>

              <div className="cub-tabulador-scroll">
                <table className="table cub-tabulador-table">
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'center' }}>CM</th>
                      <th style={{ textAlign: 'right' }}>Litros</th>
                      <th style={{ textAlign: 'right' }}>% Lleno</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tablaFiltrada.slice(0, 200).map((fila) => {
                      const esActual = fila.cm === Math.round(res.alturaCm);
                      return (
                        <tr
                          key={fila.cm}
                          className={esActual ? 'is-actual' : undefined}
                          onClick={() => {
                            if (modo === 'cm') setValorStr(String(fila.cm));
                            else setValorStr(String(fila.litros));
                          }}
                        >
                          <td style={{ textAlign: 'center' }} className="mono">{fila.cm}</td>
                          <td style={{ textAlign: 'right' }} className="mono">{fmtNum(fila.litros, 1)} L</td>
                          <td style={{ textAlign: 'right' }} className="mono">{fmtNum(fila.pct * 100, 1)}%</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
}
