import { mesCargaBuzon } from './mesesBuzon';

export function mesAnteriorCarga(actual: string): string {
  const [anio, mes] = actual.split('-').map(Number);
  return new Date(Date.UTC(anio, mes - 2, 1)).toISOString().slice(0, 7);
}

export function FiltroMesCarga({ mes, onChange }: { mes: string; onChange: (mes: string) => void }) {
  const actual = mesCargaBuzon(new Date().toISOString());
  const opciones = [{ valor: actual, texto: 'Mes actual' }, { valor: mesAnteriorCarga(actual), texto: 'Mes anterior' }, { valor: '', texto: 'Todos los meses' }];
  return <div role="group" aria-label="Filtrar por mes de carga" style={{ display: 'flex', gap: '.5rem', alignItems: 'center', flexWrap: 'wrap', padding: '.6rem 0' }}>
    {opciones.map((op) => <button key={op.texto} type="button" className={`btn btn-sm ${mes === op.valor ? 'btn-primary' : 'btn-ghost'}`} aria-pressed={mes === op.valor} onClick={() => onChange(op.valor)}>{op.texto}</button>)}
    <label>Elegir mes <input type="month" className="input" value={mes} onChange={(e) => onChange(e.target.value)} /></label>
    <small className="muted">Por fecha de carga, más recientes primero.</small>
  </div>;
}
