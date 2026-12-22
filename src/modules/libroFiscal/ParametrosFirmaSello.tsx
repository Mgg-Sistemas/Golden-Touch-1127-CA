/* ============================================================
   Golden Touch · Retenciones · Parámetros: logo, firma y sello multi-empresa (R1)
   Cada empresa receptora y Golden Touch gestionan sus propios elementos digitales
   de forma estrictamente aislada. Sin imagen cargada, el comprobante deja el
   recuadro en blanco para firma manuscrita y sello húmedo físico.
   ============================================================ */
import { CargaModulo } from '@/shared/ui/CargaModulo';
import { useCallback, useEffect, useState } from 'react';
import { toast } from '@/shared/ui/Toast';
import { useRealtime } from '@/shared/lib/useRealtime';
import {
  faltaEnImagen, listImagenesAgente, subirImagenAgente, versionVigente, type ClaseImagenAgente, type ImagenAgente,
} from './entes.repository';
import {
  listEmpresasReceptoras,
  obtenerFichaElementosDigitales,
  guardarElementoDigitalEmpresa,
  type FichaElementosDigitalesEmpresa,
  type ElementoDigitalVersion,
} from '@/modules/retenciones/empresasReceptoras.repository';
import { CLASES_AGENTE, fechaCorta } from './parametrosR1';
import { ImagenRetencion } from './ImagenRetencion';
import { hoyVenezuela } from '@/shared/lib/rangosFecha';
import { faltaEnFechaRango } from './parametrosNumeros';
import { rotuloMotivo } from './rotulos';

/** Hoy en Venezuela (no en UTC: después de las 20:00 ya sería mañana). */
const hoyIso = hoyVenezuela;

interface EmpresaOpcion {
  id: string;
  nombre: string;
  rif?: string;
  clave?: string;
}

