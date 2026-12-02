import { describe, it, expect, beforeEach, vi } from 'vitest';
import { configurarPushSesion } from './pushRol';
import {
  soportaPush,
  isPushHabilitado,
  togglePushHabilitado,
  probarNotificacionPush,
  MODULOS_NOTIFICACION,
  modulosNotifDisponibles,
  getModulosNotifActivos,
  isModuloNotifActivo,
  setModuloNotifActivo,
  setTodosModulosNotif,
  emitirWebPush,
  normalizarRutaPush,
} from './webpush';
import { fuePushEmitidoLocalmente, registrarPushLocalEmitido } from './notify';

describe('webpush · Notificaciones Push y del Dispositivo', () => {
  beforeEach(async () => {
    await togglePushHabilitado(true);
    setTodosModulosNotif(true);
  });

  it('aplica el permiso del rol antes de mostrar un aviso en el dispositivo', async () => {
    const showNotification = vi.fn().mockResolvedValue(undefined);
    const getRegistration = vi.fn().mockResolvedValue({ showNotification, active: {} });
    const notification = { permission: 'granted' };
    vi.stubGlobal('window', { Notification: notification, PushManager: true });
    vi.stubGlobal('Notification', notification);
    vi.stubGlobal('navigator', { serviceWorker: { getRegistration } });
    vi.stubGlobal('localStorage', { getItem: () => null });
    try {
      const aviso = { titulo: 'Stock bajo', cuerpo: 'Revisar saldo', url: '/app/inventario' };
      configurarPushSesion({ habilitado: true, modulos: { inventario: false } }, () => true);
      expect(await emitirWebPush(aviso)).toBe(false);
      expect(showNotification).not.toHaveBeenCalled();
      configurarPushSesion({ habilitado: true, modulos: {} }, (m) => m === 'inventario');
      expect(await emitirWebPush(aviso)).toBe(true);
      expect(showNotification).toHaveBeenCalledOnce();
    } finally {
      configurarPushSesion(null);
      vi.unstubAllGlobals();
    }
  });

  it('solo ofrece avisos de módulos permitidos y habilitados para el rol', () => {
    const modulos = modulosNotifDisponibles(
      (m) => m === 'compras' || m === 'inventario' || m === 'carga_pesada',
      { habilitado: true, modulos: { inventario: false } },
    );
    expect(modulos.map((m) => m.key).sort()).toEqual(['compras', 'delivery']);
    expect(modulosNotifDisponibles(() => true, { habilitado: false, modulos: {} })).toEqual([]);
  });

  it('la selección masiva conserva las preferencias de módulos fuera de alcance', () => {
    setModuloNotifActivo('inventario', false);
    const avisos = setTodosModulosNotif(true, ['tesoreria']);
    expect(avisos.tesoreria).toBe(true);
    expect(avisos.inventario).toBe(false);
  });

  it('detecta soporte de push según las APIs del navegador', () => {
    const soporta = soportaPush();
    expect(typeof soporta).toBe('boolean');
  });

  it('devuelve falso en isPushHabilitado si no hay soporte', () => {
    // En entorno Node.js sin navegador, soportaPush() es falso
    if (!soportaPush()) {
      expect(isPushHabilitado()).toBe(false);
    }
  });

  it('permite alternar el estado con togglePushHabilitado', async () => {
    await togglePushHabilitado(false);
    // En entorno sin browser, el estado en memoria queda registrado
    await togglePushHabilitado(true);
  });

  it('informa correctamente si no soporta push al intentar probarlo en entorno sin SW', async () => {
    if (!soportaPush()) {
      const res = await probarNotificacionPush();
      expect(res.ok).toBe(false);
      expect(res.motivo).toMatch(/no soporta/i);
    }
  });

  it('contiene la lista completa de módulos con notificaciones configurables', () => {
    expect(MODULOS_NOTIFICACION.length).toBeGreaterThanOrEqual(9);
    const keys = MODULOS_NOTIFICACION.map((m) => m.key);
    expect(keys).toContain('administracion');
    expect(keys).toContain('contabilidad');
    expect(keys).toContain('delivery');
    expect(keys).toContain('inventario');
    expect(keys).toContain('maquinaria');
    expect(keys).toContain('combustible');
    expect(keys).toContain('tesoreria');
    expect(keys).toContain('cocina');
    expect(keys).toContain('compras');
  });

  it('permite consultar y alternar el estado de cada módulo individualmente', () => {
    expect(isModuloNotifActivo('delivery')).toBe(true);
    setModuloNotifActivo('delivery', false);
    expect(isModuloNotifActivo('delivery')).toBe(false);
    expect(isModuloNotifActivo('administracion')).toBe(true);
    setModuloNotifActivo('delivery', true);
    expect(isModuloNotifActivo('delivery')).toBe(true);
  });

  it('permite activar o desactivar todos los módulos de forma masiva', () => {
    setTodosModulosNotif(false);
    const inactivos = getModulosNotifActivos();
    expect(inactivos.delivery).toBe(false);
    expect(inactivos.administracion).toBe(false);
    expect(inactivos.maquinaria).toBe(false);

    setTodosModulosNotif(true);
    const activos = getModulosNotifActivos();
    expect(activos.delivery).toBe(true);
    expect(activos.administracion).toBe(true);
    expect(activos.maquinaria).toBe(true);
  });

  it('bloquea la emisión si el módulo especificado está desactivado', async () => {
    setModuloNotifActivo('delivery', false);
    const emitido = await emitirWebPush({
      modulo: 'delivery',
      titulo: 'Test Delivery',
      cuerpo: 'Probando bloqueo de módulo silenciado',
    });
    expect(emitido).toBe(false);
  });

  it('normaliza rutas internas hacia HashRouter (/#/app/...)', () => {
    expect(normalizarRutaPush('/')).toBe('/#/app');
    expect(normalizarRutaPush('/administracion')).toBe('/#/app/administracion');
    expect(normalizarRutaPush('/retenciones')).toBe('/#/app/retenciones');
    expect(normalizarRutaPush('/app/acopio')).toBe('/#/app/acopio');
    expect(normalizarRutaPush('/#/app/pedidos')).toBe('/#/app/pedidos');
    expect(normalizarRutaPush('https://ejemplo.com/x')).toBe('https://ejemplo.com/x');
  });

  it('evita duplicar notificaciones Push recién emitidas por esta pestaña', () => {
    const titulo = 'Nueva factura recibida';
    expect(fuePushEmitidoLocalmente(titulo, 'fac:1')).toBe(false);
    registrarPushLocalEmitido(titulo, 'fac:1');
    expect(fuePushEmitidoLocalmente(titulo, 'fac:1')).toBe(true);
  });
});
