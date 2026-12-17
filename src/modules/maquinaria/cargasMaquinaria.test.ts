import { describe, expect, it } from 'vitest';
import {
  agruparCargasPorMaquina,
  construirCargasMaquinaria,
  exportarCargasCsv,
  filtrarCargasMaquinaria,
} from './cargasMaquinaria';
import type { MaquinariaEquipo } from './maquinariaEquipos.repository';
import type { DocumentoEquipo } from './maquinariaDocumentos.repository';
import type { MantenimientoMaquinaria } from './maquinariaMant.repository';
import type { FotoOrden } from './osFotos.repository';

const equipoBase = {
  id: 'eq-1',
  equipo: 'CAMIONETA HILUX',
  tipo: 'Camioneta',
  propietario: 'GOLDEN TOUCH',
  status: 'disponible',
  ubicacion: 'Matanzas',
  anio: 2022,
  marca: 'Toyota',
  modelo: 'Hilux',
  color: 'Blanco',
  serial: '8AJKA3CD0N1234567',
  placa: 'A12BC3D',
  motor_modelo: null,
  motor_serial: null,
  combustible: 'Gasolina',
  litros_consume: null,
  ficha_tecnica: null,
  ficha_mantenimiento: null,
  documentacion: null,
  mantenimiento_cada_hrs: null,
  mantenimiento_cada_km: 5000,
  mantenimiento_base_hrs: null,
  mantenimiento_base_km: null,
  combustible_equipo: null,
  grupo_mantenimiento: null,
  doc_fisico: false,
  ficha_mantt: false,
} as MaquinariaEquipo;

