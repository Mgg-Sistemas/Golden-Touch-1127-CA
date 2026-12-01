/* ============================================================
   Golden Touch · Centro de Costo PERAMANAL · Modal Reporte del Día
   Muestra actividad del día (Caja por categoría/usuario, Recepciones,
   Consumos de Martillos y Aceite + Saldos actuales al cierre) y permite
   alternar con el Resumen Ejecutivo de Caja.
   ============================================================ */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from '@/shared/ui/Toast';
import { fechaEnCaracas } from '@/shared/lib/recordatorioJornada';
import { useQuien } from '@/shared/lib/directorioUsuarios';
import { WhatsappReporteEjecutivoModal, type OpcionReporteWhatsapp } from '@/shared/ui/WhatsappReporteEjecutivoModal';
import type { CajaCierre, CajaMovimiento, RecepcionAcopio } from '@/shared/lib/types';
import { listRecepciones } from './acopio.repository';
import { listCajaMovimientos, resumenCajaAcopio, type ResumenCajaAcopio } from './caja.repository';
import { listMovimientosMartillos, type MartilloMovimiento } from './martillos.repository';
import { listMovimientosAceite, type AceiteMovimiento } from './aceite.repository';
import {
  armarReporteDiarioAcopio,
  armarResumenCajaAcopioWhatsapp,
  resolverActualizadoPorCaja,
  type SaldosCierreAcopio,
} from './reporteDiarioAcopio';

const OPCIONES_ACOPIO: OpcionReporteWhatsapp[] = [
  { id: 'diario', label: '📲 Reporte del día', title: 'Cargas de caja, recepciones y consumos de hoy más saldos' },
  { id: 'resumen_caja', label: '📊 Resumen de Caja', title: 'Resumen ejecutivo acumulado de la caja actual' },
];

export function ReporteDiarioAcopioModal({
  cajaActual,
  saldosActuales,
  onAccionWhatsapp,
  onAbrirConfig,
  onClose,
}: {
  cajaActual: CajaCierre | null;
  saldosActuales: SaldosCierreAcopio;
  onAccionWhatsapp?: () => void;
  onAbrirConfig?: () => void;
  onClose: () => void;
}) {
  const quien = useQuien();
  const [vista, setVista] = useState<'diario' | 'resumen_caja'>('diario');
  const [fechaVe, setFechaVe] = useState(() => fechaEnCaracas(new Date()));
  const [cargando, setCargando] = useState(true);

  const [movsCaja, setMovsCaja] = useState<CajaMovimiento[]>([]);
  const [recepciones, setRecepciones] = useState<RecepcionAcopio[]>([]);
  const [martillos, setMartillos] = useState<MartilloMovimiento[]>([]);
  const [aceite, setAceite] = useState<AceiteMovimiento[]>([]);
  const [resumenCaja, setResumenCaja] = useState<ResumenCajaAcopio | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const [mc, recs, mart, ace, res] = await Promise.all([
        listCajaMovimientos(cajaActual?.id).catch(() => [] as CajaMovimiento[]),
        listRecepciones().catch(() => [] as RecepcionAcopio[]),
        listMovimientosMartillos().catch(() => [] as MartilloMovimiento[]),
        listMovimientosAceite().catch(() => [] as AceiteMovimiento[]),
        resumenCajaAcopio(cajaActual?.id).catch(() => null),
      ]);
      setMovsCaja(mc);
      setRecepciones(recs);
      setMartillos(mart);
      setAceite(ace);
      setResumenCaja(res);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo cargar el reporte de Peramanal.', 'error');
    } finally {
      setCargando(false);
    }
  }, [cajaActual?.id]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const actualizadaPor = useMemo(
    () => resolverActualizadoPorCaja(cajaActual, movsCaja, quien),
    [cajaActual, movsCaja, quien],
  );

  const resultadoDiario = useMemo(
    () => armarReporteDiarioAcopio({
      fechaVe,
      movimientosCaja: movsCaja,
      recepciones,
      martillos,
      aceite,
      saldosActuales,
      actualizadaPor,
      resolverActor: quien,
    }),
    [fechaVe, movsCaja, recepciones, martillos, aceite, saldosActuales, actualizadaPor, quien],
  );

  const textoFinal = useMemo(() => {
    if (vista === 'resumen_caja' && resumenCaja) {
      return armarResumenCajaAcopioWhatsapp(resumenCaja, saldosActuales, actualizadaPor);
    }
    return resultadoDiario.texto;
  }, [vista, resumenCaja, saldosActuales, actualizadaPor, resultadoDiario.texto]);

  const controles = vista === 'diario' ? (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.6rem', flexWrap: 'wrap' }}>
      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '.4rem', fontSize: '.82rem' }}>
        <span className="muted">Jornada:</span>
        <input
          type="date"
          className="input"
          style={{ padding: '.25rem .45rem', fontSize: '.82rem' }}
          value={fechaVe}
          onChange={(e) => { if (e.target.value) setFechaVe(e.target.value); }}
        />
      </label>
      <span className="muted" style={{ fontSize: '.78rem' }}>
        Caja activa: <strong>{cajaActual?.numero ?? 'General'}</strong>
      </span>
    </div>
  ) : null;

  const sugerencia = vista === 'diario' && !cargando && !resultadoDiario.hayActividadHoy && resumenCaja ? (
    <>
      <span>💡 Hoy no hubo cargas nuevas en Peramanal. Puedes complementar con el Resumen Ejecutivo de Caja:</span>
      <button type="button" className="btn btn-xs btn-ghost" onClick={() => setVista('resumen_caja')}>
        Ver 📊 Resumen de Caja
      </button>
    </>
  ) : null;

  return (
    <WhatsappReporteEjecutivoModal
      titulo={vista === 'resumen_caja' ? 'PERAMANAL · Resumen de Caja' : 'PERAMANAL · Reporte del día'}
      subtitulo="Resumen de jornada y saldos actuales listo para enviar al grupo de WhatsApp."
      icono={vista === 'resumen_caja' ? '📊' : '📲'}
      texto={textoFinal}
      cargando={cargando}
      opciones={OPCIONES_ACOPIO}
      opcionActiva={vista}
      onCambiarOpcion={(id) => setVista(id as typeof vista)}
      controles={controles}
      sugerencia={sugerencia}
      accionHeader={onAbrirConfig && (
        <button type="button" className="btn btn-xs btn-ghost" onClick={onAbrirConfig} title="Configurar horario y probar aviso Push">
          ⚙ Aviso
        </button>
      )}
      onAccionWhatsapp={onAccionWhatsapp}
      onClose={onClose}
    />
  );
}
