import {
  AISyllabusExtraction,
  AISyllabusItem,
  BlockRule,
  GradesChatTurn,
  SubjectGradesConfig
} from '../../shared/gradesTypes';
import { getIsolatedItem, setIsolatedItem, removeIsolatedItem, getActiveAccountKey } from '../utils/storage';

const GEMINI_API_KEY_STORAGE_KEY = 'gcal_gemini_api_key';

// Cascade of models: starts with latest 2.5 Flash, falls back to 2.5 Flash-Lite and 2.0 Flash
const CANDIDATE_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash'
];

const SYSTEM_PROMPT = `Eres el especialista sénior en evaluación y rendimiento académico universitario de Cursa.
Tu misión es interpretar CUALQUIER guía docente universitaria —por compleja que sea (tablas, escalas parciales, topes de puntuación, puntos extra condicionales, series de cuestionarios, recuperación en convocatoria extraordinaria)— y traducirla a una estructura matemática impecable en escala 0-10 y pesos sobre 100%.

Reglas obligatorias:
1. CONVERSIÓN EXACTA DE ESCALAS (CRÍTICO):
   - En Cursa todas las notas se introducen en escala 0-10 y los pesos son porcentajes globales (0-100%, donde 1 punto de la nota final = 10% de peso).
   - Si la guía da puntos sobre 10 (ej. "0,05 puntos", "0,15 puntos", "5 puntos", "4 puntos"), multiplícalo por 10 para obtener el peso global % (ej. 0,05 pts = 0.5%, 0,15 pts = 1.5%, 5 pts = 50%, 4 pts = 40%).
   - Si la guía da pesos internos dentro de un bloque (ej. "Prácticas vale 40% y tiene 10 puntos internos: Challenge 1 vale 3 pts, Challenge 2 vale 3,5 pts, Challenge 3 vale 3,5 pts"), convierte cada ítem a su peso global exacto: (peso_interno / total_interno) * peso_bloque (ej. 3/10 * 40% = 12%, 3.5/10 * 40% = 14%).
   - Si la guía da notas mínimas en escala parcial (ej. "2 sobre 5", "1,6 sobre 4", "2,5/5"), conviértelas SIEMPRE a escala 0-10: (2/5)*10 = 4.0, (1.6/4)*10 = 4.0, (2.5/5)*10 = 5.0.
2. BLOQUES CON TOPE / CAP ('blockRules[].weightCap'):
   - Si un bloque contiene varios ítems cuya suma supera el máximo del bloque (ej. 14 cuestionarios que suman 1,65 puntos = 16.5%, pero "la nota de este apartado está limitada a 1 punto = 10%"):
     * Crea cada ítem con su peso real individual (ej. 0.5%, 1.0%, 1.5%) — o agrúpalos por tramos si son muchos (>10) solo si es más claro, aunque preferiblemente detalla cada cuestionario/rango fielmente.
     * Define en 'blockRules' para ese bloque: weightCap: 10 (el % máximo efectivo del bloque sobre la nota final). Así el motor capará automáticamente el aporte al 10% (1.0 pt) y la suma efectiva de bloques cuadrará al 100%.
3. ÍTEMS BONUS / PUNTOS EXTRA CONDICIONALES ('isBonus', 'bonusConditionMinScore' y 'bonusConditionScope'):
   - Si hay actividades extra/bonus (ej. "Mapas extra: hasta 2 puntos internos sobre 10 en Prácticas, solo cuentan si sacas al menos 7/10 en los Challenges"):
     * Crea UN ÚNICO ítem bonus (isBonus: true) con weight igual a su peso global equivalente (ej. 2/10 * 40% = 8%). Si la guía incluye una tabla de baremos/dificultades (ej. D1-D5 / F0-F3 con puntos de mapa Pm), NO crees un ítem por cada celda de la tabla: modélalo como un solo ítem bonus con su peso global máximo.
     * bonusConditionMinScore: 7.0 (SIEMPRE en escala 0-10 sobre los ítems base del bloque o subgrupo indicado, NUNCA sobre la nota global de la asignatura y NUNCA como nota mínima de aprobado del bloque).
     * bonusConditionScope: nombre del conjunto de pruebas del que depende la condición (ej. "Challenges", "Exámenes prácticos" o el nombre del bloque).
     * NUNCA pongas la condición de desbloqueo del bonus en 'minGradeRequired', ni en 'categoryMinGradeRequired', ni en 'blockRules[].minGradeRequired'. El mínimo obligatorio del bloque (ej. 1,6/4 = 4.0/10) y la condición del bonus (ej. 7/10 en Challenges) son conceptos totalmente distintos.
     * Los ítems con isBonus: true NO se suman al 100% base de ponderación y nunca deben confundirse con un corte global de la asignatura.
4. CORTES EN 3 NIVELES Y CONSERVACIÓN EN EXTRAORDINARIA:
   - Corte por ÍTEM individual ('minGradeRequired' en el ítem, escala 0-10): úsalo cuando una prueba concreta exige nota mínima.
   - Corte por BLOQUE ('blockRules[].minGradeRequired' y 'categoryMinGradeRequired', escala 0-10): úsalo cuando un bloque completo exige nota mínima independiente (ej. Teoría ≥ 4.0, Prácticas ≥ 4.0).
   - Reglas de convocatoria extraordinaria ('blockRules[].retainThreshold' en escala 0-10, y 'blockRules[].nonRecoverable': true si ese bloque no se recupera en julio/extraordinaria y se conserva siempre).
   - No inventes cortes que la guía no mencione.
5. JERARQUÍA LIMPIA Y ATOMICIDAD:
   - 'category': Macro-bloque principal (ej. "Ejercicios de clase", "Teoría", "Prácticas"). NUNCA pongas nombres de temas o retos sueltos como category.
   - 'subcategory': Subtema o grupo interno si aplica (ej. "Tema 1", "Challenges", "Mapas extra"). Si no aplica, null.
   - 'type': "EXAMEN" (exámenes, parciales, cuestionarios, retos evaluables), "ENTREGA" (prácticas, memorias, proyectos), "OTRO" (asistencia, participación, bonus).
   - NUNCA fusiones dos pruebas evaluables en un solo ítem.
6. REFINAMIENTO MULTI-TURNO:
   - Si el estudiante pide ajustes sobre una propuesta previa o su configuración actual, devuelve la estructura COMPLETA actualizada respetando las notas ya puestas.
7. En 'aiExplanation', explica en español claro (3-5 líneas): bloques y pesos efectivos (100%), topes/cap aplicados, bonus condicionales, mínimos obligatorios convertidos a 0-10 y reglas de conservación para extraordinaria.
8. DETECCIÓN DE CONTRADICCIONES ('ambiguities'):
   - Solo si existe una contradicción matemática real (ej. los pesos dados explícitamente suman >100% sin tope mencionado, o un mínimo obligatorio es ambiguo respecto a su escala), devuelve 1 o 2 preguntas breves en 'ambiguities' con 2-3 opciones concretas de resolución. Si la guía es coherente, devuelve 'ambiguities': [].`;

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    subject: { type: 'STRING' },
    minFinalGradeRequired: { type: 'NUMBER', nullable: true },
    blockRules: {
      type: 'ARRAY',
      nullable: true,
      items: {
        type: 'OBJECT',
        properties: {
          blockName: { type: 'STRING' },
          weightCap: { type: 'NUMBER', nullable: true },
          minGradeRequired: { type: 'NUMBER', nullable: true },
          retainThreshold: { type: 'NUMBER', nullable: true },
          nonRecoverable: { type: 'BOOLEAN', nullable: true }
        },
        required: ['blockName']
      }
    },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          type: { type: 'STRING', enum: ['EXAMEN', 'ENTREGA', 'OTRO'] },
          weight: { type: 'NUMBER' },
          grade: { type: 'NUMBER', nullable: true },
          minGradeRequired: { type: 'NUMBER', nullable: true },
          isBonus: { type: 'BOOLEAN', nullable: true },
          bonusConditionMinScore: { type: 'NUMBER', nullable: true },
          bonusConditionScope: { type: 'STRING', nullable: true },
          dateHint: { type: 'STRING', nullable: true },
          category: { type: 'STRING', nullable: true },
          subcategory: { type: 'STRING', nullable: true },
          categoryMinGradeRequired: { type: 'NUMBER', nullable: true }
        },
        required: ['name', 'type', 'weight']
      }
    },
    aiExplanation: { type: 'STRING' },
    transcript: { type: 'STRING', nullable: true },
    ambiguities: {
      type: 'ARRAY',
      nullable: true,
      items: {
        type: 'OBJECT',
        properties: {
          question: { type: 'STRING' },
          options: {
            type: 'ARRAY',
            items: { type: 'STRING' }
          }
        },
        required: ['question', 'options']
      }
    }
  },
  required: ['subject', 'items', 'aiExplanation']
};

