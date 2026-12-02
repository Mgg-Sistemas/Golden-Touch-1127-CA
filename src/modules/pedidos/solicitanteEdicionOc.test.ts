import { expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock('@/shared/lib/supabase', () => ({ supabase: db }));

import { actualizarOrdenEditable, sincronizarOrdenesFinalizadas } from './pedidos.repository';

it('editar la nota de una OC conserva al solicitante y registra al analista en el historial', async () => {
  const orden = { id: 'oc', estado: 'oc_creada', items: [], total: 0, solicitante: 'SOLICITANTE ORIGINAL',
    ci_solicitante: 'V-12345', historial: [] } as unknown as Parameters<typeof actualizarOrdenEditable>[0];
  const update = vi.fn((_patch: Record<string, unknown>) => ({ eq: () => ({ select: () => ({ single: async () => ({ data: orden }) }) }) }));
  db.from.mockReturnValue({ update });
  await actualizarOrdenEditable(orden, { notas: 'Nota nueva' }, 'analista@example.test');
  const patch = update.mock.calls[0]?.[0];
  expect(patch).not.toHaveProperty('solicitante');
  expect(patch).not.toHaveProperty('ci_solicitante');
  expect(patch).toMatchObject({ historial: [expect.objectContaining({ actor: 'analista@example.test' })] });
});

it('la sincronización histórica no reemplaza un nombre registrado por el usuario que cargó la orden', async () => {
  const update = vi.fn();
  db.from.mockImplementation((tabla) => tabla === 'ordenes' ? {
    update, select: () => ({ in: async () => ({ data: [{ id: 'oc', solicitante: 'SOLICITANTE ORIGINAL',
      solicitante_email: 'analista@example.test', ci_solicitante: null }] }) }),
  } : { select: () => ({ in: async () => ({ data: [{ email: 'analista@example.test', nombre: 'ANALISTA', ci: '999' }] }) }) });
  expect(await sincronizarOrdenesFinalizadas()).toEqual({ revisadas: 1, actualizadas: 0 });
  expect(update).not.toHaveBeenCalled();
});
