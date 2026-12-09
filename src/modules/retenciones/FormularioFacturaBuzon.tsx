import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { toast } from '@/shared/ui/Toast';
import { money } from '@/shared/lib/format';
import { hoyVenezuela } from '@/shared/lib/rangosFecha';
import { completarRif, formatearRif } from '@/shared/lib/rif';
import { getTasaHoy, getTasaUsdDeFecha } from '@/modules/tesoreria/tasas.repository';
import { fechaTasaBcv } from '@/modules/libroFiscal/retencionesCalculo';
import { leerMonto, numeroATexto } from '@/modules/libroFiscal/validarCarga';
import { SeLeyo } from '@/modules/libroFiscal/SeLeyo';
import { reproducirSonidoFacturaNueva } from './soundRetenciones';
import { type EmpresaReceptora } from './empresasReceptoras.repository';
import {
  actualizarFacturaBuzon,
  cargarFacturaBuzon,
  faltaEnFacturaBuzon,
  TIPOS_DOCUMENTO_BUZON,
  type FacturaExternaBuzon,
  type NuevaFacturaBuzonInput,
  type TipoDocumentoBuzon,
} from './facturasBuzon.repository';
import {
  clasificarArchivos,
  obtenerUrlAdjunto,
  prepararAdjuntosBuzon,
  previsualizarAdjuntoBuzon,
  REGLA_BUZON,
  validarAdjuntosBuzon,
  type AdjuntoFacturaItem,
} from './adjuntosBuzon';

const motivoDe = (e: unknown, porDefecto: string) => (e instanceof Error && e.message ? e.message : porDefecto);

interface PropsBase {
  onCancelar: () => void;
  onGuardada: (fac: FacturaExternaBuzon) => void;
}

interface PropsCrear extends PropsBase {
  modo: 'crear';
  empresas: EmpresaReceptora[];
  empresaRecienCreada?: string | null;
  canWrite: boolean;
  actorName: string;
  onAbrirNuevaEmpresa: () => void;
}

interface PropsEditar extends PropsBase {
  modo: 'editar';
  factura: FacturaExternaBuzon;
  formId?: string;
  onDirtyChange?: () => void;
  onSavingChange?: (guardando: boolean) => void;
  onProgresoChange?: (mensaje: string) => void;
}

export type FormularioFacturaBuzonProps = PropsCrear | PropsEditar;

/**
 * Formulario compartido para cargar una factura nueva en el Buzón Móvil y
 * para editar/corregir una factura ya cargada (misma UX táctil, sanitizadores,
 * consulta automática de tasa BCV y lectura en vivo).
 */
