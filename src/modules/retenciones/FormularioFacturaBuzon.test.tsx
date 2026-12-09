import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/shared/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/shared/ui/Modal', () => ({
  Modal: ({ title, footer, children }: { title?: string; footer?: ReactNode; children: ReactNode }) => (
    <div data-testid="modal">
      <h2>{title}</h2>
      <div>{children}</div>
      <footer>{footer}</footer>
    </div>
  ),
}));
vi.mock('@/modules/libroFiscal/confirmarDescartar', () => ({
  useDescartar: (onClose: () => void) => ({
    marcarSucio: vi.fn(),
    pedirCierre: onClose,
    dialogo: null,
  }),
}));

import { FormularioFacturaBuzon } from './FormularioFacturaBuzon';
import { EditarFacturaBuzon } from './EditarFacturaBuzon';
import type { EmpresaReceptora } from './empresasReceptoras.repository';
import type { FacturaExternaBuzon } from './facturasBuzon.repository';

const EMPRESAS: EmpresaReceptora[] = [
  {
    id: 'emp-gt',
    clave: 'golden-touch',
    nombre: 'GOLDEN TOUCH 1127 C.A.',
    nombreCorto: 'Golden Touch',
    rif: 'J-50129993-5',
    colorBadge: '#f59e0b',
    activo: true,
    orden: 1,
  },
];

const FACTURA_BASE: FacturaExternaBuzon = {
  id: 'fac-1',
  empresaId: 'emp-gt',
  empresaNombre: 'GOLDEN TOUCH 1127 C.A.',
  tipoDocumento: 'factura',
  proveedorNombre: 'DOÑA BARBARA C.A.',
  proveedorRif: 'J-00085921-3',
  facturaNumero: '00003628',
  facturaControl: '00003628',
  facturaFecha: '2026-12-01',
  montoTotal: 330113.91,
  moneda: 'Bs',
  tasa: 930,
  montoBs: 330113.91,
  montoUsd: 354.96,
  descripcion: 'COMPRA PARA EL CDT',
  observaciones: null,
  estatus: 'en_revision',
  adjuntos: [
    {
      id: 'adj-1',
      facturaId: 'fac-1',
      tipo: 'imagen',
      path: 'fac-1/soporte.jpg',
      nombreOriginal: 'WhatsApp Image 2026-12-07 at 3.10.02 PM.jpg',
      tamanoBytes: 42000,
      mimeType: 'image/jpeg',
      createdAt: '2026-12-07T19:10:02Z',
    },
  ],
  createdBy: 'facturasgt@gmail.com',
  createdByName: 'ABRAHAM ALONZO',
  createdAt: '2026-12-07T19:10:02Z',
  updatedAt: '2026-12-07T19:10:02Z',
};

describe('FormularioFacturaBuzon unificado (carga móvil y edición)', () => {
  it('renderiza la carga móvil con selector táctil, botones de tipo/moneda, BCV y adjuntos', () => {
    const html = renderToStaticMarkup(
      <FormularioFacturaBuzon
        modo="crear"
        empresas={EMPRESAS}
        canWrite
        actorName="Abraham"
        onAbrirNuevaEmpresa={vi.fn()}
        onCancelar={vi.fn()}
        onGuardada={vi.fn()}
      />,
    );
    expect(html).toContain('Cargar Factura Externa');
    expect(html).toContain('buzon-selector-tactil');
    expect(html).toContain('Golden Touch');
    expect(html).toContain('buzon-doc-btn sel');
    expect(html).toContain('buzon-moneda-btn sel');
    expect(html).toContain('🔄 BCV');
    expect(html).toContain('Foto / Galería');
    expect(html).toContain('Documento PDF');
    expect(html).toContain('Guardar y Enviar');
  });

  it('reutiliza el mismo formulario táctil al editar desde EditarFacturaBuzon', () => {
    const html = renderToStaticMarkup(
      <EditarFacturaBuzon factura={FACTURA_BASE} onClose={vi.fn()} onGuardada={vi.fn()} />,
    );
    expect(html).toContain('Editar factura · N° 00003628');
    expect(html).toContain('GOLDEN TOUCH 1127 C.A.');
    expect(html).toContain('DOÑA BARBARA C.A.');
    expect(html).toContain('J-00085921-3');
    expect(html).toContain('buzon-doc-btn sel');
    expect(html).toContain('Nota de débito');
    expect(html).toContain('Nota de crédito');
    expect(html).toContain('buzon-moneda-btn sel');
    expect(html).toContain('Bolívares (Bs)');
    expect(html).toContain('Dólares ($)');
    expect(html).toContain('🔄 BCV');
    expect(html).toContain('330.113,91');
    expect(html).toContain('930');
    expect(html).toContain('WhatsApp Image 2026-12-07 at 3.10.02 PM.jpg');
    expect(html).toContain('buzon-thumbs-grid');
    expect(html).toContain('buzon-thumb-del');
    expect(html).toContain('Foto / Galería');
    expect(html).toContain('Documento PDF');
    expect(html).toContain('Guardar corrección');
    expect(html).not.toContain('<select');
  });
});
