/* ============================================================
   Golden Touch · Cocina · Guía del módulo (preguntas frecuentes)

   Actualizada al ciclo de cierre manual: no existe plazo fijo de 21 días
   ni descarte de mercado; todo cierre conserva el saldo en inventario.
   ============================================================ */
import type { ReactNode } from 'react';

interface Entrada {
  pregunta: string;
  respuesta: ReactNode;
}

const DUDAS: Entrada[] = [
  {
    pregunta: '¿Qué significa «Disponible» y qué es «Saldo en inventario»?',
    respuesta: (
      <>
        <strong>Disponible</strong> es el total disponible para consumo en el ciclo: saldo inicial más las entradas registradas desde el inicio.{' '}
        <strong>Saldo en inventario</strong> es la existencia actual en Inventario General.{' '}
        <strong>Consumo</strong> corresponde únicamente a las comidas registradas dentro del período.
      </>
    ),
  },
  {
    pregunta: '¿Por qué el saldo calculado puede diferir del saldo en inventario?',
    respuesta: (
      <>
        Porque el saldo en inventario refleja la existencia real del sistema. Una diferencia indica movimientos externos a la ventana del ciclo:{' '}
        <strong>salidas manuales, ajustes, traslados, conteos físicos</strong> o comidas con fecha anterior al inicio del mercado.
      </>
    ),
  },
  {
    pregunta: '¿Qué se contabiliza como consumo y qué como merma o salida?',
    respuesta: (
      <>
        <strong>Consumo:</strong> únicamente desayunos, almuerzos y cenas registrados en este módulo dentro del ciclo.{' '}
        <strong>Mermas y salidas:</strong> bajas por daño, ajustes negativos, salidas manuales o traslados; se descuentan del inventario pero{' '}
        <strong>se excluyen del costo por plato</strong>.
      </>
    ),
  },
  {
    pregunta: '¿Por qué un artículo del inventario no aparece en la tabla?',
    respuesta: (
      <>
        La vista muestra primero los artículos activos de las categorías de cocina que tuvieron movimiento en el ciclo. Los que no tuvieron
        movimiento se muestran con <strong>«Mostrar sin movimiento»</strong>. Si tampoco aparece allí, verifique su categoría y estado activo en Inventario.
      </>
    ),
  },
  {
    pregunta: '¿Cuándo se cierra un mercado?',
    respuesta: (
      <>
        El cierre es <strong>manual</strong> y no tiene plazo fijo. Un mercado abierto acumula sus movimientos hasta la fecha de cierre seleccionada
        (por defecto hoy). Al cerrar, el reporte se conserva en <strong>Mercados cerrados</strong> y se genera el PDF correspondiente.
      </>
    ),
  },
  {
    pregunta: '¿Se pierde el saldo existente al cerrar un mercado?',
    respuesta: (
      <>
        <strong>No.</strong> El saldo existente en Inventario General pasa automáticamente como <strong>saldo inicial del siguiente ciclo</strong>.
        Todos los movimientos del ciclo cerrado quedan registrados en el histórico sin modificarse por cambios posteriores.
      </>
    ),
  },
  {
    pregunta: '¿Para qué sirve «Corte de mercado»?',
    respuesta: (
      <>
        Se utiliza al recibir una nueva compra. <strong>El saldo previo inicia el nuevo ciclo, sumado a la nueva entrada.</strong> El ciclo anterior
        se conserva en <strong>Mercados cerrados</strong> mostrando únicamente sus entradas.
      </>
    ),
  },
];

/** Guía plegada con preguntas frecuentes del módulo en lenguaje neutro. */
export function LeyendaCocina() {
  return (
    <details
      className="hint"
      style={{
        marginTop: '1rem',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-sm, 8px)',
        padding: '.55rem .8rem',
        background: 'var(--bg-1)',
      }}
    >
      <summary style={{ cursor: 'pointer', fontSize: '.82rem', color: 'var(--text-muted)', userSelect: 'none' }}>
        ❔ Guía del módulo · reglas de cálculo y conciliación
      </summary>
      <dl style={{ margin: '.65rem 0 .1rem', fontSize: '.82rem', lineHeight: 1.55 }}>
        {DUDAS.map((d) => (
          <div key={d.pregunta} style={{ marginBottom: '.7rem' }}>
            <dt style={{ fontWeight: 600, marginBottom: '.15rem' }}>{d.pregunta}</dt>
            <dd className="muted" style={{ margin: 0 }}>{d.respuesta}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