function parseEsNum(str: string): number {
  return parseFloat(str.replace(',', '.'));
}

export class GeminiGradesService {
  private static instance: GeminiGradesService | null = null;
  private cachedSecureKey: string | null = null;
  private secureInitPromise: Promise<void> | null = null;

  public static getInstance(): GeminiGradesService {
    if (!GeminiGradesService.instance) {
      GeminiGradesService.instance = new GeminiGradesService();
    }
    return GeminiGradesService.instance;
  }

  private constructor() {}

  private getDesktopApi(): any {
    if (typeof window === 'undefined') return null;
    return (window as any).gcalDesktopAPI || null;
  }

  /**
   * Hydrates the encrypted Gemini API key from Electron safeStorage (Windows DPAPI)
   * and transparently migrates any legacy plaintext key from localStorage.
   */
  public async initSecureKey(): Promise<string> {
    if (!this.secureInitPromise) {
      this.secureInitPromise = (async () => {
        const api = this.getDesktopApi();
        const accountKey = getActiveAccountKey();
        const legacyKey = getIsolatedItem(GEMINI_API_KEY_STORAGE_KEY) || '';
        if (api && typeof api.getSecureGeminiKey === 'function') {
          try {
            let res = await api.getSecureGeminiKey({ accountKey });
            // Transparently migrate keys stored under legacy slot (e.g. u0) so no existing user loses their key
            if ((!res || !res.success || !res.apiKey) && accountKey !== 'default') {
              const fallbackRes = await api.getSecureGeminiKey();
              if (fallbackRes && fallbackRes.success && fallbackRes.apiKey) {
                res = fallbackRes;
                if (typeof api.setSecureGeminiKey === 'function') {
                  await api.setSecureGeminiKey({ accountKey, apiKey: fallbackRes.apiKey }).catch(() => {});
                }
              }
            }
            if (res && res.success && res.apiKey) {
              this.cachedSecureKey = res.apiKey;
              if (legacyKey) {
                removeIsolatedItem(GEMINI_API_KEY_STORAGE_KEY);
              }
              return;
            }
            if (legacyKey && typeof api.setSecureGeminiKey === 'function') {
              const mig = await api.setSecureGeminiKey({ accountKey, apiKey: legacyKey });
              if (mig && mig.success) {
                this.cachedSecureKey = legacyKey;
                removeIsolatedItem(GEMINI_API_KEY_STORAGE_KEY);
                return;
              }
            }
          } catch (_) {}
        }
        if (legacyKey) {
          this.cachedSecureKey = legacyKey;
        }
      })();
    }
    await this.secureInitPromise;
    return this.getApiKey();
  }

  public getApiKey(): string {
    if (this.cachedSecureKey) return this.cachedSecureKey;
    return getIsolatedItem(GEMINI_API_KEY_STORAGE_KEY) || '';
  }

  public setApiKey(key: string): void {
    const clean = key.trim();
    this.cachedSecureKey = clean;
    const api = this.getDesktopApi();
    const accountKey = getActiveAccountKey();
    if (api && typeof api.setSecureGeminiKey === 'function') {
      api.setSecureGeminiKey({ accountKey, apiKey: clean }).then((res: any) => {
        if (res && res.success) {
          removeIsolatedItem(GEMINI_API_KEY_STORAGE_KEY);
        } else {
          // Do NOT silently downgrade to plaintext localStorage when OS DPAPI fails; keep in session memory only
          console.warn('[GeminiGradesService] OS encryption unavailable; API key kept in memory for this session only.');
        }
      }).catch(() => {
        console.warn('[GeminiGradesService] Failed to persist encrypted API key; kept in memory for this session only.');
      });
      return;
    }
    setIsolatedItem(GEMINI_API_KEY_STORAGE_KEY, clean);
  }

  public removeApiKey(): void {
    this.cachedSecureKey = '';
    const api = this.getDesktopApi();
    const accountKey = getActiveAccountKey();
    if (api && typeof api.deleteSecureGeminiKey === 'function') {
      api.deleteSecureGeminiKey({ accountKey }).catch(() => {});
    }
    removeIsolatedItem(GEMINI_API_KEY_STORAGE_KEY);
  }

  public hasApiKey(): boolean {
    return Boolean(this.getApiKey());
  }

