import { describe, it, expect } from 'vitest';
import { crearRepoDemo } from './demo/datosDemoAdministracion';
import { inferirCarpetaYTipo, TIPO_DOCUMENTO_LABEL } from './admin.repository';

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
});
