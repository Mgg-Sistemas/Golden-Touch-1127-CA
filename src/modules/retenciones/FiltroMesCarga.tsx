import { mesCargaBuzon, type CampoFechaBuzon } from './mesesBuzon';

export function mesAnteriorCarga(actual: string): string {
  const [anio, mes] = actual.split('-').map(Number);
  return new Date(Date.UTC(anio, mes - 2, 1)).toISOString().slice(0, 7);
}

export interface FiltroMesCargaProps {
  mes: string;
  onChange: (mes: string) => void;
  desde?: string;
  hasta?: string;
  onDesdeChange?: (desde: string) => void;
  onHastaChange?: (hasta: string) => void;
  campoFecha?: CampoFechaBuzon;
  onCampoFechaChange?: (campo: CampoFechaBuzon) => void;
}

export function FiltroMesCarga({
  mes,
  onChange,
  desde = '',
  hasta = '',
  onDesdeChange,
  onHastaChange,
  campoFecha = 'carga',
  onCampoFechaChange,
}: FiltroMesCargaProps) {
  const actual = mesCargaBuzon(new Date().toISOString());
  const opciones = [{ valor: actual, texto: 'Mes actual' }, { valor: mesAnteriorCarga(actual), texto: 'Mes anterior' }, { valor: '', texto: 'Todos los meses' }];
  const tieneRango = Boolean(desde || hasta);

  const seleccionarMes = (nuevoMes: string) => {
    onDesdeChange?.('');
    onHastaChange?.('');
    onChange(nuevoMes);
  };

  const cambiarDesde = (val: string) => {
    onDesdeChange?.(val);
    if (val) onChange('');
  };

  const cambiarHasta = (val: string) => {
    onHastaChange?.(val);
    if (val) onChange('');
  };

  const limpiarRango = () => {
    onDesdeChange?.('');
    onHastaChange?.('');
  };

  return <div role="group" aria-label="Filtrar por mes o rango de fechas" style={{ display: 'flex', gap: '.5rem', alignItems: 'center', flexWrap: 'wrap', padding: '.6rem 0' }}>
    {opciones.map((op) => (
      <button
        key={op.texto}
        type="button"
        className={`btn btn-sm ${!tieneRango && mes === op.valor ? 'btn-primary' : 'btn-ghost'}`}
        aria-pressed={!tieneRango && mes === op.valor}
        onClick={() => seleccionarMes(op.valor)}
      >
        {op.texto}
      </button>
    ))}
    <label>Elegir mes <input type="month" className="input" value={tieneRango ? '' : mes} onChange={(e) => seleccionarMes(e.target.value)} /></label>
    {(onDesdeChange || onHastaChange) && (
      <>
        <label>Desde <input type="date" className="input" aria-label="Fecha desde" value={desde} max={hasta || undefined} onChange={(e) => cambiarDesde(e.target.value)} /></label>
        <label>Hasta <input type="date" className="input" aria-label="Fecha hasta" value={hasta} min={desde || undefined} onChange={(e) => cambiarHasta(e.target.value)} /></label>
        {tieneRango && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={limpiarRango}>Limpiar fechas</button>
        )}
      </>
    )}
    {onCampoFechaChange && (
      <label>
        Filtrar por{' '}
        <select className="select sm" aria-label="Criterio de fecha" value={campoFecha} onChange={(e) => onCampoFechaChange(e.target.value as CampoFechaBuzon)}>
          <option value="carga">Fecha de carga</option>
          <option value="factura">Fecha de factura</option>
        </select>
      </label>
    )}
    <small className="muted">
      {campoFecha === 'factura' ? 'Por fecha de factura, más recientes primero.' : 'Por fecha de carga, más recientes primero.'}
    </small>
  </div>;
}
