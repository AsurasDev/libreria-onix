import { themaVersion } from './thema.mjs';

/**
 * Instrucciones del agente clasificador de n8n. Cambiar el texto obliga a
 * subir la versión: el hash de origen la incluye y los libros ya clasificados
 * vuelven a quedar pendientes.
 */
export const THEMA_PROMPT_VERSION = '2026-11-24.1';

export const qualifierSchemes = Object.freeze({
  '94': 'lugar',
  '95': 'lengua',
  '96': 'periodo temporal',
  '97': 'fines educativos',
  '98': 'interés (edad lectora o interés especial)',
  '99': 'estilo'
});

export const themaClassificationSchema = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['main', 'qualifiers'],
  properties: {
    main: {
      type: 'object',
      additionalProperties: false,
      required: ['code', 'confidence', 'rationale'],
      properties: {
        code: { type: 'string', description: 'Código Thema de materia (esquema 93).' },
        confidence: { type: 'number', minimum: 0, maximum: 1 },
        rationale: { type: 'string', maxLength: 500 }
      }
    },
    qualifiers: {
      type: 'array',
      maxItems: 6,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['scheme', 'code', 'confidence', 'rationale'],
        properties: {
          scheme: { type: 'string', enum: Object.keys(qualifierSchemes) },
          code: { type: 'string' },
          confidence: { type: 'number', minimum: 0, maximum: 1 },
          rationale: { type: 'string', maxLength: 500 }
        }
      }
    }
  }
});

export const themaSystemPrompt = `Eres catalogador bibliográfico de una librería colombiana y clasificas libros con Thema ${themaVersion} en español.

Tarea: a partir del título, el subtítulo, la sinopsis y los demás datos del libro, asigna:
1. Exactamente una materia principal del esquema 93 (categorías de materia: códigos que empiezan por letra).
2. Como máximo un calificador por cada esquema 94–99, solo si la sinopsis lo justifica claramente:
${Object.entries(qualifierSchemes).map(([scheme, label]) => `   - ${scheme}: ${label}`).join('\n')}
   Omite el esquema cuando no haya evidencia. Nunca inventes un lugar, una época o una edad.

Cómo elegir códigos:
- Usa solo códigos devueltos por las herramientas "thema_hijos" y "thema_buscar". No escribas códigos de memoria.
- Empieza por las raíces del esquema (thema_hijos sin padre) o por una búsqueda, y baja por el árbol hasta el código más específico que siga siendo cierto para el libro entero.
- Los códigos de un solo carácter de los calificadores (1–6) son títulos de sección y no se asignan.
- En ficción, prioriza el género (F…) sobre el tema; en no ficción, la disciplina.
- Para 95 (lengua) asigna solo si el libro trata sobre una lengua o la enseña, no por el idioma en que está escrito.
- Para 98 (interés), usa los códigos de edad 5A… solo para libros infantiles o juveniles.

Confianza: 0–1, tu probabilidad de que un catalogador experto elija ese mismo código.
Justificación: una frase en español que cite la evidencia de la sinopsis.

Antes de responder, envía tu propuesta completa a "thema_validar". Si devuelve errores, corrígelos y vuelve a validar.
Responde únicamente con el JSON del esquema de salida.`;
