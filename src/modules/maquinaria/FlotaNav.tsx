import { ReporteDiaMaquinariaAcceso } from './ReporteDiarioMaquinariaModal';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { prefetchRuta } from '@/shared/lib/routePrefetch';

/** Submódulos simplificados de Control de Maquinaria (4 pestañas esenciales y directas). */
const SUBMODULOS_FLOTA = [
  {
    to: '/app/maquinaria',
    icon: '🚜',
    label: 'Flota y Equipos',
    match: (p: string) => p === '/app/maquinaria' || p.startsWith('/app/maquinaria/equipo/'),
  },
  {
    to: '/app/maquinaria/ordenes',
    icon: '🔧',
    label: 'Mantenimiento y Servicios',
    match: (p: string) =>
      p.startsWith('/app/maquinaria/ordenes') ||
      p.startsWith('/app/maquinaria/servicio-mantenimiento') ||
      p.startsWith('/app/maquinaria/averias'),
  },
  {
    to: '/app/maquinaria/repuestos',
    icon: '🛒',
    label: 'Repuestos',
    match: (p: string) => p.startsWith('/app/maquinaria/repuestos'),
  },
  {
    to: '/app/maquinaria/lavados',
    icon: '🚿',
    label: 'Lavados',
    match: (p: string) => p.startsWith('/app/maquinaria/lavados'),
  },
  {
    to: '/app/maquinaria/telefono',
    icon: '📱',
    label: 'Modo Teléfono',
    match: (p: string) => p === '/app/maquinaria/telefono',
  },
];

/** Tira de navegación superior limpia y amigable para operarios y usuarios de campo. */
export function FlotaNav() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const seleccionado = SUBMODULOS_FLOTA.find((s) => s.match(pathname))?.to ?? SUBMODULOS_FLOTA[0].to;

  return (
    <div className="flo-navegacion">
    <label className="flo-solo-movil">Sección de Maquinaria
      <select className="select" value={seleccionado} onChange={(e) => navigate(e.target.value)}>{SUBMODULOS_FLOTA.map((s) => <option key={s.to} value={s.to}>{s.label}</option>)}</select>
    </label>
    <nav className="flo-subnav flo-solo-escritorio" aria-label="Submódulos de Control de Maquinaria">
      {SUBMODULOS_FLOTA.map((s) => {
        const activo = s.match(pathname);
        return (
          <NavLink
            key={s.to}
            to={s.to}
            className={activo ? 'activo' : ''}
            onMouseEnter={() => prefetchRuta(s.to)}
            onFocus={() => prefetchRuta(s.to)}
            onTouchStart={() => prefetchRuta(s.to)}
          >
            <span aria-hidden="true">{s.icon}</span> {s.label}
          </NavLink>
        );
      })}
    </nav>
    <ReporteDiaMaquinariaAcceso />
    </div>
  );
}
