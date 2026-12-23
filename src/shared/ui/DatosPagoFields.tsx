import { camposBinance, lineasBinanceWhatsapp } from '@/shared/lib/binanceWhatsapp';
import { useMemo, useState } from 'react';
import { BANCOS_VE, labelBanco } from '@/shared/lib/bancos';
import { documentoIdentidad } from '@/shared/lib/rif';
import type { DatosPago } from '@/modules/pedidos/datosPago.repository';
import { norm } from '@/shared/lib/texto';

/** Selector de banco buscable (guarda el código SUDEBAN). */
function BancoSelect({ value, onChange }: { value: string; onChange: (codigo: string) => void }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const filtrados = useMemo(() => {
    const t = norm(q);
    return t ? BANCOS_VE.filter((b) => norm(`${b.codigo} ${b.nombre}`).includes(t)) : BANCOS_VE;
  }, [q]);
  return (
    <div style={{ position: 'relative' }}>
      <input
        className="input"
        placeholder="Buscar banco (nombre o código)…"
        value={open ? q : (value ? labelBanco(value) : '')}
        onFocus={() => { setOpen(true); setQ(''); }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => setQ(e.target.value)}
      />
      {open && (
        <div className="card" style={{ position: 'absolute', zIndex: 30, top: '100%', left: 0, right: 0, margin: '.2rem 0 0', maxHeight: 220, overflowY: 'auto', padding: '.25rem' }}>
          {filtrados.length === 0 && <div className="muted" style={{ padding: '.4rem' }}>Sin resultados</div>}
          {filtrados.map((b) => (
            <button
              type="button"
              key={b.codigo}
              className="btn btn-ghost btn-sm"
              style={{ display: 'block', width: '100%', textAlign: 'left' }}
              onMouseDown={(e) => { e.preventDefault(); onChange(b.codigo); setOpen(false); }}
            >
              <strong>{b.codigo}</strong> · {b.nombre}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Campo({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="form-row" style={{ margin: 0 }}>
      <label>{label}</label>
      {children}
      {hint && <span className="muted" style={{ fontSize: '.7rem' }}>{hint}</span>}
    </div>
  );
}

/**
 * Campos de datos de pago del proveedor según el método. Devuelve los valores
 * vía onChange. Validaciones: cuenta solo números (20 dígitos), teléfono solo
 * números, email con tipo email.
 */
export function DatosPagoFields({ metodo, value, onChange }: {
  metodo: string;
  value: DatosPago;
  onChange: (d: DatosPago) => void;
}) {
  const set = (k: string, v: string) => onChange({ ...value, [k]: v });
  const soloNumeros = (v: string, max?: number) => { const d = v.replace(/\D/g, ''); return max ? d.slice(0, max) : d; };

  if (metodo === 'pago_movil') {
    return (
      <div key={metodo} style={{ display: 'grid', gap: '.5rem' }}>
        <Campo label="CI o RIF *">
          <input className="input" name="dp-pm-ci-rif" defaultValue={value.ci_rif ?? ''} onChange={(e) => set('ci_rif', e.target.value)} placeholder="V-12345678 / J-..." />
        </Campo>
        <Campo label="Banco *"><BancoSelect value={value.banco ?? ''} onChange={(c) => set('banco', c)} /></Campo>
        {/* El contador se muestra igual que en el número de cuenta: sin él, uno
            se entera de que el número está corto recién al guardar. */}
        <Campo label="Teléfono *" hint={`Solo números · ${(value.telefono ?? '').length}/11 dígitos`}>
          <input className="input mono" name="dp-pm-telefono" inputMode="numeric" defaultValue={value.telefono ?? ''} onChange={(e) => { const v = soloNumeros(e.target.value, 11); e.target.value = v; set('telefono', v); }} placeholder="04141234567" />
        </Campo>
      </div>
    );
  }

  if (metodo === 'transferencia') {
    const cuenta = value.cuenta ?? '';
    return (
      <div key={metodo} style={{ display: 'grid', gap: '.5rem' }}>
        <Campo label="Nombre / Razón social *">
          <input className="input" name="dp-tr-nombre" defaultValue={value.nombre ?? ''} onChange={(e) => set('nombre', e.target.value)} />
        </Campo>
        <Campo label="CI / RIF *">
          <input className="input" name="dp-tr-ci" defaultValue={value.ci ?? ''} onChange={(e) => set('ci', e.target.value)} placeholder="V-12345678 / J-..." />
        </Campo>
        <Campo label="Banco *"><BancoSelect value={value.banco ?? ''} onChange={(c) => set('banco', c)} /></Campo>
        <Campo label="Número de cuenta *" hint={`Solo números · ${cuenta.length}/20 dígitos`}>
          <input className="input mono" name="dp-tr-cuenta" inputMode="numeric" defaultValue={cuenta} onChange={(e) => { const v = soloNumeros(e.target.value, 20); e.target.value = v; set('cuenta', v); }} placeholder="01050000000000000000" />
        </Campo>
      </div>
    );
  }

  if (metodo === 'zelle') {
    return (
      <div key={metodo} style={{ display: 'grid', gap: '.5rem' }}>
        <Campo label="Nombre *">
          <input className="input" name="dp-ze-nombre" defaultValue={value.nombre ?? ''} onChange={(e) => set('nombre', e.target.value)} />
        </Campo>
        <Campo label="Correo *">
          <input className="input" name="dp-ze-email" type="email" defaultValue={value.email ?? ''} onChange={(e) => set('email', e.target.value)} placeholder="correo@dominio.com" />
        </Campo>
      </div>
    );
  }

  if (metodo === 'binance_usdt') {
    const campos = camposBinance(value);
    const vista = lineasBinanceWhatsapp(value);
    return (
      <div style={{ display: 'grid', gap: '.5rem' }}>
        {campos.map(({ clave, etiqueta, valor, incluido }) => (
          <div key={clave}>
            <Campo label={etiqueta}>
              <input className="input" value={valor} onChange={(e) => {
                onChange({ ...value, email_o_id: '', email: '', ...Object.fromEntries(campos.map((campo) => [campo.clave, campo.valor])), [clave]: e.target.value });
              }} />
            </Campo>
            <label>
              <input type="checkbox" checked={incluido} onChange={(e) => {
                const incluidos = campos.filter((campo) => campo.clave === clave ? e.target.checked : campo.incluido);
                set('binance_whatsapp', incluidos.map((campo) => campo.clave).join(','));
              }} /> Mostrar {etiqueta} en WhatsApp
            </label>
          </div>
        ))}
        <div className="card">
          <strong>Vista previa de WhatsApp</strong>
          <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {['Binance (USDT)', ...vista].join('\n')}
          </div>
        </div>
      </div>
    );
  }

  return null;
}

/**
 * Un teléfono de pago móvil venezolano: 11 dígitos que empiezan con 04.
 *
 * POR QUÉ SE VALIDA EL LARGO Y NO SOLO QUE ESTÉ LLENO: el campo pedía nada más
 * que no estuviera vacío, y así entró «11513895» —8 dígitos, una cédula pegada
 * en el casillero equivocado— en los datos de un proveedor. A ese no se le
 * puede pagar: el pago móvil se manda al número, y ese número no existe.
 * De los 23 teléfonos cargados, 22 tienen esta forma; el que no, es el error.
 */
const TELEFONO_VE = /^04\d{9}$/;

/** Valida que los datos mínimos del método estén completos. Devuelve error o null. */
export function validarDatosPago(metodo: string, d: DatosPago): string | null {
  if (metodo === 'pago_movil') {
    if (!d.ci_rif?.trim()) return 'Indica el CI o RIF';
    if (!d.banco?.trim()) return 'Elige el banco';
    if (!d.telefono?.trim()) return 'Indica el teléfono';
    if (!TELEFONO_VE.test(d.telefono.trim())) {
      return 'El teléfono debe tener 11 dígitos y empezar con 04 (ej. 04141234567)';
    }
  } else if (metodo === 'transferencia') {
    if (!d.nombre?.trim()) return 'Indica el nombre';
    if (!d.ci?.trim()) return 'Indica el CI / RIF';
    if (!d.banco?.trim()) return 'Elige el banco';
    if ((d.cuenta ?? '').length !== 20) return 'El número de cuenta debe tener 20 dígitos';
  } else if (metodo === 'zelle') {
    if (!d.nombre?.trim()) return 'Indica el nombre';
    if (!d.email?.trim()) return 'Indica el correo';
  } else if (metodo === 'binance_usdt') {
    if (!d.email_o_id?.trim() && !camposBinance(d).some(({ clave, valor }) => clave !== 'nombre' && valor.trim())) return 'Completa un destino de Binance.';
  }
  return null;
}

/** Resumen legible de los datos guardados (para mostrar en el detalle). */
export function resumenDatosPago(metodo: string, d: DatosPago): string {
  if (!d || !Object.keys(d).length) return '';
  // CI/RIF con su letra: «J-50046044-9», «V-12345678» (04/11/2026).
  const doc = (v?: string | null) => documentoIdentidad(v)?.valor ?? '';
  if (metodo === 'pago_movil') return `${doc(d.ci_rif)} · ${labelBanco(d.banco)} · ${d.telefono ?? ''}`;
  if (metodo === 'transferencia') return `${d.nombre ?? ''} · ${doc(d.ci)} · ${labelBanco(d.banco)} · Cta ${d.cuenta ?? ''}`;
  if (metodo === 'zelle') return `${d.nombre ?? ''} · ${d.email ?? ''}`;
  if (metodo === 'binance_usdt') return lineasBinanceWhatsapp(d, false).join(' · ');
  return '';
}
