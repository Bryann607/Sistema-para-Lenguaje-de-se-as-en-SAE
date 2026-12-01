// Constantes compartidas por toda la aplicación.
// IMPORTANTE: si cambias SEQ_LEN, SAMPLE_MS o FEATURE_DIM, los datasets y modelos
// anteriores dejan de ser compatibles y hay que volver a entrenar.

export const SEQ_LEN = 30;          // fotogramas por seña (~2 s a 15 Hz)
export const SAMPLE_MS = 66;        // intervalo de muestreo (~15 Hz)
export const POSE_POINTS = 25;      // puntos del cuerpo usados (0..24: cabeza, torso y brazos)
export const HAND_POINTS = 21;      // puntos por mano
export const FEATURE_DIM = POSE_POINTS * 3 + HAND_POINTS * 3 * 2; // 201
export const LEFT_OFFSET = POSE_POINTS * 3;
export const RIGHT_OFFSET = LEFT_OFFSET + HAND_POINTS * 3;

export const REPOSO = '__reposo__'; // clase "sin seña" (manos quietas / en reposo)
export const META_MUESTRAS = 40;    // meta de muestras por seña

export const MODEL_URL = 'model/modelo-lsp.json';
export const LABELS_URL = 'model/etiquetas.json';
export const MODEL_IDB = 'indexeddb://lsp-upsjb';
export const DATASET_MANIFEST = 'data/dataset/manifest.json';

// ---- Chatbot SAE (Compatible con Groq para pruebas y OpenAI para producción) ----
// La configuración activa (proveedor, modelo y API Key) se gestiona exclusivamente desde
// admin.html (pestaña «Asistente SAE») para que el usuario final no vea detalles técnicos.
export const CHATBOT_CONFIG = {
  proveedorActivo: 'groq', // 'groq' (pruebas funcionales) | 'openai' (producción formal)
  proveedores: {
    groq: {
      nombre: 'Groq (Pruebas funcionales)',
      baseUrl: 'https://api.groq.com/openai/v1',
      model: 'openai/gpt-oss-120b',
      apiKey: '',
    },
    openai: {
      nombre: 'OpenAI (Producción formal)',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      apiKey: '',
    },
  },
};

// ---- Nube (Supabase), OPCIONAL: déjalas vacías para trabajar solo con Git (ver docs/SUPABASE.md) ----
// La clave «anon» es pública por diseño; la protección real son las reglas RLS de supabase/esquema.sql.

export const SUPABASE_URL = 'https://etoipofuywnxrarbrkfc.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_xzhNUGWLiaqAB-1buZsRoQ_gPzX7YO6';
export const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
export const MODELO_NUBE_BASE = SUPABASE_URL ? `${SUPABASE_URL}/storage/v1/object/public/modelo/actual` : '';

export const MP_VERSION = '0.10.14';
export const MP_MODULE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/+esm`;
export const MP_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/wasm`;
export const POSE_MODEL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
export const HAND_MODEL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
