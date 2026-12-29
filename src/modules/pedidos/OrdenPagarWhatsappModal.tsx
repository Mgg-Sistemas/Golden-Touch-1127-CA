import { leerIslrFiscalParaPago, type IslrFiscalParaPago } from '@/modules/retenciones/islrFiscalParaPago';
/* ============================================================
   Golden Touch · Pedidos · Mensaje de pago o solicitud para WhatsApp

   Antes el botón «↓ TXT» bajaba un archivo que luego había que abrir, copiar y
   pegar en el chat. Ahora abre el mensaje ya armado —con sus emojis— y se manda
   o se copia de una vez, igual que el aviso de Combustible.

   En modo «solicitud» (SP pendiente o en cotización) muestra los datos de la
   solicitud y, si Almacén ya la revisó, permite alternar entre la revisión de
   Almacén (lo que tiene Los Pinos y lo que va a Compras) y la SP.

   En modo «aprobación» (OC pendiente por aprobar) el aviso lleva además todas
   las cotizaciones de la solicitud, numeradas en $ y Bs, la elegida y qué
   analista la escogió (02/11/2026). En una OC hija de un reparto
   multiproveedor se leen las N cotizaciones de la orden PADRE (23/11/2026).
   ============================================================ */
import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { CompartirWhatsapp } from '@/shared/ui/CompartirWhatsapp';
import { supabase } from '@/shared/lib/supabase';
import type { OfertaProveedor, Orden, Proveedor } from '@/shared/lib/types';
import type { RevisionAlmacenRow } from '@/modules/solicitudesAlmacen/solicitudesAlmacen.repository';
import {
  resumenRevision,
  revisionGuardada,
  textoWhatsappRevision,
  textoWhatsappSolicitud,
} from '@/modules/solicitudesAlmacen/revisionAlmacen';
import { textoOrdenAprobacion, textoOrdenPagar, resolverTasaOrdenPagar, type VersionWhatsappPagar } from './confirmadasPagarTxt';
import { getTasaHoy } from '@/modules/tesoreria/tasas.repository';
import { listOfertasCotizaciones } from './ofertas.repository';
import { idOrdenCotizaciones } from './ofertasPadreHija';

export type ModoWhatsappOrden = 'pagar' | 'aprobacion' | 'solicitud';

