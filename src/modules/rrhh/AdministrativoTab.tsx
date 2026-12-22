import { CargaEnLinea, CargaFilas } from '@/shared/ui/CargaModulo';
import { duracionGuardada, ResumenControlPermisos } from './ControlPermisos';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ConfirmDialog } from '@/shared/ui/Modal';
import { VistaPrevia, Dato } from '@/shared/ui/VistaPrevia';
import { toast } from '@/shared/ui/Toast';
import { money, date } from '@/shared/lib/format';
import { useRealtime } from '@/shared/lib/useRealtime';
import type { EmpresaRrhh, Personal, RrhhEvento } from '@/shared/lib/types';
import { listPersonal } from './personal.repository';
import { listEventos, crearEvento, eliminarEvento, type EventoInput } from './eventos.repository';
import { SolicitudPermisoModal } from './SolicitudPermisoModal';
import { inicialSolicitudPermiso } from './permisoLaboral';
import { verSolicitudPermisoPdf } from './solicitudPermisoPdf';

const TIPOS: { key: RrhhEvento['tipo']; label: string; conMonto?: boolean; conDias?: boolean }[] = [
  { key: 'vacacion', label: 'Vacaciones', conDias: true },
  { key: 'permiso', label: 'Permiso', conDias: true },
  { key: 'utilidad', label: 'Utilidad / Aguinaldo', conMonto: true },
  { key: 'nota', label: 'Nota / Historial' },
];
const labelTipo = (t: string) => TIPOS.find((x) => x.key === t)?.label ?? t;

const VACIO: EventoInput = { personal_id: '', tipo: 'vacacion', fecha_desde: '', fecha_hasta: '', dias: null, monto: null, descripcion: '' };

/** Días inclusivos entre dos fechas (yyyy-mm-dd). 10/06 → 24/06 = 15 días. */
function diasInclusive(desde?: string | null, hasta?: string | null): number {
  if (!desde || !hasta) return 0;
  const [ay, am, ad] = desde.split('-').map(Number);
  const [by, bm, bd] = hasta.split('-').map(Number);
  if (!ay || !by) return 0;
  const a = new Date(ay, am - 1, ad), b = new Date(by, bm - 1, bd);
  const d = Math.floor((b.getTime() - a.getTime()) / 86400000) + 1;
  return d > 0 ? d : 0;
}