export function ParametrosFirmaSello({
  puedeEditar,
  empresaIdInicial = null,
  empresas = [],
}: {
  puedeEditar: boolean;
  empresaIdInicial?: string | null;
  empresas?: EmpresaOpcion[];
}) {
  const [listaEmpresas, setListaEmpresas] = useState<EmpresaOpcion[]>(empresas);
  const [empresaSel, setEmpresaSel] = useState<string>(
    empresaIdInicial || 'empresa-golden-touch'
  );

  // Cargar lista completa de empresas receptoras
  useEffect(() => {
    let vivo = true;
    void listEmpresasReceptoras()
      .then((emps) => {
        if (!vivo) return;
        const noGt = emps.filter((e) => {
          const k = (e.clave || e.id || '').toLowerCase();
          return k !== 'golden_touch' && k !== 'empresa-golden-touch' && k !== 'gt';
        });
        const unificadas: EmpresaOpcion[] = noGt.map((e) => ({
          id: e.id,
          nombre: e.nombreCorto || e.nombre,
          rif: e.rif,
          clave: e.clave,
        }));
        setListaEmpresas(unificadas);
      })
      .catch(() => { /* best effort */ });
    return () => { vivo = false; };
  }, []);

  const esGt =
    !empresaSel ||
    empresaSel === 'empresa-golden-touch' ||
    empresaSel === 'golden_touch' ||
    empresaSel === 'gt' ||
    empresaSel === 'GT';

  // ── ESTADO PARA GOLDEN TOUCH ──
  const [imagenesGt, setImagenesGt] = useState<ImagenAgente[] | null>(null);
  const [errorGt, setErrorGt] = useState<string | null>(null);

  const cargarGt = useCallback(async () => {
    try {
      setImagenesGt(await listImagenesAgente());
      setErrorGt(null);
    } catch (e) {
      setErrorGt(e instanceof Error ? e.message : 'No se pudieron leer las imágenes de Golden Touch.');
    }
  }, []);

  useEffect(() => {
    if (esGt) void cargarGt();
  }, [esGt, cargarGt]);

  useRealtime(['retencion_agente_imagenes'], () => {
    if (esGt) void cargarGt();
  });

  // ── ESTADO PARA OTRA EMPRESA RECEPTORA ──
  const [fichaExterna, setFichaExterna] = useState<FichaElementosDigitalesEmpresa | null>(null);
  const [cargandoExterna, setCargandoExterna] = useState(false);

  const cargarExterna = useCallback(async (id: string) => {
    setCargandoExterna(true);
    try {
      const f = await obtenerFichaElementosDigitales(id);
      setFichaExterna(f);
    } catch (e) {
      console.error(e);
      setFichaExterna({ logo: null, firma: null, sello: null });
    } finally {
      setCargandoExterna(false);
    }
  }, []);

  useEffect(() => {
    if (!esGt && empresaSel) {
      void cargarExterna(empresaSel);
    }
  }, [esGt, empresaSel, cargarExterna]);

  const empActual = listaEmpresas.find((e) => e.id === empresaSel);

  return (
    <div>
      {/* ── SELECTOR DE EMPRESA ── */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '.8rem',
          background: 'rgba(255, 255, 255, 0.04)',
          border: '1px solid var(--border)',
          borderRadius: '10px',
          padding: '.65rem 1rem',
          marginBottom: '1rem',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '.65rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '.84rem', fontWeight: 700, color: 'var(--text-muted)' }}>
            🏢 Empresa para comprobantes:
          </span>
          <select
            className="select"
            style={{ minWidth: '260px', fontWeight: 600, padding: '.35rem .6rem' }}
            value={empresaSel}
            onChange={(e) => setEmpresaSel(e.target.value)}
          >
            <option value="empresa-golden-touch">
              GOLDEN TOUCH 1127 C.A. (J-50129993-5)
            </option>
            {listaEmpresas.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nombre.toUpperCase()} {e.rif ? `(${e.rif})` : ''}
              </option>
            ))}
          </select>
        </div>

        <div>
          {esGt ? (
            <span
              style={{
                fontSize: '.74rem',
                fontWeight: 700,
                color: '#eab308',
                background: 'rgba(234, 179, 8, 0.12)',
                border: '1px solid rgba(234, 179, 8, 0.3)',
                padding: '3px 8px',
                borderRadius: '6px',
              }}
            >
              ★ Golden Touch 1127 C.A.
            </span>
          ) : (
            <span
              style={{
                fontSize: '.74rem',
                fontWeight: 700,
                color: '#38bdf8',
                background: 'rgba(56, 189, 248, 0.12)',
                border: '1px solid rgba(56, 189, 248, 0.3)',
                padding: '3px 8px',
                borderRadius: '6px',
              }}
            >
              🏢 {empActual?.nombre || 'Empresa Receptora'} {empActual?.rif ? `(${empActual.rif})` : ''}
            </span>
          )}
        </div>
      </div>

      <p className="muted" style={{ fontSize: '.84rem', marginTop: 0 }}>
        Logo, firma y sello digital de{' '}
        <strong>{esGt ? 'Golden Touch 1127 C.A.' : (empActual?.nombre || 'la empresa seleccionada')}</strong>{' '}
        para sus comprobantes de retención emitidos. Si no se carga una imagen, el comprobante se emite con el recuadro en blanco para firma manuscrita y sello húmedo físico, garantizando estricta validez fiscal.
      </p>

      {/* ── SECCIÓN GOLDEN TOUCH ── */}
      {esGt && (
        <>
          {errorGt && (
            <div className="card" style={{ borderColor: 'var(--danger)' }}>
              {errorGt}{' '}
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => void cargarGt()}>
                Reintentar
              </button>
            </div>
          )}
          {!imagenesGt && !errorGt && <CargaModulo tipo="panel" etiqueta={"Leyendo las imágenes de Golden Touch…"} />}
          {imagenesGt && (
            <div style={{ display: 'grid', gap: '.8rem', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
              {CLASES_AGENTE.map((c) => (
                <TarjetaImagenGt
                  key={c.key}
                  clase={c.key}
                  titulo={c.label}
                  ayuda={c.ayuda}
                  versiones={imagenesGt.filter((i) => i.clase === c.key)}
                  puedeEditar={puedeEditar}
                  onCambio={() => void cargarGt()}
                />
              ))}
            </div>
          )}
        </>
      )}

      {/* ── SECCIÓN OTRA EMPRESA RECEPTORA ── */}
      {!esGt && (
        <>
          {cargandoExterna && <CargaModulo tipo="tarjetas" etiqueta={"Cargando elementos digitales de la empresa…"} />}
          {!cargandoExterna && fichaExterna && (
            <div style={{ display: 'grid', gap: '.8rem', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
              <TarjetaImagenEmpresa
                clase="logo"
                titulo="Logo de la empresa"
                ayuda="Va en el encabezado superior del comprobante de retención."
                version={fichaExterna.logo}
                puedeEditar={puedeEditar}
                empresaId={empresaSel}
                empresaNombre={empActual?.nombre || 'la empresa'}
                onCambio={() => void cargarExterna(empresaSel)}
              />
              <TarjetaImagenEmpresa
                clase="firma"
                titulo="Firma digital"
                ayuda="De quien firma los comprobantes de la empresa, con su nombre y cargo."
                version={fichaExterna.firma}
                puedeEditar={puedeEditar}
                empresaId={empresaSel}
                empresaNombre={empActual?.nombre || 'la empresa'}
                onCambio={() => void cargarExterna(empresaSel)}
              />
              <TarjetaImagenEmpresa
                clase="sello"
                titulo="Sello húmedo de la empresa"
                ayuda="El sello húmedo escaneado de la empresa."
                version={fichaExterna.sello}
                puedeEditar={puedeEditar}
                empresaId={empresaSel}
                empresaNombre={empActual?.nombre || 'la empresa'}
                onCambio={() => void cargarExterna(empresaSel)}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Tarjeta de carga para imágenes de empresas receptoras (no-GT). */
function TarjetaImagenEmpresa({
  clase,
  titulo,
  ayuda,
  version,
  puedeEditar,
  empresaId,
  empresaNombre,
  onCambio,
}: {
  clase: 'logo' | 'firma' | 'sello';
  titulo: string;
  ayuda: string;
  version?: ElementoDigitalVersion | null;
  puedeEditar: boolean;
  empresaId: string;
  empresaNombre: string;
  onCambio: () => void;
}) {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [desde, setDesde] = useState(hoyIso());
  const [firmante, setFirmante] = useState(version?.firmante || '');
  const [motivo, setMotivo] = useState('');
  const [subiendo, setSubiendo] = useState(false);

  const faltaArchivo = archivo ? faltaEnImagen(archivo) : null;
  const faltaDesde = desde
    ? faltaEnFechaRango(desde, `la fecha «vale desde» ${clase === 'logo' ? 'del logo' : clase === 'firma' ? 'de la firma' : 'del sello'}`)
    : 'Indica desde qué fecha vale la imagen.';
  const faltaFirmante =
    clase === 'firma' && !firmante.trim() ? 'Indica el nombre y el cargo de quien firma.' : null;
  const falta = !archivo ? 'Elige la imagen.' : faltaArchivo ?? faltaFirmante ?? faltaDesde;

  async function subir() {
    if (!archivo || falta) {
      if (falta) toast(falta, 'error');
      return;
    }
    setSubiendo(true);
    try {
      await guardarElementoDigitalEmpresa(empresaId, clase, archivo, desde, {
        firmante,
        motivo,
      });
      toast(`${titulo} de ${empresaNombre}: imagen guardada con éxito.`, 'success');
      setArchivo(null);
      setMotivo('');
      onCambio();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo cargar la imagen.', 'error');
    } finally {
      setSubiendo(false);
    }
  }

  return (
    <div className="card" style={{ margin: 0 }}>
      <strong>{titulo}</strong>
      <p className="muted" style={{ fontSize: '.78rem', margin: '.2rem 0 .5rem' }}>
        {ayuda}
      </p>
      <div style={{ display: 'flex', gap: '.6rem', alignItems: 'center' }}>
        <ImagenRetencion
          ruta={version?.ruta}
          alt={`${titulo} de ${empresaNombre}`}
          ancho={120}
          alto={70}
          vacio="Sin imagen: recuadro en blanco"
        />
        <div style={{ fontSize: '.8rem' }}>
          {version?.ruta ? (
            <>
              Vigente desde {fechaCorta(version.desde)}
              {version.firmante && <div style={{ fontWeight: 600 }}>{version.firmante}</div>}
              {version.nombreArchivo && <div className="muted" style={{ fontSize: '.72rem' }}>{version.nombreArchivo}</div>}
            </>
          ) : (
            <div>
              <span className="muted" style={{ display: 'block', fontWeight: 600 }}>
                Sin imagen cargada.
              </span>
              <small className="hint muted" style={{ fontSize: '.72rem', display: 'block', marginTop: '.2rem' }}>
                Se emite con recuadro en blanco para firma o sello físico.
              </small>
            </div>
          )}
        </div>
      </div>

      {puedeEditar && (
        <div style={{ marginTop: '.6rem', borderTop: '1px solid var(--border)', paddingTop: '.5rem' }}>
          <div className="form-row" style={{ margin: 0 }}>
            <label>Imagen nueva (PNG o JPG, hasta 2 MB)</label>
            <input
              className="input"
              type="file"
              accept="image/png,image/jpeg"
              onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
            />
            {faltaArchivo && <small style={{ color: 'var(--danger)' }}>{faltaArchivo}</small>}
          </div>

          {clase === 'firma' && (
            <div className="form-row" style={{ margin: '.4rem 0 0' }}>
              <label>Quién firma (nombre y cargo)</label>
              <input
                className="input"
                placeholder="Ej. Ing. Carlos Pérez - Administrador"
                value={firmante}
                onChange={(e) => setFirmante(e.target.value)}
              />
            </div>
          )}

          <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', marginTop: '.4rem' }}>
            <div className="form-row" style={{ flex: '1 1 130px', margin: 0 }}>
              <label>Vale desde</label>
              <input
                className="input"
                type="date"
                value={desde}
                min="2000-01-01"
                max="2100-12-31"
                onChange={(e) => setDesde(e.target.value)}
              />
              {faltaDesde && <small style={{ color: 'var(--danger)' }}>{faltaDesde}</small>}
            </div>
            <div className="form-row" style={{ flex: '2 1 160px', margin: 0 }}>
              <label>Motivo (opcional)</label>
              <input
                className="input"
                placeholder="Ej. Logo institucional oficial"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
              />
            </div>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            style={{ marginTop: '.5rem' }}
            onClick={() => void subir()}
            disabled={!!falta || subiendo}
          >
            {subiendo ? 'Subiendo…' : 'Cargar'}
          </button>
          {falta && falta !== faltaArchivo && falta !== faltaDesde && (
            <small className="hint muted" style={{ marginLeft: '.5rem' }}>
              {falta}
            </small>
          )}
        </div>
      )}
    </div>
  );
}

/** Tarjeta institucional para Golden Touch 1127, C.A. */
function TarjetaImagenGt({
  clase,
  titulo,
  ayuda,
  versiones,
  puedeEditar,
  onCambio,
}: {
  clase: ClaseImagenAgente;
  titulo: string;
  ayuda: string;
  versiones: ImagenAgente[];
  puedeEditar: boolean;
  onCambio: () => void;
}) {
  const vigente = versionVigente(versiones);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [desde, setDesde] = useState(hoyIso());
  const [firmante, setFirmante] = useState('');
  const [motivo, setMotivo] = useState('');
  const [subiendo, setSubiendo] = useState(false);
  const faltaArchivo = archivo ? faltaEnImagen(archivo) : null;
  const faltaDesde = desde
    ? faltaEnFechaRango(desde, `la fecha «vale desde» ${clase === 'logo' ? 'del logo' : clase === 'firma' ? 'de la firma' : 'del sello'}`)
    : 'Indica desde qué fecha vale la imagen.';
  const faltaFirmante = clase === 'firma' && !firmante.trim() ? 'Indica el nombre y el cargo de quien firma.' : null;
  const falta = !archivo ? 'Elige la imagen.' : faltaArchivo ?? faltaFirmante ?? faltaDesde;

  async function subir() {
    if (!archivo || falta) {
      if (falta) toast(falta, 'error');
      return;
    }
    setSubiendo(true);
    try {
      await subirImagenAgente(clase, archivo, desde, { firmante, motivo });
      toast(`${titulo}: imagen cargada para Golden Touch.`, 'success');
      setArchivo(null);
      setMotivo('');
      onCambio();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo cargar la imagen.', 'error');
    } finally {
      setSubiendo(false);
    }
  }

  return (
    <div className="card" style={{ margin: 0 }}>
      <strong>{titulo}</strong>
      <p className="muted" style={{ fontSize: '.78rem', margin: '.2rem 0 .5rem' }}>
        {ayuda}
      </p>
      <div style={{ display: 'flex', gap: '.6rem', alignItems: 'center' }}>
        <ImagenRetencion
          ruta={vigente?.ruta}
          alt={`${titulo} vigente`}
          ancho={120}
          alto={70}
          vacio="Sin imagen: recuadro en blanco"
        />
        <div style={{ fontSize: '.8rem' }}>
          {vigente ? (
            <>
              Vigente desde {fechaCorta(vigente.desde)}
              {vigente.firmante && <div>{vigente.firmante}</div>}
            </>
          ) : (
            <span className="muted">Sin imagen cargada.</span>
          )}
        </div>
      </div>

      {versiones.length > 1 && (
        <details style={{ marginTop: '.5rem' }}>
          <summary className="muted" style={{ cursor: 'pointer', fontSize: '.8rem' }}>
            Versiones ({versiones.length})
          </summary>
          {versiones.map((v) => (
            <div
              key={v.id}
              style={{
                display: 'flex',
                gap: '.5rem',
                alignItems: 'center',
                padding: '.25rem 0',
                opacity: v.activo ? 1 : 0.55,
              }}
            >
              <ImagenRetencion ruta={v.ruta} alt={`${titulo} desde ${fechaCorta(v.desde)}`} ancho={60} alto={36} />
              <span style={{ fontSize: '.76rem' }}>
                Desde {fechaCorta(v.desde)}
                {v.firmante ? ` · ${v.firmante}` : ''}
                {v.motivo ? ` · ${rotuloMotivo(v.motivo)}` : ''}
                {!v.activo ? ' · desactivada' : ''}
              </span>
            </div>
          ))}
        </details>
      )}

      {puedeEditar && (
        <div style={{ marginTop: '.6rem', borderTop: '1px solid var(--border)', paddingTop: '.5rem' }}>
          <div className="form-row" style={{ margin: 0 }}>
            <label>Imagen nueva (PNG o JPG, hasta 1 MB)</label>
            <input
              className="input"
              type="file"
              accept="image/png,image/jpeg"
              onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
            />
            {faltaArchivo && <small style={{ color: 'var(--danger)' }}>{faltaArchivo}</small>}
          </div>
          {clase === 'firma' && (
            <div className="form-row" style={{ margin: '.4rem 0 0' }}>
              <label>Quién firma (nombre y cargo)</label>
              <input className="input" value={firmante} onChange={(e) => setFirmante(e.target.value)} />
            </div>
          )}
          <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', marginTop: '.4rem' }}>
            <div className="form-row" style={{ flex: '1 1 130px', margin: 0 }}>
              <label>Vale desde</label>
              <input
                className="input"
                type="date"
                value={desde}
                min="2000-01-01"
                max="2100-12-31"
                onChange={(e) => setDesde(e.target.value)}
              />
              {faltaDesde && <small style={{ color: 'var(--danger)' }}>{faltaDesde}</small>}
            </div>
            <div className="form-row" style={{ flex: '2 1 160px', margin: 0 }}>
              <label>Motivo</label>
              <input className="input" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
            </div>
          </div>
          <button
            type="button"
            className="btn"
            style={{ marginTop: '.5rem' }}
            onClick={() => void subir()}
            disabled={!!falta || subiendo}
          >
            {subiendo ? 'Subiendo…' : 'Cargar'}
          </button>
          {falta && falta !== faltaArchivo && falta !== faltaDesde && (
            <small className="hint muted" style={{ marginLeft: '.5rem' }}>
              {falta}
            </small>
          )}
        </div>
      )}
    </div>
  );
}
