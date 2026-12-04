import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import { useRealtime } from '@/shared/lib/useRealtime';
import { EmptyState } from '@/shared/ui/EmptyState';
import { useSession } from '@/modules/auth/authStore';
import { num as fmtNum } from '@/shared/lib/format';
import { norm } from '@/shared/lib/texto';
import { ConfirmDialog } from '@/shared/ui/Modal';
import { VistaPrevia, Dato } from '@/shared/ui/VistaPrevia';
import { toast } from '@/shared/ui/Toast';
import { MaquinariaCatalogoModal } from './MaquinariaCatalogoModal';
import { EquipoFormModal } from './EquipoFormModal';
import { ResumenMaquinariaModal } from './ResumenMaquinariaModal';
import { ExportarEquiposModal } from './ExportarEquiposModal';
import { normalizarUbicacion, UBICACION_UNIFICADA_GT } from './exportarEquipos';
import { CorreoReporteModal } from '@/shared/ui/CorreoReporteModal';
import { listEquipos, reiniciarMantenimientoDeEquipo, extraerEncargado, type MaquinariaEquipo } from './maquinariaEquipos.repository';
import { listCatalogos } from '@/modules/combustible/tanques.repository';
import { enviarEquiposPorCorreo } from './maquinariaReportes';
import {
  BUCKETS_FLOTA, ESTADOS_EQUIPO, estadoEfectivo, claseEquipo, coincideEquipo, frecuenciaHrs,
  listarApartados, type AvisoServicio, type BucketFlota, type ClaseEquipo, type EstadoEquipo, type ApartadoEquipo,
} from './flota';
import { GestionarApartadosModal } from './GestionarApartadosModal';
import { AlertasMantenimientoBanner, type EquipoConAviso } from './AlertasMantenimiento';
import { EntregasAlmacenAviso } from './EntregasAlmacenPanel';
import { ordenesAbiertasPorEquipo, fotosDeEquipos, lecturasVigentesPorEquipo, type LecturaVigente } from './flota.repository';
import { FlotaNav } from './FlotaNav';
import { BarraServicio } from './ServicioMantenimientoPage';
import { BitacoraModal } from './BitacoraModal';
import { AccionConEquipo } from './AccionConEquipo';
import { avisoDeEquipo } from './avisoEquipo';
import { ultimosMantenimientosPorEquipo, type UltimoMantenimientoEquipo } from './maquinariaMant.repository';
import { FlotaVisuales } from './orbita/FlotaVisuales';
import { idPropietario, ID_SIN, ID_OTROS, type LecturaOrbita } from './orbita/orbitaDatos';

/** Coincidencia flexible de propietario: maneja '__sin__', slugs, diferencias de mayúsculas y variantes como 'C.A.' */
export function coincidePropietario(
  propietarioEquipo: string | null | undefined,
  filtroPropietario: string | null | undefined
): boolean {
  if (!filtroPropietario || filtroPropietario === 'todos') return true;
  const f = filtroPropietario.trim();
  const p = (propietarioEquipo ?? '').trim();
  const esSinFiltro = f === '__sin__' || norm(f) === 'sin propietario' || f === ID_SIN;
  const esSinEquipo = !p || norm(p) === 'sin propietario';
  if (esSinFiltro) return esSinEquipo;
  if (esSinEquipo) return false;
  if (f === '__otros__' || f === ID_OTROS) return true;
  if (f.startsWith('p:')) return idPropietario(p) === f;
  if (p === f || norm(p) === norm(f)) return true;
  if (idPropietario(p) === idPropietario(f)) return true;
  const np = norm(p);
  const nf = norm(f);
  return np.includes(nf) || nf.includes(np);
}

interface InfoEquipo {
  estado: EstadoEquipo;
  clase: ClaseEquipo;
  horometro: number | null;
  km: number | null;
  avisoH: AvisoServicio | null;
  avisoK: AvisoServicio | null;
  aviso: AvisoServicio | null;
}

/* Cómo ver la flota: Rosetón (mapa de propietarios), Vitrina (recorrer la flota tipo tienda) o Lista (el catálogo de siempre). Recuerda la última elección en este navegador */
type VistaFlotaPrincipal = 'roseton' | 'vitrina' | 'lista';
const CLAVE_VISTA_FLOTA = 'gt.maquinaria.flota.v1.vista';
const VISTAS_FLOTA: { id: VistaFlotaPrincipal; icon: string; label: string }[] = [
  { id: 'roseton', icon: '⚙', label: 'Rosetón' },
  { id: 'vitrina', icon: '🎬', label: 'Vitrina' },
  { id: 'lista', icon: '🚜', label: 'Lista' },
];
function leerVistaFlota(): VistaFlotaPrincipal {
  try {
    const v = window.localStorage?.getItem(CLAVE_VISTA_FLOTA);
    return v === 'roseton' || v === 'vitrina' || v === 'lista' ? v : 'roseton';
  } catch { return 'roseton'; }
}
function guardarVistaFlota(v: VistaFlotaPrincipal): void {
  try { window.localStorage?.setItem(CLAVE_VISTA_FLOTA, v); } catch { /* da igual */ }
}

/**
 * Catálogo de Control de Maquinaria y Vehículos (Flota y Servicio, 09/10/2026).
 * Arriba la franja de flota (Operativas · Averiadas · En taller · En espera ·
 * Retiradas) que también filtra; luego búsqueda sin acentos, clase, propietario y
 * tipo. Cada fila abre el expediente del equipo, donde están las acciones.
 */
