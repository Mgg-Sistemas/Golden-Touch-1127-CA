import type { PreguntaFrecuente } from './manualTipos';

export const PREGUNTAS_FRECUENTES_GT: PreguntaFrecuente[] = [
  {
    id: 'qa-gt-islr-base-iva',
    pregunta: '¿Cómo se calcula la base imponible de ISLR si la factura trae IVA y qué pongo en Total vs IVA?',
    area: 'RETENCIONES_FISCAL',
    respuestaCorta:
      'En Total de la factura va el monto bruto final (con IVA y exento). La base de ISLR/ISAE excluye el IVA (Decreto 1.808). Puedes escribir el monto del IVA en Bs/$ o usar el botón «% Calcula» (ej. 16%) para que el sistema lo desglose solo.',
    causaRaiz:
      'El Decreto 1.808 establece que la retención de ISLR recae sobre el ingreso neto gravable del proveedor, nunca sobre el IVA recaudado para el fisco. Si se escribe «16» en el campo de monto del IVA, el sistema solo restaría Bs 16 en lugar del 16% real.',
    accionSolucion:
      '1. En «Total de la factura» escribe el total bruto final de la factura física (ej. Bs 26.217,80).\n2. Si conoces el monto exacto del IVA impreso (ej. Bs 3.616,25), déjalo en modo «Monto» y escríbelo.\n3. Si prefieres no calcularlo a mano, cambia el selector del IVA a «% Calcula» y elige 16% (o 8% / 0%): el sistema calcula automáticamente el IVA (Bs 3.616,25) y la Base Gravable (Bs 22.601,55).\n4. Verifica que en la línea de ISLR la «Base gravable ISLR (sin IVA)» coincida con el subtotal sin IVA antes de registrar.',
    rutaRecomendada: '/app/retenciones',
    textoRuta: 'Abrir Retenciones',
    palabrasClave: ['islr', 'base imponible', 'iva', 'decreto 1808', 'total factura', '16%', 'calcula'],
  },
  {
    id: 'qa-gt-sustraendo-vs-exento',
    pregunta: '¿Qué significa cada columna del comprobante ISLR (Impuesto Causado, Sustraendo vs Exento)?',
    area: 'RETENCIONES_FISCAL',
    respuestaCorta:
      'El Sustraendo NO es el monto exento. El Sustraendo es una deducción legal en bolívares exclusiva para Personas Naturales Residentes (RIF V-/E-); en Personas Jurídicas (RIF J-) siempre es 0,00.',
    causaRaiz:
      'Según el Decreto 1.808, el sustraendo equivale a (% Retención × Valor UT × 83,3334) para personas naturales residentes. El monto exento de IVA es aparte y representa ítems que no generan IVA en la factura.',
    accionSolucion:
      '1. Total Factura: monto bruto final de la factura física.\n2. Base Imponible: monto neto gravable sin IVA.\n3. Impuesto Causado: en IVA es el IVA de la factura; en ISLR muestra el IVA comercial de la factura si así está parametrizado en el módulo.\n4. Sustraendo: 0,00 para empresas (J-); fórmula de UT para personas naturales residentes (V-/E-) cuando aplica el concepto.\n5. Monto Retenido: (Base × % Retención) − Sustraendo.',
    rutaRecomendada: '/app/retenciones',
    textoRuta: 'Ir al Libro Fiscal',
    palabrasClave: ['sustraendo', 'exento', 'impuesto causado', 'comprobante', 'persona natural', 'ut'],
  },
  {
    id: 'qa-gt-regimen-empresas',
    pregunta: '¿Por qué Golden Touch y MTO retienen ISLR e ISAE pero no IVA, mientras MGG sí retiene IVA?',
    area: 'RETENCIONES_FISCAL',
    respuestaCorta:
      'El módulo aplica el régimen tributario vigente de cada empresa: de toda la lista de empresas receptoras, solo MGG es Contribuyente Especial (retiene IVA, ISLR e ISAE), mientras Golden Touch, MTO y las demás son Contribuyentes Ordinarios (retienen ISLR e ISAE de base).',
    causaRaiz:
      'Solo los Contribuyentes Especiales designados por el SENIAT (Providencia SNAT/2025/000054) están obligados a actuar como agentes de retención de IVA. Las retenciones de ISLR (Decreto 1.808) e ISAE sí aplican a las empresas ordinarias.',
    accionSolucion:
      '1. Verifica en el selector superior de Retenciones cuál empresa receptora tienes activa (Golden Touch, MGG, MTO, etc.).\n2. Al registrar desde el formulario o el Buzón Móvil, el sistema habilita únicamente los tributos permitidos para esa empresa en Parámetros › Régimen.',
    rutaRecomendada: '/app/retenciones',
    textoRuta: 'Ver empresas y régimen',
    palabrasClave: ['mgg', 'mto', 'golden touch', 'especial', 'ordinario', 'iva', 'isae', 'islr'],
  },
  {
    id: 'qa-gt-retencion-reintegro',
    pregunta: '¿Qué hago si una compra ya se pagó al 100% y luego llega la factura para retener?',
    area: 'RETENCIONES_FISCAL',
    respuestaCorta:
      'Registra la retención seleccionando la modalidad «Retiene después (espera reintegro post-pago)». El sistema crea automáticamente la deuda por cobrar en «Reintegros pendientes».',
    causaRaiz:
      'Cuando Tesorería ya transfirió el 100% de la orden al proveedor sin descontar el impuesto, el proveedor debe reintegrar a la empresa el monto retenido para enterarlo al SENIAT.',
    accionSolucion:
      '1. En el registro de retención elige la modalidad de espera de reintegro (o si la OC ya figura pagada, el sistema lo detecta).\n2. Entrega el comprobante emitido al proveedor.\n3. Cuando el proveedor devuelva el monto (incluso en otra cuenta bancaria), ve a Retenciones › «Reintegros» y registra el ingreso conciliándolo con Tesorería.',
    rutaRecomendada: '/app/retenciones',
    textoRuta: 'Ir a Reintegros',
    palabrasClave: ['reintegro', 'pagada', 'post-pago', 'devolucion', 'tesoreria'],
  },
  {
    id: 'qa-gt-buzon-fechas',
    pregunta: '¿Cómo filtro en el Buzón de Facturas por la fecha impresa en la factura o por rango de días?',
    area: 'RETENCIONES_FISCAL',
    respuestaCorta:
      'En la barra de fechas del Buzón usa los botones «Fecha de carga» o «Fecha de factura» y luego escribe o selecciona el rango «Desde» / «Hasta» (o los botones de mes).',
    causaRaiz:
      'Muchas facturas físicas traen fecha del mes anterior aunque se fotografíen y carguen desde el teléfono días después. Separar ambos criterios evita perder facturas en cierres de mes.',
    accionSolucion:
      '1. Abre Retenciones › «Buzón Móvil».\n2. Toca «Fecha de factura» si buscas por el día impreso en el soporte, o «Fecha de carga» si buscas por cuándo se subió desde el teléfono.\n3. Llena «Desde» y «Hasta» (o usa «Mes actual» / «Mes anterior» / «Todos los meses»). Cada fila muestra debajo la fecha de factura y la fecha de carga.',
    rutaRecomendada: '/app/retenciones',
    textoRuta: 'Abrir Buzón Móvil',
    palabrasClave: ['buzon', 'fecha de carga', 'fecha de factura', 'desde', 'hasta', 'filtrar'],
  },
  {
    id: 'qa-gt-anular-comprobante',
    pregunta: '¿Puedo reutilizar o borrar el número de comprobante de una retención con error?',
    area: 'RETENCIONES_FISCAL',
    respuestaCorta:
      'No. La numeración secuencial de 14 dígitos (AAAAMMSSSSSSSS) o N10 nunca se reutiliza ni se borra; un comprobante anulado conserva su número y motivo como constancia fiscal.',
    causaRaiz:
      'El Art. 18 de la Providencia SNAT/2026/00093 (G.O. 43.484) y SNAT/2025/000054 exigen correlativos consecutivos e ininterrumpidos para auditoría y carga de archivos XML/TXT ante el SENIAT.',
    accionSolucion:
      '1. En Retenciones › «Realizadas», ubica el comprobante con error.\n2. Pulsa «Anular» e indica el motivo obligatorio.\n3. Emite un nuevo comprobante sobre la factura; la base de datos asignará automáticamente el siguiente correlativo libre.',
    rutaRecomendada: '/app/retenciones',
    textoRuta: 'Ver Realizadas',
    palabrasClave: ['anular', 'correlativo', 'comprobante', 'numero', 'seniat'],
  },
  {
    id: 'qa-gt-admin-clasificacion',
    pregunta: '¿Cómo clasifica automáticamente Administración los archivos fiscales/tributarios y qué hace con los responsables?',
    area: 'ADMINISTRACION_DOCS',
    respuestaCorta:
      'Al seleccionar un archivo cuyo nombre incluye ISLR, IVA, IGTF, ISAE, DPP, Municipal o impuestos relacionados, el módulo recomienda automáticamente la carpeta «Tributario y Municipal» y preselecciona al usuario que está cargando como responsable.',
    causaRaiz:
      'Evita que planillas y declaraciones tributarias caigan en «Otros Archivos» sin fecha de vigencia o queden atribuidas a otro analista.',
    accionSolucion:
      '1. Entra a Administración › Documentos y elige la empresa (GT, MGG, F. Gometa o M.I.T.S).\n2. Haz clic en cargar documento (o en un requisito directo de la Matriz Parafiscal: INCES, BANAVIH, IVSS, MINTRAS).\n3. Sube el PDF o imagen: el módulo sugiere carpeta, tipo (incluyendo DPP) y responsable actual, que puedes ajustar antes de guardar.',
    rutaRecomendada: '/app/administracion',
    textoRuta: 'Abrir Administración',
    palabrasClave: ['administracion', 'islr', 'iva', 'igtf', 'isae', 'dpp', 'carpeta', 'responsable', 'parafiscal'],
  },
  {
    id: 'qa-gt-cambiar-proveedor-oc',
    pregunta: 'Si el proveedor desistió en una Orden de Compra aprobada, ¿puedo cambiarle el nombre a mano?',
    area: 'PEDIDOS_COMPRAS',
    respuestaCorta:
      'No se edita el nombre a mano sobre la misma cotización. Debes usar la opción «Cambiar proveedor (volver a cotizar)» para seleccionar otra oferta y pasar nuevamente por aprobación de Gerencia.',
    causaRaiz:
      'Aprobar una OC compromete un monto, proveedor y cotización específica. Cambiar el proveedor sin re-aprobar rompería la trazabilidad financiera y el PDF oficial de la orden.',
    accionSolucion:
      '1. Abre la OC confirmada en Pedidos / Compras.\n2. En el bloque «¿El proveedor desistió? Cambia de proveedor», escribe el motivo obligatorio.\n3. Pulsa «Cambiar proveedor (volver a cotizar)».\n4. La OC regresa a cotizaciones manteniendo todas las ofertas previas; selecciona la nueva oferta ganadora para que Gerencia General la apruebe nuevamente.',
    rutaRecomendada: '/app/pedidos',
    textoRuta: 'Ir a Pedidos / Compras',
    palabrasClave: ['proveedor', 'desistio', 'oc', 'cotizacion', 'aprobacion', 'gerencia'],
  },
  {
    id: 'qa-gt-eliminar-compra-directa',
    pregunta: '¿Por qué no aparece el botón Eliminar en una Compra Directa «Finalizada»?',
    area: 'PEDIDOS_COMPRAS',
    respuestaCorta:
      'Una Compra Directa Finalizada ya movió caja e inventario. Para corregirla o eliminarla primero debes pulsar «Reabrir», lo que revierte el dinero a la caja exacta y revierte el ingreso al stock.',
    causaRaiz:
      'Protege la integridad contable y de almacén: borrar directamente una operación cerrada dejaría dinero o mercancía fantasma sin asiento de reverso.',
    accionSolucion:
      '1. Abre el detalle de la Compra Directa en estado «Finalizada».\n2. Pulsa «Reabrir» y confirma (el dinero regresa a la caja original en Bs/$ y se revierte la entrada al inventario).\n3. Una vez en estado «En proceso», ya queda habilitado «Eliminar» si necesitas descartarla.',
    rutaRecomendada: '/app/pedidos',
    textoRuta: 'Ver Compras',
    palabrasClave: ['compra directa', 'finalizada', 'reabrir', 'eliminar', 'caja', 'reverso'],
  },
  {
    id: 'qa-gt-minimizar-ordenes',
    pregunta: '¿Cómo puedo comparar o revisar varias órdenes de compra al mismo tiempo sin cerrar la que estoy viendo?',
    area: 'PEDIDOS_COMPRAS',
    respuestaCorta:
      'Usa el botón «−» (minimizar) junto a la «X» en la esquina del modal de detalle. Puedes tener hasta 3 órdenes minimizadas en la barra inferior.',
    causaRaiz:
      'El dock inferior conserva hasta 3 pestañas dentro del módulo de Pedidos/Compras y restaura la orden en vivo al hacer clic. Al salir hacia otro módulo el sistema avisa para no perder las pestañas abiertas.',
    accionSolucion:
      '1. Abre una orden y pulsa «−» arriba a la derecha.\n2. Verás la pestaña en la barra inferior (ej. 1/3) y podrás abrir otra orden.\n3. Haz clic en cualquier pestaña minimizada para restaurarla al instante sin perder datos.',
    rutaRecomendada: '/app/pedidos',
    textoRuta: 'Ir a Pedidos',
    palabrasClave: ['minimizar', 'pestañas', 'dock', 'ordenes', 'comparar'],
  },
  {
    id: 'qa-gt-presentaciones-genericos',
    pregunta: '¿Qué hago cuando compro por SACO/CAJA pero en el almacén se consume por KG o UNIDAD?',
    area: 'INVENTARIO_RECEPCIONES',
    respuestaCorta:
      'Configura las «Presentaciones de compra» en la ficha del producto (o al cotizar con «+ Otra presentación»). Al recibir, el sistema convierte automáticamente la cantidad a la unidad de uso y divide el costo.',
    causaRaiz:
      'Ejemplo: 4 SACOS de 25 KG ingresan al Inventario como 100 KG al costo del saco ÷ 25. Si además es un ítem genérico que no se stockea (como «MONTE SURTIDO»), márcalo como «No inventariable» para que se pague sin generar stock.',
    accionSolucion:
      '1. En Inventario › Editar producto (o al crear oferta/compra directa), configura «Presentaciones de compra» (ej. SACO = 25 KG).\n2. Al recibir la OC en Inventario, el sistema muestra «4 SACO = 100 KG» y registra los 100 KG en el kardex.',
    rutaRecomendada: '/app/inventario',
    textoRuta: 'Ir a Inventario',
    palabrasClave: ['presentacion', 'saco', 'caja', 'generico', 'no inventariable', 'conversion'],
  },
  {
    id: 'qa-gt-depositos-independientes',
    pregunta: '¿Cuál es la diferencia entre Inventario General, Depósito Mina, Reutilizables y Dañados?',
    area: 'INVENTARIO_RECEPCIONES',
    respuestaCorta:
      'Son depósitos independientes con su propio catálogo, existencias y kardex. Un producto pertenece a un solo depósito y requiere permiso específico de depósito en Usuarios › Roles.',
    causaRaiz:
      'Evita mezclar repuestos nuevos del Inventario General con materiales operativos de Mina, piezas Reutilizables o equipos Dañados dados de baja.',
    accionSolucion:
      '1. Entra desde el menú Inventario al depósito correspondiente (General, Mina, Reutilizables o Dañados).\n2. Si no ves un depósito en tu menú, solicita a un administrador habilitarlo en Usuarios › Roles › Depósitos.',
    rutaRecomendada: '/app/inventario',
    textoRuta: 'Abrir Inventario',
    palabrasClave: ['deposito mina', 'reutilizables', 'danados', 'almacen', 'permiso'],
  },
  {
    id: 'qa-gt-inactivos-motivo-kardex',
    pregunta: '¿Por qué un producto eliminado/desactivado no sale en el buscador y dónde se recupera? ¿Por qué pide motivo al mover stock?',
    area: 'INVENTARIO_RECEPCIONES',
    respuestaCorta:
      'Los productos inactivos se ocultan de todo el sistema y solo se consultan o reactivan desde el botón «Productos inactivos» en Inventario. Además, todo movimiento manual (entrada, salida, ajuste o consumo) exige motivo obligatorio en la base de datos.',
    causaRaiz:
      'Mantiene el catálogo limpio de duplicados y garantiza que todo movimiento manual de inventario quede auditado con autor, fecha y justificación.',
    accionSolucion:
      '1. Para recuperar un producto dado de baja: ve a Inventario › «Productos inactivos», búscalo y pulsa «Activar».\n2. Al registrar entradas/salidas/ajustes/consumos manuales, llena el campo «Motivo del movimiento» (mínimo 3 letras).',
    rutaRecomendada: '/app/inventario',
    textoRuta: 'Ver Inventario',
    palabrasClave: ['inactivos', 'motivo', 'kardex', 'recuperar', 'baja', 'consumo'],
  },
  {
    id: 'qa-gt-combustible-surtidor-merma',
    pregunta: '¿Por qué no aparece una máquina para surtir combustible o cómo se revisa la merma y traslados entre tanques?',
    area: 'COMBUSTIBLE_FLOTA',
    respuestaCorta:
      'Solo los equipos activos/operativos admiten despacho directo. Los traslados entre tanques arrastran contadores (HI/HF) y el histórico de movimientos permite filtrar por rango, equipo y tipo sin resetear filtros.',
    causaRaiz:
      'Previene cargar litros a equipos fuera de servicio o en taller sin autorización, y controla las variaciones por evaporación/traslado mediante porcentaje de merma.',
    accionSolucion:
      '1. Verifica en Control de Maquinaria que el equipo no esté inactivo/fuera de servicio.\n2. En Combustible, abre «Histórico de Movimientos» en el tanque para filtrar por mes, rango, equipo, destino o tipo (Uso, Entradas, Traslados, Retornos, Mermas) y exportar a PDF/Excel.',
    rutaRecomendada: '/app/combustible',
    textoRuta: 'Ir a Combustible',
    palabrasClave: ['combustible', 'tanque', 'surtidor', 'merma', 'traslado', 'historico', 'equipo'],
  },
  {
    id: 'qa-gt-mantenimiento-reinicio',
    pregunta: 'Ya se pagó y realizó el mantenimiento de un equipo, ¿por qué sigue saliendo la alerta de vencido?',
    area: 'COMBUSTIBLE_FLOTA',
    respuestaCorta:
      'Pagar o recibir la orden de servicio no reinicia el contador de horas/km. El responsable debe tocar «✔ Mantt. hecho» (o marcar «Reiniciar el contador de mantenimiento» al cerrar la orden).',
    causaRaiz:
      'La alerta preventiva se activa dentro del 10% previo al intervalo configurado usando el horómetro/kilometraje vigente traído desde Combustible. Reiniciar manualmente fija la nueva lectura base.',
    accionSolucion:
      '1. Entra a Control de Maquinaria (o Servicio de Mantenimiento).\n2. Ubica el equipo en alerta y pulsa «✔ Mantt. hecho» (o cierra la orden marcando el reinicio).\n3. El sistema toma el horómetro/km actual como nueva base y apaga la alerta hasta el próximo intervalo.',
    rutaRecomendada: '/app/maquinaria',
    textoRuta: 'Abrir Maquinaria',
    palabrasClave: ['mantenimiento', 'alerta', 'horometro', 'kilometraje', 'reiniciar', 'contador'],
  },
  {
    id: 'qa-gt-acopio-casiterita-puente',
    pregunta: '¿Cómo funciona el envío de Casiterita hacia «LOS PINOS - CASITERITA (otro sistema)» y el Centro de Acopio PERAMANAL?',
    area: 'PRODUCCION_ACOPIO',
    respuestaCorta:
      'Al hacer un traslado de Casiterita en Inventario eligiendo como destino «LOS PINOS - CASITERITA (otro sistema)», se descuenta aquí y se envía automáticamente por el puente inter-sistema al almacén receptor con su costo PMP.',
    causaRaiz:
      'El envío es idempotente (no duplica en reintentos) y guarda la trazabilidad en transferencias salientes; si el sistema destino no responde en ese instante, la transferencia queda marcada para reintento.',
    accionSolucion:
      '1. Para recepciones y costos en mina usa el módulo «Centro de Costo PERAMANAL».\n2. Para despachar casiterita al sistema aliado, registra un Traslado en Inventario eligiendo el producto Casiterita y el destino «LOS PINOS - CASITERITA (otro sistema)».',
    rutaRecomendada: '/app/acopio',
    textoRuta: 'Abrir Acopio PERAMANAL',
    palabrasClave: ['casiterita', 'peramanal', 'los pinos', 'puente', 'traslado'],
  },
  {
    id: 'qa-gt-tasa-bcv-sudeban',
    pregunta: '¿Por qué la tasa BCV se mantiene igual un lunes bancario o por qué una factura vieja no cambia cuando sube el dólar?',
    area: 'TESORERIA_TASAS',
    respuestaCorta:
      'En fines de semana y feriados bancarios SUDEBAN rige la última tasa oficial publicada. Además, cada documento (OC, pago, retención, movimiento de caja) congela históricamente la tasa de su fecha.',
    causaRaiz:
      'Por normativa contable y fiscal, el valor en bolívares de una operación pasada no puede mutar cuando cambia la tasa del BCV en días posteriores.',
    accionSolucion:
      '1. Consulta el chip de Tasa BCV en la barra superior (o dentro de Tesorería).\n2. Al registrar una retención, el sistema consulta automáticamente la tasa BCV de la fecha de la factura y solo pide escribirla si no hubo tasa registrada ese día.',
    rutaRecomendada: '/app/tesoreria',
    textoRuta: 'Ir a Tesorería',
    palabrasClave: ['tasa', 'bcv', 'feriado', 'sudeban', 'lunes bancario', 'multimoneda'],
  },
  {
    id: 'qa-gt-rrhh-carnet-qr',
    pregunta: '¿Cómo funciona el Carnet con QR, la reactivación de personal y el control de comidas?',
    area: 'RRHH_COCINA',
    respuestaCorta:
      'El carnet genera un QR público (/c/:token) legible sin iniciar sesión que muestra vigencia, foto y datos básicos (sin sueldo ni cuenta bancaria). El personal inactivo se puede reactivar con motivo e historial laboral.',
    causaRaiz:
      'Permite validar identidad en portón o carretera desde cualquier teléfono protegiendo la información sensible del trabajador.',
    accionSolucion:
      '1. En RRHH / Nómina abre la ficha del trabajador para generar su carnet PDF con QR o desactivar/reactivar con motivo.\n2. En Control de Alimentación (Cocina) se registran las comidas diarias incluso desde la vista móvil.',
    rutaRecomendada: '/app/rrhh',
    textoRuta: 'Abrir RRHH / Nómina',
    palabrasClave: ['carnet', 'qr', 'rrhh', 'reactivar', 'cocina', 'comidas'],
  },
  {
    id: 'qa-gt-seguridad-huella-bloqueo',
    pregunta: 'Se bloqueó mi usuario tras 3 intentos fallidos o quiero activar el acceso con huella en mi equipo. ¿Qué hago?',
    area: 'SISTEMA_SEGURIDAD',
    respuestaCorta:
      'Por seguridad, 3 claves incorrectas bloquean la cuenta (incluso con huella) hasta que un administrador la desbloquee (vuelve a «gt-2026»). La huella se activa por equipo desde el botón 🔒 junto a tu usuario.',
    causaRaiz:
      'La huella nunca sale de tu dispositivo (solo guarda una llave criptográfica local). Si extravías el teléfono/PC, cambia tu contraseña desde otro equipo para invalidar la sesión.',
    accionSolucion:
      '1. Si está bloqueada: pide a un administrador ir a Usuarios › abrir tu ficha › «🔓 Desbloquear».\n2. Para activar huella: inicia sesión con clave, toca 🔒 abajo a la izquierda y pulsa «Activar huella en este equipo» (requiere HTTPS).',
    rutaRecomendada: '/app/ajustes',
    textoRuta: 'Ir a Ajustes',
    palabrasClave: ['bloqueo', '3 intentos', 'gt-2026', 'huella', 'clave', 'desbloquear'],
  },
  {
    id: 'qa-gt-auditoria-ayudas-respaldo',
    pregunta: '¿Cómo oculto los textos de ayuda (?), dónde veo qué cambió cada usuario y cómo funciona el respaldo .sql?',
    area: 'SISTEMA_SEGURIDAD',
    respuestaCorta:
      'El botón (?) de la barra superior oculta o muestra las ayudas en todo el sistema. Auditoría registra cada cambio (valor anterior → nuevo) en tiempo real y Respaldo de Data genera copias .sql manuales o cada 30 días.',
    causaRaiz:
      'La auditoría es inmutable (append-only) para trazabilidad gerencial y los respaldos automáticos cada 30 días se envían en ZIP por correo solo a administradores/analistas.',
    accionSolucion:
      '1. Pulsa (?) arriba para alternar ayudas visibles u ocultas.\n2. Si eres administrador, entra a 🛡️ Auditoría para ver usuarios conectados, tiempo por día y línea de tiempo de acciones.\n3. En 💾 Respaldo de Data puedes descargar el .sql completo o enviarlo por correo.',
    rutaRecomendada: '/app/auditoria',
    textoRuta: 'Ver Auditoría',
    palabrasClave: ['ayudas', 'auditoria', 'respaldo', 'sql', 'zip', 'latido'],
  },
];