  /**
   * 224: Extracts syllabus directly from a short voice note (audio/webm or audio/ogg)
   * using Gemini 2.5 Flash multimodal inlineData.
   */
  public async extractSyllabusFromAudio(
    subjectName: string,
    base64Audio: string,
    mimeType: string = 'audio/webm',
    currentConfig?: SubjectGradesConfig | null
  ): Promise<AISyllabusExtraction> {
    const apiKey = await this.initSecureKey();
    if (!apiKey) {
      throw new Error('Necesitas configurar tu clave gratuita de Gemini API para usar notas de voz.');
    }

    // Gemini inlineData rejects codec parameters like "audio/webm;codecs=opus" -> keep clean base MIME type
    const cleanMime = (mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';

    const contextText =
      currentConfig && currentConfig.items.length > 0
        ? `Asignatura: "${subjectName}".\nConfiguración actual del estudiante (conservar notas ya obtenidas salvo indicación contraria):\n${JSON.stringify({
            minFinalGradeRequired: currentConfig.minFinalGradeRequired ?? null,
            blockCutoffs: currentConfig.blockCutoffs ?? {},
            blockRules: currentConfig.blockRules ?? {},
            items: currentConfig.items.map((it) => ({
              name: it.name,
              type: it.type,
              weight: it.weight,
              grade: it.grade,
              minGradeRequired: it.minGradeRequired ?? null,
              isBonus: it.isBonus ?? false,
              bonusConditionMinScore: it.bonusConditionMinScore ?? null,
              category: it.category ?? null,
              subcategory: it.subcategory ?? null,
              dateHint: it.dateHint ?? null
            }))
          })}\n\nEscucha la nota de voz del estudiante, transcribe literalmente lo que dice en el campo "transcript" y actualiza la estructura de evaluación cumpliendo el esquema JSON requerido.`
        : `Asignatura: "${subjectName}". Escucha la nota de voz del estudiante donde explica cómo evalúa el profesor, transcribe literalmente lo que dice en el campo "transcript" y extrae la estructura formal de evaluación cumpliendo el esquema JSON requerido.`;

    const payload = {
      contents: [
        {
          role: 'user',
          parts: [
            { text: contextText },
            { inlineData: { mimeType: cleanMime, data: base64Audio } }
          ]
        }
      ],
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
        responseSchema: RESPONSE_SCHEMA
      }
    };

    const serializedPayload = JSON.stringify(payload);
    let lastStatus = 0;
    let firstErrorDetail = '';
    for (let i = 0; i < CANDIDATE_MODELS.length; i++) {
      const model = CANDIDATE_MODELS[i];
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 42000);
        let response: Response;
        try {
          response = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey
            },
            body: serializedPayload,
            signal: controller.signal
          });
        } finally {
          clearTimeout(timeoutId);
        }

        lastStatus = response.status;

        if (response.ok) {
          const data = await response.json();
          const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (rawText) {
            const parsed = JSON.parse(rawText) as any;
            if (!parsed.subject) parsed.subject = subjectName;
            if (Array.isArray(parsed.items) && parsed.items.length > 0) {
              const blockCutoffs: Record<string, number> = {};
              const blockRules: Record<string, BlockRule> = {};
              if (Array.isArray(parsed.blockRules)) {
                for (const br of parsed.blockRules) {
                  if (!br || !br.blockName) continue;
                  const rule: BlockRule = {};
                  if (typeof br.weightCap === 'number' && br.weightCap > 0) rule.weightCap = br.weightCap;
                  if (typeof br.minGradeRequired === 'number' && br.minGradeRequired > 0) {
                    rule.minGradeRequired = br.minGradeRequired;
                    blockCutoffs[br.blockName] = br.minGradeRequired;
                  }
                  if (typeof br.retainThreshold === 'number' && br.retainThreshold > 0) {
                    rule.retainThreshold = br.retainThreshold;
                  }
                  if (br.nonRecoverable === true) rule.nonRecoverable = true;
                  if (Object.keys(rule).length > 0) blockRules[br.blockName] = rule;
                }
              }
              for (const item of parsed.items) {
                const looksBonus = item.isBonus === true || /\b(extra|bonus|adicional|optativ[oa])\b/i.test(item.name || '');
                if (looksBonus && typeof item.categoryMinGradeRequired === 'number' && item.categoryMinGradeRequired > 0) {
                  if (typeof item.bonusConditionMinScore !== 'number') {
                    item.bonusConditionMinScore = item.categoryMinGradeRequired;
                  }
                  item.categoryMinGradeRequired = null;
                  continue;
                }
                if (item.category && typeof item.categoryMinGradeRequired === 'number' && item.categoryMinGradeRequired > 0) {
                  blockCutoffs[item.category] = item.categoryMinGradeRequired;
                  blockRules[item.category] = {
                    ...(blockRules[item.category] || {}),
                    minGradeRequired: item.categoryMinGradeRequired
                  };
                }
              }

              const result: AISyllabusExtraction = {
                subject: parsed.subject,
                minFinalGradeRequired: typeof parsed.minFinalGradeRequired === 'number' ? parsed.minFinalGradeRequired : null,
                blockCutoffs: Object.keys(blockCutoffs).length > 0 ? blockCutoffs : undefined,
                blockRules: Object.keys(blockRules).length > 0 ? blockRules : undefined,
                items: parsed.items,
                aiExplanation: parsed.aiExplanation || '',
                transcript: typeof parsed.transcript === 'string' && parsed.transcript.trim() ? parsed.transcript.trim() : undefined,
                ambiguities: Array.isArray(parsed.ambiguities)
                  ? parsed.ambiguities.filter((a: any) => a && typeof a.question === 'string' && Array.isArray(a.options) && a.options.length > 0)
                  : undefined
              };
              return this.validateAndRepairExtraction(result);
            }
          }
        }

        if (response.status === 401 || response.status === 403) {
          throw new Error('La clave de API de Gemini no es válida o no tiene permisos.');
        }

        try {
          const errBody = await response.json();
          const apiMsg = errBody?.error?.message;
          if (apiMsg && !firstErrorDetail) {
            firstErrorDetail = `${model} (HTTP ${response.status}): ${apiMsg}`;
          }
        } catch (_) {
          if (!firstErrorDetail) firstErrorDetail = `${model} (HTTP ${response.status})`;
        }

        if (response.status === 503 || response.status === 429 || response.status >= 500) {
          await new Promise((r) => setTimeout(r, 600));
          continue;
        }
      } catch (err: any) {
        if (err?.message && err.message.includes('clave de API')) {
          throw err;
        }
        if (!firstErrorDetail && err?.message) {
          firstErrorDetail = `${model}: ${err.message}`;
        }
        await new Promise((r) => setTimeout(r, 400));
      }
    }

    if (lastStatus === 503 || firstErrorDetail.includes('503') || /high demand/i.test(firstErrorDetail)) {
      throw new Error('Los servidores de Google Gemini están saturados en este momento (alta demanda temporal). Espera unos segundos y vuelve a intentarlo.');
    }

    throw new Error(
      firstErrorDetail
        ? `No se pudo procesar el audio con Gemini (${firstErrorDetail}).`
        : lastStatus
          ? `No se pudo procesar el audio con Gemini (HTTP ${lastStatus}).`
          : 'No se pudo conectar con Gemini para procesar el audio. Comprueba tu conexión e inténtalo de nuevo.'
    );
  }

  public async extractSyllabus(subjectName: string, userDescription: string): Promise<AISyllabusExtraction> {
    return this.extractSyllabusMultiTurn(subjectName, [{ role: 'user', text: userDescription }]);
  }

  public async extractSyllabusMultiTurn(
    subjectName: string,
    history: GradesChatTurn[],
    currentConfig?: SubjectGradesConfig | null
  ): Promise<AISyllabusExtraction> {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new Error('NO_API_KEY');
    }

    const contextHeader = currentConfig && currentConfig.items.length > 0
      ? `Asignatura: "${subjectName}".\nConfiguración actual del estudiante (conservar notas ya obtenidas salvo indicación contraria):\n${JSON.stringify({
          minFinalGradeRequired: currentConfig.minFinalGradeRequired ?? null,
          blockCutoffs: currentConfig.blockCutoffs ?? {},
          blockRules: currentConfig.blockRules ?? {},
          items: currentConfig.items.map((it) => ({
            name: it.name,
            type: it.type,
            weight: it.weight,
            grade: it.grade,
            minGradeRequired: it.minGradeRequired ?? null,
            isBonus: it.isBonus ?? false,
            bonusConditionMinScore: it.bonusConditionMinScore ?? null,
            category: it.category ?? null,
            subcategory: it.subcategory ?? null,
            dateHint: it.dateHint ?? null
          }))
        })}\n\n`
      : `Asignatura: "${subjectName}".\n\n`;

    const contents = history.map((turn, idx) => ({
      role: turn.role,
      parts: [
        {
          text:
            idx === 0 && turn.role === 'user'
              ? `${contextHeader}Descripción / Guía docente del estudiante:\n"""\n${turn.text}\n"""\n\nExtrae la estructura formal de evaluación cumpliendo el esquema JSON requerido.`
              : turn.text
        }
      ]
    }));

    const payload = {
      contents,
      systemInstruction: {
        parts: [{ text: SYSTEM_PROMPT }]
      },
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
        responseSchema: RESPONSE_SCHEMA
      }
    };

    const serializedPayload = JSON.stringify(payload);
    for (let i = 0; i < CANDIDATE_MODELS.length; i++) {
      const model = CANDIDATE_MODELS[i];
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

      try {
        const controller = new AbortController();
        // Complex university syllabi with 15-25 items & structured JSON need up to 38s
        const timeoutId = setTimeout(() => controller.abort(), 38000);
        let response: Response;
        try {
          response = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey
            },
            body: serializedPayload,
            signal: controller.signal
          });
        } finally {
          clearTimeout(timeoutId);
        }

        if (response.ok) {
          const data = await response.json();
          const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;

          if (rawText) {
            const parsed = JSON.parse(rawText) as any;
            if (!parsed.subject) parsed.subject = subjectName;
            if (Array.isArray(parsed.items) && parsed.items.length > 0) {
              const blockCutoffs: Record<string, number> = {};
              const blockRules: Record<string, BlockRule> = {};

              // Normalize blockRules array from Gemini schema into Record<string, BlockRule>
              if (Array.isArray(parsed.blockRules)) {
                for (const br of parsed.blockRules) {
                  if (!br || !br.blockName) continue;
                  const rule: BlockRule = {};
                  if (typeof br.weightCap === 'number' && br.weightCap > 0) rule.weightCap = br.weightCap;
                  if (typeof br.minGradeRequired === 'number' && br.minGradeRequired > 0) {
                    rule.minGradeRequired = br.minGradeRequired;
                    blockCutoffs[br.blockName] = br.minGradeRequired;
                  }
                  if (typeof br.retainThreshold === 'number' && br.retainThreshold > 0) {
                    rule.retainThreshold = br.retainThreshold;
                  }
                  if (br.nonRecoverable === true) rule.nonRecoverable = true;
                  if (Object.keys(rule).length > 0) {
                    blockRules[br.blockName] = rule;
                  }
                }
              }

              for (const item of parsed.items) {
                const looksBonus = item.isBonus === true || /\b(extra|bonus|adicional|optativ[oa])\b/i.test(item.name || '');
                if (looksBonus && typeof item.categoryMinGradeRequired === 'number' && item.categoryMinGradeRequired > 0) {
                  // Do NOT let a bonus unlock threshold overwrite the block's mandatory pass cutoff
                  if (typeof item.bonusConditionMinScore !== 'number') {
                    item.bonusConditionMinScore = item.categoryMinGradeRequired;
                  }
                  item.categoryMinGradeRequired = null;
                  continue;
                }
                if (item.category && typeof item.categoryMinGradeRequired === 'number' && item.categoryMinGradeRequired > 0) {
                  blockCutoffs[item.category] = item.categoryMinGradeRequired;
                  blockRules[item.category] = {
                    ...(blockRules[item.category] || {}),
                    minGradeRequired: item.categoryMinGradeRequired
                  };
                }
              }

              const result: AISyllabusExtraction = {
                subject: parsed.subject,
                minFinalGradeRequired: typeof parsed.minFinalGradeRequired === 'number' ? parsed.minFinalGradeRequired : null,
                blockCutoffs: Object.keys(blockCutoffs).length > 0 ? blockCutoffs : undefined,
                blockRules: Object.keys(blockRules).length > 0 ? blockRules : undefined,
                items: parsed.items,
                aiExplanation: parsed.aiExplanation || '',
                transcript: typeof parsed.transcript === 'string' && parsed.transcript.trim() ? parsed.transcript.trim() : undefined,
                ambiguities: Array.isArray(parsed.ambiguities)
                  ? parsed.ambiguities.filter((a: any) => a && typeof a.question === 'string' && Array.isArray(a.options) && a.options.length > 0)
                  : undefined
              };
              return this.validateAndRepairExtraction(result);
            }
          }
        }

        if (response.status === 400 || response.status === 403) {
          throw new Error('La clave de API de Gemini no es válida o no tiene permisos. Verifica que la has copiado bien de Google AI Studio.');
        }

        if (response.status === 503 || response.status === 429 || response.status >= 500) {
          console.warn(`[GeminiGradesService] ${model} returned HTTP ${response.status}. Cascading to next model...`);
          await new Promise((r) => setTimeout(r, 600));
          continue;
        }

        const errText = await response.text();
        console.warn(`[GeminiGradesService] ${model} unexpected response ${response.status}: ${errText.slice(0, 120)}`);
      } catch (err: any) {
        if (err.message && err.message.includes('clave de API')) {
          throw err;
        }
        console.warn(`[GeminiGradesService] Network / cascade attempt for ${model} failed:`, err.message);
        await new Promise((r) => setTimeout(r, 500));
      }
    }

    console.warn('[GeminiGradesService] All cloud models unavailable. Activating local engine...');
    const latestUserText = [...history].reverse().find((t) => t.role === 'user')?.text || '';
    const fallback = this.extractSyllabusOfflineFallback(subjectName, latestUserText);
    fallback.aiExplanation = `Google Gemini no respondió a tiempo o tiene alta demanda. Se ha procesado tu guía con el motor universitario local:\n\n${fallback.aiExplanation}`;
    return fallback;
  }

  /**
   * Post-processes and repairs common LLM extraction inconsistencies:
   * - Aligns blockRules / blockCutoffs keys with actual item.category names (e.g. "Prácticas (P2)" -> "Prácticas").
   * - Fixes bonus items where the LLM placed the unlock threshold in `minGradeRequired` instead of `bonusConditionMinScore`.
   * - Rescales 0-10 point-scale weights or weightCaps to 0-100% scale when detected.
   */
  public validateAndRepairExtraction(extraction: AISyllabusExtraction): AISyllabusExtraction {
    const normKey = (s?: string) =>
      (s || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\([^)]*\)/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();

    const items: AISyllabusItem[] = extraction.items.map((raw) => {
      const it: AISyllabusItem = { ...raw };

      // Auto-detect bonus items if clearly named extra/bonus
      if (!it.isBonus && /\b(extra|bonus|adicional|optativ[oa])\b/i.test(it.name)) {
        it.isBonus = true;
      }

      // CRITICAL FIX: A bonus item must NEVER carry a mandatory fail cutoff (`minGradeRequired`).
      // If the LLM put the unlock threshold in `minGradeRequired`, move it to `bonusConditionMinScore`.
      if (it.isBonus && typeof it.minGradeRequired === 'number' && it.minGradeRequired > 0) {
        if (typeof it.bonusConditionMinScore !== 'number') {
          it.bonusConditionMinScore = it.minGradeRequired;
        }
        it.minGradeRequired = null;
      }

      return it;
    });

    // If ALL non-bonus weights sum to ~10 (points out of 10 instead of %), rescale x10
    const baseWeightSum = items.filter((i) => !i.isBonus).reduce((s, i) => s + (Number(i.weight) || 0), 0);
    if (baseWeightSum > 5 && baseWeightSum <= 18 && !items.some((i) => i.weight > 20)) {
      items.forEach((it) => {
        it.weight = Math.round(it.weight * 10 * 100) / 100;
      });
    }

    // Build canonical category list from items
    const canonicalByNorm = new Map<string, string>();
    for (const it of items) {
      if (it.category) {
        const cleanCat = it.category.replace(/\s*\([^)]*\)\s*$/, '').trim() || it.category.trim();
        it.category = cleanCat;
        const nk = normKey(cleanCat);
        if (nk && !canonicalByNorm.has(nk)) {
          canonicalByNorm.set(nk, cleanCat);
        }
      }
    }

    const resolveBlockName = (rawName: string): string => {
      const nk = normKey(rawName);
      if (canonicalByNorm.has(nk)) return canonicalByNorm.get(nk)!;
      for (const [k, canonical] of canonicalByNorm.entries()) {
        if (k.length >= 4 && (k.includes(nk) || nk.includes(k))) return canonical;
      }
      return rawName.replace(/\s*\([^)]*\)\s*$/, '').trim() || rawName;
    };

    const alignedCutoffs: Record<string, number> = {};
    if (extraction.blockCutoffs) {
      for (const [k, v] of Object.entries(extraction.blockCutoffs)) {
        if (typeof v === 'number' && v > 0 && v <= 10) {
          alignedCutoffs[resolveBlockName(k)] = v;
        }
      }
    }

    const alignedRules: Record<string, BlockRule> = {};
    if (extraction.blockRules) {
      for (const [k, r] of Object.entries(extraction.blockRules)) {
        const canonical = resolveBlockName(k);
        const rule: BlockRule = { ...r };
        // Repair weightCap if LLM gave points out of 10 (e.g. 1.0 instead of 10%) when block items sum > 10%
        if (typeof rule.weightCap === 'number' && rule.weightCap > 0 && rule.weightCap <= 5) {
          const blkSum = items
            .filter((it) => !it.isBonus && it.category === canonical)
            .reduce((s, it) => s + it.weight, 0);
          if (blkSum > rule.weightCap * 5) {
            rule.weightCap = Math.round(rule.weightCap * 10 * 100) / 100;
          }
        }
        if (typeof rule.minGradeRequired === 'number' && rule.minGradeRequired > 0) {
          alignedCutoffs[canonical] = rule.minGradeRequired;
        }
        alignedRules[canonical] = rule;
      }
    }

    // Avoid redundant global minFinalGradeRequired if blockCutoffs already cover the exam blocks
    const minFinal =
      typeof extraction.minFinalGradeRequired === 'number' &&
      extraction.minFinalGradeRequired > 0 &&
      Object.keys(alignedCutoffs).length === 0
        ? extraction.minFinalGradeRequired
        : null;

    return {
      ...extraction,
      minFinalGradeRequired: minFinal,
      blockCutoffs: Object.keys(alignedCutoffs).length > 0 ? alignedCutoffs : undefined,
      blockRules: Object.keys(alignedRules).length > 0 ? alignedRules : undefined,
      items
    };
  }

  /**
   * General-purpose structured syllabus parser for Markdown tables / multi-section guides
   * with caps, fractional cutoffs (X/Y -> 0..10), ranges (0-2, 3-5), conditional bonuses, and extraordinary retention.
   */
  private tryParseStructuredMarkdownSyllabus(subjectName: string, text: string): AISyllabusExtraction | null {
    // 1. Detect top-level blocks from Markdown table rows: `| Block Name | X puntos | Y % |`
    const tableBlocks: Array<{ name: string; weight: number }> = [];
    const tableLines = text.split(/\r?\n/);
    for (const line of tableLines) {
      if (!line.trim().startsWith('|')) continue;
      const cells = line.split('|').map((c) => c.trim()).filter(Boolean);
      if (cells.length < 2) continue;
      if (/^[-:]+$/.test(cells[0]) || /^bloque|concepto|total|asignatura/i.test(cells[0].replace(/\*/g, ''))) continue;

      const pctCell = cells.find((c) => /\d+(?:[.,]\d+)?\s*%/.test(c));
      const ptsCell = cells.find((c) => /\d+(?:[.,]\d+)?\s*punto/i.test(c));
      let weight: number | null = null;
      if (pctCell) {
        const m = pctCell.match(/(\d+(?:[.,]\d+)?)\s*%/);
        if (m) weight = parseEsNum(m[1]);
      } else if (ptsCell) {
        const m = ptsCell.match(/(\d+(?:[.,]\d+)?)\s*punto/i);
        if (m) weight = parseEsNum(m[1]) * 10;
      }
      if (weight !== null && weight > 0 && weight < 100) {
        const cleanName = cells[0].replace(/\*\*/g, '').replace(/\s*\([^)]*\)\s*$/, '').trim();
        if (cleanName && !tableBlocks.some((b) => b.name.toLowerCase() === cleanName.toLowerCase())) {
          tableBlocks.push({ name: cleanName, weight });
        }
      }
    }

    const tableWeightSum = Math.round(tableBlocks.reduce((s, b) => s + b.weight, 0) * 10) / 10;
    if (tableBlocks.length < 2 || Math.abs(tableWeightSum - 100) > 1) {
      return null;
    }

    // 2. Split document into sections by `## ` headings to inspect per-block details
    const sections = text.split(/\n(?=##\s+)/);
    const items: AISyllabusItem[] = [];
    const blockCutoffs: Record<string, number> = {};
    const blockRules: Record<string, BlockRule> = {};

    for (const blk of tableBlocks) {
      const normBlk = blk.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const keywords = normBlk.split(/\s+/).filter((w) => w.length >= 4);
      const sec =
        sections.find((s) => {
          const head = (s.split(/\r?\n/)[0] || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
          return head.includes(normBlk) || (keywords.length > 0 && keywords.some((kw) => head.includes(kw)));
        }) || '';

      const secLower = sec.toLowerCase();
      const rule: BlockRule = {};

      // Detect fractional or percentage minimum cutoff in section (excluding bonus unlock sentences like "para que los puntos extra cuenten, al menos 7/10")
      const cutoffText = sec
        .split(/\r?\n/)
        .filter((ln) => !/(?:para que\b|cuenten\b|bonus\b|adicional(?:es)?\b|mapas?\s+extra)/i.test(ln))
        .join('\n');
      const fracCutoff = cutoffText.match(
        /(?:nota\s+m[ií]nima|m[ií]nim[oa](?:\s+obligatori[oa])?|corte)[^.\n]{0,120}?(\d+(?:[.,]\d+)?)\s*(?:puntos?\s*)?(?:sobre|\/)\s*(\d+(?:[.,]\d+)?)/i
      );
      if (fracCutoff) {
        const num = parseEsNum(fracCutoff[1]);
        const den = parseEsNum(fracCutoff[2]);
        if (den > 0 && num > 0 && num <= den) {
          const cutoff10 = Math.round((num / den) * 100) / 10;
          rule.minGradeRequired = cutoff10;
          blockCutoffs[blk.name] = cutoff10;
        }
      } else {
        const pctCutoff = cutoffText.match(
          /(?:nota\s+m[ií]nima|m[ií]nim[oa](?:\s+obligatori[oa])?|corte)[^.\n]{0,80}?(\d+(?:[.,]\d+)?)\s*%/i
        );
        if (pctCutoff) {
          const pctVal = parseEsNum(pctCutoff[1]);
          if (pctVal >= 10 && pctVal <= 100) {
            const cutoff10 = Math.round((pctVal / 10) * 10) / 10;
            rule.minGradeRequired = cutoff10;
            blockCutoffs[blk.name] = cutoff10;
          }
        }
      }

      // Detect extraordinary retention threshold (only on lines mentioning retention/recovery, e.g. "igual o superior a 2,5/5, se conserva")
      const retainText = sec
        .split(/\r?\n/)
        .filter((ln) => /conserva|mantiene|julio|extraordinaria|recupera/i.test(ln))
        .join('\n');
      const retainMatch = retainText.match(
        /(?:igual o superior a|al menos|conservar[^.\n]{0,30}?)\s*(\d+(?:[.,]\d+)?)\s*(?:sobre|\/)\s*(\d+(?:[.,]\d+)?)/i
      );
      if (retainMatch) {
        const num = parseEsNum(retainMatch[1]);
        const den = parseEsNum(retainMatch[2]);
        if (den > 0 && num > 0 && num <= den) {
          rule.retainThreshold = Math.round((num / den) * 100) / 10;
        }
      }

      // Detect non-recoverable block
      if (/no se puede[n]? recuperar/i.test(secLower)) {
        rule.nonRecoverable = true;
      }

      // Detect block cap ("limitada a X punto(s)" / "máxima posible ... limitada a X")
      const capMatch = sec.match(/limitad[oa]\s+a\s+(\d+(?:[.,]\d+)?)\s*punto/i);
      if (capMatch) {
        const capPts = parseEsNum(capMatch[1]);
        if (capPts > 0) rule.weightCap = Math.round(capPts * 100) / 10;
      }

      // Detect range-based items: "- Challenges 0-2: 0,05 puntos cada uno"
      const rangeItems: AISyllabusItem[] = [];
      const rangeRegex = /[-*]\s*([A-Za-zÁÉÍÓÚáéíóúñÑ\s]+?)\s+(\d+)\s*[-–]\s*(\d+)\s*:\s*(\d+(?:[.,]\d+)?)\s*puntos?/gi;
      let rm: RegExpExecArray | null;
      while ((rm = rangeRegex.exec(sec)) !== null) {
        const prefix = rm[1].trim();
        const startN = parseInt(rm[2], 10);
        const endN = parseInt(rm[3], 10);
        const ptsEach = parseEsNum(rm[4]);
        if (endN >= startN && endN - startN <= 30 && ptsEach > 0) {
          for (let n = startN; n <= endN; n++) {
            rangeItems.push({
              name: `${prefix} ${n}`,
              type: 'EXAMEN',
              weight: Math.round(ptsEach * 1000) / 100, // pts out of 10 -> %
              category: blk.name
            });
          }
        }
      }

      // Detect single numbered items inside block: "- Challenge 1: 3 puntos"
      const singleItems: Array<{ name: string; pts: number }> = [];
      if (rangeItems.length === 0) {
        const singleRegex = /[-*]\s*([^:\n]{3,40}?)\s*:\s*(\d+(?:[.,]\d+)?)\s*puntos?(?!\s*(?:sobre|\/))/gi;
        let sm: RegExpExecArray | null;
        while ((sm = singleRegex.exec(sec)) !== null) {
          const nm = sm[1].replace(/\*\*/g, '').trim();
          const pts = parseEsNum(sm[2]);
          if (nm && pts > 0 && !/puntuaci[oó]n\s*m[aá]xima|m[ií]nim[oa]/i.test(nm)) {
            singleItems.push({ name: nm, pts });
          }
        }
      }

      if (rangeItems.length > 0) {
        items.push(...rangeItems);
        const rawSum = rangeItems.reduce((s, it) => s + it.weight, 0);
        if (rawSum > blk.weight + 0.1 && !rule.weightCap) {
          rule.weightCap = blk.weight;
        }
      } else if (singleItems.length > 0) {
        const internalSum = singleItems.reduce((s, it) => s + it.pts, 0);
        const isInternalScale = internalSum > 0 && Math.abs(internalSum - blk.weight / 10) > 0.2;
        for (const si of singleItems) {
          const globalW = isInternalScale
            ? Math.round((si.pts / internalSum) * blk.weight * 100) / 100
            : Math.round(si.pts * 10 * 100) / 100;
          items.push({
            name: si.name,
            type: /pr[aá]ctic|entreg|memoria|mapa/i.test(blk.name) ? 'ENTREGA' : 'EXAMEN',
            weight: globalW,
            category: blk.name
          });
        }

        // Detect conditional bonus sub-part inside this block: supports ### headings OR **bold** headings,
        // and conditions expressed as "al menos 7 puntos en..." OR "al menos 7/10 puntos en..." OR "al menos 7 sobre 10 en..."
        const bonusHead = sec.match(
          /(?:^|\n)(?:#{3,4}\s+|\*\*)[^*\n]*?([A-Za-zÁÉÍÓÚáéíóúñÑ\s]+(?:extra|bonus|adicional)[^*\n(]*?)\s*\(hasta\s+(\d+(?:[.,]\d+)?)\s*puntos?[^)]*\)/i
        );
        if (bonusHead) {
          const bName = bonusHead[1].replace(/^[A-Z]\)\s*/i, '').replace(/\*\*/g, '').trim();
          const bPts = parseEsNum(bonusHead[2]);
          const condMatch = sec.match(
            /al menos\s+(\d+(?:[.,]\d+)?)(?:\s*(?:\/|sobre)\s*(\d+(?:[.,]\d+)?))?\s*puntos?(?:\s+en\s+(?:los\s+|las\s+|el\s+|la\s+)?([A-Za-zÁÉÍÓÚáéíóúñÑ\s]{3,28}))?/i
          );
          let condMin: number | null = null;
          if (condMatch) {
            const rawNum = parseEsNum(condMatch[1]);
            const rawDen = condMatch[2] ? parseEsNum(condMatch[2]) : null;
            condMin = rawDen && rawDen > 0 ? Math.round((rawNum / rawDen) * 100) / 10 : rawNum;
          }
          const condScope = condMatch && condMatch[3] ? condMatch[3].replace(/[.,;]+$/, '').trim() : null;
          const bWeight = internalSum > 0 ? Math.round((bPts / internalSum) * blk.weight * 100) / 100 : Math.round(bPts * 10);
          items.push({
            name: bName,
            type: 'OTRO',
            weight: bWeight,
            isBonus: true,
            bonusConditionMinScore: condMin !== null && condMin <= 10 ? condMin : null,
            bonusConditionScope: condScope,
            category: blk.name
          });
        }
      } else {
        const isExam = /examen|teor[ií]a|parcial|test/i.test(blk.name);
        items.push({
          name: blk.name,
          type: isExam ? 'EXAMEN' : 'ENTREGA',
          weight: blk.weight,
          minGradeRequired: rule.minGradeRequired ?? null,
          category: blk.name
        });
      }

      if (Object.keys(rule).length > 0) {
        blockRules[blk.name] = rule;
      }
    }

    if (items.length === 0) return null;

    return {
      subject: subjectName,
      minFinalGradeRequired: null,
      blockCutoffs: Object.keys(blockCutoffs).length > 0 ? blockCutoffs : undefined,
      blockRules: Object.keys(blockRules).length > 0 ? blockRules : undefined,
      items,
      aiExplanation: `He detectado ${tableBlocks.length} bloques principales (${tableBlocks.map((b) => `${b.name} ${b.weight}%`).join(', ')}) con ${items.length} elementos evaluables, incluyendo topes de bloque, mínimos convertidos a escala 0–10 y reglas de conservación.`
    };
  }

  /**
   * Resilient local fallback reasoning engine: extracts syllabus when offline, testing without API key,
   * or when Google AI Studio servers return 503.
   */
  public extractSyllabusOfflineFallback(subjectName: string, text: string): AISyllabusExtraction {
    // 0. Try general structured Markdown / multi-block parser first (handles tables, caps, ranges, conditional bonuses)
    const structured = this.tryParseStructuredMarkdownSyllabus(subjectName, text);
    if (structured) {
      return structured;
    }

    const clean = text.toLowerCase();
    const items: AISyllabusItem[] = [];

    // 1. Detect cut-off grade
    let minFinalGradeRequired: number | null = null;
    const cutoffMatch = clean.match(
      /(?:m[ií]nimo|m[ií]nima|menos de|a partir de|corte de?|condici[oó]n de aprobado[^\d]*)\s*(?:de\s*|un\s*|una\s*|nota de\s*)?(\d+(?:[.,]\d+)?)/i
    );
    if (cutoffMatch) {
      const val = parseFloat(cutoffMatch[1].replace(',', '.'));
      if (val >= 1 && val <= 10) minFinalGradeRequired = val;
    }

    // 2. Check for multi-block syllabus: Teoría + Prácticas (supports 50/50, 60/40, 70/30, etc.)
    const hasTeoria = /teor[ií]a/i.test(clean);
    const hasPractica = /pr[aá]ctica/i.test(clean);
    let blockCutoffs: Record<string, number> | undefined = undefined;

    const blockCutoffMatch = clean.match(
      /(\d+(?:[.,]\d+)?)\s*(?:sobre\s*10)?\s*(?:en\s*cada\s*bloque|de\s*forma\s*independiente)/i
    );
    if (blockCutoffMatch) {
      const bcVal = parseFloat(blockCutoffMatch[1].replace(',', '.'));
      if (bcVal >= 1 && bcVal <= 10) {
        blockCutoffs = { 'Teoría': bcVal, 'Prácticas': bcVal };
      }
    }

    const teoriaPctMatch = clean.match(/(?:(\d{1,2})\s*%\s*(?:de\s*)?teor[ií]a|teor[ií]a\D{0,15}(\d{1,2})\s*%)/i);
    const practicaPctMatch = clean.match(/(?:(\d{1,2})\s*%\s*(?:de\s*)?pr[aá]ctica|pr[aá]ctica[s]?\D{0,15}(\d{1,2})\s*%)/i);
    const teoriaWeightTotal = teoriaPctMatch ? parseInt(teoriaPctMatch[1] || teoriaPctMatch[2], 10) : 50;
    const practicaWeightTotal = practicaPctMatch ? parseInt(practicaPctMatch[1] || practicaPctMatch[2], 10) : 100 - teoriaWeightTotal;

    if (hasTeoria && hasPractica && (clean.includes('50%') || teoriaPctMatch || practicaPctMatch) && teoriaWeightTotal + practicaWeightTotal === 100) {
      if (/test|problemas/i.test(clean)) {
        const testMatch = clean.match(/test\D*?(\d{1,2})\s*%/i);
        const testRel = testMatch ? parseInt(testMatch[1], 10) : 30;
        const testWeight = Math.round(((teoriaWeightTotal * testRel) / 100) * 10) / 10;
        const testDate = /mediados de noviembre/i.test(clean) ? 'Mediados de noviembre' : undefined;
        items.push({
          name: 'Teoría: Test (Temas 1 y 2)',
          type: 'EXAMEN',
          weight: testWeight,
          dateHint: testDate,
          category: 'Teoría'
        });

        const probWeight = Math.round((teoriaWeightTotal - testWeight) * 10) / 10;
        const probDate = clean.match(/(\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4})/)?.[1];
        items.push({
          name: 'Teoría: Examen de problemas',
          type: 'EXAMEN',
          weight: probWeight,
          dateHint: probDate,
          category: 'Teoría'
        });
      } else {
        const theoryDate = clean.match(/(\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4})/)?.[1];
        items.push({
          name: 'Bloque de Teoría',
          type: 'EXAMEN',
          weight: teoriaWeightTotal,
          dateHint: theoryDate,
          category: 'Teoría'
        });
      }

      const grade1Match = clean.match(/(?:nota ya obtenida|obtenida|nota)[:\s]*(\d+(?:[.,]\d+)?)/i);
      const tema1Grade = grade1Match ? parseFloat(grade1Match[1].replace(',', '.')) : null;

      if (/4\s*temas|tema 1|tema 2/i.test(clean)) {
        const perTopic = Math.round((practicaWeightTotal / 4) * 100) / 100;
        items.push({
          name: 'Prácticas: Examen Tema 1',
          type: 'EXAMEN',
          weight: perTopic,
          grade: tema1Grade,
          category: 'Prácticas',
          subcategory: 'Tema 1'
        });

        if (/memoria\s*t[eé]cnica\s*\+\s*80%\s*examen|20%\s*memoria/i.test(clean)) {
          const memW = Math.round(perTopic * 0.2 * 100) / 100;
          const exW = Math.round((perTopic - memW) * 100) / 100;
          [2, 3, 4].forEach((temaNum) => {
            items.push({
              name: `Memoria técnica Tema ${temaNum}`,
              type: 'ENTREGA',
              weight: memW,
              category: 'Prácticas',
              subcategory: `Tema ${temaNum}`
            });
            items.push({
              name: `Examen Tema ${temaNum}`,
              type: 'EXAMEN',
              weight: exW,
              category: 'Prácticas',
              subcategory: `Tema ${temaNum}`
            });
          });
        } else {
          items.push({ name: 'Prácticas: Tema 2', type: 'ENTREGA', weight: perTopic, category: 'Prácticas', subcategory: 'Tema 2' });
          items.push({ name: 'Prácticas: Tema 3', type: 'ENTREGA', weight: perTopic, category: 'Prácticas', subcategory: 'Tema 3' });
          items.push({ name: 'Prácticas: Tema 4', type: 'ENTREGA', weight: perTopic, category: 'Prácticas', subcategory: 'Tema 4' });
        }
      } else {
        items.push({
          name: 'Bloque de Prácticas',
          type: 'ENTREGA',
          weight: practicaWeightTotal,
          grade: tema1Grade,
          category: 'Prácticas'
        });
      }
    } else {
      const finalMatch = clean.match(/(?:examen\s*final|prueba\s*final|final)\D*?(\d{1,3})\s*%/i);
      const practiceMatch = clean.match(/(?:pr[aá]ctica|laboratorio|memoria|entrega|proyecto)s?\D*?(\d{1,3})\s*%/i);
      const partialMatch = clean.match(/(?:parcial|control|continua)es?\D*?(\d{1,3})\s*%/i);

      const hasAnyExplicitWeight = Boolean(finalMatch || practiceMatch || partialMatch);

      const mentionsFinal = Boolean(finalMatch) || /examen\s*final|prueba\s*final|\bfinal\b/i.test(clean);
      const mentionsPractice = Boolean(practiceMatch) || /pr[aá]ctica|laboratorio|memoria|entrega|proyecto/i.test(clean);
      const mentionsPartial = Boolean(partialMatch) || /parcial|control|continua/i.test(clean);

      let finalWeight = finalMatch ? parseInt(finalMatch[1], 10) : (hasAnyExplicitWeight ? 0 : 50);
      let practiceWeight = practiceMatch ? parseInt(practiceMatch[1], 10) : (hasAnyExplicitWeight ? 0 : 30);
      let partialWeight = partialMatch ? parseInt(partialMatch[1], 10) : (hasAnyExplicitWeight ? 0 : 20);

      const assignedSum = finalWeight + practiceWeight + partialWeight;
      if (hasAnyExplicitWeight && assignedSum < 100) {
        const remainder = 100 - assignedSum;
        if (!finalMatch && mentionsFinal) {
          finalWeight = remainder;
        } else if (!practiceMatch && mentionsPractice) {
          practiceWeight = remainder;
        } else if (!partialMatch && mentionsPartial) {
          partialWeight = remainder;
        }
      }

      const twoPartials = /dos\s*(?:parciales|controles)|2\s*(?:parciales|controles)/i.test(clean);
      if (twoPartials && partialWeight > 0) {
        const half = Math.round(partialWeight / 2);
        items.push({ name: 'Parcial 1', type: 'EXAMEN', weight: half, category: 'Evaluación Continua' });
        items.push({ name: 'Parcial 2', type: 'EXAMEN', weight: partialWeight - half, category: 'Evaluación Continua' });
      } else if (partialWeight > 0) {
        items.push({ name: 'Evaluación Parcial', type: 'EXAMEN', weight: partialWeight, category: 'Evaluación Continua' });
      }

      if (practiceWeight > 0) {
        items.push({ name: 'Prácticas / Entregas', type: 'ENTREGA', weight: practiceWeight, category: 'Prácticas' });
      }

      if (finalWeight > 0) {
        items.push({
          name: 'Examen Final',
          type: 'EXAMEN',
          weight: finalWeight,
          category: 'Examen Final',
          minGradeRequired: minFinalGradeRequired
        });
      }
    }

    const generalGradeMatch = clean.match(/(?:nota ya obtenida|saqu[eé] un|nota)[:\s]*(\d+(?:[.,]\d+)?)/i);
    if (generalGradeMatch && items.length > 0 && !items.some((it) => it.grade !== null && it.grade !== undefined)) {
      items[0].grade = parseFloat(generalGradeMatch[1].replace(',', '.'));
    }

    const totalWeight = Math.round(items.reduce((s, it) => s + it.weight, 0) * 10) / 10;

    return {
      subject: subjectName,
      minFinalGradeRequired,
      blockCutoffs,
      items,
      aiExplanation: `He estructurado ${items.length} hitos evaluables sumando el ${totalWeight}%. ${
        minFinalGradeRequired ? `Incluye nota de corte de ${minFinalGradeRequired} para hacer media.` : ''
      }${blockCutoffs ? ` Se aplican cortes independientes por bloque.` : ''}`
    };
  }
}