export function MaquinariaPage() {
  const { can, appUser } = usePermissions();
  const { user } = useSession();
  const navigate = useNavigate();
  const canWrite = can('maquinaria', 'escritura');
  const actor = user?.email ?? 'sistema';
  const actorName = appUser?.nombre ?? null;

  const [equipos, setEquipos] = useState<MaquinariaEquipo[]>([]);
  const [lecturas, setLecturas] = useState<Map<string, LecturaVigente>>(new Map()); // contador vigente por equipo
  const [ordenesAbiertas, setOrdenesAbiertas] = useState<Map<string, number>>(new Map());
  const [fotos, setFotos] = useState<Map<string, string>>(new Map());
  // GT-INT-15 · Valores vigentes del catalogo de Combustible, para detectar fichas que
  // quedaron apuntando a un nombre renombrado (vinculo roto = alerta apagada en silencio).
  const [combEquipos, setCombEquipos] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const [filtro, setFiltro] = useState('');
  const [bucket, setBucket] = useState<BucketFlota | null>(null);
  const [clase, setClase] = useState<ClaseEquipo | 'todos'>('todos');
  const [apartados, setApartados] = useState<ApartadoEquipo[]>(() => listarApartados());
  const [gestionarApartadosOpen, setGestionarApartadosOpen] = useState(false);
  const [ubicacion, setUbicacion] = useState<string>('todos');
  const [propietario, setPropietario] = useState('');
  const [tipo, setTipo] = useState('');
  const [vista, setVista] = useState<VistaFlotaPrincipal>(() => leerVistaFlota());
  const cambiarVista = (v: VistaFlotaPrincipal) => { setVista(v); guardarVistaFlota(v); };
  // Modo de visualización de los filtros en la vista de lista (persistente)
  type ModoFiltrosLista = 'enfocado' | 'extendido';
  const CLAVE_MODO_FILTROS = 'maquinaria_filtros_modo';
  const [modoFiltros, setModoFiltros] = useState<ModoFiltrosLista>(() => {
    try {
      const g = localStorage.getItem(CLAVE_MODO_FILTROS);
      return g === 'extendido' ? 'extendido' : 'enfocado';
    } catch {
      return 'enfocado';
    }
  });
  const cambiarModoFiltros = (m: ModoFiltrosLista) => {
    setModoFiltros(m);
    try { localStorage.setItem(CLAVE_MODO_FILTROS, m); } catch {}
  };

  type DimSecundaria = 'ubicacion' | 'propietario' | 'tipo';
  const [dimSecundaria, setDimSecundaria] = useState<DimSecundaria>('ubicacion');

  // Si hay un filtro activo en propietario o tipo, enfocar esa dimensión automáticamente
  useEffect(() => {
    if (propietario && ubicacion === 'todos') setDimSecundaria('propietario');
    else if (tipo && !propietario && ubicacion === 'todos') setDimSecundaria('tipo');
  }, [propietario, tipo, ubicacion]);

  // Desde el Rosetón/Vitrina, «Ver su flota» cae en la lista de equipos prefiltrada por la empresa
  const verFlotaEnLista = useCallback((propietarioNombre: string | null) => {
    setBucket(null); setClase('todos'); setUbicacion('todos'); setTipo(''); setFiltro('');
    setPropietario(propietarioNombre ?? '');
    setDimSecundaria('propietario');
    cambiarVista('lista');
    if (typeof window !== 'undefined') requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }, []);

  // Desde la Vitrina, «Ver flota en [Ubicación]» cae en la lista prefiltrada por ubicación
  const verUbicacionEnLista = useCallback((ubicacionNombre: string) => {
    setBucket(null); setClase('todos'); setPropietario(''); setTipo(''); setFiltro('');
    setUbicacion(ubicacionNombre === 'Sin ubicación' || ubicacionNombre === '__sin__' ? '__sin__' : ubicacionNombre);
    setDimSecundaria('ubicacion');
    cambiarVista('lista');
    if (typeof window !== 'undefined') requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }, []);

  useEffect(() => {
    const handler = () => setApartados(listarApartados());
    window.addEventListener('maquinaria:apartados-changed', handler);
    return () => window.removeEventListener('maquinaria:apartados-changed', handler);
  }, []);

  const [catalogoOpen, setCatalogoOpen] = useState(false);
  const [resumenOpen, setResumenOpen] = useState(false);
  const [exportarOpen, setExportarOpen] = useState<'pdf' | 'xlsx' | null>(null);
  const [correoOpen, setCorreoOpen] = useState(false);
  const [nuevo, setNuevo] = useState(false);
  const [nuevaOrdenEq, setNuevaOrdenEq] = useState<MaquinariaEquipo | null>(null);
  const [bitacoraEq, setBitacoraEq] = useState<MaquinariaEquipo | null>(null);
  const [reiniciarEq, setReiniciarEq] = useState<{ e: MaquinariaEquipo; info: InfoEquipo } | null>(null);
  const [ultimosMant, setUltimosMant] = useState<Map<string, UltimoMantenimientoEquipo>>(new Map());

  const cargar = useCallback(async () => {
    try {
      const [eqs, lecs, cats, abiertas, fts, um] = await Promise.all([
        listEquipos(),
        lecturasVigentesPorEquipo().catch(() => new Map<string, LecturaVigente>()),
        listCatalogos().catch(() => []),
        ordenesAbiertasPorEquipo().catch(() => new Map<string, number>()),
        fotosDeEquipos().catch(() => []),
        ultimosMantenimientosPorEquipo().catch(() => new Map<string, UltimoMantenimientoEquipo>()),
      ]);
      setEquipos(eqs);
      setLecturas(lecs);
      setOrdenesAbiertas(abiertas);
      setUltimosMant(um);
      const fm = new Map<string, string>();
      for (const f of fts) if (!fm.has(f.equipo_id)) fm.set(f.equipo_id, f.url);
      setFotos(fm);
      setCombEquipos(cats.filter((c) => c.tipo === 'equipo').map((c) => c.valor));
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);
  // También vigila los movimientos de combustible (horómetro vigente) y las órdenes de servicio.
  useRealtime(['maquinaria_equipos', 'maquinaria_catalogos', 'maquinaria_mantenimientos', 'maquinaria_documentos', 'maquinaria_ordenes_servicio', 'combustible_tanque_movimientos', 'combustible_catalogos', 'maquinaria_lecturas'], () => { void cargar(); });

  // Estado, clase y aviso de servicio por equipo.
  // Regla unificada con avisoDeEquipo: reconoce odómetro en km para vehículos y horómetro para maquinaria,
  // considerando el último mantenimiento de bitácora si es más reciente que la base guardada.
  const info = useMemo(() => {
    const m = new Map<string, InfoEquipo>();
    for (const e of equipos) {
      const lec = lecturas.get(e.id);
      const av = avisoDeEquipo(e, lec, ultimosMant.get(e.id));
      m.set(e.id, {
        estado: estadoEfectivo(e),
        clase: claseEquipo(e),
        horometro: av.unidadPrincipal === 'h' ? av.lecturaPrincipal : (lec?.horometro ?? null),
        km: av.unidadPrincipal === 'km' ? av.lecturaPrincipal : (lec?.kilometraje ?? null),
        avisoH: av.avisoH,
        avisoK: av.avisoK,
        aviso: av.aviso,
      });
    }
    return m;
  }, [equipos, lecturas, ultimosMant]);

  // El Rosetón y la Vitrina leen de lo que la página ya consultó
  const lecturasOrbita = useMemo(() => {
    const m = new Map<string, LecturaOrbita>();
    for (const [id, l] of lecturas) m.set(id, { horometro: l.horometro, kilometraje: l.kilometraje });
    return m;
  }, [lecturas]);
  const avisosFlota = useMemo(() => {
    const m = new Map<string, AvisoServicio | null>();
    for (const e of equipos) m.set(e.id, info.get(e.id)?.aviso ?? null);
    return m;
  }, [equipos, info]);

  async function confirmarReinicio(e: MaquinariaEquipo) {
    try {
      const { horas, km } = await reiniciarMantenimientoDeEquipo(e.id);
      const partes = [horas != null ? `${fmtNum(horas)} h` : null, km != null ? `${fmtNum(km)} km` : null].filter(Boolean);
      toast(`Mantenimiento registrado para ${e.equipo}: contador reiniciado${partes.length ? ` (${partes.join(' · ')})` : ''}.`, 'success');
      await cargar();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'No se pudo reiniciar el mantenimiento', 'error');
    }
  }

  // GT-INT-15 · Fichas que apuntan a un valor que ya no está en el catálogo de
  // Combustible: no ven su horómetro ni su gasoil, y su alerta NO suena.
  const vinculosRotos = useMemo(() => {
    if (!combEquipos.length) return [];
    const vigentes = new Set(combEquipos.map((v) => v.trim()));
    return equipos.filter((e) => {
      if (!e.activo) return false;
      const v = (e.combustible_equipo ?? '').trim();
      return !!v && !vigentes.has(v);
    });
  }, [equipos, combEquipos]);

  const filtrar = useCallback((ignorar: 'bucket' | 'clase' | 'ubicacion' | 'propietario' | 'tipo' | null) => equipos.filter((e) => {
    const i = info.get(e.id);
    if (!i) return false;
    const b = ESTADOS_EQUIPO[i.estado].bucket;
    if (ignorar !== 'bucket') {
      if (bucket ? b !== bucket : b === 'retiradas') return false;
    }
    if (ignorar !== 'clase' && clase !== 'todos') {
      const coincideClase = i.clase === clase || (clase === 'maquinaria' && (i.clase as string) === 'equipo');
      if (!coincideClase) return false;
    }
    if (ignorar !== 'ubicacion' && ubicacion !== 'todos') {
      const uNorm = normalizarUbicacion(e.ubicacion);
      if (ubicacion === '__sin__') {
        if (uNorm !== '') return false;
      } else if (uNorm !== ubicacion && norm(uNorm) !== norm(ubicacion)) {
        return false;
      }
    }
    if (ignorar !== 'propietario' && propietario) {
      if (!coincidePropietario(e.propietario, propietario)) return false;
    }
    if (ignorar !== 'tipo' && tipo && norm(e.tipo) !== norm(tipo)) return false;
    return coincideEquipo(e, filtro);
  }), [equipos, info, bucket, clase, ubicacion, propietario, tipo, filtro]);

  const lista = useMemo(() => filtrar(null), [filtrar]);
  const baseFlota = useMemo(() => filtrar('bucket'), [filtrar]);
  const baseClases = useMemo(() => filtrar('clase'), [filtrar]);
  const baseUbicaciones = useMemo(() => filtrar('ubicacion'), [filtrar]);
  const basePropietarios = useMemo(() => filtrar('propietario'), [filtrar]);
  const baseTipos = useMemo(() => filtrar('tipo'), [filtrar]);
  const disponibles = baseFlota.filter((e) => info.get(e.id)?.estado !== 'retirada').length;

  // Equipos activos (no retirados) con el servicio PRÓXIMO o VENCIDO, para el banner de
  // alertas (26/10/2026). La lectura va en la unidad del aviso más urgente (horas o km).
  const alertas = useMemo<EquipoConAviso[]>(() => {
    const out: EquipoConAviso[] = [];
    for (const e of equipos) {
      if (!e.activo) continue;
      const i = info.get(e.id);
      if (!i || i.estado === 'retirada' || !i.aviso || i.aviso.nivel === 'ok') continue;
      out.push({ equipo: e, aviso: i.aviso, lectura: i.aviso.unidad === 'h' ? i.horometro : i.km });
    }
    return out;
  }, [equipos, info]);

  // Listas de catálogo globales (para tener siempre las opciones de los alternadores)
  const listaPropietarios = useMemo(() => {
    const s = new Set<string>();
    for (const e of equipos) {
      const p = (e.propietario ?? '').trim();
      if (p) s.add(p);
    }
    return Array.from(s).sort((a, b) => {
      const aGT = a.toUpperCase().includes('GOLDEN TOUCH');
      const bGT = b.toUpperCase().includes('GOLDEN TOUCH');
      if (aGT && !bGT) return -1;
      if (!aGT && bGT) return 1;
      return a.localeCompare(b, 'es');
    });
  }, [equipos]);

  const listaUbicaciones = useMemo(() => {
    const s = new Set<string>();
    for (const e of equipos) {
      const u = normalizarUbicacion(e.ubicacion);
      if (u) s.add(u);
    }
    return Array.from(s).sort((a, b) => {
      if (a === UBICACION_UNIFICADA_GT) return -1;
      if (b === UBICACION_UNIFICADA_GT) return 1;
      return a.localeCompare(b, 'es');
    });
  }, [equipos]);

  const hasSinUbicGlobal = useMemo(() => equipos.some((e) => !normalizarUbicacion(e.ubicacion)), [equipos]);
  const hasSinPropGlobal = useMemo(() => equipos.some((e) => !(e.propietario ?? '').trim()), [equipos]);

  // Conteos calculados en combinación cruzada
  const conteosClases = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of baseClases) {
      const i = info.get(e.id);
      if (!i) continue;
      const c = (i.clase as string) === 'equipo' ? 'maquinaria' : i.clase;
      map.set(c, (map.get(c) ?? 0) + 1);
    }
    return { map, total: baseClases.length };
  }, [baseClases, info]);

  const conteosUbicaciones = useMemo(() => {
    const map = new Map<string, number>();
    let sinUbic = 0;
    for (const e of baseUbicaciones) {
      const u = normalizarUbicacion(e.ubicacion);
      if (u) {
        map.set(u, (map.get(u) ?? 0) + 1);
      } else {
        sinUbic++;
      }
    }
    return { map, sinUbic, total: baseUbicaciones.length };
  }, [baseUbicaciones]);

  const conteosPropietarios = useMemo(() => {
    const map = new Map<string, number>();
    let sinProp = 0;
    for (const e of basePropietarios) {
      const p = (e.propietario ?? '').trim();
      if (p) {
        map.set(p, (map.get(p) ?? 0) + 1);
      } else {
        sinProp++;
      }
    }
    return { map, sinProp, total: basePropietarios.length };
  }, [basePropietarios]);

  const tipos = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of baseTipos) {
      const t = e.tipo?.trim().toUpperCase();
      if (t) m.set(t, (m.get(t) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es'));
  }, [baseTipos]);

  // Si el tipo activo no existe en la combinación actual, se apaga
  useEffect(() => {
    if (tipo && tipos.length > 0 && !tipos.some(([t]) => norm(t) === norm(tipo))) {
      setTipo('');
    }
  }, [tipo, tipos]);

  // Agrupado por propietario.
  const grupos = useMemo(() => {
    const g = new Map<string, MaquinariaEquipo[]>();
    for (const e of lista) {
      const k = e.propietario?.trim() || 'Sin propietario';
      const arr = g.get(k) ?? [];
      arr.push(e);
      g.set(k, arr);
    }
    return [...g.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es'));
  }, [lista]);

  const etiquetaBotonNuevo = useMemo(() => {
    if (clase === 'moto') return '+ Nueva moto';
    if (clase === 'lancha') return '+ Nueva lancha';
    if (clase === 'vehiculo') return '+ Nuevo vehículo';
    if (clase === 'maquinaria') return '+ Nueva maquinaria';
    return '+ Nuevo equipo';
  }, [clase]);

  const hayFiltrosActivos = Boolean(
    filtro.trim() ||
    bucket !== null ||
    clase !== 'todos' ||
    ubicacion !== 'todos' ||
    propietario !== '' ||
    tipo !== ''
  );

  const limpiarTodosLosFiltros = () => {
    setFiltro('');
    setBucket(null);
    setClase('todos');
    setUbicacion('todos');
    setPropietario('');
    setTipo('');
  };

  return (
    <div className="flo">
      <FlotaNav />
      <div className="page-head">
        <div>
          <h1 className="flo-h1">🚜 Control de Maquinaria y Vehículos</h1>
          <p className="flo-sub">{disponibles} equipo(s) en la flota disponible · toca un equipo para abrir su expediente</p>
        </div>
        <div className="actions" style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
          {canWrite && <button className="btn btn-primary" onClick={() => setNuevo(true)}>{etiquetaBotonNuevo}</button>}
          <button className="btn btn-ghost" onClick={() => setResumenOpen(true)}>📊 Resumen</button>
          <button className="btn btn-ghost" onClick={() => setCatalogoOpen(true)}>🏷 Catálogo</button>
          <button className="btn btn-ghost" disabled={!lista.length} onClick={() => setExportarOpen('pdf')}>↓ PDF</button>
          <button className="btn btn-ghost" disabled={!lista.length} onClick={() => setExportarOpen('xlsx')}>↓ Excel</button>
          <button className="btn btn-ghost" disabled={!lista.length} onClick={() => setCorreoOpen(true)}>✉ Correo</button>
        </div>
      </div>

      {/* Alertas de mantenimiento (como el «Dinero por entrar» de Acopio): equipos con servicio
          próximo o vencido; al tocarlo se ven y se responden (26/10/2026). */}
      <EntregasAlmacenAviso canWrite={canWrite} actorName={actorName} />
      <AlertasMantenimientoBanner items={alertas} actor={actor} actorName={actorName} canWrite={canWrite} onChanged={() => void cargar()} />

      <div className="flo-vistas">
        <span className="flo-vistas-tit">Cómo ver la flota</span>
        <div className="view-toggle" role="tablist" aria-label="Cómo ver la flota">
          {VISTAS_FLOTA.map((v) => (
            <button key={v.id} type="button" role="tab" aria-selected={vista === v.id}
              className={vista === v.id ? 'active' : ''} onClick={() => cambiarVista(v.id)}>
              <span aria-hidden="true">{v.icon}</span> {v.label}
            </button>
          ))}
        </div>
      </div>

      <div key={vista} className="flo-vista-animada">
        {vista !== 'lista' ? (
          loading ? (
            <EmptyState message="Cargando…" />
          ) : !equipos.length ? (
            <EmptyState icon="🚜" message="Aún no hay equipos registrados." />
          ) : (
            <FlotaVisuales
              escena={vista}
              equipos={equipos}
              lecturas={lecturasOrbita}
              avisos={avisosFlota}
              fotos={fotos}
              propietarioActivo={propietario}
              onVerFlota={verFlotaEnLista}
              onSeleccionarPropietario={(p) => {
                setPropietario(p ?? '');
                setDimSecundaria('propietario');
              }}
              onVerUbicacion={verUbicacionEnLista}
            />
          )
        ) : (
          <div className="flo-vista-lista">
            <div className="flo-fleet" role="group" aria-label="Filtrar por estado">
        {BUCKETS_FLOTA.map((b) => {
          const n = baseFlota.filter((e) => ESTADOS_EQUIPO[info.get(e.id)?.estado ?? 'operativa'].bucket === b.id).length;
          return (
            <button key={b.id} type="button" className={`tone-${b.tono}`} aria-pressed={bucket === b.id}
              onClick={() => setBucket(bucket === b.id ? null : b.id)}>
              <strong>{n}</strong><span>{b.icon} {b.label}</span>
            </button>
          );
        })}
      </div>

      {vinculosRotos.length > 0 && (
        <div className="aviso danger" style={{ marginBottom: '.6rem' }}>
          <span className="aviso-icono">🔗</span>
          <div>
            <strong>{vinculosRotos.length} equipo(s) desvinculados de Combustible.</strong>{' '}
            Su ficha apunta a un nombre que ya no está en el catálogo — casi siempre porque lo
            renombraron. Mientras siga así, <strong>no ven su horómetro ni su gasoil y su alerta de
            mantenimiento no suena</strong>. Abre cada equipo y elige de nuevo el equipo de Combustible:
            <ul style={{ margin: '.4rem 0 0', paddingLeft: '1.1rem' }}>
              {vinculosRotos.map((e) => (
                <li key={e.id}><Link to={`/app/maquinaria/equipo/${e.id}`}><strong>{e.equipo}</strong></Link> → apunta a «{e.combustible_equipo}»</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Panel de Filtros Rediseñado: ligero, intuitivo, sin scrollbars intrusivos ni sensación de saturación */}
      <div className="flo-filtros-panel" role="search" aria-label="Filtros del catálogo de flota">
        {/* Cabecera: Búsqueda rápida, conteo y alternador de modo (compacto / extendido) */}
        <div className="flo-filtros-cab">
          <div className="flo-buscar-box">
            <span className="flo-buscar-icono" aria-hidden="true">🔍</span>
            <input
              className="input flo-buscar"
              type="search"
              value={filtro}
              onChange={(e) => setFiltro(e.target.value)}
              placeholder="Buscar por equipo, marca, serial, placa, ubicación…"
              aria-label="Buscar equipo"
            />
            {filtro && (
              <button
                type="button"
                className="flo-buscar-limpiar"
                onClick={() => setFiltro('')}
                title="Borrar término de búsqueda"
                aria-label="Borrar término de búsqueda"
              >
                ✕
              </button>
            )}
          </div>

          <div className="flo-filtros-meta">
            <span className="flo-filtros-conteo">
              <strong>{lista.length}</strong> de {disponibles} equipo(s)
            </span>
            <div className="flo-filtros-vista-toggle" role="group" aria-label="Modo de cintas">
              <button
                type="button"
                className={modoFiltros === 'enfocado' ? 'active' : ''}
                onClick={() => cambiarModoFiltros('enfocado')}
                title="Vista compacta: organiza las dimensiones en pestañas limpias"
              >
                📑 Compacto
              </button>
              <button
                type="button"
                className={modoFiltros === 'extendido' ? 'active' : ''}
                onClick={() => cambiarModoFiltros('extendido')}
                title="Vista extendida: muestra todas las cintas simultáneamente"
              >
                🎛️ Todas
              </button>
            </div>
          </div>
        </div>

        {/* Resumen de filtros activos con eliminación directa en 1 toque */}
        {hayFiltrosActivos && (
          <div className="flo-activos-barra" role="region" aria-label="Filtros activos">
            <span className="flo-activos-tit">Filtros:</span>
            {bucket !== null && (
              <span className="flo-activo-chip">
                {BUCKETS_FLOTA.find((b) => b.id === bucket)?.icon} {BUCKETS_FLOTA.find((b) => b.id === bucket)?.label}
                <button type="button" onClick={() => setBucket(null)} title="Quitar filtro de estado" aria-label="Quitar filtro de estado">✕</button>
              </span>
            )}
            {clase !== 'todos' && (
              <span className="flo-activo-chip">
                🏷️ {apartados.find((a) => a.id === clase)?.label ?? clase}
                <button type="button" onClick={() => setClase('todos')} title="Quitar filtro de clase" aria-label="Quitar filtro de clase">✕</button>
              </span>
            )}
            {ubicacion !== 'todos' && (
              <span className="flo-activo-chip">
                📍 {ubicacion === '__sin__' ? 'Sin ubicación' : ubicacion}
                <button type="button" onClick={() => setUbicacion('todos')} title="Quitar filtro de ubicación" aria-label="Quitar filtro de ubicación">✕</button>
              </span>
            )}
            {propietario !== '' && (
              <span className="flo-activo-chip">
                🏢 {propietario === '__sin__' ? 'Sin propietario' : propietario}
                <button type="button" onClick={() => setPropietario('')} title="Quitar filtro de propietario" aria-label="Quitar filtro de propietario">✕</button>
              </span>
            )}
            {tipo !== '' && (
              <span className="flo-activo-chip">
                🚜 {tipo}
                <button type="button" onClick={() => setTipo('')} title="Quitar filtro de tipo" aria-label="Quitar filtro de tipo">✕</button>
              </span>
            )}
            {filtro.trim() && (
              <span className="flo-activo-chip">
                🔍 «{filtro}»
                <button type="button" onClick={() => setFiltro('')} title="Quitar término de búsqueda" aria-label="Quitar término de búsqueda">✕</button>
              </span>
            )}
            <button type="button" className="flo-activos-limpiar" onClick={limpiarTodosLosFiltros}>
              ✕ Limpiar todo
            </button>
          </div>
        )}

        {/* Fila 1: Clases / Apartados (Maquinaria, Vehículos, Motos...) siempre visible */}
        <div className="flo-cinta-fila">
          {modoFiltros === 'extendido' && (
            <span className="flo-cinta-etiqueta"><span aria-hidden="true">🏷️</span> Clase</span>
          )}
          <div
            className="flo-cinta-scroll"
            onWheel={(e) => {
              if (e.deltaY !== 0 && !e.shiftKey) {
                e.currentTarget.scrollLeft += e.deltaY;
              }
            }}
            role="group"
            aria-label="Clase de equipo"
          >
            <button
              type="button"
              className="flo-chip"
              aria-pressed={clase === 'todos'}
              onClick={() => setClase('todos')}
            >
              Todos <span className="flo-chip-badge">{conteosClases.total}</span>
            </button>
            {apartados.map((c) => (
              <button
                key={c.id}
                type="button"
                className="flo-chip"
                aria-pressed={clase === c.id}
                onClick={() => setClase(clase === c.id ? 'todos' : c.id)}
                title={`Filtrar por ${c.label}`}
              >
                <span aria-hidden="true">{c.icon}</span> {c.label}
                <span className="flo-chip-badge">{conteosClases.map.get(c.id) ?? 0}</span>
              </button>
            ))}
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setGestionarApartadosOpen(true)}
              title="Administrar o agregar apartados de la flota"
              style={{ padding: '.25rem .65rem', fontSize: '.76rem', display: 'inline-flex', alignItems: 'center', gap: '.3rem', whiteSpace: 'nowrap', flexShrink: 0, borderRadius: '999px' }}
            >
              ➕ Apartados
            </button>
          </div>
        </div>

        {/* Modo Enfocado: Selector de dimensión secundaria en pestañas */}
        {modoFiltros === 'enfocado' && (
          <div className="flo-dim-nav" role="tablist" aria-label="Dimensión de filtro secundaria">
            <span className="flo-dim-tit">Filtrar por:</span>
            {listaUbicaciones.length > 0 && (
              <button
                type="button"
                role="tab"
                aria-selected={dimSecundaria === 'ubicacion'}
                className={`flo-dim-tab ${dimSecundaria === 'ubicacion' ? 'activa' : ''} ${ubicacion !== 'todos' ? 'tiene-filtro' : ''}`}
                onClick={() => setDimSecundaria('ubicacion')}
              >
                <span aria-hidden="true">📍</span>
                <span>Ubicación</span>
                <span className="flo-dim-badge">{conteosUbicaciones.total}</span>
                {ubicacion !== 'todos' && <span className="flo-dim-dot" title="Filtro aplicado" />}
              </button>
            )}
            {listaPropietarios.length > 0 && (
              <button
                type="button"
                role="tab"
                aria-selected={dimSecundaria === 'propietario'}
                className={`flo-dim-tab ${dimSecundaria === 'propietario' ? 'activa' : ''} ${propietario !== '' ? 'tiene-filtro' : ''}`}
                onClick={() => setDimSecundaria('propietario')}
              >
                <span aria-hidden="true">🏢</span>
                <span>Propietario</span>
                <span className="flo-dim-badge">{conteosPropietarios.total}</span>
                {propietario !== '' && <span className="flo-dim-dot" title="Filtro aplicado" />}
              </button>
            )}
            {tipos.length > 0 && (
              <button
                type="button"
                role="tab"
                aria-selected={dimSecundaria === 'tipo'}
                className={`flo-dim-tab ${dimSecundaria === 'tipo' ? 'activa' : ''} ${tipo !== '' ? 'tiene-filtro' : ''}`}
                onClick={() => setDimSecundaria('tipo')}
              >
                <span aria-hidden="true">🚜</span>
                <span>Tipo</span>
                <span className="flo-dim-badge">{tipos.length}</span>
                {tipo !== '' && <span className="flo-dim-dot" title="Filtro aplicado" />}
              </button>
            )}
          </div>
        )}

        {/* Cinta de Ubicaciones */}
        {listaUbicaciones.length > 0 && (modoFiltros === 'extendido' || dimSecundaria === 'ubicacion') && (
          <div className="flo-cinta-fila">
            {modoFiltros === 'extendido' && (
              <span className="flo-cinta-etiqueta"><span aria-hidden="true">📍</span> Ubicación</span>
            )}
            <div
              className="flo-cinta-scroll"
              onWheel={(e) => {
                if (e.deltaY !== 0 && !e.shiftKey) {
                  e.currentTarget.scrollLeft += e.deltaY;
                }
              }}
              role="group"
              aria-label="Ubicación del equipo"
            >
              <button
                type="button"
                className="flo-chip"
                aria-pressed={ubicacion === 'todos'}
                onClick={() => setUbicacion('todos')}
                title="Mostrar todas las ubicaciones"
              >
                Todas las ubicaciones <span className="flo-chip-badge">{conteosUbicaciones.total}</span>
              </button>
              {listaUbicaciones.map((u) => {
                const n = conteosUbicaciones.map.get(u) ?? 0;
                return (
                  <button
                    key={u}
                    type="button"
                    className="flo-chip"
                    aria-pressed={ubicacion === u}
                    onClick={() => setUbicacion(ubicacion === u ? 'todos' : u)}
                    title={`Filtrar por ubicación: ${u}`}
                    style={n === 0 && ubicacion !== u ? { opacity: 0.45 } : undefined}
                  >
                    📍 {u} <span className="flo-chip-badge">{n}</span>
                  </button>
                );
              })}
              {hasSinUbicGlobal && (
                <button
                  type="button"
                  className="flo-chip"
                  aria-pressed={ubicacion === '__sin__'}
                  onClick={() => setUbicacion(ubicacion === '__sin__' ? 'todos' : '__sin__')}
                  title="Equipos sin ubicación asignada"
                  style={conteosUbicaciones.sinUbic === 0 && ubicacion !== '__sin__' ? { opacity: 0.45 } : undefined}
                >
                  📍 Sin ubicación <span className="flo-chip-badge">{conteosUbicaciones.sinUbic}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Cinta de Propietarios */}
        {listaPropietarios.length > 0 && (modoFiltros === 'extendido' || dimSecundaria === 'propietario') && (
          <div className="flo-cinta-fila">
            {modoFiltros === 'extendido' && (
              <span className="flo-cinta-etiqueta"><span aria-hidden="true">🏢</span> Propietario</span>
            )}
            <div
              className="flo-cinta-scroll"
              onWheel={(e) => {
                if (e.deltaY !== 0 && !e.shiftKey) {
                  e.currentTarget.scrollLeft += e.deltaY;
                }
              }}
              role="group"
              aria-label="Propietario del equipo"
            >
              <button
                type="button"
                className="flo-chip"
                aria-pressed={propietario === ''}
                onClick={() => setPropietario('')}
                title="Mostrar todos los propietarios"
              >
                Todos los propietarios <span className="flo-chip-badge">{conteosPropietarios.total}</span>
              </button>
              {listaPropietarios.map((p) => {
                const n = conteosPropietarios.map.get(p) ?? 0;
                return (
                  <button
                    key={p}
                    type="button"
                    className="flo-chip"
                    aria-pressed={propietario === p}
                    onClick={() => setPropietario(propietario === p ? '' : p)}
                    title={`Filtrar por propietario: ${p}`}
                    style={n === 0 && propietario !== p ? { opacity: 0.45 } : undefined}
                  >
                    🏢 {p} <span className="flo-chip-badge">{n}</span>
                  </button>
                );
              })}
              {hasSinPropGlobal && (
                <button
                  type="button"
                  className="flo-chip"
                  aria-pressed={propietario === '__sin__'}
                  onClick={() => setPropietario(propietario === '__sin__' ? '' : '__sin__')}
                  title="Equipos sin propietario registrado"
                  style={conteosPropietarios.sinProp === 0 && propietario !== '__sin__' ? { opacity: 0.45 } : undefined}
                >
                  🏢 Sin propietario <span className="flo-chip-badge">{conteosPropietarios.sinProp}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Cinta de Tipo de equipo */}
        {tipos.length > 0 && (modoFiltros === 'extendido' || dimSecundaria === 'tipo') && (
          <div className="flo-cinta-fila">
            {modoFiltros === 'extendido' && (
              <span className="flo-cinta-etiqueta"><span aria-hidden="true">🚜</span> Tipo</span>
            )}
            <div
              className="flo-cinta-scroll"
              onWheel={(e) => {
                if (e.deltaY !== 0 && !e.shiftKey) {
                  e.currentTarget.scrollLeft += e.deltaY;
                }
              }}
              role="group"
              aria-label="Tipo de equipo"
            >
              <button
                type="button"
                className="flo-chip"
                aria-pressed={tipo === ''}
                onClick={() => setTipo('')}
                title="Mostrar todos los tipos"
              >
                Todos los tipos <span className="flo-chip-badge">{tipos.reduce((s, [, n]) => s + n, 0)}</span>
              </button>
              {tipos.map(([t, n]) => (
                <button
                  key={t}
                  type="button"
                  className="flo-chip"
                  aria-pressed={tipo === t}
                  onClick={() => setTipo(tipo === t ? '' : t)}
                  title={`Filtrar por tipo: ${t}`}
                >
                  {t} <span className="flo-chip-badge">{n}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {loading ? (
        <EmptyState message="Cargando…" />
      ) : !lista.length ? (
        <div style={{ textAlign: 'center', padding: '1rem 0' }}>
          <EmptyState message={equipos.length ? 'Sin resultados con estos filtros combinados.' : 'Aún no hay equipos registrados.'} icon="🔎" />
          {equipos.length > 0 && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              style={{ marginTop: '.8rem' }}
              onClick={() => {
                setFiltro('');
                setBucket(null);
                setClase('todos');
                setUbicacion('todos');
                setPropietario('');
                setTipo('');
              }}
            >
              🔄 Limpiar todos los filtros
            </button>
          )}
        </div>
      ) : grupos.map(([g, eqs]) => (
        <div key={g}>
          <div className="flo-grupo"><span>🏢 {g}</span><span className="n">{eqs.length}</span></div>
          <div className="flo-lista">
            {eqs.map((e) => {
              const i = info.get(e.id);
              if (!i) return null;
              const st = ESTADOS_EQUIPO[i.estado];
              const foto = fotos.get(e.id);
              const nOrd = ordenesAbiertas.get(e.id) ?? 0;
              const notaClase = i.estado === 'averiada' ? '' : i.estado === 'espera' ? 'wait' : 'warn';
              const cl = apartados.find((c) => c.id === i.clase);
              const alerta = !!i.aviso && i.aviso.nivel !== 'ok' && i.estado !== 'retirada';
              return (
                <div key={e.id} className={`flo-row${alerta ? ' alerta' : ''}${e.activo ? '' : ' inactivo'}`} style={{ cursor: 'default' }}>
                  <div className="flo-thumb" style={{ cursor: 'pointer' }} onClick={() => navigate(`/app/maquinaria/equipo/${e.id}`)} title="Abrir expediente del equipo">
                    {foto ? <img src={foto} alt="" loading="lazy" /> : <span aria-hidden="true">{cl?.icon ?? '🚜'}</span>}
                  </div>
                  <div className="flo-main">
                    <div className="flo-top">
                      <Link to={`/app/maquinaria/equipo/${e.id}`} className="flo-code" title="Abrir expediente del equipo">{e.equipo}</Link>
                      {e.tipo && <span className="flo-tipo">{e.tipo}</span>}
                    </div>
                    <div className="flo-subl">{[e.marca, e.modelo, e.placa || e.serial].filter(Boolean).join(' · ') || '—'}</div>
                    {i.estado !== 'operativa' && e.estado_nota && <div className={`flo-nota ${notaClase}`}>{e.estado_nota}</div>}
                    <div className="flo-meta">
                      <span className={`flo-chip tone-${st.tono}`}>{st.icon} {st.label}</span>
                      {e.encargado_responsable && <span>👤 {e.encargado_responsable}</span>}
                      {e.ubicacion && <span>📍 {e.ubicacion}</span>}
                      {nOrd > 0 && <Link to={`/app/maquinaria/equipo/${e.id}?tab=servicios`} style={{ textDecoration: 'none' }}>🧾 {nOrd} orden(es)</Link>}
                      {(i.horometro != null || i.km != null) && (
                        <span>⏱️ {[i.horometro != null ? `${fmtNum(i.horometro)} h` : null, i.km != null ? `${fmtNum(i.km)} km` : null].filter(Boolean).join(' · ')}</span>
                      )}
                    </div>

                    {/* Barra de mantenimiento por horas o km visible directo en el catálogo */}
                    {(e.mantenimiento_cada_hrs || i.horometro != null || e.mantenimiento_cada_km || i.km != null) && (
                      <div className="flo-mant-barras" style={{ margin: '.35rem 0' }}>
                        {(e.mantenimiento_cada_hrs || i.horometro != null) && (
                          <BarraServicio aviso={i.avisoH} cada={frecuenciaHrs(e)} etiqueta="Horas" />
                        )}
                        {(e.mantenimiento_cada_km || i.km != null) && (
                          <BarraServicio aviso={i.avisoK} cada={e.mantenimiento_cada_km} etiqueta="Kilometraje" />
                        )}
                      </div>
                    )}

                    {/* Puro botón: acciones directas y táctiles para operarios y mecánicos */}
                    <div className="flo-orden-foot" style={{ marginTop: '.35rem' }}>
                      <button type="button" className="btn btn-sm" onClick={() => setBitacoraEq(e)} title="Ver bitácora de lecturas y mantenimientos">
                        📒 Bitácora
                      </button>
                      <Link className="btn btn-sm" to={`/app/maquinaria/equipo/${e.id}`} title="Abrir expediente completo">
                        📂 Expediente
                      </Link>
                      {canWrite && e.activo && (
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => setNuevaOrdenEq(e)} title="Crear orden de servicio">
                          🔧 Nueva orden
                        </button>
                      )}
                      {canWrite && e.activo && alerta && (
                        <button type="button" className="btn btn-sm btn-success" onClick={() => setReiniciarEq({ e, info: i })} title="Marcar mantenimiento hecho y reiniciar contador">
                          ✔ Mantt. hecho
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
            </div>
          )}
        </div>

      {catalogoOpen && <MaquinariaCatalogoModal canWrite={canWrite} onClose={() => setCatalogoOpen(false)} />}
      {resumenOpen && <ResumenMaquinariaModal equipos={equipos.filter((e) => e.activo)} onClose={() => setResumenOpen(false)} />}
      {nuevo && (
        <EquipoFormModal
          equipo={null}
          actor={actor}
          claseInicial={clase !== 'todos' ? clase : null}
          tipoInicial={tipo || (clase === 'lancha' ? 'LANCHA' : clase === 'moto' ? 'MOTO' : clase === 'vehiculo' ? 'VEHÍCULO' : null)}
          onClose={() => setNuevo(false)}
          onSaved={cargar}
        />
      )}
      {exportarOpen && (
        <ExportarEquiposModal
          equipos={equipos.filter((e) => e.activo)}
          total={disponibles}
          fotosMap={fotos}
          contextoMap={new Map(
            equipos.filter((e) => e.activo).map((e) => {
              const inf = info.get(e.id);
              return [
                e.id,
                {
                  estado: inf?.estado,
                  horometro: inf?.horometro ?? null,
                  kilometraje: inf?.km ?? null,
                  encargado: extraerEncargado(e) || null,
                  avisoServicio: inf?.aviso
                    ? `${inf.aviso.nivel === 'vencido' ? '⛔ Vencido' : inf.aviso.nivel === 'proximo' ? '⚠️ Próximo' : '🟢 Al día'} (${fmtNum(Math.abs(inf.aviso.restante))} ${inf.aviso.unidad})`
                    : null,
                },
              ];
            })
          )}
          formatoInicial={exportarOpen}
          onClose={() => setExportarOpen(null)}
        />
      )}
      {nuevaOrdenEq && (
        <AccionConEquipo accion="orden" equipos={equipos} equipoInicial={nuevaOrdenEq.id} onClose={() => setNuevaOrdenEq(null)} onDone={() => void cargar()} />
      )}
      {bitacoraEq && (
        <BitacoraModal equipo={bitacoraEq} canWrite={canWrite} actor={actor} actorName={actorName} onClose={() => setBitacoraEq(null)} />
      )}
      {reiniciarEq && (
        <ConfirmDialog
          title="Mantenimiento hecho"
          confirmText="Reiniciar contador"
          message="Se marca el mantenimiento como realizado: el contador de horas/km vuelve a empezar desde la lectura vigente."
          preview={
            <VistaPrevia titulo="Base nueva">
              <Dato label="Equipo">{reiniciarEq.e.equipo}</Dato>
              <Dato label="Horómetro">{reiniciarEq.info.horometro != null ? `${fmtNum(reiniciarEq.info.horometro)} h` : undefined}</Dato>
              <Dato label="Kilometraje">{reiniciarEq.info.km != null ? `${fmtNum(reiniciarEq.info.km)} km` : undefined}</Dato>
            </VistaPrevia>
          }
          onCancel={() => setReiniciarEq(null)}
          onConfirm={() => {
            const r = reiniciarEq;
            setReiniciarEq(null);
            void confirmarReinicio(r.e);
          }}
        />
      )}
      {correoOpen && (
        <CorreoReporteModal
          titulo="Enviar Control de Maquinaria y Vehículos"
          descripcion={`Se enviará el PDF con ${lista.length} equipo(s).`}
          defaultEmail={actor}
          onEnviar={async (emails) => (await enviarEquiposPorCorreo(lista, emails)).destinatarios}
          onClose={() => setCorreoOpen(false)}
        />
      )}
      {gestionarApartadosOpen && (
        <GestionarApartadosModal
          onClose={() => setGestionarApartadosOpen(false)}
          onChanged={() => setApartados(listarApartados())}
        />
      )}
    </div>
  );
}
