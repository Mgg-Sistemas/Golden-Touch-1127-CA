import { quienSync } from '@/shared/lib/directorioUsuarios';
import { Quien } from '@/shared/ui/Quien';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Modal } from '@/shared/ui/Modal';
import { EmptyState } from '@/shared/ui/EmptyState';
import { FechaInput } from '@/shared/ui/FechaInput';
import { ConfirmDialog } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { notify } from '@/shared/lib/notify';
import { money, num, dateTime } from '@/shared/lib/format';
import { useRealtime } from '@/shared/lib/useRealtime';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import { BarChart, type ChartPoint } from '@/shared/ui/Chart';
import type { Producto } from '@/shared/lib/types';
import {
  listViveres, listMovimientosCocina, crearMovimientoCocina, actualizarMovimientoCocina, eliminarMovimientoCocina,
  verificarMovimientoCocina, resumirCocina, TIPOS_COMIDA, labelTipoComida, viveresBajos, alertarViveresBajosACompras,
  type CocinaMovimiento, type CocinaItem, type TipoComida, type ResumenCocina,
} from './cocina.repository';
import { descargarCocinaPdf } from './cocinaPdf';
import { crearAlertaMercado } from './alertasMercado.repository';
import {
  getMercadoActivo, iniciarMercado, computeResumen, cerrarMercado, diasDelCiclo, detalleViverCiclo,
  listMercadosCerrados, listRecepcionesDelCiclo, listRecepcionesEntre, previaCorte, reanclarCorte,
  type Mercado, type ResumenViver, type TotalesMercado, type DetalleViverCiclo, type PreviaCorte,
} from './cocinaMercado.repository';
import { LeyendaCocina } from './LeyendaCocina';
import { avanceCierre, validarCierre } from './mercadoCierre';
import { diaCaracas } from './comidaMovil';
import {
  claveRecepcion, comidasDelCiclo, cortePrevio, instanteAntesDe, motivoCorteValido, MOTIVO_CORTE_MIN, MOTIVO_CORTE_SUGERIDO,
  type RecepcionCiclo,
} from './mercadoCorte';
import { EcuacionMercado, SelectorVista, TablaDisponible } from './PanelMercado';
import { MovimientosInventario } from './MovimientosInventario';
import { diferenciasPorViver, explicarDiferencia, guardarVista, vistaGuardada, type VistaMercado } from './mercadoPanel';
import { descargarCocinaCierrePdf } from './cocinaCierrePdf';
import { enviarCierreCocinaPorCorreo } from './enviarCierreCocina';
import { MercadosHistoricoModal } from './MercadosHistoricoModal';
import { ControlDistribucionModal } from './ControlDistribucionModal';
import { DistribucionPanel } from './DistribucionPanel';
import { avisoFueraDelCiclo, fueraDelCiclo } from './fechaComida';
import { AdjuntosSalida, SelectorAdjuntos } from '@/modules/salidas/AdjuntosSalida';
import { adjuntosMercado, MODULO_LISTA_MERCADO, REGLA_LISTA_MERCADO } from './listaMercado';
import { adjuntosCocina, MODULO_ADJUNTO_COCINA } from './adjuntosCocina.repository';
import { CategoriasCocinaModal } from './CategoriasCocinaModal';
import { ReporteDinamicoGenericoModal } from '@/shared/ui/ReporteDinamicoGenericoModal';
import { CONFIG_REPORTE_COCINA } from './cocinaReporteDinamico';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { norm } from '@/shared/lib/texto';
import { disponibleParaConsumo, mensajeExcedeStock, superaStock, viveresConsumibles } from './consumoStock';
import { buscarComidas } from './buscarComidas';

/** Opciones del selector de tipo de movimiento: «Todos» + cada comida. */
const OPCIONES_TIPO = [
  { value: '', label: 'Todos los tipos' },
  ...TIPOS_COMIDA.map((t) => ({ value: t.value, label: `${t.icono} ${t.label}` })),
];
/**
 * «Hoy» en la zona de la empresa (America/Caracas, UTC−4).
 *
 * GT-INT-07 · Antes era `toISOString()`, que da el día en UTC, mientras el
 * formulario etiquetaba con la fecha local. Resultado: toda comida servida
 * después de las 20:00 se corría un día. La cena del 2 a las 21:00 se guardaba
 * como día 2 (bien) pero el botón «Hoy» del resumen ya pedía el 3, así que no
 * aparecía en el total de su propio día. Mismo criterio que `hoyVE()` en
 * acopio/caja.repository.ts.
 */
function hoyISO(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}
/** En el selector del corte: marca una compra del ciclo anterior (rehace el corte en vez de abrir otro mercado). */
const PREFIJO_PREVIA = 'previa|';
/** YYYY-MM-DD → DD-MM-AAAA (para etiquetas legibles). */
function dmy(iso: string): string { const p = iso.split('-'); return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : iso; }
function inicioSemana(iso: string): string {
  const d = new Date(`${iso}T00:00:00`); const dow = (d.getDay() + 6) % 7; d.setDate(d.getDate() - dow); return d.toISOString().slice(0, 10);
}
function inicioMes(iso: string): string { return `${iso.slice(0, 7)}-01`; }

