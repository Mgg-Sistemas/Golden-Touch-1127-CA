import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-dom', () => ({ createPortal: (children: ReactNode) => children }));
import { Modal, ModalesEnVentana } from './Modal';

afterEach(() => vi.unstubAllGlobals());

describe('ventanas de Modal', () => {
  it('aplica ventana centrada por defecto y conserva minimizar', () => {
    vi.stubGlobal('document', { body: {} });
    const html = renderToStaticMarkup(<Modal size="lg" title="Formulario" onClose={() => {}}>Datos</Modal>);
    expect(html).toContain('modal-en-ventana');
    expect(html).toContain('modal-lg');
    expect(html).toContain('aria-label="Minimizar"');
    expect(html).toContain('aria-label="Pantalla completa"');
  });
  it('respeta compact, fullscreen y ModalesEnVentana', () => {
    vi.stubGlobal('document', { body: {} });
    const full = renderToStaticMarkup(<Modal fullscreen onClose={() => {}}>Visor</Modal>);
    const env = renderToStaticMarkup(<ModalesEnVentana><Modal onClose={() => {}}>Retenciones</Modal></ModalesEnVentana>);
    const confirmacion = renderToStaticMarkup(<ModalesEnVentana><Modal compact onClose={() => {}}>Confirmar</Modal></ModalesEnVentana>);
    expect(full).toContain('modal-fullscreen');
    expect(full).not.toContain('modal-en-ventana');
    expect(full).toContain('aria-label="Restaurar tamaño de ventana"');
    expect(env).toContain('modal-en-ventana');
    expect(confirmacion).toContain('modal-compact');
    expect(confirmacion).not.toContain('modal-en-ventana');
    expect(confirmacion).not.toContain('aria-label="Pantalla completa"');
  });
});