describe('cargasMaquinaria', () => {
  const documentos: DocumentoEquipo[] = [
    {
      id: 'd-1',
      equipo_id: 'eq-1',
      espacio: 1,
      nombre: 'PÓLIZA RCV',
      path: 'eq-1/1-abc-poliza_hilux_2026.pdf',
      archivo: 'poliza_hilux_2026.pdf',
      content_type: 'application/pdf',
      tamano: 204800,
      subido_por: 'u-1',
      subido_por_nombre: 'KAREANNYS BOSCAN',
      created_at: '2026-12-15T14:20:00Z',
      updated_at: null,
    },
  ];

  const mantenimientos: MantenimientoMaquinaria[] = [
    {
      id: 'm-1',
      equipo_id: 'eq-1',
      fecha: '2026-12-16',
      tipo: 'cambio_aceite',
      pieza: null,
      horometro: null,
      kilometraje: 45000,
      alerta_km: 50000,
      aceite_lts: 7,
      refrigerante_lts: null,
      gasoil_lts: null,
      trabajo: 'Cambio de aceite y filtro',
      consumibles: null,
      mecanico: 'Taller Central',
      ubicacion: null,
      observacion: null,
      created_by: 'u-1',
      actor_name: 'KAREANNYS BOSCAN',
      created_at: '2026-12-16T15:00:00Z',
      fotos: [{ path: 'bitacora/m-1-factura.jpg', filename: 'factura_aceite_45k.jpg' }],
      numero_factura: 'F-9981',
    },
  ];

  const osFotos: FotoOrden[] = [
    {
      id: 'f-1',
      orden_id: 'os-1',
      path: 'os-1/1-foto.jpg',
      nombre: 'evidencia_frenos.jpg',
      orden: 1,
      content_type: 'image/jpeg',
      tamano: 512000,
      subido_por: 'u-2',
      subido_por_nombre: 'JOSE PEREZ',
      created_at: '2026-12-17T12:10:00Z',
    },
  ];

  it('unifica documentos, archivos de bitácora, mantenimientos y fotos de OS con máquina + placa + serial', () => {
    const rows = construirCargasMaquinaria({
      equipos: [equipoBase],
      documentos,
      mantenimientos,
      osFotos,
      ordenesServicio: [{ id: 'os-1', codigo: 'OS-2026-0044', equipo_id: 'eq-1' }],
    });

    expect(rows).toHaveLength(4);
    expect(rows[0].equipoEtiqueta).toBe('CAMIONETA HILUX · Placa: A12BC3D · Serial: 8AJKA3CD0N1234567');
    expect(rows.map((r) => r.archivoNombre)).toContain('poliza_hilux_2026.pdf');
    expect(rows.map((r) => r.archivoNombre)).toContain('factura_aceite_45k.jpg');
    expect(rows.map((r) => r.archivoNombre)).toContain('evidencia_frenos.jpg');
  });

  it('filtra por usuario, rango de fechas, solo archivos y texto (placa/archivo)', () => {
    const rows = construirCargasMaquinaria({
      equipos: [equipoBase],
      documentos,
      mantenimientos,
      osFotos,
      ordenesServicio: [{ id: 'os-1', codigo: 'OS-2026-0044', equipo_id: 'eq-1' }],
    });

    const soloKare = filtrarCargasMaquinaria(rows, {
      desde: '2026-12-15',
      hasta: '2026-12-16',
      usuarios: ['u-1'],
      soloConArchivo: true,
    });
    expect(soloKare).toHaveLength(2);
    expect(soloKare.map((r) => r.archivoNombre)).toEqual(['factura_aceite_45k.jpg', 'poliza_hilux_2026.pdf']);

    const porPlaca = filtrarCargasMaquinaria(rows, { texto: 'A12BC3D' });
    expect(porPlaca).toHaveLength(4);

    const grupos = agruparCargasPorMaquina(soloKare);
    expect(grupos).toHaveLength(1);
    expect(grupos[0].conArchivo).toBe(2);

    const csv = exportarCargasCsv(soloKare);
    expect(csv).toContain('poliza_hilux_2026.pdf');
    expect(csv).toContain('A12BC3D');
  });

  it('incluye históricos SRV y COD filtrados por fecha de carga (created_at) y no por fecha histórica del servicio', () => {
    const rows = construirCargasMaquinaria({
      equipos: [equipoBase],
      documentos: [],
      mantenimientos: [],
      osFotos: [],
      ordenesServicio: [],
      historicos: [
        {
          id: 'h-1',
          tipo_reporte: 'mantenimiento_servicio',
          codigo: 'SRV-009',
          equipo_id: 'eq-1',
          fecha: '2025-10-05',
          servicio_realizado: 'Rectificación de motor',
          numero_factura: 'F-100',
          factura_path: 'hist/f-100.pdf',
          factura_nombre: 'factura_rectificacion_100.pdf',
          created_by: 'u-1',
          actor_name: 'KAREANNYS BOSCAN',
          created_at: '2026-12-17T13:30:00Z',
        },
        {
          id: 'h-2',
          tipo_reporte: 'repuestos_insumos',
          codigo: 'COD-012',
          equipo_id: 'eq-1',
          fecha: '2025-09-12',
          servicio_realizado: 'Kit de embrague',
          created_by: 'u-1',
          actor_name: 'KAREANNYS BOSCAN',
          created_at: '2026-12-17T13:45:00Z',
        },
      ],
    });

    const hoyCargados = filtrarCargasMaquinaria(rows, {
      desde: '2026-12-17',
      hasta: '2026-12-17',
      usuarios: ['u-1'],
    });
    expect(hoyCargados).toHaveLength(2);
    expect(hoyCargados.map((r) => r.origenLabel)).toEqual(['Histórico COD', 'Histórico SRV']);
    expect(hoyCargados[1].archivoNombre).toBe('factura_rectificacion_100.pdf');
    expect(hoyCargados[1].detalle).toContain('05/10/2025');

    const soloArchivos = filtrarCargasMaquinaria(hoyCargados, { soloConArchivo: true });
    expect(soloArchivos).toHaveLength(1);
    expect(soloArchivos[0].archivoNombre).toBe('factura_rectificacion_100.pdf');
  });
});
