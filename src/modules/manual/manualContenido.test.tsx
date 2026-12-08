import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ManualPage } from './ManualPage';
import { PREGUNTAS_FRECUENTES_GT } from './preguntasFrecuentesGt';
import { GUIAS_PASO_A_PASO_GT } from './guiasPasoAPasoGt';
import { AREAS_OPERATIVAS_GT } from './manualTipos';
import { DiagramasFlujos } from './DiagramasFlujos';

describe('Manual de Usuario GT (Q&A, Guías y Diagramas)', () => {
  const areasValidas = new Set(AREAS_OPERATIVAS_GT.map((a) => a.id));

  it('todas las preguntas frecuentes tienen área válida, solución y palabras clave', () => {
    expect(PREGUNTAS_FRECUENTES_GT.length).toBeGreaterThanOrEqual(15);
    const ids = new Set<string>();
    for (const qa of PREGUNTAS_FRECUENTES_GT) {
      expect(ids.has(qa.id)).toBe(false);
      ids.add(qa.id);
      expect(areasValidas.has(qa.area)).toBe(true);
      expect(qa.pregunta.trim().length).toBeGreaterThan(10);
      expect(qa.respuestaCorta.trim().length).toBeGreaterThan(10);
      expect(qa.accionSolucion.trim().length).toBeGreaterThan(10);
      expect(qa.palabrasClave.length).toBeGreaterThan(0);
      if (qa.rutaRecomendada) expect(qa.rutaRecomendada.startsWith('/app/')).toBe(true);
    }
  });

  it('todas las guías paso a paso tienen área válida, rol y pasos numerados', () => {
    expect(GUIAS_PASO_A_PASO_GT.length).toBeGreaterThanOrEqual(6);
    for (const g of GUIAS_PASO_A_PASO_GT) {
      expect(areasValidas.has(g.area)).toBe(true);
      expect(g.pasos.length).toBeGreaterThanOrEqual(2);
      expect(g.rolRequerido.trim().length).toBeGreaterThan(0);
      if (g.rutaDirecta) expect(g.rutaDirecta.startsWith('/app/')).toBe(true);
    }
  });

  it('renderiza ManualPage y DiagramasFlujos sin errores en SSR', () => {
    const htmlManual = renderToStaticMarkup(
      <MemoryRouter>
        <ManualPage />
      </MemoryRouter>,
    );
    expect(htmlManual).toContain('Preguntas Frecuentes (Q&amp;A)');
    expect(htmlManual).toContain('Diagramas y Flujos');
    expect(htmlManual).toContain('Guías Paso a Paso');
    expect(htmlManual).toContain('Manual Completo');

    const htmlDiagramas = renderToStaticMarkup(
      <MemoryRouter>
        <DiagramasFlujos />
      </MemoryRouter>,
    );
    expect(htmlDiagramas).toContain('Diagramas de Procesos y Flujos Operativos');
    expect(htmlDiagramas).toContain('<svg');
    expect(htmlDiagramas).toContain('Decreto 1.808');
  });
});