export function OrdenPagarWhatsappModal({ orden, proveedor, modo = 'pagar', personas, proveedorMap, onClose }: {
  orden: Orden;
  proveedor: Proveedor | null;
  /** 'pagar': instrucción de pago. 'aprobacion': aviso al Gerente General. 'solicitud': SP / revisión de Almacén. */
  modo?: ModoWhatsappOrden;
  /** correo (minúsculas) → nombre, para decir quién solicitó, autorizó y es el analista. */
  personas?: Map<string, string>;
  /** id → proveedor, para nombrar a cada proveedor que cotizó (modo aprobación). */
  proveedorMap?: Map<string, Proveedor>;
  onClose: () => void;
}) {
  // Tasa BCV del día: «Monto en Bs» del pago y conversión $/Bs de las cotizaciones
  const [tasaUsd, setTasaUsd] = useState<number | null>(null);
  useEffect(() => {
    let cancel = false;
    getTasaHoy().then((t) => { if (!cancel) setTasaUsd(t.usd ?? null); }).catch(() => { /* sin tasa */ });
    return () => { cancel = true; };
  }, []);

  // Las cotizaciones cargadas para la solicitud (en aviso de aprobación o pagar).
  // En una OC hija de un reparto multiproveedor están en la orden PADRE.
  const [ofertas, setOfertas] = useState<OfertaProveedor[]>([]);
  const idCotizaciones = idOrdenCotizaciones(orden);
  useEffect(() => {
    if (modo === 'solicitud') return;
    let cancel = false;
    listOfertasCotizaciones(orden).then((of) => { if (!cancel) setOfertas(of); }).catch(() => { /* sin cotizaciones */ });
    return () => { cancel = true; };
  }, [modo, idCotizaciones]);

  // Si es modo solicitud, verificar si Almacén ya la revisó para dar la opción de ver la revisión
  const [revision, setRevision] = useState<RevisionAlmacenRow | null>(null);
  const [subTipo, setSubTipo] = useState<'revision' | 'solicitud'>('revision');
  // En modo «pagar»: el usuario elige entre versión larga (completa) o versión corta (pago rápido).
  const [versionPagar, setVersionPagar] = useState<VersionWhatsappPagar>('larga');
  // Si es una OC hija de un reparto multiproveedor, resolver el código SP/SS de la orden padre.
  const [solicitudPadreCodigo, setSolicitudPadreCodigo] = useState<string | null>(null);
  useEffect(() => {
    const padreId = (orden as Orden & { orden_padre_id?: string | null }).orden_padre_id;
    if (!padreId || orden.codigo) { setSolicitudPadreCodigo(null); return; }
    let cancel = false;
    Promise.resolve(supabase.from('ordenes').select('codigo').eq('id', padreId).maybeSingle())
      .then(({ data }) => { if (!cancel) setSolicitudPadreCodigo((data as { codigo?: string } | null)?.codigo ?? null); })
      .catch(() => { if (!cancel) setSolicitudPadreCodigo(null); });
    return () => { cancel = true; };
  }, [orden]);

  useEffect(() => {
    if (modo === 'solicitud' || (!orden.oc_codigo && ['pendiente', 'aprobada'].includes(orden.estado))) {
      let cancel = false;
      async function cargarRev() {
        try {
          const { data } = await supabase
            .from('solicitudes_revision_almacen')
            .select('*')
            .eq('orden_id', orden.id)
            .maybeSingle();
          if (!cancel && data) {
            setRevision(data as RevisionAlmacenRow);
            setSubTipo('revision');
          } else if (!cancel) {
            setRevision(null);
            setSubTipo('solicitud');
          }
        } catch {
          if (!cancel) {
            setRevision(null);
            setSubTipo('solicitud');
          }
        }
      }
      void cargarRev();
      return () => { cancel = true; };
    }
  }, [orden.id, modo, orden.estado, orden.oc_codigo]);

  const [islrFiscal, setIslrFiscal] = useState<IslrFiscalParaPago | null>(null);
  const [cargandoIslr, setCargandoIslr] = useState(modo === 'pagar');
  const [errorIslr, setErrorIslr] = useState(false);
  const tasaPago = resolverTasaOrdenPagar(orden, ofertas, tasaUsd).tasa;
  useEffect(() => {
    if (modo !== 'pagar') return;
    let vivo = true;
    setCargandoIslr(true);
    setIslrFiscal(null);
    setErrorIslr(false);
    void leerIslrFiscalParaPago(orden.id, orden.pago_en_divisa ? 'USD' : orden.total_moneda || 'USD', tasaPago)
      .then((fiscal) => { if (vivo) setIslrFiscal(fiscal); })
      .catch(() => { if (vivo) setErrorIslr(true); })
      .finally(() => { if (vivo) setCargandoIslr(false); });
    return () => { vivo = false; };
  }, [modo, orden.id, orden.pago_en_divisa, orden.total_moneda, tasaPago]);

  const mostrarVersiones = modo !== 'solicitud';
  const texto = useMemo(() => {
    if (modo === 'solicitud') {
      if (revision && subTipo === 'revision') {
        const guardado = revision.texto_whatsapp?.trim();
        const guardadoEsValido = guardado && !guardado.includes('') && !guardado.includes('\uFFFD');
        const items = orden.items ?? [];
        const res = resumenRevision(items, revisionGuardada(revision.items_revision));
        return (guardadoEsValido ? guardado : null)
          || textoWhatsappRevision(orden, res, revision.revisada_por_nombre || 'Almacén', revision.nota || undefined);
      }
      return textoWhatsappSolicitud({
        codigo: orden.codigo,
        solicitante: orden.solicitante,
        unidad_solicitante: orden.unidad_solicitante,
        urgente: orden.urgente,
        motivo: orden.motivo || orden.notas,
        finalidad: orden.finalidad,
        created_at: orden.created_at,
        estado: orden.estado,
        items: orden.items ?? [],
      });
    }

    const { tasa: tasaEfectiva } = resolverTasaOrdenPagar(orden, ofertas, tasaUsd);
    if (modo === 'aprobacion') {
      return textoOrdenAprobacion(orden, proveedor, personas, {
        ofertas,
        nombreProveedor: (id) => proveedorMap?.get(id)?.razon_social ?? (id === proveedor?.id ? proveedor?.razon_social : null),
        tasaUsd: tasaEfectiva,
        version: versionPagar,
      });
    }

    const ordenMensaje = islrFiscal ? { ...orden, retencion_islr_pct: islrFiscal.porcentaje, retencion_islr_monto: islrFiscal.montoMoneda } : orden.retencion_aplicada ? { ...orden, retencion_islr_pct: null } : orden;
    return textoOrdenPagar(ordenMensaje, proveedor, personas, tasaEfectiva, {
      ofertas,
      nombreProveedor: (id) => proveedorMap?.get(id)?.razon_social ?? (id === proveedor?.id ? proveedor?.razon_social : null),
    }, { version: versionPagar, solicitudCodigo: solicitudPadreCodigo || orden.codigo, islrFiscalBs: islrFiscal?.montoBs });
  }, [modo, revision, subTipo, versionPagar, solicitudPadreCodigo, orden, proveedor, personas, tasaUsd, ofertas, proveedorMap, islrFiscal]);

  return (
    <Modal
      title={`💬 WhatsApp · ${orden.oc_codigo ?? orden.codigo}`}
      onClose={onClose}
      footer={<button type="button" className="btn btn-ghost" onClick={onClose}>Cerrar</button>}
    >
      <p style={{ marginTop: 0 }}>
        {modo === 'solicitud'
          ? (revision
            ? 'Esta orden fue revisada por Almacén. Puedes enviar o copiar el reporte de revisión (lo que cubre Los Pinos y lo que pasa a Compras) o el detalle de la solicitud de pedido.'
            : 'Detalle de la solicitud de pedido con solicitante, unidad, motivo y productos, listo para enviar o copiar por WhatsApp.')
          : modo === 'aprobacion'
          ? 'Lo que el Gerente General necesita para aprobar: proveedor, quién solicita, analista a cargo, productos, todas las cotizaciones (en $ y Bs) con la elegida, y el total. Envíalo por WhatsApp o cópialo.'
          : 'Quién solicitó, quién autorizó, el analista a cargo, quién cobra, cuánto y por dónde se le paga, además de todas las cotizaciones recibidas (con la de esta OC marcada). Envíalo por WhatsApp o cópialo para pegarlo donde haga falta.'}
      </p>

      {mostrarVersiones && (
        <div style={{ display: 'flex', gap: '.4rem', marginBottom: '.85rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${versionPagar === 'larga' ? 'btn-primary' : 'btn-ghost'}`}
            aria-pressed={versionPagar === 'larga'}
            onClick={() => setVersionPagar('larga')}
          >
            📄 Versión larga (completa)
          </button>
          <button
            type="button"
            className={`btn btn-sm ${versionPagar === 'corta' ? 'btn-primary' : 'btn-ghost'}`}
            aria-pressed={versionPagar === 'corta'}
            onClick={() => setVersionPagar('corta')}
          >
            ⚡ Versión corta
          </button>
        </div>
      )}

      {modo === 'solicitud' && revision && (
        <div style={{ display: 'flex', gap: '.4rem', marginBottom: '.85rem' }}>
          <button
            type="button"
            className={`btn btn-sm ${subTipo === 'revision' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setSubTipo('revision')}
          >
            📦 Revisión de Almacén
          </button>
          <button
            type="button"
            className={`btn btn-sm ${subTipo === 'solicitud' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setSubTipo('solicitud')}
          >
            📝 Solicitud de Pedido
          </button>
        </div>
      )}

      {modo === 'pagar' && cargandoIslr ? <p role="status">Consultando el comprobante fiscal…</p>
        : <>{errorIslr && modo === 'pagar' && <p role="alert">No se pudo cotejar el ISLR con el comprobante fiscal.</p>}<CompartirWhatsapp texto={texto} /></>}
    </Modal>
  );
}
