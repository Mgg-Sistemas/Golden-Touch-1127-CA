import { useState } from 'react';
import { Link } from 'react-router-dom';

export type CategoriaDiagramaGt =
  | 'TODOS'
  | 'COMPRAS'
  | 'FISCAL'
  | 'ADMINISTRACION'
  | 'COMBUSTIBLE'
  | 'INVENTARIO'
  | 'FLOTA'
  | 'TESORERIA'
  | 'SISTEMA';

interface CategoriaFiltro {
  id: CategoriaDiagramaGt;
  label: string;
  icono: string;
  conteo: number;
}

const CATEGORIAS: CategoriaFiltro[] = [
  { id: 'TODOS', label: 'Todos los flujos', icono: '🗺️', conteo: 8 },
  { id: 'COMPRAS', label: 'Compras y Delivery', icono: '🛒', conteo: 1 },
  { id: 'FISCAL', label: 'Retenciones y SENIAT', icono: '🧾', conteo: 1 },
  { id: 'ADMINISTRACION', label: 'Administración y Docs', icono: '💼', conteo: 1 },
  { id: 'COMBUSTIBLE', label: 'Combustible y Mermas', icono: '⛽', conteo: 1 },
  { id: 'INVENTARIO', label: 'Inventario y Casiterita', icono: '📦', conteo: 1 },
  { id: 'FLOTA', label: 'Flota y Mantenimiento', icono: '🚜', conteo: 1 },
  { id: 'TESORERIA', label: 'Tesorería y Tasas BCV', icono: '🏦', conteo: 1 },
  { id: 'SISTEMA', label: 'Seguridad y Auditoría', icono: '⚙️', conteo: 1 },
];

