# Línea de productos GT y MGG

GT aloja los primeros activos canónicos de Recepciones. MGG incorpora cada
versión mediante un archivo de bloqueo que fija el commit y la huella de los
archivos. Ambos compilan con su propio repositorio y sus dependencias instaladas.

| Activo canónico en `src/modules/recepciones` | Contrato |
| --- | --- |
| `fechaRecepcion.ts` | Conversión entre controles de fecha, hora de Caracas e ISO |
| `numeroRecepcion.ts` | Elección del número del documento de trabajo de la recepción |
| `FechaResumenRecepcion.tsx` | Edición de fecha del resumen con los permisos y el repositorio del producto |
| `MostrarRecepcionesCero.tsx` | Filtro de filas de 0 kg y casilla para mostrarlas |

| Activo canónico en `src/modules/maquinaria` | Contrato |
| --- | --- |
| `reporteDinamicoBitacora.ts` | Ensamblado, correlativos sincronizados (`SRV-XXX` / `COD-XXX`), buscador multi-término por todas las características, totales y próximo mantenimiento |
| `reporteDinamicoBitacora.repository.ts` | Carga cruzada de bitácora, OS, compras, tesorería, históricos (`maquinaria_bitacora_historicos`), anclas de correlativo y URLs firmadas de facturas |
| `reporteDinamicoBitacoraPdf.ts` | Generación PDF formato ficha técnica con placa metálica/matrícula, códigos `SRV`/`COD`, estilo factura y firma de identidad del producto vía `identidadEmpresa()` / `loadLogoPdfEmpresa()` |
| `ReporteDinamicoBitacoraModal.tsx` | Modal interactivo del reporte dinámico (1 a 1 o todos, carga/edición de históricos, ajuste de correlativos, vista previa de facturas y exportación PDF) |
| `reporteDinamicoBitacora.test.ts` | Suite de pruebas unitarias de ensamblado, sincronización de correlativos, buscador completo y generación PDF |

| Activo canónico en `src/modules/maquinaria` | Contrato |
| --- | --- |
| `reporteDinamicoBitacora.ts` | Ensamblado, correlativos sincronizados (`SRV-XXX` / `COD-XXX`), buscador multi-término por todas las características, totales y próximo mantenimiento |
| `reporteDinamicoBitacora.repository.ts` | Carga cruzada de bitácora, OS, compras, tesorería, históricos (`maquinaria_bitacora_historicos`), anclas de correlativo y URLs firmadas de facturas |
| `reporteDinamicoBitacoraPdf.ts` | Generación PDF formato ficha técnica con placa metálica/matrícula, códigos `SRV`/`COD`, estilo factura y firma de identidad del producto vía `identidadEmpresa()` / `loadLogoPdfEmpresa()` |
| `ReporteDinamicoBitacoraModal.tsx` | Modal interactivo del reporte dinámico (1 a 1 o todos, carga/edición de históricos, ajuste de correlativos, vista previa de facturas y exportación PDF) |
| `reporteDinamicoBitacora.test.ts` | Suite de pruebas unitarias de ensamblado, sincronización de correlativos, buscador completo y generación PDF |

La unidad de trabajo sigue siendo la hoja de recepción en GT y el centro de
recepción en MGG. Las consultas, las políticas de Supabase, las migraciones,
el logo y la generación de PDF se mantienen en sus adaptadores de producto.

| Activo canónico en `src/modules/rrhh` | Contrato |
| --- | --- |
| `reporteCuentasBancarias.tsx` | Columnas y filtros bancarios para los reportes de personal. GT lee la ficha de nómina y MGG lee la ficha bancaria desde sus adaptadores. MGG fija la versión en `product-line.cuentas-rrhh.lock.json`. |

## Publicar un cambio común

1. Cambia y prueba el activo en GT. Confirma el cambio en Git.
2. En MGG, ejecuta `node scripts/product-line.mjs --sync ../Golden-Touch-1127-CA <commit-completo>`.
3. Comprueba `node scripts/product-line.mjs --check` y prueba Recepciones en MGG.
4. Revisa y confirma juntos el archivo de bloqueo y las copias actualizadas.
   Cada producto puede adoptar y publicar la versión en su propio momento.

Para agregar un activo documenta el contrato, los consumidores y las diferencias
permitidas. La lógica nueva solo entra a la base común cuando un segundo producto
puede usarla con el mismo contrato.

[Software Product Lines Collection · Software Engineering Institute](https://www.sei.cmu.edu/library/software-product-lines-collection/)