export function AdministrativoTab({ empresa, canWrite, actor, actorName }: { empresa: EmpresaRrhh; canWrite: boolean; actor: string; actorName: string | null }) {
  const [personal, setPersonal] = useState<Personal[]>([]);
  const [lista, setLista] = useState<RrhhEvento[]>([]);

  const [errorPersonal, setErrorPersonal] = useState(false);
  const [errorResumen, setErrorResumen] = useState(false);
  const [errorHistorial, setErrorHistorial] = useState(false);
  const [permisos, setPermisos] = useState<RrhhEvento[]>([]);
  const [empresaPersonal, setEmpresaPersonal] = useState<typeof empresa | null>(null);
  const [empresaPermisos, setEmpresaPermisos] = useState<typeof empresa | null>(null);
  const [empresaHistorial, setEmpresaHistorial] = useState<typeof empresa | null>(null);
  const revisionPersonal = useRef(0);
  const revisionEventos = useRef(0);
  const [form, setForm] = useState<EventoInput>(VACIO);
  const [formKey, setFormKey] = useState(0);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filtroTipo, setFiltroTipo] = useState<string>('');
  const [porBorrar, setPorBorrar] = useState<RrhhEvento | null>(null);
  const [fDesde, setFDesde] = useState('');
  const [fHasta, setFHasta] = useState('');
  const [modalPermiso, setModalPermiso] = useState<RrhhEvento | 'nuevo' | null>(null);

  const verPdfPermiso = (e: RrhhEvento) => {
    const formPerm = inicialSolicitudPermiso(personal, '', empresa, e);
    void verSolicitudPermisoPdf(formPerm, formPerm.empresa);
  };

  const cargarPersonal = useCallback(async () => {
    const revision = ++revisionPersonal.current;
    try {
      const filas = await listPersonal(false, empresa, true);
      if (revision !== revisionPersonal.current) return;
      setPersonal(filas);
      setErrorPersonal(false);
    } catch {
      if (revision === revisionPersonal.current) {
        setPersonal([]);
        setErrorPersonal(true);
      }
    } finally {
      if (revision === revisionPersonal.current) setEmpresaPersonal(empresa);
    }
  }, [empresa]);

  const recargar = useCallback(async () => {
    const revision = ++revisionEventos.current;
    await Promise.all([
      listEventos(undefined, 'permiso', true).then((filas) => {
        if (revision !== revisionEventos.current) return;
        setPermisos(filas);
        setErrorResumen(false);
      }).catch(() => {
        if (revision === revisionEventos.current) setErrorResumen(true);
      }).finally(() => {
        if (revision === revisionEventos.current) setEmpresaPermisos(empresa);
      }),
      listEventos().then((filas) => {
        if (revision !== revisionEventos.current) return;
        setLista(filas);
        setErrorHistorial(false);
      }).catch(() => {
        if (revision === revisionEventos.current) setErrorHistorial(true);
      }).finally(() => {
        if (revision === revisionEventos.current) setEmpresaHistorial(empresa);
      }),
    ]);
  }, [empresa]);
  useEffect(() => {
    void cargarPersonal();
    void recargar();
    return () => { revisionPersonal.current += 1; revisionEventos.current += 1; };
  }, [cargarPersonal, recargar]);
  useRealtime(['rrhh_eventos'], () => { void recargar(); });
  useRealtime(['personal'], () => { void cargarPersonal(); });
  const loading = empresaHistorial !== empresa || empresaPersonal !== empresa;

  const nombre = (id?: string | null) => {
    const p = personal.find((x) => x.id === id);
    return p ? `${p.nombre} ${p.apellido}`.trim() : '—';
  };
  const tipoCfg = TIPOS.find((t) => t.key === form.tipo);

  async function guardar(e: FormEvent) {
    e.preventDefault(); setError(null);
    if (!form.personal_id) { setError('Elige el trabajador.'); return; }
    setGuardando(true);
    try {
      await crearEvento(form, actor, actorName);
      toast('Registrado', 'success');
      setForm({ ...VACIO, tipo: form.tipo });
      setFormKey((k) => k + 1); // fuerza remonte para limpiar inputs no controlados (el form queda abierto)
      await recargar();
    } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo guardar'); }
    finally { setGuardando(false); }
  }
  async function borrar(ev: RrhhEvento) {
    setPorBorrar(null);
    try { await eliminarEvento(ev.id); await recargar(); toast('Eliminado', 'success'); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo eliminar', 'error'); }
  }

  // Filtro por fecha: un registro entra si su período [desde, hasta] se solapa con
  // el rango elegido. Sirve para día puntual (mismo desde/hasta), mes o rango libre.
  function enRango(e: RrhhEvento): boolean {
    if (!fDesde && !fHasta) return true;
    const ed = e.fecha_desde || e.fecha_hasta;
    if (!ed) return false; // sin fecha no puede filtrarse por fecha
    const eh = e.fecha_hasta || e.fecha_desde || ed;
    if (fDesde && eh < fDesde) return false;
    if (fHasta && ed > fHasta) return false;
    return true;
  }
  const visibles = lista.filter((e) => (!filtroTipo || e.tipo === filtroTipo) && enRango(e));

  function rangoMesActual() {
    const n = new Date();
    const p = (x: number) => String(x).padStart(2, '0');
    const y = n.getFullYear(), m = n.getMonth();
    const ultimo = new Date(y, m + 1, 0).getDate();
    setFDesde(`${y}-${p(m + 1)}-01`);
    setFHasta(`${y}-${p(m + 1)}-${p(ultimo)}`);
  }
  function rangoHoy() {
    const n = new Date();
    const iso = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
    setFDesde(iso); setFHasta(iso);
  }
  const hayFiltroFecha = !!(fDesde || fHasta);

  // Al cambiar una fecha, recalcula automáticamente los días del rango
  // (inclusive) — pero SOLO en los tipos que llevan días. En una utilidad o en
  // una nota el campo Días ni se muestra, y llenarlo igual dejaba un número
  // guardado que el usuario nunca vio.
  function cambiarFecha(campo: 'fecha_desde' | 'fecha_hasta', valor: string) {
    setForm((f) => {
      const next = { ...f, [campo]: valor };
      const usaDias = TIPOS.find((t) => t.key === next.tipo)?.conDias;
      const d = diasInclusive(next.fecha_desde, next.fecha_hasta);
      if (usaDias && d > 0) next.dias = d;
      return next;
    });
  }
  const diasRango = diasInclusive(form.fecha_desde, form.fecha_hasta);

  return (
    <div>
      {canWrite && (
        <form onSubmit={guardar} style={{ marginBottom: '1rem' }}>
          {error && <div className="aviso danger" style={{ marginBottom: '.6rem' }}><span className="aviso-icono">⛔</span><div><strong>Error:</strong> {error}</div></div>}
          <div className="card" style={{ padding: '.85rem' }}>
            <div className="card-title" style={{ marginBottom: '.5rem' }}>Registrar (vacaciones · permisos · utilidades · notas)</div>
            <div className="form-grid" key={formKey}>
              <div className="form-row">
                <label>Trabajador</label>
                <SearchSelect value={form.personal_id} onChange={(v) => setForm((f) => ({ ...f, personal_id: v }))} placeholder="🔍 Buscar trabajador…"
                  options={personal.filter((p) => p.activo).map((p) => ({ value: p.id, label: `${p.nombre} ${p.apellido}` }))} />
              </div>
              <div className="form-row">
                <label>Tipo</label>
                {/* Al cambiar el tipo se LIMPIA lo que ese tipo no usa. Si no,
                    el dato se queda en el estado aunque su campo desaparezca de
                    pantalla: una nota terminaba guardada con un monto que nadie
                    veía, y salía después en la tabla y en las sumas. */}
                <select className="select" value={form.tipo} onChange={(e) => {
                  const tipo = e.target.value as RrhhEvento['tipo'];
                  const cfg = TIPOS.find((t) => t.key === tipo);
                  setForm((f) => ({
                    ...f,
                    tipo,
                    dias: cfg?.conDias ? f.dias : null,
                    monto: cfg?.conMonto ? f.monto : null,
                  }));
                }}>
                  {TIPOS.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
                </select>
              </div>
              {form.tipo !== 'permiso' && (
                <>
                  <div className="form-row"><label>Desde</label><input className="input" type="date" value={form.fecha_desde ?? ''} max={form.fecha_hasta || undefined} onChange={(e) => cambiarFecha('fecha_desde', e.target.value)} /></div>
                  <div className="form-row"><label>Hasta</label><input className="input" type="date" value={form.fecha_hasta ?? ''} min={form.fecha_desde || undefined} onChange={(e) => cambiarFecha('fecha_hasta', e.target.value)} /></div>
                  {/* Días: controlado a propósito — se autocompleta al cambiar las fechas (cambiarFecha), por eso necesita reflejar el estado en el DOM. */}
                  {tipoCfg?.conDias && <div className="form-row"><label>Días</label><input className="input mono" type="number" name="ev-dias" min={0} step="any" value={form.dias ?? ''} onChange={(e) => setForm((f) => ({ ...f, dias: e.target.value === '' ? null : Number(e.target.value) }))} /></div>}
                  {tipoCfg?.conMonto && <div className="form-row"><label>Monto (USD)</label><input className="input mono" type="number" name="ev-monto" min={0} step="any" defaultValue={form.monto ?? ''} onChange={(e) => setForm((f) => ({ ...f, monto: e.target.value === '' ? null : Number(e.target.value) }))} /></div>}
                  <div className="form-row" style={{ gridColumn: '1 / -1' }}><label>Descripción</label><input className="input" name="ev-descripcion" defaultValue={form.descripcion ?? ''} onChange={(e) => setForm((f) => ({ ...f, descripcion: e.target.value }))} placeholder="Detalle del registro" /></div>
                </>
              )}
            </div>
            {form.tipo !== 'permiso' && diasRango > 0 && (
              <div className="muted" style={{ marginTop: '.4rem', fontSize: '.84rem' }}>
                📅 <strong>{diasRango}</strong> día(s) seleccionados en el rango.
              </div>
            )}
            <div style={{ marginTop: '.5rem' }}>
              {form.tipo === 'permiso' ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ minHeight: 44 }}
                  onClick={() => {
                    if (!form.personal_id) { setError('Elige el trabajador.'); return; }
                    setError(null);
                    setModalPermiso('nuevo');
                  }}
                >
                  Continuar → Permiso
                </button>
              ) : (
                <button type="submit" className="btn btn-primary" disabled={guardando}>{guardando ? 'Guardando…' : '+ Registrar'}</button>
              )}
            </div>
          </div>
        </form>
      )}

      <ResumenControlPermisos key={empresa} empresa={empresa} eventos={permisos} personal={personal}
        loading={empresaPermisos !== empresa || empresaPersonal !== empresa} error={errorResumen || errorPersonal} />

      <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'flex-end', gap: '.5rem', flexWrap: 'wrap', marginBottom: '.5rem' }}>
        <div className="form-row" style={{ marginBottom: 0 }}>
          <label style={{ fontSize: '.7rem' }}>Desde</label>
          <input className="input" type="date" value={fDesde} max={fHasta || undefined} onChange={(e) => setFDesde(e.target.value)} style={{ width: 'auto' }} />
        </div>
        <div className="form-row" style={{ marginBottom: 0 }}>
          <label style={{ fontSize: '.7rem' }}>Hasta</label>
          <input className="input" type="date" value={fHasta} min={fDesde || undefined} onChange={(e) => setFHasta(e.target.value)} style={{ width: 'auto' }} />
        </div>
        <button type="button" className="btn btn-sm btn-ghost" onClick={rangoHoy} title="Solo hoy">Hoy</button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={rangoMesActual} title="Mes en curso">Este mes</button>
        {hayFiltroFecha && <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setFDesde(''); setFHasta(''); }} title="Quitar filtro de fecha">✕ fecha</button>}
        <select className="select" value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} style={{ width: 'auto' }}>
          <option value="">Todos los tipos</option>
          {TIPOS.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
        </select>
      </div>
      {hayFiltroFecha && (
        <div className="muted" style={{ fontSize: '.78rem', marginBottom: '.4rem' }}>
          Mostrando registros que caen en {fDesde ? <strong>{date(fDesde)}</strong> : '…'} → {fHasta ? <strong>{date(fHasta)}</strong> : '…'} · {loading ? <CargaEnLinea etiqueta="Cargando cantidad de registros administrativos…" /> : `${visibles.length} resultado(s).`}
        </div>
      )}

      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.85rem' }}>
          <thead><tr><th>Trabajador</th><th>Tipo</th><th>Período</th><th style={{ textAlign: 'right' }}>Días</th><th style={{ textAlign: 'right' }}>Monto</th><th>Descripción</th>{canWrite && <th></th>}</tr></thead>
          <tbody>
            {loading && <CargaFilas columnas={7} etiqueta={"Cargando…"} />}
            {!loading && errorHistorial && <tr><td colSpan={7} role="alert">No se pudo cargar el historial administrativo.</td></tr>}
            {!loading && !errorHistorial && !visibles.length && <tr><td colSpan={7}><EmptyState message="Sin registros administrativos" icon="🗂" /></td></tr>}
            {!loading && !errorHistorial && visibles.map((e) => (
              <tr key={e.id}>
                <td>{nombre(e.personal_id)}</td>
                <td><span className="badge">{labelTipo(e.tipo)}</span></td>
                <td className="muted">{e.fecha_desde ? `${date(e.fecha_desde)}${e.fecha_hasta ? ` → ${date(e.fecha_hasta)}` : ''}` : '—'}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{e.tipo === 'permiso' && duracionGuardada(e)?.unidad === 'horas' ? '—' : e.dias ?? '—'}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{e.monto != null ? money(e.monto) : '—'}</td>
                <td className="muted">{e.descripcion || '—'}</td>
                <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                  {e.tipo === 'permiso' && (
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => verPdfPermiso(e)} title="Ver constancia de permiso (PDF)">📄</button>
                  )}
                  {canWrite && e.tipo === 'permiso' && (
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => setModalPermiso(e)} title="Editar permiso">✏</button>
                  )}
                  {canWrite && (
                    <button className="btn btn-sm btn-ghost" onClick={() => setPorBorrar(e)} title="Eliminar" style={{ color: 'var(--danger)' }}>🗑</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {porBorrar && (
        <ConfirmDialog
          title={`Eliminar ${labelTipo(porBorrar.tipo).toLowerCase()}`}
          danger
          confirmText="Sí, eliminar"
          message={<>Se borra este registro del historial de la persona. {porBorrar.tipo === 'utilidad'
            ? <>El monto <strong>deja de contar en los reportes</strong>.</>
            : <>No toca la nómina ya pagada.</>}</>}
          preview={
            <VistaPrevia titulo="Se va a eliminar">
              <Dato label="Trabajador">{nombre(porBorrar.personal_id)}</Dato>
              <Dato label="Tipo">{labelTipo(porBorrar.tipo)}</Dato>
              <Dato label="Período">{porBorrar.fecha_desde
                ? `${date(porBorrar.fecha_desde)}${porBorrar.fecha_hasta ? ` → ${date(porBorrar.fecha_hasta)}` : ''}`
                : undefined}</Dato>
              <Dato label="Días">{porBorrar.dias != null ? <span className="mono">{porBorrar.dias}</span> : undefined}</Dato>
              <Dato label="Monto">{porBorrar.monto != null ? <strong className="mono">{money(porBorrar.monto)}</strong> : undefined}</Dato>
              <Dato label="Descripción">{porBorrar.descripcion || undefined}</Dato>
            </VistaPrevia>
          }
          onConfirm={() => { void borrar(porBorrar); }}
          onCancel={() => setPorBorrar(null)}
        />
      )}
      {modalPermiso && (
        <SolicitudPermisoModal
          personal={personal}
          personalId={modalPermiso === 'nuevo' ? form.personal_id : modalPermiso.personal_id}
          empresa={empresa}
          evento={modalPermiso === 'nuevo' ? null : modalPermiso}
          actor={actor}
          actorName={actorName}
          onClose={() => setModalPermiso(null)}
          onGuardado={() => {
            setModalPermiso(null);
            setForm((f) => ({ ...VACIO, tipo: f.tipo }));
            setFormKey((k) => k + 1);
            void recargar();
          }}
        />
      )}
    </div>
  );
}
