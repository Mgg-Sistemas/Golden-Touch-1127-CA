import { CargaModulo, type TipoCarga } from '@/shared/ui/CargaModulo';
import { ModalesEnVentana } from '@/shared/ui/Modal';
import { Suspense, lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { LandingPage } from './modules/landing/LandingPage';
import { LoginPage } from './modules/auth/LoginPage';
import { AppShell } from './shared/ui/AppShell';
import { ProtectedRoute } from './modules/auth/ProtectedRoute';
import { PermissionsProvider, RequireModule, RequireVistaTelefono, RequireDeposito, HomeRedirect, MODULOS_PANTALLA_PEDIDOS } from './modules/auth/PermissionsContext';
import { ToastHost } from './shared/ui/Toast';
import { PasswordChangeGate } from './modules/usuarios/PasswordChangeGate';

// Lazy: las páginas internas se descargan en chunks separados al navegarlas.
const DashboardPage = lazy(() => import('./modules/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const PedidosPage = lazy(() => import('./modules/pedidos/PedidosPage').then((m) => ({ default: m.PedidosPage })));
const HistoricoPage = lazy(() => import('./modules/pedidos/HistoricoPage').then((m) => ({ default: m.HistoricoPage })));
const DeliveryPage = lazy(() => import('./modules/delivery/DeliveryPage').then((m) => ({ default: m.DeliveryPage })));
const DeliveryMovilView = lazy(() => import('./modules/delivery/DeliveryMovilView').then((m) => ({ default: m.DeliveryMovilView })));
const ProveedoresPage = lazy(() => import('./modules/proveedores/ProveedoresPage').then((m) => ({ default: m.ProveedoresPage })));
const InventarioPage = lazy(() => import('./modules/inventario/InventarioPage').then((m) => ({ default: m.InventarioPage })));
const ProduccionPage = lazy(() => import('./modules/produccion/ProduccionPage').then((m) => ({ default: m.ProduccionPage })));
const SalidasPage = lazy(() => import('./modules/salidas/SalidasPage').then((m) => ({ default: m.SalidasPage })));
const CombustiblePage = lazy(() => import('./modules/combustible/CombustiblePage').then((m) => ({ default: m.CombustiblePage })));
const SurtidorMovilView = lazy(() => import('./modules/combustible/SurtidorMovilView').then((m) => ({ default: m.SurtidorMovilView })));
const AcopioPage = lazy(() => import('./modules/acopio/AcopioPage').then((m) => ({ default: m.AcopioPage })));
const CocinaPage = lazy(() => import('./modules/cocina/CocinaPage').then((m) => ({ default: m.CocinaPage })));
const ComidasMovilView = lazy(() => import('./modules/cocina/ComidasMovilView').then((m) => ({ default: m.ComidasMovilView })));
const RrhhPage = lazy(() => import('./modules/rrhh/RrhhPage').then((m) => ({ default: m.RrhhPage })));
const GeodestaPage = lazy(() => import('./modules/geodesta/GeodestaPage').then((m) => ({ default: m.GeodestaPage })));
const TesoreriaPage = lazy(() => import('./modules/tesoreria/TesoreriaPage').then((m) => ({ default: m.TesoreriaPage })));
const AdministracionPage = lazy(() => import('./modules/administracion/AdministracionPage').then((m) => ({ default: m.AdministracionPageApp })));
const ContabilidadPage = lazy(() => import('./modules/contabilidad/ContabilidadPage').then((m) => ({ default: m.ContabilidadPage })));
// Página de prueba del módulo Administración: SOLO en desarrollo (no entra al build de producción).
const AdministracionDemoPage = import.meta.env.DEV
  ? lazy(() => import('./modules/administracion/demo/AdministracionDemoPage').then((m) => ({ default: m.AdministracionDemoPage })))
  : null;
const DeliveryDemoPage = import.meta.env.DEV
  ? lazy(() => import('./modules/delivery/demo/DeliveryDemoPage').then((m) => ({ default: m.DeliveryDemoPage })))
  : null;
const AsignacionesPage = lazy(() => import('./modules/asignaciones/AsignacionesPage').then((m) => ({ default: m.AsignacionesPage })));
const ChoferesPage = lazy(() => import('./modules/choferes/ChoferesPage').then((m) => ({ default: m.ChoferesPage })));
const VentasPage = lazy(() => import('./modules/ventas/VentasPage').then((m) => ({ default: m.VentasPage })));
const DocumentacionPage = lazy(() => import('./modules/documentacion/DocumentacionPage').then((m) => ({ default: m.DocumentacionPage })));
const RetencionesPage = lazy(() => import('./modules/retenciones/RetencionesPage').then((m) => ({ default: m.RetencionesPage })));
const ConciliacionPage = lazy(() => import('./modules/conciliacion/ConciliacionPage').then((m) => ({ default: m.ConciliacionPage })));
const RetencionesMovilView = lazy(() => import('./modules/retenciones/RetencionesMovilView').then((m) => ({ default: m.RetencionesMovilView })));
const RecepcionesPage = lazy(() => import('./modules/recepciones/RecepcionesPage').then((m) => ({ default: m.RecepcionesPage })));
const UsuariosPage = lazy(() => import('./modules/usuarios/UsuariosPage').then((m) => ({ default: m.UsuariosPage })));
const CarnetPublicoPage = lazy(() => import('./modules/rrhh/CarnetPublicoPage').then((m) => ({ default: m.CarnetPublicoPage })));
const DepositoMinaMovilView = lazy(() => import('./modules/inventario/DepositoMinaMovilView').then((m) => ({ default: m.DepositoMinaMovilView })));
const DepositoReutilizablesMovilView = lazy(() => import('./modules/inventario/DepositoMinaMovilView').then((m) => ({ default: m.DepositoReutilizablesMovilView })));
const DepositoDanadosMovilView = lazy(() => import('./modules/inventario/DepositoMinaMovilView').then((m) => ({ default: m.DepositoDanadosMovilView })));
const InventarioMovilView = lazy(() => import('./modules/inventario/DepositoMinaMovilView').then((m) => ({ default: m.InventarioMovilView })));
const SolicitudesAlmacenMovilView = lazy(() => import('./modules/solicitudesAlmacen/SolicitudesAlmacenMovilView').then((m) => ({ default: m.SolicitudesAlmacenMovilView })));
const AjustesPage = lazy(() => import('./modules/ajustes/AjustesPage').then((m) => ({ default: m.AjustesPage })));
const AuditoriaPage = lazy(() => import('./modules/auditoria/AuditoriaPage').then((m) => ({ default: m.AuditoriaPage })));
const MaquinariaPage = lazy(() => import('./modules/maquinaria/MaquinariaPage').then((m) => ({ default: m.MaquinariaPage })));
const ServicioMantenimientoPage = lazy(() => import('./modules/maquinaria/ServicioMantenimientoPage').then((m) => ({ default: m.ServicioMantenimientoPage })));
const EquipoExpedientePage = lazy(() => import('./modules/maquinaria/EquipoExpedientePage').then((m) => ({ default: m.EquipoExpedientePage })));
const OrdenesServicioPage = lazy(() => import('./modules/maquinaria/OrdenesServicioPage').then((m) => ({ default: m.OrdenesServicioPage })));
const AveriasEstadosPage = lazy(() => import('./modules/maquinaria/AveriasEstadosPage').then((m) => ({ default: m.AveriasEstadosPage })));
const LavadosPage = lazy(() => import('./modules/maquinaria/LavadosPage').then((m) => ({ default: m.LavadosPage })));
const RepuestosComprasPage = lazy(() => import('./modules/maquinaria/RepuestosComprasPage').then((m) => ({ default: m.RepuestosComprasPage })));
const RepuestosPorEquipoPage = lazy(() => import('./modules/maquinaria/RepuestosPorEquipoPage').then((m) => ({ default: m.RepuestosPorEquipoPage })));
const MaquinariaMovilView = lazy(() => import('./modules/maquinaria/MaquinariaMovilView').then((m) => ({ default: m.MaquinariaMovilView })));
const TelefonoInicioPage = lazy(() => import('./modules/auth/TelefonoInicioPage').then((m) => ({ default: m.TelefonoInicioPage })));
const CambiarClavePage = lazy(() => import('./modules/usuarios/CambiarClavePage').then((m) => ({ default: m.CambiarClavePage })));
const ManualPage = lazy(() => import('./modules/manual/ManualPage').then((m) => ({ default: m.ManualPage })));

function PageLoader({ tipo = 'formulario' }: { tipo?: TipoCarga }) {
  return <CargaModulo tipo={tipo} pagina etiqueta="Cargando pantalla" />;
}

function SinAccesoPage() {
  return (
    <div className="card" style={{ padding: '2rem', maxWidth: 520, margin: '2rem auto', textAlign: 'center' }}>
      <h2 style={{ marginTop: 0 }}>Sin acceso</h2>
      <p className="muted">
        Tu rol no tiene permisos sobre ningún módulo. Pídele a un administrador que ajuste tus
        permisos en <strong>Usuarios → Roles y Permisos</strong>.
      </p>
    </div>
  );
}

export function App() {
  return (
    <>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        {/* Lo que abre el QR del carnet: público, sin sesión. */}
        <Route path="/c/:token" element={<Suspense fallback={<PageLoader tipo="formulario" />}><CarnetPublicoPage /></Suspense>} />
        {/* Maqueta de Administración (gastos fijos): página de prueba local, solo en DEV. */}
        {AdministracionDemoPage && <Route path="/demo/administracion" element={<Suspense fallback={<PageLoader tipo="tarjetas" />}><AdministracionDemoPage /></Suspense>} />}
        {DeliveryDemoPage && <Route path="/demo/delivery" element={<Suspense fallback={<PageLoader tipo="panel" />}><DeliveryDemoPage /></Suspense>} />}
        <Route
          path="/cambiar-clave"
          element={
            <ProtectedRoute>
              <Suspense fallback={<PageLoader />}>
                <CambiarClavePage />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route
          path="/app"
          element={
            <ProtectedRoute>
              <PermissionsProvider>
                <PasswordChangeGate>
                  <AppShell />
                </PasswordChangeGate>
              </PermissionsProvider>
            </ProtectedRoute>
          }
        >
          <Route index element={<HomeRedirect />} />
          <Route path="dashboard" element={<RequireModule module="dashboard"><Suspense fallback={<PageLoader tipo="panel" />}><DashboardPage /></Suspense></RequireModule>} />
          {/* 31/10/2026: Pedidos abre con «Solicitud de Pedido», «Compras» o el viejo `pedidos` (base);
              el Histórico es de Compras. */}
          <Route path="pedidos" element={<RequireModule module={MODULOS_PANTALLA_PEDIDOS}><Suspense fallback={<PageLoader tipo="tablero" />}><PedidosPage /></Suspense></RequireModule>} />
          <Route path="pedidos/historico" element={<RequireModule module="compras"><Suspense fallback={<PageLoader tipo="tabla" />}><HistoricoPage /></Suspense></RequireModule>} />
          {/* Delivery (30/10/2026): el motorizado busca las OC pagadas y las entrega en el almacén. Interruptor compras_delivery. */}
          <Route path="delivery" element={<RequireModule module={['delivery', 'carga_pesada']}><Suspense fallback={<PageLoader tipo="tablero" />}><DeliveryPage /></Suspense></RequireModule>} />
          <Route path="delivery/telefono" element={<RequireVistaTelefono vista="delivery"><Suspense fallback={<PageLoader tipo="telefono" />}><DeliveryMovilView /></Suspense></RequireVistaTelefono>} />
          {/* Carga pesada (04/11/2026): el mismo flujo de Delivery para las OC marcadas «Carga pesada»; rol propio. */}
          <Route path="carga-pesada" element={<RequireModule module="carga_pesada"><Suspense fallback={<PageLoader tipo="tablero" />}><DeliveryPage canal="carga_pesada" /></Suspense></RequireModule>} />
          <Route path="carga-pesada/telefono" element={<RequireVistaTelefono vista="carga_pesada"><Suspense fallback={<PageLoader tipo="telefono" />}><DeliveryMovilView canal="carga_pesada" /></Suspense></RequireVistaTelefono>} />
          <Route path="proveedores" element={<RequireModule module="proveedores"><Suspense fallback={<PageLoader tipo="tabla" />}><ProveedoresPage /></Suspense></RequireModule>} />
          <Route path="inventario" element={<RequireModule module="inventario"><Suspense fallback={<PageLoader tipo="tabla" />}><InventarioPage /></Suspense></RequireModule>} />
          {/* Depósitos independientes: catálogo propio, misma funcionalidad. Cada uno se da
              por rol (Usuarios → Roles → Depósitos), no por el módulo Inventario. */}
          <Route path="inventario/deposito-mina" element={<RequireDeposito deposito="mina"><Suspense fallback={<PageLoader tipo="tabla" />}><InventarioPage deposito="mina" key="mina" /></Suspense></RequireDeposito>} />
          <Route path="inventario/deposito-reutilizables" element={<RequireDeposito deposito="reutilizables"><Suspense fallback={<PageLoader tipo="tabla" />}><InventarioPage deposito="reutilizables" key="reutilizables" /></Suspense></RequireDeposito>} />
          <Route path="inventario/deposito-danados" element={<RequireDeposito deposito="danados"><Suspense fallback={<PageLoader tipo="tabla" />}><InventarioPage deposito="danados" key="danados" /></Suspense></RequireDeposito>} />
          <Route path="inventario/deposito/:slug" element={<RequireDeposito><Suspense fallback={<PageLoader tipo="tabla" />}><InventarioPage /></Suspense></RequireDeposito>} />
          <Route path="inventario/telefono" element={<RequireVistaTelefono vista="inventario"><Suspense fallback={<PageLoader tipo="telefono" />}><InventarioMovilView /></Suspense></RequireVistaTelefono>} />
          <Route path="inventario/deposito-mina/telefono" element={<RequireVistaTelefono vista="deposito_mina"><Suspense fallback={<PageLoader tipo="telefono" />}><DepositoMinaMovilView /></Suspense></RequireVistaTelefono>} />
          <Route path="inventario/deposito-reutilizables/telefono" element={<RequireDeposito deposito="reutilizables" telefono><Suspense fallback={<PageLoader tipo="telefono" />}><DepositoReutilizablesMovilView /></Suspense></RequireDeposito>} />
          <Route path="inventario/deposito-danados/telefono" element={<RequireDeposito deposito="danados" telefono><Suspense fallback={<PageLoader tipo="telefono" />}><DepositoDanadosMovilView /></Suspense></RequireDeposito>} />
          <Route path="inventario/deposito/:slug/telefono" element={<RequireDeposito telefono><Suspense fallback={<PageLoader tipo="telefono" />}><DepositoMinaMovilView /></Suspense></RequireDeposito>} />
          {/* Solicitudes de Pedido: Almacén las revisa antes de Compras. Vive DENTRO de Pedidos / Compras (pestaña «Revisión de Almacén»); /app/solicitudes queda como atajo a esa pestaña. */}
          <Route path="solicitudes" element={<Navigate to="/app/pedidos?tab=almacen" replace />} />
          <Route path="solicitudes/telefono" element={<RequireVistaTelefono vista="solicitudes"><Suspense fallback={<PageLoader tipo="telefono" />}><SolicitudesAlmacenMovilView /></Suspense></RequireVistaTelefono>} />
          <Route path="produccion" element={<RequireModule module="produccion"><Suspense fallback={<PageLoader tipo="panel" />}><ProduccionPage /></Suspense></RequireModule>} />
          <Route path="salidas" element={<RequireModule module="salidas"><Suspense fallback={<PageLoader tipo="tabla" />}><SalidasPage /></Suspense></RequireModule>} />
          <Route path="combustible" element={<RequireModule module="combustible"><Suspense fallback={<PageLoader tipo="panel" />}><CombustiblePage /></Suspense></RequireModule>} />
          <Route path="combustible/surtidor" element={<RequireVistaTelefono vista="surtidor"><Suspense fallback={<PageLoader tipo="telefono" />}><SurtidorMovilView /></Suspense></RequireVistaTelefono>} />
          <Route path="acopio" element={<RequireModule module="acopio"><Suspense fallback={<PageLoader tipo="tarjetas" />}><AcopioPage /></Suspense></RequireModule>} />
          <Route path="cocina" element={<RequireModule module="cocina"><Suspense fallback={<PageLoader tipo="panel" />}><CocinaPage /></Suspense></RequireModule>} />
          <Route path="cocina/telefono" element={<RequireVistaTelefono vista="comidas"><Suspense fallback={<PageLoader tipo="telefono" />}><ComidasMovilView /></Suspense></RequireVistaTelefono>} />
          <Route path="rrhh" element={<RequireModule module="rrhh"><Suspense fallback={<PageLoader tipo="tarjetas" />}><RrhhPage /></Suspense></RequireModule>} />
          <Route path="geodesta" element={<RequireModule module="geodesta"><Suspense fallback={<PageLoader tipo="panel" />}><GeodestaPage /></Suspense></RequireModule>} />
          <Route path="maquinaria" element={<RequireModule module="maquinaria"><Suspense fallback={<PageLoader tipo="tarjetas" />}><MaquinariaPage /></Suspense></RequireModule>} />
          <Route path="maquinaria/servicio-mantenimiento" element={<RequireModule module="maquinaria"><Suspense fallback={<PageLoader tipo="tarjetas" />}><ServicioMantenimientoPage /></Suspense></RequireModule>} />
          <Route path="maquinaria/equipo/:id" element={<RequireModule module="maquinaria"><Suspense fallback={<PageLoader tipo="formulario" />}><EquipoExpedientePage /></Suspense></RequireModule>} />
          <Route path="maquinaria/ordenes" element={<RequireModule module="maquinaria"><Suspense fallback={<PageLoader tipo="tablero" />}><OrdenesServicioPage /></Suspense></RequireModule>} />
          <Route path="maquinaria/averias" element={<RequireModule module="maquinaria"><Suspense fallback={<PageLoader tipo="tabla" />}><AveriasEstadosPage /></Suspense></RequireModule>} />
          <Route path="maquinaria/lavados" element={<RequireModule module="maquinaria"><Suspense fallback={<PageLoader tipo="tabla" />}><LavadosPage /></Suspense></RequireModule>} />
          <Route path="maquinaria/repuestos" element={<RequireModule module="maquinaria"><Suspense fallback={<PageLoader tipo="tabla" />}><RepuestosComprasPage /></Suspense></RequireModule>} />
          <Route path="maquinaria/repuestos-equipo" element={<RequireModule module="maquinaria"><Suspense fallback={<PageLoader tipo="tabla" />}><RepuestosPorEquipoPage /></Suspense></RequireModule>} />
          <Route path="maquinaria/telefono" element={<RequireVistaTelefono vista="maquinaria"><Suspense fallback={<PageLoader tipo="telefono" />}><MaquinariaMovilView /></Suspense></RequireVistaTelefono>} />
          <Route path="tesoreria/telefono" element={<RequireVistaTelefono vista="tesoreria"><Suspense fallback={<PageLoader tipo="telefono" />}><TesoreriaPage movil /></Suspense></RequireVistaTelefono>} />
          <Route path="tesoreria" element={<RequireModule module="tesoreria"><Suspense fallback={<PageLoader tipo="panel" />}><TesoreriaPage /></Suspense></RequireModule>} />
          <Route path="administracion" element={<RequireModule module="administracion"><Suspense fallback={<PageLoader tipo="tarjetas" />}><AdministracionPage /></Suspense></RequireModule>} />
          <Route path="contabilidad" element={<RequireModule module="contabilidad"><Suspense fallback={<PageLoader tipo="tabla" />}><ContabilidadPage /></Suspense></RequireModule>} />
          <Route path="asignaciones" element={<RequireModule module="asignaciones"><Suspense fallback={<PageLoader tipo="tarjetas" />}><AsignacionesPage /></Suspense></RequireModule>} />
          <Route path="choferes" element={<RequireModule module="choferes"><Suspense fallback={<PageLoader tipo="tabla" />}><ChoferesPage /></Suspense></RequireModule>} />
          <Route path="ventas" element={<RequireModule module="ventas"><Suspense fallback={<PageLoader tipo="tabla" />}><VentasPage /></Suspense></RequireModule>} />
          <Route path="documentacion" element={<RequireModule module="documentacion"><Suspense fallback={<PageLoader tipo="tarjetas" />}><DocumentacionPage /></Suspense></RequireModule>} />
          <Route path="retenciones" element={<RequireModule module="retenciones"><Suspense fallback={<PageLoader tipo="tabla" />}><ModalesEnVentana><RetencionesPage /></ModalesEnVentana></Suspense></RequireModule>} />
          <Route path="conciliacion" element={<RequireModule module="conciliacion"><Suspense fallback={<PageLoader tipo="tabla" />}><ConciliacionPage /></Suspense></RequireModule>} />
          <Route path="retenciones/telefono" element={<RequireVistaTelefono vista="retenciones"><Suspense fallback={<PageLoader tipo="telefono" />}><ModalesEnVentana><RetencionesMovilView /></ModalesEnVentana></Suspense></RequireVistaTelefono>} />
          <Route path="recepciones" element={<RequireModule module="recepciones"><Suspense fallback={<PageLoader tipo="tarjetas" />}><RecepcionesPage /></Suspense></RequireModule>} />
          <Route path="usuarios" element={<RequireModule module="usuarios"><Suspense fallback={<PageLoader tipo="tabla" />}><UsuariosPage /></Suspense></RequireModule>} />
          <Route path="ajustes" element={<RequireModule module="ajustes"><Suspense fallback={<PageLoader tipo="formulario" />}><AjustesPage /></Suspense></RequireModule>} />
          <Route path="auditoria" element={<RequireModule module="auditoria"><Suspense fallback={<PageLoader tipo="tabla" />}><AuditoriaPage /></Suspense></RequireModule>} />
          <Route path="manual" element={<Suspense fallback={<PageLoader tipo="tarjetas" />}><ManualPage /></Suspense>} />
          <Route path="telefono" element={<Suspense fallback={<PageLoader tipo="telefono" />}><TelefonoInicioPage /></Suspense>} />
          <Route path="sin-acceso" element={<SinAccesoPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <ToastHost />
    </>
  );
}