export function FormularioFacturaBuzon(props: FormularioFacturaBuzonProps) {
  const esEdicion = props.modo === 'editar';
  const facturaOriginal = esEdicion ? props.factura : null;
  const hoy = hoyVenezuela();

  const empresasActivas = useMemo(
    () => (props.modo === 'crear' ? props.empresas.filter((e) => e.activo) : []),
    [props],
  );

  const [empresaId, setEmpresaId] = useState(() =>
    esEdicion ? (facturaOriginal?.empresaId ?? '') : (empresasActivas[0]?.id ?? ''),
  );
  const [proveedorNombre, setProveedorNombre] = useState(() =>
    esEdicion ? (facturaOriginal?.proveedorNombre ?? '') : '',
  );
  const [proveedorRif, setProveedorRif] = useState(() =>
    esEdicion ? (facturaOriginal?.proveedorRif ?? '') : '',
  );
  const [rifAviso, setRifAviso] = useState<string | null>(null);
  const [tipoDocumento, setTipoDocumento] = useState<TipoDocumentoBuzon>(() =>
    esEdicion ? (facturaOriginal?.tipoDocumento ?? 'factura') : 'factura',
  );
  const [numeroFactura, setNumeroFactura] = useState(() =>
    esEdicion ? (facturaOriginal?.facturaNumero ?? '') : '',
  );
  const [numeroControl, setNumeroControl] = useState(() =>
    esEdicion ? (facturaOriginal?.facturaControl ?? '') : '',
  );
  const [fechaFactura, setFechaFactura] = useState(() =>
    esEdicion ? (facturaOriginal?.facturaFecha ?? '') : hoy,
  );
  const [moneda, setMoneda] = useState<'USD' | 'Bs'>(() =>
    esEdicion ? (facturaOriginal?.moneda ?? 'USD') : 'USD',
  );
  const [montoTotal, setMontoTotal] = useState(() =>
    esEdicion && facturaOriginal ? numeroATexto(facturaOriginal.montoTotal) : '',
  );
  const [tasa, setTasa] = useState(() =>
    esEdicion && facturaOriginal?.tasa != null && facturaOriginal.tasa > 0
      ? numeroATexto(facturaOriginal.tasa)
      : '',
  );
  const [descripcion, setDescripcion] = useState(() =>
    esEdicion ? (facturaOriginal?.descripcion ?? '') : '',
  );
  const [observaciones, setObservaciones] = useState(() =>
    esEdicion ? (facturaOriginal?.observaciones ?? '') : '',
  );

  // Soportes existentes (en edición) y archivos nuevos en memoria (en carga o reemplazo durante edición)
  const [adjuntosConservados, setAdjuntosConservados] = useState<AdjuntoFacturaItem[]>(() =>
    esEdicion && facturaOriginal ? facturaOriginal.adjuntos : [],
  );
  const [archivos, setArchivos] = useState<File[]>([]);
  const [previews, setPreviews] = useState<{ id: string; file: File; url: string; tipo: 'imagen' | 'pdf' }[]>([]);
  const [urlsExistentes, setUrlsExistentes] = useState<Record<string, string>>({});

  const [guardando, setGuardando] = useState(false);
  const [consultandoTasa, setConsultandoTasa] = useState(false);
  const [progresoMsg, setProgresoMsg] = useState('');
  const [errorForm, setErrorForm] = useState('');

  const inputFotosRef = useRef<HTMLInputElement>(null);
  const inputPdfsRef = useRef<HTMLInputElement>(null);
  const montoEditadoRef = useRef<boolean>(false);
  const fechaAnteriorRef = useRef<string>(fechaFactura);
  const primerMontajeRef = useRef<boolean>(true);
  const reqTasaIdRef = useRef<number>(0);

  const propsEditDirty = esEdicion ? props.onDirtyChange : undefined;
  const propsEditSaving = esEdicion ? props.onSavingChange : undefined;
  const propsEditProgreso = esEdicion ? props.onProgresoChange : undefined;

  const avisarCambio = () => {
    setErrorForm('');
    propsEditDirty?.();
  };

  const cambiarGuardando = (v: boolean) => {
    setGuardando(v);
    propsEditSaving?.(v);
  };

  const reportarProgreso = (msg: string) => {
    setProgresoMsg(msg);
    propsEditProgreso?.(msg);
  };

  // Consulta de tasa BCV para una fecha dada.
  const buscarTasaParaFecha = async (fecha: string, opts?: { marcarSucio?: boolean; mostrarAvisoSiNoHay?: boolean }) => {
    const fEfectiva = fechaTasaBcv(fecha) || fecha;
    if (!fEfectiva) return;
    const reqId = ++reqTasaIdRef.current;
    setConsultandoTasa(true);
    try {
      let tasaHallada = await getTasaUsdDeFecha(fEfectiva);
      if ((tasaHallada == null || Number(tasaHallada) <= 0) && fEfectiva === hoy) {
        const th = await getTasaHoy().catch(() => null);
        if (th?.usd && Number(th.usd) > 0) tasaHallada = th.usd;
      }
      if (reqId !== reqTasaIdRef.current) return;
      if (tasaHallada != null && Number(tasaHallada) > 0) {
        setTasa(numeroATexto(tasaHallada));
        if (opts?.marcarSucio) propsEditDirty?.();
      } else if (opts?.mostrarAvisoSiNoHay) {
        toast('No hay tasa BCV registrada para esa fecha; escríbela manualmente.', 'warning');
      }
    } catch {
      if (opts?.mostrarAvisoSiNoHay) {
        toast('No se pudo consultar la tasa BCV para esa fecha.', 'warning');
      }
    } finally {
      if (reqId === reqTasaIdRef.current) setConsultandoTasa(false);
    }
  };

  // Al cargar (crear) o al cambiar la fecha de factura (crear y editar), actualiza la tasa BCV.
  // En modo edición NO pisa la tasa guardada al abrir el modal; solo si el usuario cambia la fecha.
  useEffect(() => {
    if (primerMontajeRef.current) {
      primerMontajeRef.current = false;
      fechaAnteriorRef.current = fechaFactura;
      if (!esEdicion && fechaFactura) {
        void buscarTasaParaFecha(fechaFactura);
      }
      return;
    }
    if (fechaAnteriorRef.current !== fechaFactura) {
      fechaAnteriorRef.current = fechaFactura;
      if (fechaFactura) {
        void buscarTasaParaFecha(fechaFactura, { marcarSucio: esEdicion });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fechaFactura, esEdicion]);

  // Si en creación la empresa activa desaparece, toma la primera disponible.
  const crearEmpresaRecienCreada = props.modo === 'crear' ? props.empresaRecienCreada : undefined;
  useEffect(() => {
    if (esEdicion) return;
    if (!empresasActivas.some((e) => e.id === empresaId) && empresasActivas.length > 0) {
      setEmpresaId(empresasActivas[0].id);
    }
  }, [esEdicion, empresasActivas, empresaId]);

  useEffect(() => {
    if (esEdicion) return;
    if (crearEmpresaRecienCreada && empresasActivas.some((e) => e.id === crearEmpresaRecienCreada)) {
      setEmpresaId(crearEmpresaRecienCreada);
    }
  }, [esEdicion, crearEmpresaRecienCreada, empresasActivas]);

  // Previews de archivos en memoria (tanto en carga como en reemplazo/agregado durante edición)
  useEffect(() => {
    const urlsToRevoke: string[] = [];
    const list = archivos.map((f, idx) => {
      const esImg = f.type.startsWith('image/');
      const url = esImg ? URL.createObjectURL(f) : '';
      if (url) urlsToRevoke.push(url);
      return {
        id: `${f.name}-${f.size}-${idx}`,
        file: f,
        url,
        tipo: esImg ? ('imagen' as const) : ('pdf' as const),
      };
    });
    setPreviews(list);
    return () => {
      urlsToRevoke.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [archivos]);

  // Miniaturas de los soportes originales ya subidos (editar)
  useEffect(() => {
    if (!esEdicion || !facturaOriginal?.adjuntos.length) {
      setUrlsExistentes({});
      return;
    }
    let cancel = false;
    const paths = facturaOriginal.adjuntos.map((a) => a.path).filter(Boolean);
    void Promise.all(
      paths.map(async (path) => {
        try {
          return { path, url: await obtenerUrlAdjunto(path) };
        } catch {
          return { path, url: null };
        }
      }),
    ).then((res) => {
      if (cancel) return;
      const mapa: Record<string, string> = {};
      for (const r of res) if (r.url) mapa[r.path] = r.url;
      setUrlsExistentes(mapa);
    });
    return () => { cancel = true; };
  }, [esEdicion, facturaOriginal]);

  // Sanitizadores por campo
  const onRifChange = (e: ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.toUpperCase().replace(/[^JGVEPC0-9-]/g, '').slice(0, 15);
    setProveedorRif(val);
    setRifAviso(null);
    avisarCambio();
  };

  const onFacturaChange = (e: ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.toUpperCase().replace(/[^0-9A-Z-]/g, '').slice(0, 40);
    setNumeroFactura(val);
    avisarCambio();
  };

  const onControlChange = (e: ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/[^0-9-]/g, '').slice(0, 40);
    setNumeroControl(val);
    avisarCambio();
  };

  const onMontoChange = (e: ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/[^0-9.,]/g, '').slice(0, 20);
    montoEditadoRef.current = true;
    setMontoTotal(val);
    avisarCambio();
  };

  const onTasaChange = (e: ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/[^0-9.,]/g, '').slice(0, 15);
    setTasa(val);
    avisarCambio();
  };

  const cambiarMoneda = (nueva: 'USD' | 'Bs') => {
    setMoneda(nueva);
    avisarCambio();
    // Si pasa a USD y todavía no tiene tasa escrita, consulta automáticamente la del día de la factura
    if (nueva === 'USD' && !tasa.trim() && fechaFactura) {
      void buscarTasaParaFecha(fechaFactura, { marcarSucio: esEdicion });
    }
  };

  const { imagenes, pdfs } = clasificarArchivos(archivos);
  const imgsConservadas = esEdicion ? adjuntosConservados.filter((a) => a.tipo === 'imagen').length : 0;
  const pdfsConservados = esEdicion ? adjuntosConservados.filter((a) => a.tipo === 'pdf').length : 0;
  const totalImagenes = imgsConservadas + imagenes.length;
  const totalPdfs = pdfsConservados + pdfs.length;
  const totalSoportes = (esEdicion ? adjuntosConservados.length : 0) + archivos.length;
  const removidosCount = esEdicion && facturaOriginal ? facturaOriginal.adjuntos.length - adjuntosConservados.length : 0;
  const empresaSeleccionada = empresasActivas.find((e) => e.id === empresaId);

  const montoLeido = montoTotal.trim() ? leerMonto(montoTotal) : null;
  const tasaLeida = tasa.trim() ? leerMonto(tasa) : null;
  const equivalenteBs =
    moneda === 'USD' && montoLeido != null && montoLeido > 0 && tasaLeida != null && tasaLeida > 0
      ? Math.round(montoLeido * tasaLeida * 100) / 100
      : null;
  const equivalenteUsd =
    moneda === 'Bs' && montoLeido != null && montoLeido > 0 && tasaLeida != null && tasaLeida > 0
      ? Math.round((montoLeido / tasaLeida) * 100) / 100
      : null;

  const handleSeleccionarArchivos = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const candidatas = [...archivos, ...files];
    const val = validarAdjuntosBuzon(candidatas, imgsConservadas, pdfsConservados);
    if (!val.valido) {
      toast(val.error || 'Revisa los soportes: hay más archivos de los que se admiten.', 'warning');
      e.target.value = '';
      return;
    }
    setArchivos(candidatas);
    avisarCambio();
    e.target.value = '';
  };

  const quitarArchivo = (index: number) => {
    setArchivos((prev) => prev.filter((_, i) => i !== index));
    avisarCambio();
  };

  const quitarAdjuntoExistente = (idAdjunto: string) => {
    setAdjuntosConservados((prev) => prev.filter((a) => a.id !== idAdjunto));
    avisarCambio();
  };

  const restaurarAdjuntosOriginales = () => {
    if (!facturaOriginal) return;
    setAdjuntosConservados(facturaOriginal.adjuntos);
    avisarCambio();
  };

  const revisarRif = () => {
    const escrito = proveedorRif.trim();
    if (!escrito) {
      setRifAviso(null);
      return;
    }
    const completo = completarRif(escrito);
    if (!completo) {
      setRifAviso('Ese RIF no es válido: letra (J, G, V, E, P o C), 8 dígitos y el verificador.');
      return;
    }
    setRifAviso(null);
    setProveedorRif(formatearRif(completo));
  };

  const reportarError = (msg: string, tipoToast: 'warning' | 'error' = 'warning') => {
    setErrorForm(msg);
    toast(msg, tipoToast);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (guardando) return;
    setErrorForm('');

    if (esEdicion && !montoTotal.trim()) {
      reportarError('Escribe el monto de la factura (0 si todavía no aplica).');
      return;
    }

    const monto = montoTotal.trim() ? leerMonto(montoTotal) : undefined;
    if (monto == null && montoTotal.trim()) {
      reportarError('No se entiende el monto total: escribe 1.234,56 o 1234,56.');
      return;
    }
    if (monto != null && monto < 0) {
      reportarError('El monto no puede ser negativo.');
      return;
    }

    const tasaNum = tasa.trim() ? leerMonto(tasa) : null;
    if (tasa.trim() && (tasaNum == null || tasaNum <= 0)) {
      reportarError('No se entiende la tasa (Bs por $): debe ser un número mayor que 0.');
      return;
    }

    if (moneda === 'USD' && monto != null && monto > 0 && (tasaNum == null || tasaNum <= 0)) {
      reportarError('Falta la tasa del día (Bs por $): sin ella el monto no pasa a bolívares, que es como se informa. Escríbela o consúltala con el botón BCV antes de guardar.');
      return;
    }

    const rifEscrito = proveedorRif.trim();
    const rifCompleto = rifEscrito ? completarRif(rifEscrito) : null;
    const rifParaGuardar = rifCompleto ? formatearRif(rifCompleto) : null;
    if (rifEscrito && !rifParaGuardar) {
      if (esEdicion) {
        setRifAviso('Ese RIF no es válido: letra (J, G, V, E, P o C), 8 dígitos y el verificador.');
        reportarError('El RIF escrito no es válido: corrígelo o déjalo vacío antes de guardar.');
        return;
      }
      toast('El RIF escrito no es válido; la factura se guardará SIN RIF. Corrígelo si quieres incluirlo.', 'warning');
    }

    const input: NuevaFacturaBuzonInput = {
      empresaId,
      empresaNombre: esEdicion ? (facturaOriginal?.empresaNombre ?? '') : (empresaSeleccionada?.nombre ?? ''),
      tipoDocumento,
      proveedorNombre: proveedorNombre.trim(),
      proveedorRif: rifParaGuardar,
      facturaNumero: numeroFactura.trim() || null,
      facturaControl: numeroControl.trim() || null,
      facturaFecha: fechaFactura || null,
      montoTotal: monto ?? undefined,
      moneda,
      tasa: tasaNum,
      descripcion: descripcion.trim() || null,
      observaciones: observaciones.trim() || null,
    };

    const falta = faltaEnFacturaBuzon(input);
    if (falta) {
      reportarError(falta);
      return;
    }

    if (totalSoportes === 0) {
      reportarError(
        esEdicion
          ? 'La factura debe conservar o cargar al menos un soporte (una foto o un PDF).'
          : 'Agrega al menos un soporte: una foto o un PDF de la factura.',
      );
      return;
    }
    if (archivos.length > 0) {
      const val = validarAdjuntosBuzon(archivos, imgsConservadas, pdfsConservados);
      if (!val.valido) {
        reportarError(val.error || 'Revisa los soportes adjuntos.');
        return;
      }
    }

    cambiarGuardando(true);
    try {
      let preparados: File[] = [];
      if (archivos.length > 0) {
        reportarProgreso(`Preparando ${archivos.length} soporte(s)…`);
        preparados = await prepararAdjuntosBuzon(archivos);
      }

      if (esEdicion && facturaOriginal) {
        const cambioAdjuntos = removidosCount > 0 || preparados.length > 0;
        const actualizada = await actualizarFacturaBuzon(
          facturaOriginal,
          {
            tipoDocumento: input.tipoDocumento,
            proveedorNombre: input.proveedorNombre,
            proveedorRif: input.proveedorRif,
            facturaNumero: input.facturaNumero,
            facturaControl: input.facturaControl,
            facturaFecha: input.facturaFecha,
            montoTotal: input.montoTotal ?? 0,
            moneda: input.moneda,
            tasa: input.tasa,
            descripcion: input.descripcion,
            observaciones: input.observaciones,
          },
          cambioAdjuntos
            ? {
                adjuntosConservados,
                archivosNuevos: preparados,
                alAvanzar: reportarProgreso,
              }
            : undefined,
        );
        toast(
          cambioAdjuntos
            ? 'Factura y soportes actualizados. La fecha de carga se conservó.'
            : 'Factura corregida. Los soportes y la fecha de carga se conservaron.',
          'success',
        );
        props.onGuardada(actualizada);
      } else {
        const fac = await cargarFacturaBuzon(input, preparados, reportarProgreso);
        reproducirSonidoFacturaNueva();
        toast('Factura cargada', 'success');
        props.onGuardada(fac);
      }
    } catch (err) {
      reportarError(motivoDe(err, esEdicion ? 'No se pudo corregir la factura.' : 'No se pudo guardar la factura.'), 'error');
    } finally {
      cambiarGuardando(false);
      reportarProgreso('');
    }
  };

  const abrirSoporteExistente = (adj: AdjuntoFacturaItem) => {
    void previsualizarAdjuntoBuzon(adj).catch((e) =>
      toast(motivoDe(e, 'No se pudo abrir el soporte.'), 'error'),
    );
  };

  return (
    <form
      id={esEdicion ? props.formId : undefined}
      onSubmit={handleSubmit}
      className={esEdicion ? 'surtidor buzon-form-en-modal' : 'surtidor surt-form'}
      style={esEdicion ? undefined : { marginTop: '0.5rem' }}
      noValidate
    >
      {!esEdicion ? (
        <div className="surt-form-titulo">
          <span className="icono" aria-hidden>🧾</span>
          <div>
            <strong>Cargar Factura Externa</strong>
            <small className="muted" style={{ display: 'block' }}>
              Registrada por {props.actorName}
            </small>
          </div>
        </div>
      ) : (
        <div className="buzon-empresa-fija">
          <div>
            <small className="muted" style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase' }}>
              Empresa receptora
            </small>
            <strong style={{ fontSize: '1rem' }}>🏢 {facturaOriginal?.empresaNombre || 'Empresa receptora'}</strong>
          </div>
          <small className="muted" style={{ fontSize: '0.8rem' }}>
            La fecha de carga y el autor se conservan. Puedes corregir datos o reemplazar soportes.
          </small>
        </div>
      )}

      {errorForm && (
        <div
          role="alert"
          style={{
            padding: '0.65rem 0.85rem',
            borderRadius: 'var(--r-md)',
            border: '1px solid rgba(239, 68, 68, 0.5)',
            background: 'rgba(239, 68, 68, 0.12)',
            color: '#fca5a5',
            fontSize: '0.9rem',
            fontWeight: 600,
          }}
        >
          {errorForm}
        </div>
      )}

      {/* Empresa Receptora (solo seleccionable al cargar una factura nueva) */}
      {props.modo === 'crear' && (
        <div className="surt-campo">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.2rem' }}>
            <label style={{ margin: 0 }}>Empresa que recibe la factura *</label>
            {empresaSeleccionada && (
              <span style={{ fontSize: '0.78rem', color: 'var(--primary-2)', fontWeight: 700 }}>
                {empresaSeleccionada.nombreCorto || empresaSeleccionada.nombre}
              </span>
            )}
          </div>

          <div className="buzon-selector-tactil">
            {empresasActivas.map((emp) => {
              const esSel = emp.id === empresaId;
              return (
                <button
                  key={emp.id}
                  type="button"
                  className={`buzon-tactil-btn ${esSel ? 'sel' : ''}`}
                  onClick={() => setEmpresaId(emp.id)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', width: '100%' }}>
                    <span style={{ color: emp.colorBadge || 'var(--info)', fontSize: '0.9rem' }}>●</span>
                    <div className="emp-nom" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {emp.nombreCorto || emp.nombre}
                    </div>
                  </div>
                  <div className="emp-rif">{emp.rif || 'Sin RIF'}</div>
                </button>
              );
            })}

            {props.canWrite && (
              <button
                type="button"
                className="buzon-tactil-btn-otra"
                onClick={props.onAbrirNuevaEmpresa}
                title="Agregar otra empresa que recibe facturas"
              >
                <span style={{ fontSize: '1.2rem', marginBottom: '0.1rem' }}>✏️</span>
                <span>Escribir otra</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Proveedor y RIF */}
      <div className="buzon-grid2">
        <div className="surt-campo">
          <label htmlFor="buzon-proveedor">Nombre del proveedor *</label>
          <input
            id="buzon-proveedor"
            type="text"
            className="input surt-input"
            placeholder="Ej. Ferretería El Tornillo C.A."
            value={proveedorNombre}
            onChange={(e) => {
              setProveedorNombre(e.target.value.slice(0, 200));
              avisarCambio();
            }}
            maxLength={200}
            required
          />
        </div>
        <div className="surt-campo">
          <label htmlFor="buzon-rif">RIF del proveedor</label>
          <input
            id="buzon-rif"
            type="text"
            className="input surt-input mono"
            placeholder="Ej. J-12345678-9"
            value={proveedorRif}
            onChange={onRifChange}
            onBlur={revisarRif}
            maxLength={15}
            autoCapitalize="characters"
          />
          {rifAviso && <small className="hint" style={{ color: 'var(--danger)' }}>{rifAviso}</small>}
        </div>
      </div>

      {/* Tipo de documento */}
      <div className="surt-campo">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
          <label style={{ margin: 0 }}>Tipo de documento *</label>
          <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--primary, #f59e0b)' }}>
            ● {TIPOS_DOCUMENTO_BUZON.find((t) => t.valor === tipoDocumento)?.etiqueta || 'Factura'}
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${TIPOS_DOCUMENTO_BUZON.length}, 1fr)`, gap: '0.4rem' }}>
          {TIPOS_DOCUMENTO_BUZON.map((t) => {
            const esSel = tipoDocumento === t.valor;
            return (
              <button
                key={t.valor}
                type="button"
                className={`buzon-doc-btn ${esSel ? 'sel' : ''}`}
                onClick={() => {
                  setTipoDocumento(t.valor);
                  avisarCambio();
                }}
                title={t.etiqueta}
              >
                {esSel && <span className="doc-dot" />}
                <span>{t.etiqueta}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Número de Factura y Control */}
      <div className="buzon-grid2">
        <div className="surt-campo">
          <label htmlFor="buzon-factura-nro">Número de factura</label>
          <input
            id="buzon-factura-nro"
            type="text"
            className="input surt-input mono"
            placeholder="Ej. 00045812"
            value={numeroFactura}
            onChange={onFacturaChange}
            maxLength={40}
          />
        </div>
        <div className="surt-campo">
          <label htmlFor="buzon-control-nro">Número de control</label>
          <input
            id="buzon-control-nro"
            type="text"
            className="input surt-input mono"
            placeholder="Ej. 00-123456"
            value={numeroControl}
            onChange={onControlChange}
            maxLength={40}
          />
        </div>
      </div>

      {/* Fecha y Moneda */}
      <div className="buzon-grid2">
        <div className="surt-campo">
          <label htmlFor="buzon-fecha">Fecha de la factura</label>
          <input
            id="buzon-fecha"
            type="date"
            className="input surt-input"
            value={fechaFactura}
            max={hoy}
            onChange={(e) => {
              setFechaFactura(e.target.value);
              avisarCambio();
            }}
          />
        </div>
        <div className="surt-campo">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
            <label style={{ margin: 0 }}>Moneda *</label>
            <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--primary, #f59e0b)' }}>
              ● {moneda === 'USD' ? 'Dólares ($)' : 'Bolívares (Bs)'}
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
            <button
              type="button"
              className={`buzon-moneda-btn ${moneda === 'USD' ? 'sel' : ''}`}
              onClick={() => cambiarMoneda('USD')}
            >
              {moneda === 'USD' && <span className="moneda-dot" />}
              <span>💵 Dólares ($)</span>
            </button>
            <button
              type="button"
              className={`buzon-moneda-btn ${moneda === 'Bs' ? 'sel' : ''}`}
              onClick={() => cambiarMoneda('Bs')}
            >
              {moneda === 'Bs' && <span className="moneda-dot" />}
              <span>🇻🇪 Bolívares (Bs)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Monto y Tasa */}
      <div className="buzon-grid2">
        <div className="surt-campo">
          <label htmlFor="buzon-monto">Monto total ({moneda === 'USD' ? '$' : 'Bs'})</label>
          <input
            id="buzon-monto"
            type="text"
            inputMode="decimal"
            className="input surt-input mono"
            placeholder="Ej. 1.234,56"
            value={montoTotal}
            onChange={onMontoChange}
            maxLength={20}
          />
          <SeLeyo texto={montoTotal} />
        </div>
        <div className="surt-campo">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem', gap: '0.4rem' }}>
            <label htmlFor="buzon-tasa" style={{ margin: 0 }}>Tasa del día (Bs por $)</label>
            <button
              type="button"
              className="buzon-tasa-btn"
              disabled={!fechaFactura || consultandoTasa || guardando}
              onClick={() => {
                if (fechaFactura) {
                  void buscarTasaParaFecha(fechaFactura, { marcarSucio: esEdicion, mostrarAvisoSiNoHay: true });
                }
              }}
              title="Consultar tasa oficial BCV para la fecha de la factura"
            >
              {consultandoTasa ? 'Consultando…' : '🔄 BCV'}
            </button>
          </div>
          <input
            id="buzon-tasa"
            type="text"
            inputMode="decimal"
            className="input surt-input mono"
            placeholder="Ej. 36,50"
            value={tasa}
            onChange={onTasaChange}
            maxLength={15}
          />
          <SeLeyo texto={tasa} decimales={4} />
        </div>
      </div>

      {/* Resumen de conversión / advertencia coherente al editar moneda */}
      {(esEdicion || equivalenteBs != null || equivalenteUsd != null) && (
        <div className="buzon-equivalente-card">
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: '0.4rem' }}>
            <strong style={{ fontSize: '0.95rem' }}>
              {esEdicion ? 'Total corregido: ' : 'Resumen: '}
              {moneda === 'USD' ? '$' : 'Bs'}{' '}
              {montoLeido == null
                ? '—'
                : montoLeido.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </strong>
            {equivalenteBs != null && (
              <span style={{ fontSize: '0.88rem', color: 'var(--primary-2)', fontWeight: 700 }}>
                Equivale a {money(equivalenteBs, 'Bs')}
              </span>
            )}
            {equivalenteUsd != null && (
              <span style={{ fontSize: '0.88rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                Equivale a {money(equivalenteUsd, 'USD')}
              </span>
            )}
          </div>
          {esEdicion && (
            <small className="muted" style={{ fontSize: '0.78rem' }}>
              Cambiar la moneda conserva el número escrito; revisa ambos contra el soporte antes de guardar.
            </small>
          )}
        </div>
      )}

      {/* Descripción y Notas */}
      <div className="surt-campo">
        <label htmlFor="buzon-descripcion">Descripción / Concepto de la compra</label>
        <textarea
          id="buzon-descripcion"
          className="input surt-input"
          style={{ minHeight: '80px', paddingTop: '0.5rem' }}
          placeholder="Ej. Compra de repuestos para el tractor D8K, lubricantes y filtros..."
          value={descripcion}
          maxLength={1000}
          onChange={(e) => {
            setDescripcion(e.target.value.slice(0, 1000));
            avisarCambio();
          }}
        />
      </div>

      <div className="surt-campo">
        <label htmlFor="buzon-notas">Notas / Observaciones</label>
        <textarea
          id="buzon-notas"
          className="input surt-input"
          style={{ minHeight: '64px', paddingTop: '0.5rem' }}
          placeholder="Ej. Entregado por chofer Pedro, factura original en sobre..."
          value={observaciones}
          maxLength={1000}
          onChange={(e) => {
            setObservaciones(e.target.value.slice(0, 1000));
            avisarCambio();
          }}
        />
      </div>

      {/* Soportes y Adjuntos (mismo bloque en carga y en edición) */}
      <div className="buzon-adjuntos-cont">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', gap: '0.5rem', flexWrap: 'wrap' }}>
          <strong style={{ fontSize: '0.95rem' }}>
            📎 Soportes y Adjuntos * ({totalSoportes} de {REGLA_BUZON.maxTotal})
          </strong>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            {removidosCount > 0 && (
              <button
                type="button"
                className="buzon-tasa-btn"
                onClick={restaurarAdjuntosOriginales}
                disabled={guardando}
                title="Volver a incluir los soportes quitados"
              >
                ↩ Restaurar ({removidosCount})
              </button>
            )}
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              Máx {REGLA_BUZON.maxImagenes} fotos y {REGLA_BUZON.maxPdfs} PDFs
            </span>
          </div>
        </div>

        <input
          ref={inputFotosRef}
          type="file"
          accept="image/*"
          multiple
          style={{ display: 'none' }}
          onChange={handleSeleccionarArchivos}
        />
        <input
          ref={inputPdfsRef}
          type="file"
          accept="application/pdf"
          multiple
          style={{ display: 'none' }}
          onChange={handleSeleccionarArchivos}
        />

        <div className="buzon-adjuntos-botones">
          <button
            type="button"
            className="buzon-adjunto-btn-upload"
            onClick={() => inputFotosRef.current?.click()}
            disabled={totalImagenes >= REGLA_BUZON.maxImagenes || guardando}
          >
            <span className="icono" aria-hidden>📷</span>
            <span>Foto / Galería</span>
            <small style={{ color: totalImagenes >= REGLA_BUZON.maxImagenes ? 'var(--danger)' : 'var(--text-muted)' }}>
              ({totalImagenes}/{REGLA_BUZON.maxImagenes})
            </small>
          </button>

          <button
            type="button"
            className="buzon-adjunto-btn-upload"
            onClick={() => inputPdfsRef.current?.click()}
            disabled={totalPdfs >= REGLA_BUZON.maxPdfs || guardando}
          >
            <span className="icono" aria-hidden>📄</span>
            <span>Documento PDF</span>
            <small style={{ color: totalPdfs >= REGLA_BUZON.maxPdfs ? 'var(--danger)' : 'var(--text-muted)' }}>
              ({totalPdfs}/{REGLA_BUZON.maxPdfs})
            </small>
          </button>
        </div>

        {totalSoportes === 0 && (
          <small className="hint" style={{ color: 'var(--danger)', display: 'block', marginBottom: '0.4rem' }}>
            {esEdicion
              ? 'Quitaste los soportes anteriores: sube al menos una foto o un PDF nuevo para guardar.'
              : 'Agrega al menos una foto o un PDF de la factura.'}
          </small>
        )}

        {(adjuntosConservados.length > 0 || previews.length > 0) && (
          <div className="buzon-thumbs-grid">
            {adjuntosConservados.map((adj) => {
              const url = urlsExistentes[adj.path];
              const nombre = adj.nombreOriginal || adj.nombre || 'Soporte';
              const esImg = adj.tipo === 'imagen';
              return (
                <div key={adj.id} className="buzon-thumb-item">
                  <button
                    type="button"
                    className="buzon-thumb-link"
                    title={`Ver ${nombre}`}
                    onClick={() => abrirSoporteExistente(adj)}
                  >
                    {esImg && url ? (
                      <img src={url} alt={nombre} />
                    ) : (
                      <div className="buzon-thumb-pdf">
                        <span aria-hidden>{esImg ? '🖼' : '📄'}</span>
                        <small>{nombre}</small>
                      </div>
                    )}
                  </button>
                  <button
                    type="button"
                    className="buzon-thumb-del"
                    onClick={() => quitarAdjuntoExistente(adj.id)}
                    title={`Quitar ${nombre}`}
                    disabled={guardando}
                  >
                    ✕
                  </button>
                </div>
              );
            })}

            {previews.map((item, idx) => (
              <div key={item.id} className="buzon-thumb-item">
                {item.tipo === 'imagen' ? (
                  <img src={item.url} alt={item.file.name} />
                ) : (
                  <div className="buzon-thumb-pdf">
                    <span aria-hidden>📄</span>
                    <small>{item.file.name}</small>
                  </div>
                )}
                {esEdicion && <span className="buzon-thumb-badge">Nuevo</span>}
                <button
                  type="button"
                  className="buzon-thumb-del"
                  onClick={() => quitarArchivo(idx)}
                  title="Quitar soporte"
                  disabled={guardando}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Botones en línea (solo cuando el formulario no vive dentro de un Modal con su propio footer) */}
      {(!esEdicion || !props.formId) && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '0.6rem', marginTop: '0.5rem' }}>
          <button
            type="button"
            className="btn"
            style={{ minHeight: '62px', fontSize: '1.05rem' }}
            onClick={props.onCancelar}
            disabled={guardando}
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="btn primario surt-guardar"
            disabled={guardando || totalSoportes === 0}
            title={totalSoportes === 0 ? 'Agrega al menos un soporte (foto o PDF)' : undefined}
          >
            {guardando
              ? progresoMsg || (esEdicion ? 'Guardando corrección…' : 'Guardando…')
              : esEdicion
                ? '💾 Guardar corrección'
                : '💾 Guardar y Enviar'}
          </button>
        </div>
      )}
    </form>
  );
}
