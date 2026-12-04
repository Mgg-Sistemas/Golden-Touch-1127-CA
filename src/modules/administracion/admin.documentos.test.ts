import { describe, it, expect } from 'vitest';
import { crearRepoDemo } from './demo/datosDemoAdministracion';
import { CARPETAS_DOCUMENTOS, inferirCarpetaYTipo, TIPO_DOCUMENTO_LABEL, type TipoDocumento } from './admin.repository';
import { ordenarResponsablesParaCarga } from './administracionCentrosResponsables';
import { SUGERENCIA_POR_TIPO_DOCUMENTO } from './administracionVigencia';

const fakeFile = { name: 'rupdae.pdf', type: 'application/pdf', size: 1234 } as unknown as File;

describe('AdminRepo · documentos ampliados (costo, aviso, prioridad, badge, subcarpeta, gestión)', () => {
  it('guarda los campos nuevos al subir y al editar; un subcarpetaId huérfano no rompe el listado', async () => {
    const repo = crearRepoDemo();
    const doc = await repo.subirDocumento('GT', 'rupdae', fakeFile, {
      nombre: 'RUPDAE 2026', costoGestion: 150, monedaCosto: 'USD', avisoDias: 60,
      prioridad: 'alta', badgeTexto: 'RUPDAE', subcarpetaId: null, gestionId: null,
    });
    expect(doc).toMatchObject({ costoGestion: 150, monedaCosto: 'USD', avisoDias: 60, prioridad: 'alta', badgeTexto: 'RUPDAE' });

    await repo.editarDocumento(doc.id, { prioridad: 'media', badgeTexto: 'RUPDAE-26', subcarpetaId: 'carpeta-fantasma' });
    const docs = await repo.listDocumentos('GT');
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({ prioridad: 'media', badgeTexto: 'RUPDAE-26', subcarpetaId: 'carpeta-fantasma', avisoDias: 60 });
  });

  it('resolverActorVisible: convierte cuentas de correo unidas en nombres institucionales limpios dejando el correo secundario', async () => {
    const { resolverActorVisible } = await import('./admin.repository');

    const tributos = resolverActorVisible('impuestostributosgt@gmail.com');
    expect(tributos.nombre).toBe('Impuestos y Tributos GT');
    expect(tributos.correo).toBe('impuestostributosgt@gmail.com');

    const admin = resolverActorVisible('administraciongt@gmail.com');
    expect(admin.nombre).toBe('Administración GT');
    expect(admin.correo).toBe('administraciongt@gmail.com');

    const personal = resolverActorVisible('juan.perez@empresa.com');
    expect(personal.nombre).toBe('Juan Perez');
    expect(personal.correo).toBe('juan.perez@empresa.com');

    const directo = resolverActorVisible('Administrador');
    expect(directo.nombre).toBe('Administrador');
    expect(directo.correo).toBeNull();
  });

  it('inferirCarpetaYTipo clasifica correctamente RUM, publicaciones mercantiles, contratos, licencia, alianzas y piezas parafiscales', () => {
    expect(inferirCarpetaYTipo('RUM_MGG_2026.pdf')).toEqual({ carpeta: 'permisos_mineros', tipo: 'rum' });
    expect(inferirCarpetaYTipo('Publicaciones_Mercantiles_F_Gometal.pdf')).toEqual({ carpeta: 'legal_constitutivo', tipo: 'publicacion_mercantil' });
    expect(inferirCarpetaYTipo('Contrato_Arrendamiento_Mineral_Group.pdf')).toEqual({ carpeta: 'contratos_servicios', tipo: 'contrato_arrendamiento' });
    expect(inferirCarpetaYTipo('Licencia_Actividades_Economicas_MGG.pdf')).toEqual({ carpeta: 'tributario_fiscal', tipo: 'licencia_actividades_economicas' });
    expect(inferirCarpetaYTipo('Alianza_Estrategica_MITS_CA.pdf')).toEqual({ carpeta: 'contratos_servicios', tipo: 'alianza_estrategica' });

    expect(inferirCarpetaYTipo('INCES_Declaracion_T4_2026.pdf').tipo).toBe('inces_declaracion');
    expect(inferirCarpetaYTipo('INCES_Pago_T4.pdf').tipo).toBe('inces_pago');
    expect(inferirCarpetaYTipo('Solvencia_INCES.pdf').tipo).toBe('inces_solvencia');

    expect(inferirCarpetaYTipo('Banavih_Planilla_Nov.pdf').tipo).toBe('faov_planilla');
    expect(inferirCarpetaYTipo('FAOV_Pago_Nov.pdf').tipo).toBe('faov_pago');
    expect(inferirCarpetaYTipo('Banavih_Solvencia.pdf').tipo).toBe('faov_solvencia');

    expect(inferirCarpetaYTipo('IVSS_Planilla_T4.pdf').tipo).toBe('ivss_planilla');
    expect(inferirCarpetaYTipo('IVSS_Pago_T4.pdf').tipo).toBe('ivss_pago');
    expect(inferirCarpetaYTipo('IVSS_Solvencia_T4.pdf').tipo).toBe('ivss_solvencia');

    expect(inferirCarpetaYTipo('RNET_Declaracion_T4.pdf').tipo).toBe('mintras_declaracion');
    expect(inferirCarpetaYTipo('Mintras_Pago_T4.pdf').tipo).toBe('mintras_pago');
    expect(inferirCarpetaYTipo('RNET_Solvencia_T4.pdf').tipo).toBe('mintras_solvencia');

    expect(TIPO_DOCUMENTO_LABEL.rum).toContain('3 años');
    expect(TIPO_DOCUMENTO_LABEL.licencia_actividades_economicas).toContain('3 años');
  });

  it('recomienda Tributario y Municipal para ISLR, IVA, IGTF, ISAE y evita falsos positivos con "constitutiva"', () => {
    expect(inferirCarpetaYTipo('ISLR_Definitiva_2025.pdf')).toEqual({ carpeta: 'tributario_fiscal', tipo: 'islr' });
    expect(inferirCarpetaYTipo('Declaracion Impuesto Sobre La Renta GT.pdf')).toEqual({ carpeta: 'tributario_fiscal', tipo: 'islr' });
    expect(inferirCarpetaYTipo('IVA_Primera_Quincena_Nov.pdf')).toEqual({ carpeta: 'tributario_fiscal', tipo: 'iva' });
    expect(inferirCarpetaYTipo('Impuesto al Valor Agregado Oct.pdf')).toEqual({ carpeta: 'tributario_fiscal', tipo: 'iva' });
    expect(inferirCarpetaYTipo('IGTF_Nov_2026.pdf')).toEqual({ carpeta: 'tributario_fiscal', tipo: 'igtf' });
    expect(inferirCarpetaYTipo('Declaracion_ISAE_Caroni.pdf')).toEqual({ carpeta: 'tributario_fiscal', tipo: 'isae' });
    expect(inferirCarpetaYTipo('Comprobante_Retencion_Proveedor.pdf')).toEqual({ carpeta: 'tributario_fiscal', tipo: 'comprobante_retencion' });
    expect(inferirCarpetaYTipo('Timbre_Fiscal_SENIAT.pdf')).toEqual({ carpeta: 'tributario_fiscal', tipo: 'solvencia_fiscal' });

    // No confundir "constitutiva" (contiene "iva") ni "RIF_SENIAT" con tributos
    expect(inferirCarpetaYTipo('Acta_Constitutiva_GT.pdf')).toEqual({ carpeta: 'legal_constitutivo', tipo: 'acta_constitutiva' });
    expect(inferirCarpetaYTipo('RIF_SENIAT_GT.pdf')).toEqual({ carpeta: 'legal_constitutivo', tipo: 'rif' });

    // Nuevas clasificaciones adicionales disponibles
    expect(TIPO_DOCUMENTO_LABEL.islr).toContain('Impuesto Sobre la Renta');
    expect(TIPO_DOCUMENTO_LABEL.iva).toContain('Valor Agregado');
    expect(TIPO_DOCUMENTO_LABEL.igtf).toContain('IGTF');
    expect(TIPO_DOCUMENTO_LABEL.isae).toContain('ISAE');
    expect(TIPO_DOCUMENTO_LABEL.poder_legal).toBeTruthy();
    expect(TIPO_DOCUMENTO_LABEL.contrato_servicio).toBeTruthy();
  });

  it('ordenarResponsablesParaCarga coloca al analista que carga como primera opción sin duplicarlo', () => {
    const lista = ordenarResponsablesParaCarga(['Ana López', 'Carlos Ruiz', 'Zuleima Vera'], 'Carlos Ruiz');
    expect(lista).toEqual(['Carlos Ruiz', 'Ana López', 'Zuleima Vera']);

    const nuevoAnalista = ordenarResponsablesParaCarga(['Ana López', 'Carlos Ruiz'], 'Impuestos y Tributos GT');
    expect(nuevoAnalista[0]).toBe('Impuestos y Tributos GT');
    expect(nuevoAnalista).toHaveLength(3);
  });

  it('aborda cada archivo y cada TipoDocumento en su carpeta correspondiente', () => {
    const carpetasValidas = new Set<string>(CARPETAS_DOCUMENTOS.map((c) => c.id));
    const todosLosTipos = Object.keys(TIPO_DOCUMENTO_LABEL) as TipoDocumento[];

    for (const tipo of todosLosTipos) {
      const sug = SUGERENCIA_POR_TIPO_DOCUMENTO[tipo];
      expect(sug, `Falta sugerencia para ${tipo}`).toBeDefined();
      expect(carpetasValidas.has(sug!.carpetaSugerida ?? ''), `Carpeta inválida para ${tipo}`).toBe(true);
    }

    const casos: Array<[string, string, TipoDocumento]> = [
      // Permisos Mineros y Ambientales
      ['RUPDAE_MGG.pdf', 'permisos_mineros', 'rupdae'],
      ['RAGDA_2026.pdf', 'permisos_mineros', 'ragda'],
      ['Guia_Movilizacion_Mineral.pdf', 'permisos_mineros', 'guia_movilizacion'],
      ['Permiso_Ambiental_MINEC.pdf', 'permisos_mineros', 'permiso_ambiental'],
      ['Concesion_Minera_El_Callao.pdf', 'permisos_mineros', 'permiso_minero'],
      // Laboral y Parafiscales
      ['Aporte_INCES_T4.pdf', 'laboral_parafiscal', 'inces_pago'],
      ['Solvencia_Laboral_2026.pdf', 'laboral_parafiscal', 'mintras_solvencia'],
      ['INPSASEL_Comite_Seguridad.pdf', 'laboral_parafiscal', 'inpsasel'],
      // Legal y Estatutario
      ['Publicaciones_Gometal.pdf', 'legal_constitutivo', 'publicacion_mercantil'],
      ['Acta_Asamblea_Extraordinaria.pdf', 'legal_constitutivo', 'acta_modificacion'],
      ['Expediente_SAREN_Registro_Mercantil.pdf', 'legal_constitutivo', 'registro_mercantil'],
      ['Poder_Notariado_Representante.pdf', 'legal_constitutivo', 'poder_legal'],
      // Socios y Representantes
      ['RIF_Socio_Maria.pdf', 'socios_representantes', 'rif_socio'],
      ['CI_Socio_Pedro.pdf', 'socios_representantes', 'cedula_socio'],
      ['Cedula_Representante_Legal.pdf', 'socios_representantes', 'cedula'],
      // Tributario y Municipal
      ['DPP_Noviembre_2026.pdf', 'tributario_fiscal', 'dpp'],
      ['Declaración para la Protección de las Pensiones.pdf', 'tributario_fiscal', 'dpp'],
      ['Impuesto_Municipal_Caroni.pdf', 'tributario_fiscal', 'isae'],
      ['Patente_Industria_Comercio.pdf', 'tributario_fiscal', 'patente_municipal'],
      ['Aseo_Urbano_Caroni.pdf', 'tributario_fiscal', 'solvencia_municipal'],
      ['Certificado_Bomberos.pdf', 'tributario_fiscal', 'solvencia_municipal'],
      // Contratos y Acuerdos
      ['Contrato_Servicios_Transporte.pdf', 'contratos_servicios', 'contrato_servicio'],
      // Otros
      ['Soporte_Sin_Clasificacion_Especifica.pdf', 'otros', 'otro'],
    ];

    for (const [archivo, carpetaEsperada, tipoEsperado] of casos) {
      expect(inferirCarpetaYTipo(archivo), archivo).toEqual({ carpeta: carpetaEsperada, tipo: tipoEsperado });
    }
  });
});
