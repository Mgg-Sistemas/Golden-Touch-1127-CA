import { useId, useMemo } from 'react';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import {
  camposIslrServicio, reglasIslrServicio, resolverIslrServicio,
  SUJETOS_ISLR_SERVICIO, tasaIslrServicio, type SeleccionIslr,
} from './seleccionIslrServicioGt';

export function SelectorIslrServicioGt({ seleccion, onChange, sujetoPrevisto = false }: {
  seleccion: SeleccionIslr;
  onChange?: (seleccion: SeleccionIslr) => void;
  sujetoPrevisto?: boolean;
}) {
  const id = useId();
  const regla = resolverIslrServicio(seleccion);
  const reglas = useMemo(() => seleccion.islr_sujeto == null ? [] : reglasIslrServicio(seleccion.islr_sujeto), [seleccion.islr_sujeto]);
  const opciones = useMemo(() => reglas.map((fila) => ({
    value: fila.clave,
    label: fila.concepto,
    hint: ['Art. ' + fila.articulo, fila.codigo, tasaIslrServicio(fila),
      fila.articulo === '9.11' ? SUJETOS_ISLR_SERVICIO[fila.sujeto] : null].filter(Boolean).join(' · '),
    keywords: typeof fila.tasa === 'number' ? [fila.tasa.toLocaleString('es-VE') + '%'] : undefined,
  })), [reglas]);

  return <div style={{ display: 'grid', gap: '.35rem' }}>
    {onChange && (
      <>
        <div>
          <label className="label" htmlFor={id + '-sujeto'}>Tipo de proveedor{sujetoPrevisto ? ' previsto' : ''}</label>
          <select id={id + '-sujeto'} className="select" value={seleccion.islr_sujeto ?? ''} onChange={(e) => onChange({
            islr_sujeto: e.target.value === '' ? null : Number(e.target.value),
            islr_concepto: null,
            islr_codigo: null,
          })}>
            <option value="">Selecciona un tipo de proveedor</option>
            {SUJETOS_ISLR_SERVICIO.map((sujeto, i) => <option key={sujeto} value={i}>{sujeto}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor={id + '-concepto'}>Categoría fiscal de ISLR</label>
          <SearchSelect id={id + '-concepto'} options={opciones} value={seleccion.islr_concepto ?? ''}
            disabled={seleccion.islr_sujeto == null} placeholder="Buscar por concepto, artículo, código o tasa…" pageSize={12}
            onChange={(clave) => {
              const fila = reglas.find((opcion) => opcion.clave === clave);
              onChange(fila ? camposIslrServicio(fila) : { islr_sujeto: seleccion.islr_sujeto, islr_concepto: null, islr_codigo: null });
            }} />
        </div>
      </>
    )}
    {regla && (
      <div className="muted" aria-live="polite">
        {!onChange && <div>{regla.concepto} · Art. {regla.articulo} · {SUJETOS_ISLR_SERVICIO[regla.sujeto]}</div>}
        <div>Código SENIAT {regla.codigo ?? '—'} · Base {typeof regla.base === 'number' ? regla.base.toLocaleString('es-VE') + ' %' : (regla.base ?? '—')} · Tasa {tasaIslrServicio(regla)}</div>
      </div>
    )}
  </div>;
}