/** Módulo Cocina. Un rol solo teléfono no llega aquí: RequireModule lo manda a su pantalla. */
export function CocinaPage() {
  const { appUser, can, isAdmin, puedeVista } = usePermissions();
  const actor = appUser?.email ?? 'sistema';
  const actorName = appUser?.nombre ?? null;
  const canWrite = isAdmin || can('cocina', 'escritura');

  const [movs, setMovs] = useState<CocinaMovimiento[]>([]);
  const [viveres, setViveres] = useState<Producto[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<'none' | 'add' | 'resumen' | 'alerta' | 'historico' | 'control' | 'categorias' | 'dinamico'>('none');
  const [editando, setEditando] = useState<CocinaMovimiento | null>(null);
  const [aEliminar, setAEliminar] = useState<CocinaMovimiento | null>(null);
  // Cuántas fotos tiene cada comida (las que se sacan desde la vista de teléfono).
  const [fotos, setFotos] = useState<Map<string, number>>(new Map());
  const [notaAlerta, setNotaAlerta] = useState('');
  const [enviandoAlerta, setEnviandoAlerta] = useState(false);
  // Ciclo de mercado (cierre manual): mercado abierto + su resumen (disponible/consumo/queda).
  const [mercado, setMercado] = useState<Mercado | null>(null);
  const [resMercado, setResMercado] = useState<ResumenViver[]>([]);
  const [totMercado, setTotMercado] = useState<TotalesMercado | null>(null);
  const [detalleViver, setDetalleViver] = useState<{ item: ResumenViver; det: DetalleViverCiclo } | null>(null);
  const [cargandoDetalle, setCargandoDetalle] = useState(false);
  // El diálogo de cierre se ata al mercado para el que se abrió, como el de descarte: si otra
  // persona lo cierra o descarta mientras tanto, no reaparece para el mercado siguiente.
  const [cerrandoId, setCerrandoId] = useState<string | null>(null);
  const [cerrando, setCerrando] = useState(false);
  // La fecha del cierre (27/10/2026): por defecto hoy. Es el fin del mercado que cierra y
  // el inicio del siguiente. El mercado no tiene fin hasta que se cierra.
  const [fechaCierre, setFechaCierre] = useState(hoyISO);
  const [emailCierre, setEmailCierre] = useState('');
  // Lista física (en papel) del mercado nuevo: hasta 4 fotos o 1 PDF, se sube al abrirlo.
  const [listaNueva, setListaNueva] = useState<File[]>([]);
  // Corte de inventario (01/10/2026): cierra el ciclo, arranca el nuevo con el stock real y
  // deja los anteriores en el histórico mostrando solo las entradas. Se ata al mercado para
  // el que se abrió, como el cierre.
  const [corteId, setCorteId] = useState<string | null>(null);
  const [motivoCorte, setMotivoCorte] = useState(MOTIVO_CORTE_SUGERIDO);
  const [cortando, setCortando] = useState(false);
  // Metodología del corte: el saldo que estaba es el inicio del mercado nuevo, más lo nuevo.
  // «Lo nuevo» es una compra recibida en el ciclo: se elige cuál (viene marcada la última).
  const [recepciones, setRecepciones] = useState<RecepcionCiclo[]>([]);
  // Si el mercado en curso nació de un corte «en el instante», se puede rehacer eligiendo
  // la compra que ya había entrado: estas son las del ciclo que cerró ese corte.
  const [anteriorCorte, setAnteriorCorte] = useState<Mercado | null>(null);
  const [recPrevias, setRecPrevias] = useState<RecepcionCiclo[]>([]);
  const [recSel, setRecSel] = useState('');
  const [previa, setPrevia] = useState<PreviaCorte | null>(null);
  const [errorPrevia, setErrorPrevia] = useState<string | null>(null);
  // Al entrar se ven las comidas del mercado en curso; las anteriores quedan a un clic.
  const [verAnteriores, setVerAnteriores] = useState(false);
  // El modal se ata al mercado que se estaba descartando, no a un booleano: si otra
  // persona lo descarta primero y después se inicia uno nuevo, el modal no reaparece
  // solo para el mercado nuevo.
  const [iniciando, setIniciando] = useState(false);
  const [errorMercado, setErrorMercado] = useState<string | null>(null);
  // Error de la carga general (comidas y víveres). Sin esto, si fallaba la primera carga, con
  // la vista «Disponible» la pantalla quedaba en «Cargando…» para siempre.
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  // true recién cuando la lectura del mercado salió bien. Sin esto, si fallaba otra
  // lectura previa (las comidas), la pantalla decía «No hay un mercado abierto» sin
  // haberlo consultado.
  const [mercadoLeido, setMercadoLeido] = useState(false);
  // Panel por capas, como MGG: qué se mira (se recuerda en el navegador), el filtro de
  // víveres que no cuadran y el aviso de víveres bajos plegado a una línea.
  const [vista, setVista] = useState<VistaMercado>(() => vistaGuardada());
  const [soloDif, setSoloDif] = useState(false);
  const [verBajos, setVerBajos] = useState(false);
  // Sube en cada recarga (y con Realtime): la tabla de entradas y salidas lee el kardex
  // por su cuenta y así se entera de un movimiento nuevo sin recargar la pantalla.
  const [recarga, setRecarga] = useState(0);
  function elegirVista(v: VistaMercado) { setVista(v); guardarVista(v); }

  async function enviarAlertaMercado() {
    setEnviandoAlerta(true);
    try {
      await crearAlertaMercado({ nota: notaAlerta || null, actor, actorName });
      notify('Alerta enviada a Compras: hay que restablecer el mercado', 'success', { link: '#/app/pedidos' });
      setNotaAlerta('');
      setModal('none');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo enviar la alerta', 'error');
    } finally {
      setEnviandoAlerta(false);
    }
  }

  // Filtros de la tabla.
  const [fDesde, setFDesde] = useState('');
  const [fHasta, setFHasta] = useState('');
  const [fTipo, setFTipo] = useState<TipoComida | ''>('');
  const [fBuscar, setFBuscar] = useState('');

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const [m, v] = await Promise.all([
        // El tipo se filtra en la pantalla (buscarComidas): cambiarlo no vuelve a leer la base.
        listMovimientosCocina({ desde: fDesde || undefined, hasta: fHasta || undefined }),
        listViveres().catch(() => [] as Producto[]),
      ]);
      setMovs(m); setViveres(v); setErrorCarga(null);
      // El 📎 de cada comida. Es adorno: si falla, la tabla se muestra igual.
      void adjuntosCocina.contar(MODULO_ADJUNTO_COCINA, m.map((x) => x.id)).then(setFotos).catch(() => {});
      // La tabla ya tiene lo suyo: se suelta Aquí y no al final. Antes el mismo
      // `loading` tapaba también la lectura del mercado y su resumen, que es lo
      // lento, así que quedaba un rato largo con las tarjetas llenas de números
      // y la tabla diciendo «Cargando…» — la misma pantalla contando dos cosas
      // distintas. El panel del mercado tiene su propio `mercadoLeido`.
      setLoading(false);
      // Ciclo de mercado: lee el mercado abierto y calcula su resumen (saldo inicial +
      // entradas = disponible; consumo; lo que queda).
      //
      // La pantalla ya NO crea el mercado sola. Antes, en cada carga con permiso de
      // escritura, si no encontraba uno abierto lo insertaba: un mercado descartado
      // reaparecía abierto en la carga siguiente sin que nadie lo decidiera. Ahora, sin
      // mercado abierto, se ofrece «Iniciar mercado» y lo abre una persona.
      try {
        const mk = await getMercadoActivo();
        // El resumen se calcula ANTES de mostrar el mercado: si no, el panel pintaba ceros y
        // «Sin víveres» mientras tanto.
        const res = mk ? await computeResumen(mk, v) : null;
        setMercado(mk);
        setResMercado(res?.items ?? []); setTotMercado(res?.totales ?? null);
        setMercadoLeido(true);
        setErrorMercado(null);
      } catch (e) {
        // No bloquea la vista de cocina, pero tampoco se calla: un error de lectura no
        // puede verse igual que «no hay mercado» y ofrecer iniciar uno encima.
        setErrorMercado(e instanceof Error ? e.message : 'No se pudo leer el mercado');
      }
      // Aviso automático a los Analistas de Compras si hay víveres al 20% o menos de su
      // mínimo (best-effort, con dedup para no repetir). Se evalúa en cada carga/refresh,
      // incluido después de registrar una comida (que baja el stock).
      void alertarViveresBajosACompras(v);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'No se pudo cargar Cocina';
      setErrorCarga(msg);
      toast(msg, 'error');
    } finally { setLoading(false); }
  }, [fDesde, fHasta]);

  useEffect(() => { void cargar(); }, [cargar]);
  useEffect(() => { setRecarga((v) => v + 1); }, [cargar]);
  // `productos`: al desactivar uno en Inventario sale de las listas sin recargar (no mueve existencias).
  useRealtime(['cocina_movimientos', 'movimientos', 'existencias', 'productos', 'cocina_mercados', 'cocina_adjuntos', 'cocina_categorias'], () => { void cargar(); setRecarga((v) => v + 1); });

  // Búsqueda general (cliente): código, tipo, nota, fecha/hora, productos.
  // Sin filtro de fechas se parte del mercado en curso (01/10/2026): las comidas de los
  // ciclos anteriores no se borran, quedan detrás de «Ver también las anteriores».
  const soloCiclo = !!mercado && !verAnteriores && !fDesde && !fHasta;
  const movsBase = useMemo(
    () => (soloCiclo && mercado ? comidasDelCiclo(movs, mercado.inicio_at) : movs),
    [soloCiclo, mercado, movs],
  );
  const anteriores = useMemo(
    () => (mercado ? movs.length - comidasDelCiclo(movs, mercado.inicio_at).length : 0),
    [mercado, movs],
  );
  // Tipo de movimiento + búsqueda por todo lo que tiene la comida (víver, categoría, quién,
  // fecha, nota, código, cantidades, platos…), sin acentos y con varias palabras (09/10/2026).
  const categoriaDe = useMemo(() => {
    const m = new Map(viveres.map((p) => [p.id, p.categoria ?? null]));
    return (id: string) => m.get(id) ?? null;
  }, [viveres]);
  const movsFiltrados = useMemo(
    () => buscarComidas(movsBase, { tipo: fTipo, texto: fBuscar }, { rotuloTipo: labelTipoComida, categoriaDe, fechaVisible: dateTime }),
    [movsBase, fTipo, fBuscar, categoriaDe],
  );

  // KPIs sincronizados con lo que muestra la tabla (mismos filtros: fecha, tipo y búsqueda).
  // Antes eran «de hoy» y no reflejaban un movimiento cargado con fecha de servicio desfasada.
  const resFiltrado = useMemo(() => resumirCocina(movsFiltrados), [movsFiltrados]);
  // Etiqueta del período que resumen las tarjetas (según los filtros de fecha).
  const notaPeriodo = fDesde && fHasta
    ? (fDesde === fHasta ? (fDesde === hoyISO() ? 'hoy' : dmy(fDesde)) : `${dmy(fDesde)} – ${dmy(fHasta)}`)
    : fDesde ? `desde ${dmy(fDesde)}` : fHasta ? `hasta ${dmy(fHasta)}` : soloCiclo ? 'mercado en curso' : 'todo el registro';
  // Víveres al 20% o menos de su mínimo (se avisa a Compras y se muestra aquí).
  const bajos = useMemo(() => viveresBajos(viveres), [viveres]);

  /** La analista revisa lo cargado (sobre todo desde el teléfono) y lo deja marcado. */
  async function alternarVerificada(m: CocinaMovimiento) {
    try {
      await verificarMovimientoCocina(m.id, !m.verificado_at, actorName ?? actor);
      toast(m.verificado_at ? 'Se quitó la marca de verificada' : `${m.codigo ?? 'Comida'} verificada`, 'success');
      await cargar();
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo marcar', 'error'); }
  }

  async function confirmarEliminar(m: CocinaMovimiento) {
    try {
      const r = await eliminarMovimientoCocina(m.id, actor, actorName);
      toast(r.borrada ? 'Movimiento eliminado · los víveres se devolvieron al inventario' : 'Ese movimiento ya lo había eliminado otra persona', r.borrada ? 'success' : 'info');
      await cargar();
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo eliminar', 'error'); }
    finally { setAEliminar(null); }
  }


  // Contador del ciclo (qué día va). Sin plazo: el mercado llega hasta hoy mientras no se cierre.
  const ciclo = useMemo(() => (mercado ? diasDelCiclo(mercado) : null), [mercado]);
  // Qué dice la fecha de cierre elegida, antes de confirmar.
  const errorFechaCierre = useMemo(() => {
    if (!mercado || !cerrandoId) return null;
    const v = validarCierre(fechaCierre, mercado.inicio_at);
    return 'error' in v ? v.error : null;
  }, [mercado, cerrandoId, fechaCierre]);
  // Qué se lleva el ciclo nuevo: es la cifra que hace entendible que no se descarta nada.
  const avance = useMemo(() => avanceCierre(resMercado), [resMercado]);

  // Víveres cuya cuenta del ciclo no da lo que hay en el inventario (para el detalle).
  const difPorProducto = useMemo(
    () => new Map(diferenciasPorViver(resMercado).map((d) => [d.producto_id, d] as const)),
    [resMercado],
  );
  // Del aviso a los víveres concretos: enciende el filtro y, si hacía falta, cambia a la
  // vista que tiene la tabla. Solo cambiar de vista dejaba buscándolos a ojo.
  function alternarSoloDif(activar: boolean) {
    setSoloDif(activar);
    if (activar && vista === 'movimientos') elegirVista('disponible');
  }
  const verDistribucion = !!mercado && vista === 'distribucion';
  const verDisponible = !!mercado && vista !== 'movimientos' && !verDistribucion;
  // Sin mercado no hay tabla de víveres ni selector: las comidas quedan siempre a la vista.
  const verMovimientos = !verDistribucion
    && (vista !== 'disponible' || (!mercado && (mercadoLeido || !!errorMercado)));

  // Detalle de un víver del ciclo (lo que quedó + la nueva entrada + los consumos).
  async function abrirDetalleViver(item: ResumenViver) {
    if (!mercado) return;
    setCargandoDetalle(true);
    setDetalleViver({ item, det: { entradas: [], consumos: [], mermas: [] } });
    try {
      const det = await detalleViverCiclo(mercado, item.producto_id);
      setDetalleViver({ item, det });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo cargar el detalle', 'error');
      setDetalleViver(null);
    } finally { setCargandoDetalle(false); }
  }

  // Cierre del mercado: cierra el ciclo EN LA FECHA ELEGIDA (por defecto hoy), genera el PDF
  // (siempre) y abre el siguiente con el saldo, arrancando en esa misma fecha. El correo es
  // OPCIONAL: solo se envía si se cargó al menos un destinatario.
  async function ejecutarCierre() {
    if (!mercado) return;
    if (errorFechaCierre) { toast(errorFechaCierre, 'error'); return; }
    setCerrando(true);
    try {
      const cerrado = await cerrarMercado(mercado, actor, null, null, fechaCierre);
      // La lista física va al mercado que se acaba de abrir. Si falla, el cierre ya está
      // hecho: se avisa y se puede subir después desde el panel del mercado.
      if (listaNueva.length) {
        const nuevo = await getMercadoActivo().catch(() => null);
        if (nuevo) {
          const r = await adjuntosMercado.subir(MODULO_LISTA_MERCADO, nuevo.id, listaNueva, actor);
          for (const f of r.fallos) toast(`Lista del mercado: ${f}`, 'error');
        } else toast('El mercado se cerró, pero la lista no se pudo subir: súbela desde el panel del mercado nuevo.', 'error');
      }
      await descargarCocinaCierrePdf(cerrado);
      const destinos = emailCierre.split(/[;,]/).map((s) => s.trim()).filter(Boolean);
      if (destinos.length) {
        const { destinatarios } = await enviarCierreCocinaPorCorreo(cerrado, destinos);
        toast(`Mercado ${cerrado.numero ?? ''} cerrado · PDF generado y enviado a ${destinatarios.join(', ') || 'los destinatarios'}`, 'success');
      } else {
        toast(`Mercado ${cerrado.numero ?? ''} cerrado · reporte PDF generado`, 'success');
      }
      notify(`Cierre de mercado ${cerrado.numero ?? ''} · el nuevo ciclo arranca con lo que quedó`, 'success', { link: '#/app/cocina' });
      setCerrandoId(null); setEmailCierre(''); setListaNueva([]);
      await cargar();
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo cerrar el mercado', 'error'); }
    finally { setCerrando(false); }
  }

  // Al abrir el diálogo del corte se buscan las compras recibidas en el ciclo. Si el mercado
  // nació de un corte «en el instante», también las del ciclo anterior (para rehacerlo).
  useEffect(() => {
    if (!corteId || !mercado || mercado.id !== corteId) return;
    let vigente = true;
    setRecepciones([]); setRecPrevias([]); setAnteriorCorte(null); setRecSel(''); setPrevia(null); setErrorPrevia(null);
    (async () => {
      const [propias, cerrados] = await Promise.all([listRecepcionesDelCiclo(mercado), listMercadosCerrados()]);
      const anterior = cortePrevio(mercado, cerrados);
      const previas = anterior ? await listRecepcionesEntre(anterior.inicio_at, mercado.inicio_at) : [];
      if (!vigente) return;
      setRecepciones(propias); setAnteriorCorte(anterior); setRecPrevias(previas);
      setRecSel(propias[0] ? claveRecepcion(propias[0]) : previas[0] ? `${PREFIJO_PREVIA}${claveRecepcion(previas[0])}` : '');
    })().catch((e) => { if (vigente) setErrorPrevia(e instanceof Error ? e.message : 'No se pudieron leer las compras del ciclo'); });
    return () => { vigente = false; };
    // Solo al abrir: el mercado cambia de referencia con cada recarga de Realtime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [corteId]);
  // La compra elegida. Si es del ciclo anterior, el corte se REHACE en vez de abrir otro mercado.
  const rehacer = recSel.startsWith(PREFIJO_PREVIA);
  const recElegida = useMemo(() => {
    const clave = rehacer ? recSel.slice(PREFIJO_PREVIA.length) : recSel;
    return (rehacer ? recPrevias : recepciones).find((r) => claveRecepcion(r) === clave) ?? null;
  }, [recepciones, recPrevias, recSel, rehacer]);
  const inicioNuevo = recElegida ? instanteAntesDe(recElegida.desde) : null;
  // La cuenta con la que arrancaría el mercado nuevo, según la compra elegida.
  useEffect(() => {
    if (!corteId) return;
    let vigente = true;
    setPrevia(null); setErrorPrevia(null);
    previaCorte(inicioNuevo)
      .then((p) => { if (vigente) setPrevia(p); })
      .catch((e) => { if (vigente) setErrorPrevia(e instanceof Error ? e.message : 'No se pudo calcular la cuenta del corte'); });
    return () => { vigente = false; };
  }, [corteId, inicioNuevo, recarga]);

  // Corte de mercado: es un cierre que además deja los ciclos anteriores mostrando solo
  // sus entradas. El saldo que estaba es el inicio del mercado nuevo, más lo nuevo.
  async function ejecutarCorte() {
    if (!mercado) return;
    setCortando(true);
    try {
      if (rehacer) {
        // El mercado en curso ya nació de un corte: se le aplica la metodología moviendo su
        // inicio a cuando entró la compra. No se abre otro mercado.
        if (!anteriorCorte || !inicioNuevo || !recElegida) return;
        const m = await reanclarCorte(mercado, anteriorCorte, inicioNuevo, recElegida.ref);
        toast(`Listo · ${m.numero ?? 'el mercado'} arranca con el saldo que había al entrar ${recElegida.ref}, más lo nuevo`, 'success');
      } else {
        if (!motivoCorteValido(motivoCorte)) return;
        const cerrado = await cerrarMercado(mercado, actor, null, {
          motivo: motivoCorte, porNombre: actorName, inicioNuevo, mercadoRef: recElegida?.ref ?? null,
        });
        toast(`Corte hecho · ${cerrado.numero ?? 'el mercado'} pasó al histórico (solo entradas) y el nuevo arranca con el saldo que había${recElegida ? ' más lo nuevo' : ''}`, 'success');
      }
      setSoloDif(false); setVerAnteriores(false);
      notify('Corte de mercado en Cocina · el saldo que estaba es el inicio del mercado nuevo, más lo nuevo', 'success', { link: '#/app/cocina' });
      setCorteId(null); setMotivoCorte(MOTIVO_CORTE_SUGERIDO);
      await cargar();
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo hacer el corte', 'error'); }
    finally { setCortando(false); }
  }

  // Inicio del mercado: lo decide una persona. La foto del stock se toma en este instante.
  async function iniciar() {
    setIniciando(true);
    try {
      const nuevo = await iniciarMercado();
      setSoloDif(false);
      notify(`Mercado ${nuevo.numero ?? ''} iniciado · empieza ${dateTime(nuevo.inicio_at)}`, 'success', { link: '#/app/cocina' });
      await cargar();
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo iniciar el mercado', 'error'); }
    finally { setIniciando(false); }
  }

  return (
    <div className="page">
      <div className="page-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ margin: 0 }}>🍽 Control de Alimentación (Cocina)</h1>
          <p className="muted hint" style={{ margin: '.25rem 0 0' }}>Consumo de víveres por comida (desayuno, almuerzo, cena), con platos y costo del inventario.</p>
        </div>
        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          {/* El contador del ciclo, «Cerrar» y «Descartar» van en el panel del mercado, como
              en MGG: la cabecera queda para lo que se hace todos los días. */}
          {puedeVista('comidas') && <Link to="/app/cocina/telefono" className="btn btn-ghost" title="La pantalla para cargar las comidas desde el celular, con botones grandes">📱 Vista teléfono</Link>}
          <button className="btn btn-ghost" onClick={() => setModal('resumen')}>📊 Consumo / Resumen</button>
          <button className="btn btn-ghost" onClick={() => setModal('dinamico')}>📊 Reporte dinámico</button>
          <button className="btn btn-ghost" onClick={() => setModal('control')} title="Control diario por producto con lote óptimo de compra (EOQ) y punto de reorden">📋 Control de distribución</button>
          <button className="btn btn-ghost" onClick={() => setModal('historico')} title="Ver los mercados ya cerrados: visualizar, editar y sacar reportes">🗂 Mercados cerrados</button>
          <button className="btn btn-ghost" onClick={() => setModal('categorias')} title="Qué categorías del inventario entran a Cocina (comida o limpieza)">⚙ Categorías de cocina</button>
          {canWrite && <button className="btn btn-warning" onClick={() => setModal('alerta')} title="Avisar a Compras que hay que montar el mercado">🔔 Alerta a Restablecer</button>}
          {canWrite && <button className="btn btn-primary" onClick={() => setModal('add')}>➕ Añadir Movimiento</button>}
        </div>
      </div>

      {/* Sin mercado abierto: lo inicia una persona. La pantalla ya no lo crea sola
          (ver iniciarMercado), así que este es el único camino para abrir uno. */}
      {/* No depende de `loading`: cada evento de tiempo real recarga, y la tarjeta se
          desmontaba y plegaba la leyenda. */}
      {mercadoLeido && !mercado && !errorMercado && (
        <div className="card" style={{ marginBottom: '1rem', borderColor: 'var(--brand, #ff8a00)' }}>
          <div className="card-title"><span>🛒 Iniciar mercado</span></div>
          <p className="hint muted" style={{ marginTop: 0 }}>
            Todavía no hay un mercado activo. El mercado empieza en el <strong>instante exacto en que presiones «Iniciar mercado ahora»</strong>:
            el <strong>stock de víveres de ese momento</strong> es el saldo inicial, y solo cuentan las entradas y comidas registradas desde ahí.
            <strong>No tiene fecha de fin</strong>: sigue abierto, y su libro llega hasta hoy, hasta que alguien lo <strong>cierre</strong> con «Cerrar mercado» (se elige la fecha del cierre), con PDF y el stock de ese momento como saldo del siguiente.
          </p>
          {/* Sin fecha para elegir (decisión del usuario, 14/09/2026 16:54): el inicio es el
              instante del clic, y lo movido antes queda dentro del saldo inicial. */}
          {canWrite ? (
            <button className="btn btn-primary" onClick={() => void iniciar()} disabled={iniciando}>
              {iniciando ? 'Iniciando…' : '🛒 Iniciar mercado ahora'}
            </button>
          ) : <p className="muted" style={{ margin: 0 }}>No tienes permiso para iniciar el mercado.</p>}
          <p className="muted" style={{ fontSize: '.8rem', margin: '.5rem 0 0' }}>
            Mientras no haya mercado, las comidas se registran y descuentan stock igual, pero no entran en ningún ciclo. Carga las comidas atrasadas antes de iniciarlo: lo registrado antes del clic queda dentro del saldo inicial.
          </p>
          <LeyendaCocina />
        </div>
      )}
      {errorMercado && (
        <div className="card" style={{ marginBottom: '1rem', borderColor: 'var(--danger)' }}>
          <strong>No se pudo leer el mercado de cocina.</strong> <span className="muted">{errorMercado}</span>
          <div style={{ marginTop: '.5rem' }}><button className="btn btn-sm btn-ghost" onClick={() => void cargar()}>↻ Reintentar</button></div>
        </div>
      )}

      {/* ── CAPA 1 · La ecuación del ciclo (portado de MGG) ───────────────────
          Los cinco números del ciclo, lo que costó el plato y, solo si no cuadra, el
          contraste con el inventario. Reemplaza al contador de la cabecera. */}
      {mercado && (
        <EcuacionMercado mercado={mercado} items={resMercado} platos={totMercado?.platos ?? null}
          consumoValor={totMercado?.consumo_valor ?? 0} ciclo={ciclo} soloDif={soloDif} onSoloDif={alternarSoloDif} />
      )}

      {/* Aviso de víveres bajos (20% o menos del mínimo): también se notifica a Compras.
          Plegado a una línea: el aviso y la cuenta quedan a la vista; la lista, a un clic. */}
      {bajos.length > 0 && (
        <div className="card" style={{ borderColor: 'var(--warning)', marginBottom: '.7rem', padding: '.55rem .8rem', fontSize: '.83rem' }}>
          🥫 <strong className="mono">{num(bajos.length)}</strong> {bajos.length === 1 ? 'víver' : 'víveres'} para reponer
          <span className="muted"> · 20% o menos del mínimo · avisado a Compras</span>
          <button className="btn btn-sm btn-ghost" style={{ marginLeft: '.4rem' }} aria-expanded={verBajos} onClick={() => setVerBajos((v) => !v)}>
            {verBajos ? 'ocultar' : 'ver cuáles'}
          </button>
          {verBajos && (
            <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', marginTop: '.5rem' }}>
              {bajos.map((p) => (
                <span key={p.id} className="btn btn-sm btn-ghost" style={{ cursor: 'default' }}
                  title={`Stock ${num(Number(p.stock))} · mínimo ${num(Number(p.stock_min))} · umbral 20% = ${num(Number(p.stock_min) * 0.2)}`}>
                  {p.nombre} · {num(Number(p.stock))} {p.unidad ?? ''}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── CAPA 2 · Qué se quiere mirar ── */}
      {mercado && <SelectorVista vista={vista} onElegir={elegirVista} />}

      {/* ── CAPA 3 · Distribución (EOQ) ── */}
      {verDistribucion && mercado && (
        <DistribucionPanel inicioCiclo={mercado.inicio_at} saldoCiclo={mercado.saldo_inicial}
          onAbrirDetalle={() => setModal('control')} />
      )}

      {/* Cerrar, al lado del panel. El cierre es MANUAL (27/10/2026): el mercado no tiene
          fin hasta que una persona lo cierra, eligiendo la fecha (por defecto hoy). Ya no hay
          «día 21» ni cierre anticipado. Descartar se quitó el 28/09/2026: el cierre NO
          descarta lo que hay, lo pasa al ciclo siguiente. */}
      {canWrite && mercado && (
        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '.8rem' }}>
          <button className="btn btn-primary"
            onClick={() => { setFechaCierre(hoyISO()); setCerrandoId(mercado.id); }}
            title="Cerrar el mercado en la fecha que elijas (por defecto hoy): guarda sus movimientos en el histórico, genera el reporte y arranca el siguiente en esa fecha con lo que quedó en la despensa">
            🧾 Cerrar mercado{ciclo ? ` (día ${ciclo.dia})` : ''} — el saldo pasa al siguiente
          </button>
          {/* Corte de inventario (01/10/2026): partir del stock real y dejar lo anterior en
              el histórico mostrando solo las entradas. */}
          <button className="btn btn-ghost" style={{ borderStyle: 'dashed' }}
            onClick={() => { setMotivoCorte(MOTIVO_CORTE_SUGERIDO); setCorteId(mercado.id); }}
            title="Corte de mercado: el saldo que estaba es el inicio del mercado nuevo, más lo que entró. Los ciclos anteriores quedan en el histórico mostrando solo las entradas">
            ✂ Corte: saldo anterior + mercado nuevo
          </button>
        </div>
      )}

      {!mercadoLeido && !errorMercado && errorCarga && (
        <div className="card" style={{ marginBottom: '1rem', borderColor: 'var(--danger)' }}>
          <strong>No se pudo cargar Cocina.</strong> <span className="muted">{errorCarga}</span>
          <div style={{ marginTop: '.5rem' }}><button className="btn btn-sm btn-ghost" onClick={() => void cargar()}>↻ Reintentar</button></div>
        </div>
      )}
      {!mercadoLeido && !errorMercado && !errorCarga && !verMovimientos && (
        <div className="card"><p className="muted" style={{ margin: 0 }}>Cargando…</p></div>
      )}

      {/* ── CAPA 3a · Disponible a consumir ── */}
      {verDisponible && (
        <TablaDisponible items={resMercado} soloDif={soloDif} onSoloDif={setSoloDif} onElegir={(r) => void abrirDetalleViver(r)} />
      )}

      {/* ── CAPA 3b · Movimientos: las comidas registradas, con sus tarjetas y filtros ──
          Las tarjetas resumen lo mismo que muestra la tabla, así que van con ella. */}
      {verMovimientos && (<>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', margin: '0 0 1rem' }}>
        <KpiCard titulo="Platos" valor={num(resFiltrado.platos)} nota={`${resFiltrado.movimientos} movimiento(s) · ${notaPeriodo}`} />
        <KpiCard titulo="Consumo" valor={money(resFiltrado.valorTotal)} nota={`costo de víveres · ${notaPeriodo}`} destacado />
        <KpiCard titulo="Promedio por plato" valor={money(resFiltrado.promedioPorPlato)} nota={notaPeriodo} />
        <KpiCard titulo="Víveres en catálogo" valor={num(viveres.length)} nota="productos disponibles" />
      </div>

      {/* Entradas, salidas y ajustes del inventario en el ciclo (28/09/2026, pedido del
          usuario). Van ANTES de las comidas: primero qué entró y qué salió del almacén,
          después qué se sirvió. Los dos totales de su cabecera son los mismos que las
          tarjetas «+ Entradas» y «− Mermas / salidas» del panel. */}
      {mercado && <MovimientosInventario mercado={mercado} viveres={viveres} recargar={recarga} />}
      {mercado && (
        <AdjuntosSalida repo={adjuntosMercado} modulo={MODULO_LISTA_MERCADO} refId={mercado.id} actor={actor}
          titulo={`📋 Lista física del mercado ${mercado.numero ?? ''}`} regla={REGLA_LISTA_MERCADO} soloLectura={!canWrite} />
      )}

      {/* Filtros de la tabla de comidas */}
      <div className="card" style={{ marginBottom: '1rem' }}>
        <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div className="form-row" style={{ margin: 0 }}>
            <label style={{ fontSize: '.72rem' }}>Desde</label>
            <FechaInput value={fDesde} onChange={setFDesde} />
          </div>
          <div className="form-row" style={{ margin: 0 }}>
            <label style={{ fontSize: '.72rem' }}>Hasta</label>
            <FechaInput value={fHasta} onChange={setFHasta} />
          </div>
          <div className="form-row" style={{ margin: 0, minWidth: 190 }}>
            <label style={{ fontSize: '.72rem' }}>Tipo de movimiento</label>
            <SearchSelect options={OPCIONES_TIPO} value={fTipo} onChange={(v) => setFTipo(v as TipoComida | '')}
              placeholder="Escribe el tipo…" emptyText="Ningún tipo con ese nombre" />
          </div>
          <div className="form-row" style={{ margin: 0, flex: '1 1 260px' }}>
            <label style={{ fontSize: '.72rem' }}>Búsqueda general</label>
            <input className="input" value={fBuscar} onChange={(e) => setFBuscar(e.target.value)}
              placeholder="🔍 producto, categoría, comida, quién, fecha, nota, código, cantidad…"
              title="Busca sin acentos. Con varias palabras, deben aparecer todas (p. ej. «pollo almuerzo ana»)." />
          </div>
          {(fDesde || fHasta || fTipo || fBuscar) && (
            <button className="btn btn-ghost" onClick={() => { setFDesde(''); setFHasta(''); setFTipo(''); setFBuscar(''); }}>✕ Limpiar</button>
          )}
          <button className="btn btn-ghost" style={{ marginLeft: 'auto' }}
            onClick={() => descargarCocinaPdf({ titulo: soloCiclo && mercado ? `Consumo · mercado ${mercado.numero ?? ''} en curso` : tituloRango(fDesde, fHasta), resumen: resumirCocina(movsFiltrados), movs: movsFiltrados }).catch(() => toast('No se pudo generar el PDF', 'error'))}>
            ↓ Reporte PDF
          </button>
        </div>
      </div>

      {/* Se parte del mercado en curso (01/10/2026): las comidas anteriores quedan a un clic. */}
      {mercado && !fDesde && !fHasta && anteriores > 0 && (
        <div className="muted" style={{ fontSize: '.8rem', margin: '-.4rem 0 .8rem' }}>
          {verAnteriores
            ? <>Se muestran <strong>todas</strong> las comidas registradas, también las de mercados anteriores.</>
            : <>Se muestran las comidas del <strong>mercado en curso</strong> (desde {dateTime(mercado.inicio_at)}). Hay {num(anteriores)} de mercados anteriores.</>}
          <button className="btn btn-sm btn-ghost" style={{ marginLeft: '.4rem' }} onClick={() => setVerAnteriores((v) => !v)}>
            {verAnteriores ? 'Solo el mercado en curso' : 'Ver también las anteriores'}
          </button>
        </div>
      )}

      {/* Tabla de comidas servidas, por tipo */}
      {loading ? (
        <div className="card"><p className="muted" style={{ margin: 0 }}>Cargando…</p></div>
      ) : movsFiltrados.length === 0 ? (
        <div className="card"><EmptyState message={soloCiclo && !fTipo && !fBuscar ? 'Todavía no hay comidas registradas en este mercado.' : 'No hay movimientos de cocina con esos filtros.'} icon="🍽" /></div>
      ) : (
        <div className="card">
          <div className="table-wrap">
            <table className="table" style={{ fontSize: '.86rem' }}>
              <thead><tr>
                <th>Código</th><th>Tipo de comida</th><th>Fecha / Hora</th>
                <th style={{ textAlign: 'right' }}>Platos</th><th style={{ textAlign: 'right' }}>Valor</th>
                <th style={{ textAlign: 'right' }}>Prom./plato</th>
                <th>Víveres</th>{canWrite && <th></th>}
              </tr></thead>
              <tbody>
                {movsFiltrados.map((m) => {
                  const tc = TIPOS_COMIDA.find((t) => t.value === m.tipo_comida);
                  return (
                    <tr key={m.id}>
                      <td className="mono">
                        {m.codigo ?? '—'}
                        {m.origen === 'telefono' && <span title="Cargada desde la vista de teléfono"> 📱</span>}
                        {(fotos.get(m.id) ?? 0) > 0 && <span className="muted" title="Fotos de la comida: se ven al editar"> 📎{fotos.get(m.id)}</span>}
                      </td>
                      <td>
                        <span className="badge">{tc?.icono} {labelTipoComida(m.tipo_comida)}</span>
                        {m.verificado_at && <span className="badge success" style={{ marginLeft: '.3rem' }} title={`Verificada por ${quienSync(null, m.verificado_por) || '—'} · ${dateTime(m.verificado_at)}`}>✔ Verificada</span>}
                      </td>
                      <td>
                        {dateTime(m.at)}
                        {m.actor_name ? <div className="muted" style={{ fontSize: '.74rem' }}><Quien nombre={m.actor_name} correo={m.actor} /></div> : null}
                      </td>
                      <td className="mono" style={{ textAlign: 'right' }}>{num(m.platos)}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>{money(Number(m.valor_total))}</td>
                      <td className="mono" style={{ textAlign: 'right', fontWeight: 600 }}>{Number(m.platos) > 0 ? money(Number(m.valor_total) / Number(m.platos)) : '—'}</td>
                      <td className="muted" style={{ fontSize: '.78rem' }}>
                        {(m.items ?? []).map((i) => `${num(i.cantidad)} ${i.nombre}`).join(' · ')}
                        {m.nota ? <div>📝 {m.nota}</div> : null}
                      </td>
                      {canWrite && (
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <button className="btn btn-sm btn-ghost" style={m.verificado_at ? { color: 'var(--success)' } : undefined}
                            title={m.verificado_at ? 'Verificada: toca para quitar la marca' : 'Marcar como verificada (ya la revisaste)'}
                            onClick={() => void alternarVerificada(m)}>{m.verificado_at ? '✔' : '☐'}</button>
                          <button className="btn btn-sm btn-ghost" title="Editar movimiento (tipo, platos, víveres, cantidades, nota, fecha y fotos)" onClick={() => setEditando(m)}>✏</button>
                          <button className="btn btn-sm btn-ghost" style={{ color: 'var(--danger)' }} title="Eliminar" onClick={() => setAEliminar(m)}>🗑</button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot><tr>
                <td colSpan={3} style={{ textAlign: 'right', fontWeight: 700 }}>Total ({movsFiltrados.length})</td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{num(movsFiltrados.reduce((a, m) => a + (Number(m.platos) || 0), 0))}</td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{money(movsFiltrados.reduce((a, m) => a + (Number(m.valor_total) || 0), 0))}</td>
                {(() => {
                  const tp = movsFiltrados.reduce((a, m) => a + (Number(m.platos) || 0), 0);
                  const tv = movsFiltrados.reduce((a, m) => a + (Number(m.valor_total) || 0), 0);
                  return <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{tp > 0 ? money(tv / tp) : '—'}</td>;
                })()}
                <td colSpan={canWrite ? 2 : 1}></td>
              </tr></tfoot>
            </table>
          </div>
        </div>
      )}
      </>)}

      {/* Va al pie y cerrada: las mismas preguntas vuelven cada ciclo (portado de MGG). */}
      {mercado && <LeyendaCocina />}

      {modal === 'add' && (
        <AddMovimientoModal viveres={viveres} actor={actor} actorName={actorName} mercado={mercado}
          onClose={() => setModal('none')} onSaved={async () => { setModal('none'); await cargar(); }} />
      )}
      {editando && (
        <AddMovimientoModal viveres={viveres} actor={actor} actorName={actorName} editar={editando} mercado={mercado}
          onClose={() => setEditando(null)} onSaved={async () => { setEditando(null); await cargar(); }} />
      )}
      {modal === 'resumen' && (
        <ResumenModal viveres={viveres} onClose={() => setModal('none')} />
      )}
      {modal === 'dinamico' && (
        <ReporteDinamicoGenericoModal
          config={CONFIG_REPORTE_COCINA}
          onClose={() => setModal('none')}
        />
      )}
      {modal === 'control' && <ControlDistribucionModal onClose={() => setModal('none')} />}
      {modal === 'categorias' && (
        <CategoriasCocinaModal canWrite={canWrite} actor={actor} onClose={() => setModal('none')}
          onCambio={() => { void cargar(); setRecarga((v) => v + 1); }} />
      )}
      {modal === 'historico' && (
        <MercadosHistoricoModal canWrite={canWrite} onClose={() => setModal('none')} />
      )}
      {modal === 'alerta' && (
        <Modal title="🔔 Alerta a Restablecer el mercado" size="md" onClose={() => !enviandoAlerta && setModal('none')} footer={
          <>
            <button className="btn btn-ghost" onClick={() => setModal('none')} disabled={enviandoAlerta}>Cancelar</button>
            <button className="btn btn-warning" onClick={() => void enviarAlertaMercado()} disabled={enviandoAlerta}>{enviandoAlerta ? 'Enviando…' : '🔔 Enviar alerta a Compras'}</button>
          </>
        }>
          <p style={{ marginTop: 0 }}>
            Esto le avisa a <strong>Compras</strong> que hay que <strong>montar el mercado</strong>. Aparece como una <strong>tarjeta en Pedidos</strong> para que el analista cree la Solicitud de Pedido de <strong>MERCADO</strong>.
          </p>
          <div className="form-row">
            <label>Nota para Compras <span className="muted">(opcional)</span></label>
            <textarea className="textarea" value={notaAlerta} onChange={(e) => setNotaAlerta(e.target.value)} placeholder="Ej.: falta arroz, pollo y aceite; urge para mañana…" rows={3} />
          </div>
        </Modal>
      )}
      {aEliminar && (
        <ConfirmDialog title="Eliminar movimiento de cocina"
          message={`¿Eliminar ${aEliminar.codigo ?? 'el movimiento'} (${labelTipoComida(aEliminar.tipo_comida)})? Los víveres vuelven al inventario y se borran sus fotos. No se puede deshacer.`}
          confirmText="Eliminar" onCancel={() => setAEliminar(null)} onConfirm={() => confirmarEliminar(aEliminar)} />
      )}

      {/* Detalle de un víver del ciclo: lo que quedó + la nueva entrada + los consumos. */}
      {detalleViver && (
        <Modal title={`Víver · ${detalleViver.item.nombre}`} size="lg" onClose={() => setDetalleViver(null)}
          footer={<button className="btn btn-primary" onClick={() => setDetalleViver(null)}>Cerrar</button>}>
          {/* La cuenta del víver en el orden en que se lee, como el detalle de MGG. */}
          {(() => {
            const it = detalleViver.item;
            const u = it.unidad ?? '';
            const dif = difPorProducto.get(it.producto_id);
            return (
              <div className="card" style={{ margin: '0 0 .8rem', background: 'var(--bg-2)', fontSize: '.9rem' }}>
                <div>Al iniciar el ciclo{mercado ? <> (<strong>{dateTime(mercado.inicio_at)}</strong>)</> : null} había <strong className="mono">{num(it.saldo_inicial)} {u}</strong></div>
                <div>+ entradas desde entonces: <strong className="mono" style={{ color: 'var(--primary-3, #2ecc71)' }}>{num(it.entradas)} {u}</strong></div>
                <div style={{ marginTop: '.2rem' }}>= <strong>TOTAL DISPONIBLE A CONSUMIR</strong>: <strong className="mono" style={{ fontSize: '1.05rem' }}>{num(it.disponible)} {u}</strong></div>
                <div className="muted">
                  − consumido: <strong className="mono" style={{ color: 'var(--danger)' }}>{num(it.consumo)} {u}</strong>
                  {' · − mermas / salidas: '}<strong className="mono" style={{ color: 'var(--warning)' }}>{num(it.mermas ?? 0)} {u}</strong>
                  {' · en inventario hay: '}<strong className="mono" style={{ color: it.queda <= 0 ? 'var(--danger)' : 'var(--primary-3, #2ecc71)' }}>{num(it.queda)} {u}</strong>
                </div>
                {dif && (
                  <div style={{ marginTop: '.45rem', paddingTop: '.4rem', borderTop: '1px solid var(--border)' }}>
                    <span style={{ color: 'var(--warning)' }}>
                      ⚠ la cuenta del ciclo da <strong className="mono">{num(dif.cuenta)} {u}</strong>
                      {' · '}{dif.diferencia < 0 ? 'faltan' : 'sobran'} <strong className="mono">{num(Math.abs(dif.diferencia))} {u}</strong>
                    </span>
                    <div className="dim" style={{ fontSize: '.8rem', marginTop: '.15rem' }}>↳ {explicarDiferencia(dif.diferencia)}</div>
                  </div>
                )}
              </div>
            );
          })()}
          {cargandoDetalle ? (
            <p className="muted">Cargando detalle…</p>
          ) : (
            <>
              <h4 style={{ margin: '.6rem 0 .35rem', color: 'var(--primary-3, #2ecc71)' }}>Entradas ({detalleViver.det.entradas.length})</h4>
              {!detalleViver.det.entradas.length ? (
                <p className="muted" style={{ margin: 0 }}>Sin entradas en este ciclo.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '.25rem' }}>
                  {detalleViver.det.entradas.map((e, i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: '.5rem', borderBottom: '1px solid var(--border)', paddingBottom: '.25rem', fontSize: '.83rem' }}>
                      <span className="muted">{dateTime(e.fecha)}{e.ref ? <> · <span className="mono">{e.ref}</span></> : null}</span>
                      <span className="mono" style={{ color: 'var(--primary-3, #2ecc71)', whiteSpace: 'nowrap' }}>+{num(e.cantidad)} {detalleViver.item.unidad ?? ''}</span>
                    </div>
                  ))}
                </div>
              )}
              <h4 style={{ margin: '.8rem 0 .35rem', color: 'var(--danger)' }}>Consumos ({detalleViver.det.consumos.length})</h4>
              {!detalleViver.det.consumos.length ? (
                <p className="muted" style={{ margin: 0 }}>Sin consumos de este víver en el ciclo.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '.25rem' }}>
                  {detalleViver.det.consumos.map((c, i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: '.5rem', borderBottom: '1px solid var(--border)', paddingBottom: '.25rem', fontSize: '.83rem' }}>
                      <span><span className="mono">{c.codigo ?? '—'}</span> · {labelTipoComida(c.tipo_comida ?? '')} · <span className="muted">{dateTime(c.fecha)}</span></span>
                      <span className="mono" style={{ color: 'var(--danger)', whiteSpace: 'nowrap' }}>
                        −{num(c.cantidad)} {detalleViver.item.unidad ?? ''} <span className="muted">· {money(c.valor)}</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <h4 style={{ margin: '.8rem 0 .35rem', color: 'var(--warning)' }}>Mermas / salidas ({detalleViver.det.mermas.length})</h4>
              {!detalleViver.det.mermas.length ? (
                <p className="muted" style={{ margin: 0 }}>Sin mermas ni salidas de este víver en el ciclo.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '.25rem' }}>
                  {detalleViver.det.mermas.map((s, i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: '.5rem', borderBottom: '1px solid var(--border)', paddingBottom: '.25rem', fontSize: '.83rem' }}>
                      {/* El motivo tal como se escribió: es lo que explica la pérdida. */}
                      <span>
                        <span className="badge" style={{ fontSize: '.66rem' }}>{s.tipo}</span>{' '}
                        {s.detalle ?? <span className="muted">sin motivo escrito</span>}
                        <span className="muted"> · {dateTime(s.fecha)}{s.actor ? <> · <Quien correo={s.actor} /></> : ''}</span>
                      </span>
                      <span className="mono" style={{ color: 'var(--warning)', whiteSpace: 'nowrap' }}>−{num(s.cantidad)} {detalleViver.item.unidad ?? ''}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </Modal>
      )}

      {/* Corte de mercado (01/10/2026): el saldo que estaba es el inicio del nuevo, más lo nuevo. */}
      {corteId && mercado && mercado.id === corteId && (
        <Modal title="✂ Corte: saldo anterior + mercado nuevo" size="md" onClose={() => !cortando && setCorteId(null)} footer={
          <>
            <button className="btn btn-ghost" onClick={() => setCorteId(null)} disabled={cortando}>Cancelar</button>
            <button className="btn btn-primary" onClick={() => void ejecutarCorte()}
              disabled={cortando || !previa || (!rehacer && !motivoCorteValido(motivoCorte))}>
              {cortando ? 'Aplicando…' : rehacer ? `✂ Aplicar a ${mercado.numero ?? 'este mercado'}` : '✂ Hacer el corte'}
            </button>
          </>
        }>
          <p style={{ marginTop: 0 }}>
            <strong>El saldo que estaba es el inicio del mercado nuevo, más lo nuevo.</strong>{' '}
            {rehacer
              ? <>El mercado <strong>{mercado.numero ?? ''}</strong> nació de un corte con todo dentro del saldo. Al elegir la compra que ya había entrado, <strong>no se abre otro mercado</strong>: este pasa a arrancar cuando entró la compra, con lo que había, y la compra cuenta como entrada.</>
              : <>El mercado <strong>{mercado.numero ?? ''}</strong> se cierra en el momento en que entró la compra, y el nuevo abre ahí: arranca con lo que había y la compra cuenta como entrada.</>}
          </p>
          <div className="form-row">
            <label>¿Cuál es el mercado nuevo?</label>
            <select id="corte-mercado-nuevo" className="select" value={recSel} onChange={(e) => setRecSel(e.target.value)} disabled={cortando}>
              {recepciones.length > 0 && (
                <optgroup label={`Compras recibidas en ${mercado.numero ?? 'este mercado'} (cierra y abre uno nuevo)`}>
                  {recepciones.map((r) => (
                    <option key={claveRecepcion(r)} value={claveRecepcion(r)}>
                      {r.ref} · {dateTime(r.desde)} · {num(r.viveres)} víveres · {num(r.unidades)} und
                    </option>
                  ))}
                </optgroup>
              )}
              {recPrevias.length > 0 && (
                <optgroup label={`Compras que entraron antes del corte (se aplica a ${mercado.numero ?? 'este mercado'})`}>
                  {recPrevias.map((r) => (
                    <option key={`${PREFIJO_PREVIA}${claveRecepcion(r)}`} value={`${PREFIJO_PREVIA}${claveRecepcion(r)}`}>
                      {r.ref} · {dateTime(r.desde)} · {num(r.viveres)} víveres · {num(r.unidades)} und
                    </option>
                  ))}
                </optgroup>
              )}
              <option value="">Sin compra nueva: cerrar y arrancar ahora con el stock actual</option>
            </select>
            <small className="muted">
              {recElegida
                ? <>El mercado {rehacer ? 'pasa a arrancar' : 'nuevo arranca'} el <strong>{dateTime(recElegida.desde)}</strong>. Lo movido desde entonces (comidas, salidas y ajustes de Inventario) cuenta en ese ciclo.</>
                : 'Sin compra nueva: el mercado nuevo arranca en este instante y su saldo inicial es el stock de hoy.'}
            </small>
          </div>
          {errorPrevia ? (
            <div className="card" style={{ borderColor: 'var(--danger)', padding: '.55rem .8rem', marginBottom: '.7rem' }}>{errorPrevia}</div>
          ) : !previa ? (
            <div className="card" style={{ padding: '.6rem', marginBottom: '.7rem' }}><span className="muted">Calculando la cuenta…</span></div>
          ) : (
            <div className="card" style={{ padding: '.6rem', marginBottom: '.7rem', display: 'flex', gap: '.9rem', flexWrap: 'wrap', justifyContent: 'space-around', textAlign: 'center' }}>
              <div><div className="muted" style={{ fontSize: '.72rem' }}>Saldo que estaba</div><div className="mono" style={{ fontWeight: 700 }}>{num(previa.saldo)}</div><div className="muted" style={{ fontSize: '.7rem' }}>{num(previa.saldoViveres)} víveres</div></div>
              <div><div className="muted" style={{ fontSize: '.72rem' }}>+ Lo nuevo</div><div className="mono" style={{ fontWeight: 700, color: 'var(--success)' }}>{num(previa.entradas)}</div></div>
              <div><div className="muted" style={{ fontSize: '.72rem' }}>− Consumo</div><div className="mono" style={{ fontWeight: 700, color: 'var(--danger)' }}>{num(previa.consumo)}</div></div>
              <div><div className="muted" style={{ fontSize: '.72rem' }}>− Salidas / ajustes</div><div className="mono" style={{ fontWeight: 700, color: 'var(--warning)' }}>{num(previa.mermas)}</div></div>
              <div><div className="muted" style={{ fontSize: '.72rem' }}>= Stock real</div><div className="mono" style={{ fontWeight: 700, color: 'var(--success)' }}>{num(previa.stock)}</div></div>
            </div>
          )}
          <ul style={{ margin: '0 0 .7rem', paddingLeft: '1.1rem', lineHeight: 1.5, fontSize: '.86rem' }}>
            <li>{rehacer ? 'Los ciclos anteriores siguen' : 'El mercado que cierra y los anteriores quedan'} en <strong>«Mercados cerrados» mostrando solo sus entradas</strong>.</li>
            <li><strong>No se borra nada</strong> ni se toca el inventario: las comidas anteriores siguen con «Ver también las anteriores».</li>
          </ul>
          {!rehacer && (
            <div className="form-row">
              <label>Motivo del corte</label>
              <textarea id="corte-motivo" className="input" rows={2} value={motivoCorte} onChange={(e) => setMotivoCorte(e.target.value)}
                placeholder="Por qué se hace el corte…" />
              <small className="muted">Queda guardado en el histórico con tu nombre y la hora. Mínimo {MOTIVO_CORTE_MIN} caracteres.</small>
            </div>
          )}
        </Modal>
      )}

      {/* Cierre del mercado: reporte PDF (descargable / por correo) + arranca el próximo ciclo. */}
      {cerrandoId && mercado && mercado.id === cerrandoId && (
        <Modal title="🧾 Cerrar mercado" size="md" onClose={() => { if (!cerrando) { setCerrandoId(null); setListaNueva([]); } }} footer={
          <>
            <button className="btn btn-ghost" onClick={() => { setCerrandoId(null); setListaNueva([]); }} disabled={cerrando}>Cancelar</button>
            <button className="btn btn-primary" onClick={() => void ejecutarCierre()} disabled={cerrando || !!errorFechaCierre}>{cerrando ? 'Cerrando…' : '🧾 Cerrar mercado'}</button>
          </>
        }>
          <p style={{ marginTop: 0 }}>
            Se cierra el mercado <strong>{mercado.numero ?? ''}</strong> ({ciclo ? `día ${ciclo.dia}, abierto desde el ${dateTime(mercado.inicio_at)}` : ''}): <strong>todos sus movimientos</strong> (entradas, comidas y mermas) pasan al <strong>histórico</strong> y quedan congelados, y se genera el <strong>reporte del ciclo en PDF</strong>.
            <br /><strong>No se descarta nada de la despensa:</strong> lo que quedó es el <strong>saldo inicial del mercado nuevo</strong>, y sobre eso se van sumando las entradas que lleguen.
          </p>
          <div className="form-row">
            <label>Fecha de cierre <span className="muted">(por defecto hoy)</span></label>
            <FechaInput value={fechaCierre} onChange={setFechaCierre} min={diaCaracas(mercado.inicio_at)} max={hoyISO()} style={{ maxWidth: 190 }} />
            <small className="muted">
              Es el <strong>fin</strong> del mercado {mercado.numero ?? ''} y el <strong>inicio</strong> del siguiente.
              {fechaCierre === hoyISO()
                ? ' Con la fecha de hoy se cierra en este momento: lo que se cargue después ya es del mercado nuevo.'
                : ' Con una fecha anterior, el mercado se lleva las comidas de ese día completo y el nuevo arranca ahí, con el saldo que había entonces.'}
            </small>
            {errorFechaCierre && <small style={{ color: 'var(--danger)' }}>{errorFechaCierre}</small>}
          </div>
          <div className="card" style={{ padding: '.6rem', marginBottom: '.7rem', display: 'flex', gap: '1rem', flexWrap: 'wrap', justifyContent: 'space-around', textAlign: 'center' }}>
            <div><div className="muted" style={{ fontSize: '.72rem' }}>Víveres</div><div className="mono" style={{ fontWeight: 700 }}>{num(totMercado?.viveres ?? resMercado.length)}</div></div>
            <div><div className="muted" style={{ fontSize: '.72rem' }}>Consumo total</div><div className="mono" style={{ fontWeight: 700 }}>{money(totMercado?.consumo_valor ?? 0)}</div></div>
            <div><div className="muted" style={{ fontSize: '.72rem' }}>Pasan al próximo</div><div className="mono" style={{ fontWeight: 700, color: 'var(--success)' }}>{num(avance.viveresQuePasan)} víveres · {num(avance.unidadesQuePasan)} und</div></div>
          </div>
          <div className="form-row">
            <label>Correo(s) para el reporte <span className="muted">(opcional · separa con coma)</span></label>
            <input className="input" value={emailCierre} onChange={(e) => setEmailCierre(e.target.value)} placeholder="correo@empresa.com, otro@empresa.com" />
            <small className="muted">Opcional: si cargas uno o más correos, además de descargar el PDF <strong>se envía por correo</strong>. Si lo dejas vacío, solo se genera el PDF.</small>
          </div>
          <SelectorAdjuntos archivos={listaNueva} onChange={setListaNueva} regla={REGLA_LISTA_MERCADO}
            titulo="📋 Lista física del mercado nuevo" />
          <small className="muted">La lista en papel de lo que entró. Queda en el mercado que se abre ahora y se puede cambiar después desde su panel.</small>
        </Modal>
      )}

    </div>
  );
}

function tituloRango(desde: string, hasta: string): string {
  if (desde && hasta) return `Consumo · ${desde} a ${hasta}`;
  if (desde) return `Consumo · desde ${desde}`;
  if (hasta) return `Consumo · hasta ${hasta}`;
  return 'Consumo · todo el histórico';
}

function KpiCard({ titulo, valor, nota, destacado }: { titulo: string; valor: string; nota?: string; destacado?: boolean }) {
  return (
    <div className="card" style={{ borderColor: destacado ? 'var(--brand, #ff8a00)' : undefined }}>
      <div className="muted" style={{ fontSize: '.72rem', textTransform: 'uppercase', letterSpacing: '.05em' }}>{titulo}</div>
      <div className="mono" style={{ fontSize: '1.5rem', fontWeight: 800 }}>{valor}</div>
      {nota && <div className="muted" style={{ fontSize: '.75rem' }}>{nota}</div>}
    </div>
  );
}

/* ───────────── Añadir / editar movimiento (consumo de víveres) ───────────── */
function AddMovimientoModal({ viveres, actor, actorName, editar, mercado, onClose, onSaved }: {
  viveres: Producto[]; actor: string; actorName: string | null; editar?: CocinaMovimiento | null;
  /** El mercado abierto, para avisar si la fecha de la comida cae fuera de su ciclo. */
  mercado?: Mercado | null;
  onClose: () => void; onSaved: () => void;
}) {
  const esEdicion = !!editar;
  // Cantidades ya consumidas por este movimiento (al editar): liberan stock para la nueva cantidad.
  const oldQty = useMemo(() => {
    const m = new Map<string, number>();
    for (const it of editar?.items ?? []) m.set(it.producto_id, (m.get(it.producto_id) ?? 0) + Number(it.cantidad || 0));
    return m;
  }, [editar]);
  // Datos de respaldo (sku/nombre/precio/almacén) de los víveres del movimiento, por si alguno
  // ya no está en el listado activo del inventario (así no se pierde al editar).
  const itemFallback = useMemo(() => {
    const m = new Map<string, { sku: string; nombre: string; precio: number; almacen: string | null }>();
    for (const it of editar?.items ?? []) m.set(it.producto_id, { sku: it.sku, nombre: it.nombre, precio: Number(it.precio) || 0, almacen: it.almacen ?? null });
    return m;
  }, [editar]);

  const [tipo, setTipo] = useState<TipoComida>(editar?.tipo_comida ?? 'almuerzo');
  const [platos, setPlatos] = useState(editar ? String(editar.platos ?? '') : '');
  const [nota, setNota] = useState(editar?.nota ?? '');
  // Fecha del servicio (por defecto hoy): permite cargar comidas de un día desfasado.
  const [fecha, setFecha] = useState(() => (editar?.at ? new Date(editar.at).toLocaleDateString('en-CA') : new Date().toLocaleDateString('en-CA')));
  const avisoFecha = useMemo(
    () => avisoFueraDelCiclo(fueraDelCiclo(fecha, mercado ?? null), mercado ?? null),
    [fecha, mercado],
  );
  // Selección tipo CHECK: producto_id → cantidad (texto). Marcar el check lo agrega
  // con cantidad 1; desmarcar lo quita. Se pueden elegir varios de un vistazo.
  const [sel, setSel] = useState<Record<string, string>>(() => {
    const s: Record<string, string> = {};
    for (const it of editar?.items ?? []) s[it.producto_id] = String(it.cantidad ?? '');
    return s;
  });
  const [busqueda, setBusqueda] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Lo marcado en esta pantalla, para poder nombrarlo si se desactiva con el formulario abierto.
  const [marcados, setMarcados] = useState<Record<string, { sku: string; nombre: string; precio: number; almacen: string | null }>>({});
  const prodMap = useMemo(() => new Map(viveres.map((p) => [p.id, p])), [viveres]);
  const searchRef = useRef<HTMLInputElement>(null);
  // Stock disponible para un víver: al editar, se suma lo que este movimiento ya había
  // consumido (que se reintegra), para no bloquear una edición válida.
  const dispDe = useCallback(
    (p: Producto) => disponibleParaConsumo(p.stock, esEdicion ? (oldQty.get(p.id) ?? 0) : 0),
    [esEdicion, oldQty],
  );

  function toggle(pid: string) {
    const p = prodMap.get(pid);
    if (p) setMarcados((m) => ({ ...m, [pid]: { sku: p.sku, nombre: p.nombre, precio: Number(p.precio) || 0, almacen: p.almacen ?? null } }));
    setSel((s) => {
      if (pid in s) { const { [pid]: _drop, ...rest } = s; return rest; }
      return { ...s, [pid]: '1' };
    });
    // Al marcar, el foco pasa a la CANTIDAD (el input se autoenfoca al montarse).
  }
  function setCant(pid: string, v: string) { setSel((s) => ({ ...s, [pid]: v })); }
  // Tras escribir la cantidad y presionar Enter, el cursor vuelve al buscador para
  // encontrar el siguiente producto (se limpia la búsqueda para empezar de cero).
  function irABusqueda() {
    setBusqueda('');
    requestAnimationFrame(() => searchRef.current?.focus());
  }

  // Solo se ofrecen los víveres con algo para consumir (09/10/2026): uno en 0 no sale,
  // salvo que ya esté en la comida (para poder bajarlo o quitarlo).
  const consumibles = useMemo(
    () => viveresConsumibles(viveres, esEdicion ? oldQty : new Map(), Object.keys(sel)),
    [viveres, esEdicion, oldQty, sel],
  );
  const sinStock = viveres.length - consumibles.length;
  // Filtrado de la lista por texto (nombre / SKU / categoría), sin acentos ni mayúsculas.
  const viveresFiltrados = useMemo(() => {
    const q = norm(busqueda).trim();
    if (!q) return consumibles;
    return consumibles.filter((p) => norm(`${p.nombre} ${p.sku} ${p.categoria ?? ''}`).includes(q));
  }, [consumibles, busqueda]);

  // Líneas seleccionadas (para el resumen/validación/submit).
  const lineas = useMemo(() => Object.entries(sel).map(([pid, cantStr]) => {
    const p = prodMap.get(pid) ?? null;
    const fb = itemFallback.get(pid) ?? marcados[pid] ?? null;
    const cant = Number(cantStr) || 0;
    const precio = Number(p?.precio ?? fb?.precio) || 0;
    // Disponible = stock actual + (al editar) lo que este movimiento ya consumía (se reintegra).
    const disponible = p ? dispDe(p) : Infinity;
    const info = p
      ? { id: p.id, sku: p.sku, nombre: p.nombre, almacen: p.almacen ?? null }
      : fb ? { id: pid, sku: fb.sku, nombre: fb.nombre, almacen: fb.almacen } : null;
    // Desactivado en el inventario y la comida le saca más de lo que ya traía: no se puede guardar.
    const inactivo = !p && cant > (oldQty.get(pid) ?? 0);
    return { pid, info, cant, precio, subtotal: cant * precio, disponible, unidad: p?.unidad ?? null, excede: superaStock(cant, disponible), inactivo };
  }), [sel, prodMap, itemFallback, marcados, oldQty, dispDe]);
  const total = lineas.reduce((a, l) => a + l.subtotal, 0);
  const nSeleccionados = lineas.length;

  async function submit(e: FormEvent) {
    e.preventDefault(); setError(null);
    // Desactivado en el inventario con el formulario abierto: ya no está en la lista para
    // desmarcarlo, así que se quita solo y se avisa antes de guardar nada.
    const deBaja = lineas.filter((l) => l.inactivo);
    if (deBaja.length) {
      setSel((s) => Object.fromEntries(Object.entries(s).filter(([pid]) => !deBaja.some((l) => l.pid === pid))));
      setError(`${deBaja.map((l) => l.info?.nombre ?? 'Un producto').join(', ')}: desactivado en el inventario. Se quitó de la selección. Revisa el total y vuelve a guardar.`);
      return;
    }
    const items: CocinaItem[] = lineas.filter((l) => l.info && l.cant > 0).map((l) => ({
      producto_id: l.info!.id, sku: l.info!.sku, nombre: l.info!.nombre, cantidad: l.cant, precio: l.precio, almacen: l.info!.almacen ?? null,
    }));
    if (!items.length) { setError('Marca al menos un víver con cantidad mayor a 0.'); return; }
    // No se consume más de lo que hay: «hay X y quieres usar Y» (la base repite la regla).
    const exc = lineas.find((l) => l.excede);
    if (exc) { setError(mensajeExcedeStock({ nombre: exc.info?.nombre ?? 'el víver', hay: exc.disponible, quiere: exc.cant, unidad: exc.unidad })); return; }
    const nPlatos = Number(platos) || 0;
    if (nPlatos <= 0) { setError('Indica cuántos platos se realizaron.'); return; }
    // Fecha del servicio: se combina el día elegido con una hora (para el orden dentro del
    // día). Si es una fecha desfasada, queda registrado en ese día.
    //
    // Al EDITAR se conserva la hora original, y si el día no cambió no se manda `at`. Antes se
    // le ponía la hora del momento de editar: una comida de la mañana editada por la tarde
    // podía pasar de un ciclo al siguiente cuando el límite cae a mitad del día, como el
    // descarte y el inicio del 14/09.
    let at: string | undefined;
    const original = editar?.at ? new Date(editar.at) : null;
    const diaOriginal = original ? original.toLocaleDateString('en-CA') : null;
    if (fecha && fecha !== diaOriginal) {
      const hora = (original ?? new Date()).toTimeString().slice(0, 8);
      const d = new Date(`${fecha}T${hora}`);
      if (!Number.isNaN(d.getTime())) at = d.toISOString();
    }
    setSaving(true);
    try {
      const r = esEdicion
        ? await actualizarMovimientoCocina(editar!.id, { tipoComida: tipo, platos: nPlatos, items, nota: nota || null, at, actor, actorName })
        : await crearMovimientoCocina({ tipoComida: tipo, platos: nPlatos, items, nota: nota || null, at, actor, actorName });
      notify(`Movimiento de cocina ${r.codigo} ${esEdicion ? 'actualizado' : ''} · ${labelTipoComida(tipo)} · ${money(Number(r.valor_total))}`, 'success', { link: '#/app/cocina' });
      onSaved();
    } catch (err) {
      // Los errores de Supabase (PostgrestError) NO son instancias de Error; igual traen
      // `message`. Se muestra el detalle real en vez del genérico para poder diagnosticar.
      const msg = err instanceof Error ? err.message
        : (err && typeof err === 'object' && 'message' in err && (err as { message?: unknown }).message)
          ? String((err as { message: unknown }).message)
          : 'No se pudo guardar.';
      setError(msg); setSaving(false);
    }
  }

  const footer = (
    <>
      <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
      <button type="submit" form="cocina-add" className="btn btn-primary" disabled={saving}>{saving ? 'Guardando…' : `${esEdicion ? 'Guardar cambios' : 'Registrar'} · ${money(total)}`}</button>
    </>
  );

  return (
    <Modal title={esEdicion ? `✏ Editar movimiento ${editar?.codigo ?? ''}` : 'Añadir movimiento de cocina'} size="lg" onClose={() => !saving && onClose()} footer={footer}>
      <form id="cocina-add" onSubmit={submit}>
        {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.75rem' }}><strong>Error:</strong> {error}</div>}

        {/* Tipo de comida (una sola) */}
        <div className="form-row">
          <label>Tipo de comida</label>
          <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
            {TIPOS_COMIDA.map((t) => (
              <label key={t.value} className="card" style={{ display: 'flex', alignItems: 'center', gap: '.5rem', margin: 0, padding: '.5rem .8rem', cursor: 'pointer', borderColor: tipo === t.value ? 'var(--brand, #ff8a00)' : 'var(--border)' }}>
                <input type="radio" name="tipo-comida" checked={tipo === t.value} onChange={() => setTipo(t.value)} />
                <span>{t.icono} {t.label}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="form-grid">
          <div className="form-row">
            <label>Fecha del servicio <span className="muted">(para comidas de un día desfasado)</span></label>
            <FechaInput value={fecha} onChange={setFecha} max={new Date().toLocaleDateString('en-CA')} />
            {/* Aviso (21/09/2026): cargar una comida atrasada es válido, pero
                si esos víveres ya pasaron por un CONTEO REAL salen dos veces del inventario.
                Avisa, no bloquea. */}
            {avisoFecha && (
              <div className="hint" style={{ marginTop: '.3rem', color: 'var(--warning, #b8860b)', fontSize: '.78rem', maxWidth: 520 }}>
                ⚠️ {avisoFecha}
              </div>
            )}
          </div>
          <div className="form-row">
            <label>¿Cuántos platos se realizaron?</label>
            <input className="input mono" type="number" min={0} step="any" value={platos} onChange={(e) => setPlatos(e.target.value)} placeholder="Ej.: 24" required />
            {(Number(platos) || 0) > 0 && total > 0 && (
              <small className="muted">Prom. por plato: <strong className="mono" style={{ color: 'var(--brand, #ff8a00)' }}>{money(total / (Number(platos) || 1))}</strong></small>
            )}
          </div>
          <div className="form-row">
            <label>Nota (opcional)</label>
            <input className="input" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Comentario del servicio…" />
          </div>
        </div>

        {/* Víveres consumidos: checklist de TODOS los víveres del inventario (cualquier almacén) */}
        <div className="form-row">
          <label>Productos consumidos <span className="muted">(marca los que se usaron · Alimentos, Víveres, Carnes, Proteínas, Hortalizas/Legumbres y Limpieza del inventario, sin importar el almacén)</span></label>
          <input ref={searchRef} className="input" value={busqueda} onChange={(e) => setBusqueda(e.target.value)}
            placeholder={viveres.length ? '🔍 Buscar víver por nombre o SKU…' : '— sin víveres en el inventario —'}
            style={{ marginBottom: '.5rem' }} disabled={!viveres.length} />
          <div style={{ maxHeight: 320, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8 }}>
            {viveresFiltrados.length === 0 ? (
              <div className="muted" style={{ padding: '.7rem' }}>
                {!viveres.length ? 'No hay productos de la categoría Víveres en el inventario.'
                  : !consumibles.length ? 'Todos los víveres están en 0: no hay nada para consumir.'
                  : 'Sin coincidencias con la búsqueda (los víveres en 0 no salen).'}
              </div>
            ) : viveresFiltrados.map((p) => {
              const marcado = p.id in sel;
              const cant = Number(sel[p.id]) || 0;
              const disp = dispDe(p);
              const excede = marcado && superaStock(cant, disp);
              return (
                <div key={p.id} style={{
                  display: 'grid', gridTemplateColumns: '1fr auto', gap: '.5rem', alignItems: 'center',
                  padding: '.45rem .6rem', borderBottom: '1px solid var(--border)',
                  background: marcado ? 'var(--primary-soft, rgba(255,138,0,.10))' : 'transparent',
                }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '.55rem', cursor: 'pointer', minWidth: 0 }}>
                    <input type="checkbox" checked={marcado} onChange={() => toggle(p.id)} style={{ flex: '0 0 auto' }} />
                    <span style={{ minWidth: 0 }}>
                      <span style={{ fontWeight: 600 }}>{p.nombre}</span> <span className="muted" style={{ fontSize: '.78rem' }}>({p.sku})</span>
                      <span className="muted" style={{ display: 'block', fontSize: '.74rem' }}>
                        📦 {num(disp)} {p.unidad ?? ''}{esEdicion && (oldQty.get(p.id) ?? 0) > 0 ? <span title="Incluye lo que este movimiento ya consumía (se reintegra al editar)"> (incl. {num(oldQty.get(p.id) ?? 0)} de este mov.)</span> : ''} · {money(Number(p.precio) || 0)} · {p.almacen || 'sin almacén'}
                      </span>
                      {excede && (
                        <span style={{ display: 'block', fontSize: '.74rem', color: 'var(--danger)', fontWeight: 600 }}>
                          ⛔ {mensajeExcedeStock({ nombre: p.nombre, hay: disp, quiere: cant, unidad: p.unidad })}
                        </span>
                      )}
                    </span>
                  </label>
                  {marcado && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '.4rem', flex: '0 0 auto' }}>
                      <input className="input mono" type="number" min={0} step="any" value={sel[p.id]} autoFocus
                        onChange={(e) => setCant(p.id, e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); irABusqueda(); } }}
                        style={{ width: 84, textAlign: 'right', borderColor: excede ? 'var(--danger)' : undefined }} />
                      <span className="muted" style={{ fontSize: '.74rem', minWidth: 54, textAlign: 'right' }}>{money(cant * (Number(p.precio) || 0))}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '.4rem', flexWrap: 'wrap', gap: '.4rem' }}>
            <small className="muted">Los precios salen del inventario (PMP). {sinStock > 0 && <>{num(sinStock)} víver{sinStock === 1 ? '' : 'es'} en 0 no se muestra{sinStock === 1 ? '' : 'n'}: no se puede consumir más de lo que hay. </>}{esEdicion ? <>Al guardar, el inventario se <strong>ajusta por la diferencia</strong> (si bajas una cantidad, vuelve al stock; si la subes, se descuenta más).</> : <>Al registrar, cada víver se <strong>descuenta del stock</strong>.</>}</small>
            <span style={{ fontWeight: 700 }}>
              {nSeleccionados} seleccionado{nSeleccionados === 1 ? '' : 's'} · TOTAL {money(total)}
              {(Number(platos) || 0) > 0 && <> · Prom./plato <span style={{ color: 'var(--brand, #ff8a00)' }}>{money(total / (Number(platos) || 1))}</span></>}
            </span>
          </div>
        </div>
      </form>
      {/* Las fotos que se sacaron desde el teléfono (o las que se agreguen aquí). */}
      {editar && <AdjuntosSalida repo={adjuntosCocina} modulo={MODULO_ADJUNTO_COCINA} refId={editar.id} actor={actor} titulo="📷 Fotos de la comida" />}
    </Modal>
  );
}

/* ───────────── Consumo / Resumen con barras ───────────── */
type Rango = 'hoy' | 'semana' | 'mes' | 'rango';
function ResumenModal({ viveres, onClose }: { viveres: Producto[]; onClose: () => void }) {
  const [rango, setRango] = useState<Rango>('hoy');
  const [desde, setDesde] = useState(hoyISO());
  const [hasta, setHasta] = useState(hoyISO());
  const [movs, setMovs] = useState<CocinaMovimiento[]>([]);
  const [loading, setLoading] = useState(true);

  // Calcula el rango efectivo según el botón elegido.
  const { d, h } = useMemo(() => {
    const hoy = hoyISO();
    if (rango === 'hoy') return { d: hoy, h: hoy };
    if (rango === 'semana') return { d: inicioSemana(hoy), h: hoy };
    if (rango === 'mes') return { d: inicioMes(hoy), h: hoy };
    return { d: desde, h: hasta };
  }, [rango, desde, hasta]);

  useEffect(() => {
    setLoading(true);
    listMovimientosCocina({ desde: d, hasta: h }).then(setMovs).catch(() => setMovs([])).finally(() => setLoading(false));
  }, [d, h]);

  const resumen: ResumenCocina = useMemo(() => resumirCocina(movs), [movs]);
  const barrasTop: ChartPoint[] = resumen.topProductos.slice(0, 10).map((p) => ({ label: p.nombre, value: p.valor, tooltip: `${p.nombre}: ${money(p.valor)} · ${num(p.cantidad)} und` }));
  const promPlatoTipo = (t: TipoComida) => (resumen.porTipo[t].platos > 0 ? resumen.porTipo[t].valor / resumen.porTipo[t].platos : 0);
  const barrasTipo: ChartPoint[] = (['desayuno', 'almuerzo', 'cena'] as const).map((t) => ({ label: labelTipoComida(t), value: resumen.porTipo[t].valor, tooltip: `${labelTipoComida(t)}: ${money(resumen.porTipo[t].valor)} · ${resumen.porTipo[t].platos} platos · prom. ${money(promPlatoTipo(t))}/plato` }));
  const etiquetaRango = rango === 'hoy' ? `Día ${desdeLegible(d)}` : `${desdeLegible(d)} a ${desdeLegible(h)}`;

  return (
    <Modal title="📊 Consumo / Resumen" size="lg" onClose={onClose} footer={
      <>
        <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
        <button className="btn btn-primary" onClick={() => descargarCocinaPdf({ titulo: `Consumo · ${etiquetaRango}`, resumen, movs }).catch(() => toast('No se pudo generar el PDF', 'error'))}>↓ Reporte PDF</button>
      </>
    }>
      {/* Selector de rango */}
      <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap', marginBottom: '.75rem', alignItems: 'flex-end' }}>
        {([['hoy', 'Hoy'], ['semana', 'Esta semana'], ['mes', 'Este mes'], ['rango', 'Rango…']] as const).map(([val, txt]) => (
          <button key={val} className={rango === val ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-ghost'} onClick={() => setRango(val)}>{txt}</button>
        ))}
        {rango === 'rango' && (
          <>
            <FechaInput value={desde} onChange={setDesde} style={{ width: 150 }} />
            <FechaInput value={hasta} onChange={setHasta} style={{ width: 150 }} />
          </>
        )}
      </div>

      {/* Resumen tipo "Día 23/06/2026: 24 platos, $300 total, prom $12,5/plato" */}
      <div className="card" style={{ marginBottom: '.75rem', borderColor: 'var(--brand, #ff8a00)' }}>
        <div style={{ fontSize: '.95rem' }}>
          <strong>{etiquetaRango}</strong> · <strong className="mono">{num(resumen.platos)}</strong> platos ·
          consumo total <strong className="mono">{money(resumen.valorTotal)}</strong> ·
          promedio por plato <strong className="mono">{money(resumen.promedioPorPlato)}</strong>
          <span className="muted"> · {resumen.movimientos} movimiento(s)</span>
        </div>
      </div>

      {/* Desglose por tipo de comida con prom. por plato */}
      <div className="card" style={{ marginBottom: '.75rem' }}>
        <div className="card-title" style={{ marginBottom: '.4rem' }}>Por tipo de comida</div>
        <div className="table-wrap">
          <table className="table" style={{ fontSize: '.84rem' }}>
            <thead><tr>
              <th>Tipo de comida</th>
              <th style={{ textAlign: 'right' }}>Platos</th>
              <th style={{ textAlign: 'right' }}>Consumo</th>
              <th style={{ textAlign: 'right' }}>Prom./plato</th>
            </tr></thead>
            <tbody>
              {(['desayuno', 'almuerzo', 'cena'] as const).map((t) => (
                <tr key={t}>
                  <td>{TIPOS_COMIDA.find((x) => x.value === t)?.icono} {labelTipoComida(t)}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{num(resumen.porTipo[t].platos)}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{money(resumen.porTipo[t].valor)}</td>
                  <td className="mono" style={{ textAlign: 'right', fontWeight: 600, color: 'var(--brand, #ff8a00)' }}>{resumen.porTipo[t].platos > 0 ? money(promPlatoTipo(t)) : '—'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr>
              <td style={{ textAlign: 'right', fontWeight: 700 }}>Total</td>
              <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{num(resumen.platos)}</td>
              <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{money(resumen.valorTotal)}</td>
              <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{money(resumen.promedioPorPlato)}</td>
            </tr></tfoot>
          </table>
        </div>
      </div>

      {loading ? <p className="muted">Cargando…</p> : (
        <>
          <div className="card" style={{ marginBottom: '.75rem' }}>
            <div className="card-title" style={{ marginBottom: '.4rem' }}>Víveres más consumidos ($)</div>
            <BarChart data={barrasTop} color="#10b981" yFormatter={(n) => money(n)} emptyMessage="Sin consumo en el rango." />
          </div>
          <div className="card" style={{ marginBottom: '.75rem' }}>
            <div className="card-title" style={{ marginBottom: '.4rem' }}>Consumo por tipo de comida ($)</div>
            <BarChart data={barrasTipo} color="#ff8a00" yFormatter={(n) => money(n)} emptyMessage="Sin consumo en el rango." />
          </div>

          {/* Stock disponible de víveres */}
          <div className="card">
            <div className="card-title" style={{ marginBottom: '.4rem' }}>Stock disponible de víveres</div>
            <div className="table-wrap">
              <table className="table" style={{ fontSize: '.82rem' }}>
                <thead><tr><th>Producto</th><th style={{ textAlign: 'right' }}>Stock</th><th style={{ textAlign: 'right' }}>Precio</th><th style={{ textAlign: 'right' }}>Valor</th></tr></thead>
                <tbody>
                  {viveres.map((p) => (
                    <tr key={p.id} style={{ opacity: Number(p.stock) <= 0 ? 0.5 : 1 }}>
                      <td>{p.nombre} <span className="muted mono" style={{ fontSize: '.72rem' }}>{p.sku}</span></td>
                      <td className="mono" style={{ textAlign: 'right', color: Number(p.stock) <= 0 ? 'var(--danger)' : undefined }}>{num(Number(p.stock))} {p.unidad ?? ''}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>{money(Number(p.precio))}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>{money(Number(p.stock) * Number(p.precio))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </Modal>
  );
}

function desdeLegible(iso: string): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}
