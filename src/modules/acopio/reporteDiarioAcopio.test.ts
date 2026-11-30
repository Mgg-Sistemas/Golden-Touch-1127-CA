import { describe, expect, it } from 'vitest';
import type { CajaMovimiento, RecepcionAcopio } from '@/shared/lib/types';
import { armarReporteDiarioAcopio } from './reporteDiarioAcopio';

describe('reporteDiarioAcopio', () => {
  it('resume caja por categoría y usuario, recepciones, consumos y saldos actuales sin viñetas •', () => {
    const movs: CajaMovimiento[] = [
      {
        id: 'cm1',
        fecha: '2026-11-30',
        descripcion: 'Entrega efectivo',
        usd_entregado: 5000,
        kg_cerrados: 0,
        facturados: 0,
        gastos: 0,
        nominas: 0,
        traslado: 0,
        inversion: 0,
        kg_recibidos: 0,
        clasif_grupo: 'movimientos_caja',
        clasif_valor: 'Entrega Efectivo',
        orden: 1,
        actor_name: 'José Martínez',
        created_at: '2026-11-30T09:15:00-04:00',
      },
      {
        id: 'cm2',
        fecha: '2026-11-30',
        descripcion: 'Repuestos',
        usd_entregado: 0,
        kg_cerrados: 0,
        facturados: 0,
        gastos: 420,
        nominas: 0,
        traslado: 0,
        inversion: 0,
        kg_recibidos: 0,
        clasif_grupo: 'gastos_caja',
        clasif_valor: 'Repuestos',
        orden: 2,
        actor_name: 'Pedro Castillo',
        created_at: '2026-11-30T14:10:00-04:00',
      },
    ];

    const recs: RecepcionAcopio[] = [
      {
        id: 'rec-1',
        numero: 'REC-2026-084',
        fecha: '2026-11-30',
        estado: 'cerrada',
        mov_cantidad: 1250,
        actor_name: 'José Martínez',
        cerrada_en: '2026-11-30T15:00:00-04:00',
        created_at: '2026-11-30T11:00:00-04:00',
      },
    ];

    const res = armarReporteDiarioAcopio({
      fechaVe: '2026-11-30',
      movimientosCaja: movs,
      recepciones: recs,
      martillos: [
        {
          id: 'm1',
          fecha: '2026-11-30',
          descripcion: 'Uso molino',
          usd_entregados: 0,
          cantidad_entregados: 0,
          usd_facturados: 320,
          martillos_a_gt: 0,
          consumidos: 4,
          orden: 1,
          actor_name: 'Pedro Castillo',
          created_at: '2026-11-30T13:00:00-04:00',
          precio_usd_martillo: 80,
          saldo_usd: 0,
          martillos_restantes: 10,
        },
      ],
      aceite: [],
      saldosActuales: { saldoUsd: 4580, saldoKg: 1840, tasa: 12.45 },
    });

    expect(res.hayActividadHoy).toBe(true);
    expect(res.movimientosHoy).toBe(2);
    expect(res.recepcionesHoy).toBe(1);
    expect(res.consumosHoy).toBe(1);
    expect(res.texto).toContain('Entradas (USD entregados): *$ 5.000,00*');
    expect(res.texto).toContain('Movimientos de Caja › Entrega Efectivo: *$ 5.000,00* (1)');
    expect(res.texto).toContain('Gastos Caja › Repuestos: *$ 420,00* (1)');
    expect(res.texto).toContain('REC-2026-084* (Cerrada): *1.250 Kg*');
    expect(res.texto).toContain('Martillos: *4 und* consumidas');
    expect(res.texto).toContain('Saldo de caja: *$ 4.580,00*');
    expect(res.texto).toContain('Saldo en Kg (casiterita): *1.840 Kg*');
    expect(res.texto).not.toContain('•');
  });

  it('cuando no hay cargas hoy anuncia sin novedades pero muestra los saldos actuales', () => {
    const res = armarReporteDiarioAcopio({
      fechaVe: '2026-11-30',
      movimientosCaja: [],
      recepciones: [],
      martillos: [],
      aceite: [],
      saldosActuales: { saldoUsd: 100, saldoKg: 50, tasa: 10 },
    });

    expect(res.hayActividadHoy).toBe(false);
    expect(res.texto).toContain('Sin cargas ni actualizaciones registradas hoy');
    expect(res.texto).toContain('Saldo de caja: *$ 100,00*');
  });
});