export function DiagramasFlujos() {
  const [categoria, setCategoria] = useState<CategoriaDiagramaGt>('TODOS');
  const ver = (cat: CategoriaDiagramaGt) => categoria === 'TODOS' || categoria === cat;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      {/* Cabecera + Simbología + Filtros */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '.9rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '.5rem' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Diagramas de Procesos y Flujos Operativos</h2>
            <small className="muted">
              Arquitectura visual de los circuitos críticos de GOLDEN TOUCH 1127 C.A.
            </small>
          </div>
          <span className="badge" style={{ fontFamily: 'var(--font-mono)' }}>
            D. 1.808 · G.O. 43.484 · SUDEBAN
          </span>
        </div>

        <div className="gt-manual-chips" role="group" aria-label="Filtrar diagramas por proceso">
          {CATEGORIAS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategoria(c.id)}
              className={`gt-manual-chip ${categoria === c.id ? 'activa' : ''}`}
            >
              <span>{c.icono}</span>
              <span>{c.label}</span>
              <span className="gt-manual-pill-count">{c.conteo}</span>
            </button>
          ))}
        </div>

        <div>
          <small className="muted" style={{ display: 'block', marginBottom: '.4rem', textTransform: 'uppercase', letterSpacing: '.06em', fontWeight: 700, fontSize: '.7rem' }}>
            Simbología oficial de los diagramas
          </small>
          <div className="gt-diag-leyenda">
            <div className="gt-diag-leyenda-item">
              <span style={{ width: 11, height: 11, borderRadius: 99, background: '#4aa8ff', flexShrink: 0 }} />
              <span>1. Proceso / Acción</span>
            </div>
            <div className="gt-diag-leyenda-item">
              <span style={{ width: 11, height: 11, borderRadius: 2, background: '#f5b133', transform: 'rotate(45deg)', flexShrink: 0 }} />
              <span>2. Decisión / Bifurcación</span>
            </div>
            <div className="gt-diag-leyenda-item">
              <span style={{ width: 11, height: 11, borderRadius: 2, background: '#29c081', flexShrink: 0 }} />
              <span>3. Documento Legal / Cierre</span>
            </div>
            <div className="gt-diag-leyenda-item">
              <span style={{ width: 11, height: 11, borderRadius: 2, background: '#ef4f5e', flexShrink: 0 }} />
              <span>4. Bloqueo / Control</span>
            </div>
            <div className="gt-diag-leyenda-item">
              <span style={{ width: 11, height: 11, borderRadius: 2, background: '#ff8a00', flexShrink: 0 }} />
              <span>5. Regla / Fórmula</span>
            </div>
          </div>
        </div>
      </div>

      {/* 1. COMPRAS Y DELIVERY */}
      {ver('COMPRAS') && (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '.9rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '.5rem' }}>
            <div>
              <span className="badge" style={{ fontFamily: 'var(--font-mono)', marginBottom: '.25rem' }}>FLUJO 01 · COMPRAS Y DELIVERY</span>
              <h3 style={{ margin: 0 }}>Ciclo de Pedido (SP), Aprobación Gerencial, Pago, Delivery y Recepción</h3>
            </div>
            <Link to="/app/pedidos" className="btn btn-sm btn-ghost">↗ Ir a Pedidos</Link>
          </div>

          <div className="gt-diag-svg-box">
            <svg viewBox="0 0 880 120" style={{ width: '100%', minWidth: 660, height: 'auto' }} fill="none">
              <rect x="10" y="24" width="120" height="58" rx="8" fill="#1b2638" stroke="#4aa8ff" strokeWidth="1.8" />
              <text x="70" y="47" fill="#e7ecf3" fontSize="11" fontWeight="bold" textAnchor="middle">1. Solicitud (SP)</text>
              <text x="70" y="65" fill="#9aa6b5" fontSize="9.5" textAnchor="middle">Nota obligatoria</text>
              <line x1="130" y1="53" x2="158" y2="53" stroke="#ff8a00" strokeWidth="2" />
              <polygon points="154,48 164,53 154,58" fill="#ff8a00" />

              <rect x="164" y="24" width="122" height="58" rx="8" fill="#2a2216" stroke="#f5b133" strokeWidth="1.8" />
              <text x="225" y="47" fill="#ffd07a" fontSize="11" fontWeight="bold" textAnchor="middle">2. ¿Stock Almacén?</text>
              <text x="225" y="65" fill="#9aa6b5" fontSize="9.5" textAnchor="middle">Revisión previa</text>
              <line x1="286" y1="53" x2="314" y2="53" stroke="#ff8a00" strokeWidth="2" />
              <polygon points="310,48 320,53 310,58" fill="#ff8a00" />

              <rect x="320" y="24" width="128" height="58" rx="8" fill="#1b2638" stroke="#4aa8ff" strokeWidth="1.8" />
              <text x="384" y="47" fill="#e7ecf3" fontSize="11" fontWeight="bold" textAnchor="middle">3. Cotizar Ofertas</text>
              <text x="384" y="65" fill="#9aa6b5" fontSize="9.5" textAnchor="middle">SACO/CAJA → UND</text>
              <line x1="448" y1="53" x2="476" y2="53" stroke="#ff8a00" strokeWidth="2" />
              <polygon points="472,48 482,53 472,58" fill="#ff8a00" />

              <rect x="482" y="24" width="126" height="58" rx="8" fill="#2a2216" stroke="#ff8a00" strokeWidth="1.8" />
              <text x="545" y="47" fill="#ffd54a" fontSize="11" fontWeight="bold" textAnchor="middle">4. Aprobación GG</text>
              <text x="545" y="65" fill="#9aa6b5" fontSize="9.5" textAnchor="middle">Emite OC + Pago</text>
              <line x1="608" y1="53" x2="636" y2="53" stroke="#ff8a00" strokeWidth="2" />
              <polygon points="632,48 642,53 632,58" fill="#ff8a00" />

              <rect x="642" y="24" width="112" height="58" rx="8" fill="#1b2638" stroke="#4aa8ff" strokeWidth="1.8" />
              <text x="698" y="47" fill="#e7ecf3" fontSize="11" fontWeight="bold" textAnchor="middle">5. Delivery / Carga</text>
              <text x="698" y="65" fill="#9aa6b5" fontSize="9.5" textAnchor="middle">Traslado a almacén</text>
              <line x1="754" y1="53" x2="774" y2="53" stroke="#29c081" strokeWidth="2" />
              <polygon points="770,48 780,53 770,58" fill="#29c081" />

              <rect x="780" y="24" width="90" height="58" rx="8" fill="#142b23" stroke="#29c081" strokeWidth="1.8" />
              <text x="825" y="47" fill="#29c081" fontSize="11" fontWeight="bold" textAnchor="middle">6. Recepción</text>
              <text x="825" y="65" fill="#e7ecf3" fontSize="9.5" textAnchor="middle">Stock + PMP</text>
            </svg>
          </div>

          <div className="gt-diag-nodos">
            <div className="gt-diag-nodo">
              <strong style={{ color: 'var(--info)', fontSize: '.8rem' }}>1. Solicitud (SP) y Aviso</strong>
              <small className="muted">Busca similares en Inventario antes de crear producto nuevo. La nota obligatoria viaja hasta Tesorería.</small>
            </div>
            <div className="gt-diag-nodo decision">
              <strong style={{ color: 'var(--warning)', fontSize: '.8rem' }}>2. Cambio de Proveedor</strong>
              <small className="muted">Si el proveedor desiste, «Cambiar proveedor» regresa la OC a cotización y exige nueva aprobación de Gerencia.</small>
            </div>
            <div className="gt-diag-nodo riesgo">
              <strong style={{ color: 'var(--danger)', fontSize: '.8rem' }}>3. Compra Directa Finalizada</strong>
              <small className="muted">No se borra directo: primero «Reabrir» para revertir dinero a caja y salida del inventario.</small>
            </div>
            <div className="gt-diag-nodo regla">
              <strong style={{ color: 'var(--primary)', fontSize: '.8rem' }}>4. Ventanas Minimizadas</strong>
              <small className="muted">Con «−» se minimizan hasta 3 órdenes en la barra inferior dentro de Pedidos/Compras.</small>
            </div>
          </div>
        </section>
      )}

      {/* 2. RETENCIONES FISCALES */}
      {ver('FISCAL') && (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '.9rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '.5rem' }}>
            <div>
              <span className="badge" style={{ fontFamily: 'var(--font-mono)', marginBottom: '.25rem' }}>FLUJO 02 · TRIBUTARIO SENIAT</span>
              <h3 style={{ margin: 0 }}>Retenciones ISLR / ISAE / IVA, Desglose Decreto 1.808 y Reintegros</h3>
            </div>
            <Link to="/app/retenciones" className="btn btn-sm btn-ghost">↗ Abrir Retenciones</Link>
          </div>

          <div className="gt-diag-svg-box">
            <svg viewBox="0 0 880 165" style={{ width: '100%', minWidth: 660, height: 'auto' }} fill="none">
              {/* Origen */}
              <rect x="10" y="45" width="150" height="72" rx="8" fill="#1b2638" stroke="#4aa8ff" strokeWidth="1.8" />
              <text x="85" y="69" fill="#e7ecf3" fontSize="11" fontWeight="bold" textAnchor="middle">1. Factura Fiscal</text>
              <text x="85" y="87" fill="#9aa6b5" fontSize="9.5" textAnchor="middle">OC / Directa / Buzón Móvil</text>
              <text x="85" y="103" fill="#ffd07a" fontSize="9" textAnchor="middle">Soporte PDF/Foto obligatorio</text>
              <line x1="160" y1="81" x2="195" y2="81" stroke="#ff8a00" strokeWidth="2" />
              <polygon points="191,76 201,81 191,86" fill="#ff8a00" />

              {/* Formula base */}
              <rect x="201" y="34" width="218" height="94" rx="8" fill="#2a2216" stroke="#ff8a00" strokeWidth="1.8" />
              <text x="310" y="56" fill="#ffd54a" fontSize="11" fontWeight="bold" textAnchor="middle">2. Desglose Decreto 1.808</text>
              <text x="310" y="75" fill="#e7ecf3" fontSize="10" fontFamily="monospace" textAnchor="middle">Base = Total − IVA − Exento</text>
              <text x="310" y="94" fill="#9aa6b5" fontSize="9" textAnchor="middle">Modo «Monto» o «% Calcula (16%)»</text>
              <text x="310" y="112" fill="#29c081" fontSize="9" textAnchor="middle">ISLR/ISAE excluyen el IVA siempre</text>
              <line x1="419" y1="81" x2="454" y2="81" stroke="#ff8a00" strokeWidth="2" />
              <polygon points="450,76 460,81 450,86" fill="#ff8a00" />

              {/* Bifurcacion liquidacion */}
              <rect x="460" y="16" width="175" height="58" rx="8" fill="#142b23" stroke="#29c081" strokeWidth="1.8" />
              <text x="547" y="39" fill="#29c081" fontSize="10.5" fontWeight="bold" textAnchor="middle">3A. Deducción al Pagar</text>
              <text x="547" y="57" fill="#e7ecf3" fontSize="9.5" textAnchor="middle">Neto = Total − Retenido</text>

              <rect x="460" y="92" width="175" height="58" rx="8" fill="#2a2216" stroke="#f5b133" strokeWidth="1.8" />
              <text x="547" y="115" fill="#ffd07a" fontSize="10.5" fontWeight="bold" textAnchor="middle">3B. Ya Pagada (100%)</text>
              <text x="547" y="133" fill="#e7ecf3" fontSize="9.5" textAnchor="middle">Crea Reintegro Pendiente</text>

              <line x1="635" y1="45" x2="670" y2="75" stroke="#29c081" strokeWidth="2" />
              <line x1="635" y1="121" x2="670" y2="90" stroke="#f5b133" strokeWidth="2" />

              {/* Cierre */}
              <rect x="670" y="42" width="198" height="78" rx="8" fill="#142b23" stroke="#29c081" strokeWidth="1.8" />
              <text x="769" y="66" fill="#29c081" fontSize="11" fontWeight="bold" textAnchor="middle">4. Comprobante R14 + SENIAT</text>
              <text x="769" y="84" fill="#e7ecf3" fontSize="9.5" textAnchor="middle">Correlativo único (no reutilizable)</text>
              <text x="769" y="102" fill="#9aa6b5" fontSize="9" textAnchor="middle">XML ISLR · TXT IVA (MGG Especial)</text>
            </svg>
          </div>

          <div className="gt-diag-reglas-grid">
            <div className="gt-diag-nodo regla">
              <strong style={{ color: 'var(--primary)', fontSize: '.82rem' }}>Régimen por Empresa</strong>
              <small className="muted">Solo <strong>MGG</strong> es Contribuyente Especial (IVA + ISLR + ISAE). <strong>Golden Touch</strong>, <strong>MTO</strong> y demás son Ordinarios (ISLR + ISAE).</small>
            </div>
            <div className="gt-diag-nodo legal">
              <strong style={{ color: 'var(--success)', fontSize: '.82rem' }}>Sustraendo vs Exento</strong>
              <small className="muted">Sustraendo = (% × UT × 83,3334) solo para P. Naturales (V-/E-). En jurídicas (J-) es 0,00; nunca confundir con Exento.</small>
            </div>
            <div className="gt-diag-nodo riesgo">
              <strong style={{ color: 'var(--danger)', fontSize: '.82rem' }}>Correlativos Inviolables</strong>
              <small className="muted">Si hay error, anula en Realizadas con motivo y emite otro. El número anulado queda auditado de por vida.</small>
            </div>
          </div>
        </section>
      )}

      {/* 3. ADMINISTRACION */}
      {ver('ADMINISTRACION') && (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '.9rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '.5rem' }}>
            <div>
              <span className="badge" style={{ fontFamily: 'var(--font-mono)', marginBottom: '.25rem' }}>FLUJO 03 · ADMINISTRACIÓN Y CUMPLIMIENTO</span>
              <h3 style={{ margin: 0 }}>Clasificación Documental, Matriz Parafiscal y Alertas de Vencimiento</h3>
            </div>
            <Link to="/app/administracion" className="btn btn-sm btn-ghost">↗ Abrir Administración</Link>
          </div>

          <div className="gt-diag-nodos">
            <div className="gt-diag-nodo">
              <strong style={{ color: 'var(--info)', fontSize: '.82rem' }}>1. Selección / Matriz Parafiscal</strong>
              <small className="muted">Elige empresa (GT, MGG, F. Gometa, M.I.T.S) o haz clic directo en INCES, BANAVIH, IVSS o MINTRAS.</small>
            </div>
            <div className="gt-diag-nodo decision">
              <strong style={{ color: 'var(--warning)', fontSize: '.82rem' }}>2. Auto-detección Inteligente</strong>
              <small className="muted">Archivos con ISLR, IVA, IGTF, ISAE o DPP sugieren carpeta «Tributario y Municipal» y prellenan tu usuario como responsable.</small>
            </div>
            <div className="gt-diag-nodo regla">
              <strong style={{ color: 'var(--primary)', fontSize: '.82rem' }}>3. Vigencia y Agenda</strong>
              <small className="muted">Botones rápidos (15d, 1m, 3m, 1 año, 3 años, Permanente) calculan alertas previas al vencimiento.</small>
            </div>
            <div className="gt-diag-nodo legal">
              <strong style={{ color: 'var(--success)', fontSize: '.82rem' }}>4. Cobertura y Respaldo</strong>
              <small className="muted">Almacenamiento seguro por empresa con vista previa embebida y control de documentos vencidos.</small>
            </div>
          </div>
        </section>
      )}

      {/* 4. COMBUSTIBLE */}
      {ver('COMBUSTIBLE') && (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '.9rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '.5rem' }}>
            <div>
              <span className="badge" style={{ fontFamily: 'var(--font-mono)', marginBottom: '.25rem' }}>FLUJO 04 · COMBUSTIBLE Y SURTIDOR</span>
              <h3 style={{ margin: 0 }}>Tanques, Surtidor por Contadores (HI/HF), Traslados y Mermas</h3>
            </div>
            <Link to="/app/combustible" className="btn btn-sm btn-ghost">↗ Abrir Combustible</Link>
          </div>

          <div className="gt-diag-svg-box">
            <svg viewBox="0 0 880 120" style={{ width: '100%', minWidth: 640, height: 'auto' }} fill="none">
              <rect x="12" y="22" width="160" height="68" rx="8" fill="#142b23" stroke="#29c081" strokeWidth="1.8" />
              <text x="92" y="46" fill="#29c081" fontSize="11" fontWeight="bold" textAnchor="middle">Entrada / Cisterna</text>
              <text x="92" y="64" fill="#e7ecf3" fontSize="9.5" textAnchor="middle">Suma litros al tanque</text>
              <line x1="172" y1="56" x2="210" y2="56" stroke="#ff8a00" strokeWidth="2" />
              <polygon points="206,51 216,56 206,61" fill="#ff8a00" />

              <rect x="216" y="22" width="180" height="68" rx="8" fill="#1b2638" stroke="#4aa8ff" strokeWidth="1.8" />
              <text x="306" y="46" fill="#e7ecf3" fontSize="11" fontWeight="bold" textAnchor="middle">Tanque + Surtidor</text>
              <text x="306" y="64" fill="#ffd07a" fontSize="9.5" fontFamily="monospace" textAnchor="middle">Litros = HF − HI (arrastre)</text>
              <line x1="396" y1="56" x2="434" y2="56" stroke="#ff8a00" strokeWidth="2" />
              <polygon points="430,51 440,56 430,61" fill="#ff8a00" />

              <rect x="440" y="22" width="190" height="68" rx="8" fill="#2a2216" stroke="#f5b133" strokeWidth="1.8" />
              <text x="535" y="46" fill="#ffd07a" fontSize="11" fontWeight="bold" textAnchor="middle">Despacho a Flota Activa</text>
              <text x="535" y="64" fill="#9aa6b5" fontSize="9.5" textAnchor="middle">Actualiza horómetro / km</text>
              <line x1="630" y1="56" x2="668" y2="56" stroke="#ff8a00" strokeWidth="2" />
              <polygon points="664,51 674,56 664,61" fill="#ff8a00" />

              <rect x="674" y="22" width="192" height="68" rx="8" fill="#2a191e" stroke="#ef4f5e" strokeWidth="1.8" />
              <text x="770" y="46" fill="#ef4f5e" fontSize="11" fontWeight="bold" textAnchor="middle">Traslados y Mermas (%)</text>
              <text x="770" y="64" fill="#e7ecf3" fontSize="9.5" textAnchor="middle">Conciliación y alerta nivel bajo</text>
            </svg>
          </div>
        </section>
      )}

      {/* 5. INVENTARIO Y CASITERITA */}
      {ver('INVENTARIO') && (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '.9rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '.5rem' }}>
            <div>
              <span className="badge" style={{ fontFamily: 'var(--font-mono)', marginBottom: '.25rem' }}>FLUJO 05 · INVENTARIO Y DEPÓSITOS</span>
              <h3 style={{ margin: 0 }}>Inventario General, Depósitos Independientes y Puente Casiterita</h3>
            </div>
            <Link to="/app/inventario" className="btn btn-sm btn-ghost">↗ Abrir Inventario</Link>
          </div>

          <div className="gt-diag-nodos">
            <div className="gt-diag-nodo">
              <strong style={{ color: 'var(--info)', fontSize: '.82rem' }}>Inventario General</strong>
              <small className="muted">Único inventario conectado a Solicitudes de Pedido, Compras, Cocina, Ventas y Dashboard.</small>
            </div>
            <div className="gt-diag-nodo regla">
              <strong style={{ color: 'var(--primary)', fontSize: '.82rem' }}>Depósitos Independientes</strong>
              <small className="muted">Mina, Reutilizables y Dañados tienen catálogo, kardex y permisos propios por rol.</small>
            </div>
            <div className="gt-diag-nodo legal">
              <strong style={{ color: 'var(--success)', fontSize: '.82rem' }}>Puente Inter-Sistema</strong>
              <small className="muted">Traslado de Casiterita hacia «LOS PINOS - CASITERITA» descuenta aquí y acredita en el otro sistema con su PMP.</small>
            </div>
            <div className="gt-diag-nodo riesgo">
              <strong style={{ color: 'var(--danger)', fontSize: '.82rem' }}>Motivo Obligatorio en BD</strong>
              <small className="muted">Entradas, salidas, ajustes y consumos manuales exigen motivo (≥ 3 letras) impuesto en base de datos.</small>
            </div>
          </div>
        </section>
      )}

      {/* 6. FLOTA Y MANTENIMIENTO */}
      {ver('FLOTA') && (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '.9rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '.5rem' }}>
            <div>
              <span className="badge" style={{ fontFamily: 'var(--font-mono)', marginBottom: '.25rem' }}>FLUJO 06 · MAQUINARIA Y MANTENIMIENTO</span>
              <h3 style={{ margin: 0 }}>Lectura desde Combustible, Alerta al 10% y Reinicio de Contador</h3>
            </div>
            <Link to="/app/maquinaria" className="btn btn-sm btn-ghost">↗ Abrir Maquinaria</Link>
          </div>

          <div className="gt-diag-nodos">
            <div className="gt-diag-nodo">
              <strong style={{ color: 'var(--info)', fontSize: '.82rem' }}>1. Lectura Vigente</strong>
              <small className="muted">Horómetro (h) y Kilometraje (km) se actualizan automáticamente con cada despacho en Combustible.</small>
            </div>
            <div className="gt-diag-nodo decision">
              <strong style={{ color: 'var(--warning)', fontSize: '.82rem' }}>2. Umbral Preventivo (10%)</strong>
              <small className="muted">Cuando falta ≤ 10% del intervalo configurado (ej. ≤ 25 h en servicio cada 250 h), salta alerta amarilla (o roja si venció).</small>
            </div>
            <div className="gt-diag-nodo legal">
              <strong style={{ color: 'var(--success)', fontSize: '.82rem' }}>3. Bitácora y Orden de Servicio</strong>
              <small className="muted">Registra cambio de aceite/pieza/filtro, repuestos ligados a Compras y hasta 4 documentos por equipo.</small>
            </div>
            <div className="gt-diag-nodo regla">
              <strong style={{ color: 'var(--primary)', fontSize: '.82rem' }}>4. Reinicio Manual Explícito</strong>
              <small className="muted">Pagar no reinicia la alerta: debes pulsar «✔ Mantt. hecho» para fijar la nueva base del próximo intervalo.</small>
            </div>
          </div>
        </section>
      )}

      {/* 7. TESORERIA Y TASAS */}
      {ver('TESORERIA') && (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '.9rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '.5rem' }}>
            <div>
              <span className="badge" style={{ fontFamily: 'var(--font-mono)', marginBottom: '.25rem' }}>FLUJO 07 · TESORERÍA Y TASAS BCV</span>
              <h3 style={{ margin: 0 }}>Cajas Atómicas Multimoneda (Bs / $) y Feriados SUDEBAN</h3>
            </div>
            <Link to="/app/tesoreria" className="btn btn-sm btn-ghost">↗ Abrir Tesorería</Link>
          </div>

          <div className="gt-diag-reglas-grid">
            <div className="gt-diag-nodo regla">
              <strong style={{ color: 'var(--primary)', fontSize: '.82rem' }}>Tasa Congelada Históricamente</strong>
              <small className="muted">Cada documento guarda la tasa BCV de su fecha; aumentos futuros del dólar no alteran registros pasados. En feriados SUDEBAN rige la última tasa hábil.</small>
            </div>
            <div className="gt-diag-nodo riesgo">
              <strong style={{ color: 'var(--danger)', fontSize: '.82rem' }}>Control Anti-Sobregiro en Servidor</strong>
              <small className="muted">Los cobros y pagos bloquean el saldo de la caja de forma atómica en el servidor para evitar saldos negativos concurrentes.</small>
            </div>
          </div>
        </section>
      )}

      {/* 8. SISTEMA Y AUDITORIA */}
      {ver('SISTEMA') && (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '.9rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '.5rem' }}>
            <div>
              <span className="badge" style={{ fontFamily: 'var(--font-mono)', marginBottom: '.25rem' }}>FLUJO 08 · SEGURIDAD, AUDITORÍA Y RESPALDO</span>
              <h3 style={{ margin: 0 }}>Huella Local, Bloqueo de Intentos, Auditoría Inmutable y Respaldos .SQL</h3>
            </div>
            <Link to="/app/ajustes" className="btn btn-sm btn-ghost">↗ Ir a Ajustes</Link>
          </div>

          <div className="gt-diag-nodos">
            <div className="gt-diag-nodo riesgo">
              <strong style={{ color: 'var(--danger)', fontSize: '.82rem' }}>Bloqueo por 3 Intentos</strong>
              <small className="muted">Al 3.er fallo bloquea clave y huella; solo admin desbloquea volviendo a «gt-2026» con cambio obligatorio.</small>
            </div>
            <div className="gt-diag-nodo">
              <strong style={{ color: 'var(--info)', fontSize: '.82rem' }}>Acceso por Huella / Biometría</strong>
              <small className="muted">Llave ligada al equipo; cambiar la clave revoca todas las sesiones y accesos biométricos remotos.</small>
            </div>
            <div className="gt-diag-nodo regla">
              <strong style={{ color: 'var(--primary)', fontSize: '.82rem' }}>Auditoría y Presencia</strong>
              <small className="muted">Log append-only con valor anterior → nuevo, tiempo conectado por día y exportación PDF.</small>
            </div>
            <div className="gt-diag-nodo legal">
              <strong style={{ color: 'var(--success)', fontSize: '.82rem' }}>Respaldo .SQL (30 días)</strong>
              <small className="muted">Descarga completa .sql manual o envío automático en ZIP cada 30 días para administradores/analistas.</small>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
