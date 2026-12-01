# Sistema de Atención en Lengua de Señas Peruana (LSP) con Asistente Virtual · SAE UPSJB

Módulo web de accesibilidad e inteligencia artificial diseñado para el **Servicio de Atención al Estudiante (SAE)** de la **Universidad Privada San Juan Bautista (UPSJB)**. El sistema traduce señas de la **Lengua de Señas Peruana (LSP)** captadas en tiempo real por cámara web, compone oraciones estructuradas en español y canaliza la consulta hacia un **Asistente Virtual (Chatbot) temático**, entregando respuestas sustentadas, amigables, con ficha oficial de trámite y lectura mediante **síntesis de voz**.

Toda la inferencia de visión artificial y redes neuronales se ejecuta **100 % en el navegador del cliente** (arquitectura *edge/client-side*), permitiendo ejecutar la visión artificial en el navegador. El chatbot utiliza funciones backend de **Vercel** para mantener la API Key de Groq fuera del cliente. GitHub Pages puede alojar el frontend y consumir el backend Vercel mediante HTTPS.

---

## Arquitectura General y Flujo de Datos

```text
┌──────────────────────────────────────────────────────────────────────────────────┐
│                        MÓDULO DE USUARIO PÚBLICO (index.html)                    │
├──────────────────────────────────────────────────────────────────────────────────┤
│  1. Captura y Visión (vision.js)                                                 │
│     MediaPipe Pose (25 pts) + Hands (21 pts × 2) ──► Normalización (features.js) │
│                                                      Vector 201D invariante      │
│  2. Clasificación Temporal (model.js)                                            │
│     Ventana deslizante de 30 fotogramas (~2 s a 15 Hz) ──► TensorFlow.js         │
│     Arquitectura Conv1D / GRU + clase "__reposo__" + votación estable (3 frames) │
│                                                                                  │
│  3. Composición Lingüística (frases.js + intencion.js)                           │
│     Glosas LSP ──► Oración en español + detección de intención y pregunta        │
│                                                                                  │
│  4. Asistente Virtual SAE y Voz (chatbot.js + voz.js)                            │
│     Oración / Texto libre + Base SAE (respuestas.json) ──► API backend Vercel ──► Groq   │
│     Respuesta conversacional sustentada + Ficha SAE + Web Speech API (es-PE)     │
└──────────────────────────────────────────────────────────────────────────────────┘
```

---

## Estado Actual del Proyecto

| Componente | Estado | Detalles Técnicos |
| :--- | :--- | :--- |
| **Identidad Visual UPSJB** | Implementado | Paleta institucional (`#ff0340`, `#d4002e`, `#5c0119`), escudo de cámara, tipografías *Archivo* y *Atkinson Hyperlegible*, diseño accesible y responsivo. |
| **Visión Artificial en Tiempo Real** | Implementado | `@mediapipe/tasks-vision@0.10.14` (`PoseLandmarker` + `HandLandmarker`) con extracción de **201 características normalizadas** por fotograma. |
| **Motor de Deep Learning** | Implementado | `@tensorflow/tfjs@4.22.0` ejecutando redes **Conv1D** o **GRU** directamente en WebGL/CPU del navegador. |
| **Composición de Oraciones** | Implementado | Motor basado en reglas (`data/frases.json` e `intencion.js`) que transforma secuencias de señas en oraciones naturales y detecta intención/interrogantes. |
| **Chatbot Virtual SAE (Groq)** | Implementado | El navegador envía la conversación a `/api/chat`; Vercel utiliza `GROQ_API_KEY` y `GROQ_MODEL` desde variables privadas del servidor. Si falla la API, se conserva el respaldo local. |
| **Síntesis de Voz (TTS)** | Implementado | Lectura automática de las respuestas del chatbot mediante **Web Speech API** priorizando voces `es-PE` / `es-419`. |
| **Panel de Administración Local** | Implementado | `admin.html` protegido por contraseña local para captura de muestras, importación de videos, aumento de datos, entrenamiento y exportación. |
| **Despliegue (GitHub Pages + Vercel)** | Implementado | GitHub Pages publica solo el frontend. Vercel aloja `/api/chat`, `/api/verify` y `/api/models`; la API Key permanece en variables de entorno del backend. |

---

## Metodología Técnica para Documentación e Informes

### 1. Extracción y Normalización de Características (`js/features.js`)
Cada fotograma capturado a **15 Hz** (`SAMPLE_MS = 66 ms`) genera un tensor de dimensión fija **$30 \times 201$** (`SEQ_LEN = 30`, `FEATURE_DIM = 201`):
* **Puntos corporales (`0..74`):** 25 *landmarks* superiores de MediaPipe Pose $(x, y, z)$, excluyendo extremidades inferiores innecesarias para LSP.
* **Mano izquierda (`75..137`) y Mano derecha (`138..200`):** 21 *landmarks* $(x, y, z)$ por cada mano, asignadas dinámicamente por distancia euclidiana a las muñecas (`pose[15]` y `pose[16]`) para evitar errores por efecto espejo.
* **Invarianza espacial y de escala:** Todas las coordenadas $(x, y)$ se trasladan tomando como origen el punto medio entre ambos hombros $\left(\frac{x_{11}+x_{12}}{2}, \frac{y_{11}+y_{12}}{2}\right)$ y se dividen entre la distancia inter-escapular (ancho de hombros corregido por relación de aspecto). Esto garantiza que el reconocimiento sea invariante a la distancia o posición del estudiante frente a la cámara.

### 2. Técnicas de Data Augmentation (`js/aumento.js`)
Para mitigar la escasez de muestras reales y evitar el sobreajuste (*overfitting*), el módulo de entrenamiento aplica aumento de datos **exclusivamente sobre el conjunto de entrenamiento** (nunca sobre validación):
* **Reflejo anatómico (Espejo para personas zurdas):** Invierte $x \rightarrow -x$ e intercambia los índices pares izquierda/derecha del cuerpo y ambas manos (`pEspejo = 0.25`).
* **Variación temporal (Time Warping lineal):** Re-muestrea la secuencia de 30 fotogramas con factores de velocidad entre $0.8\times$ y $1.25\times$ y desfases de $\pm 2$ fotogramas.
* **Transformaciones afines 2D:** Rotación en plano ($\pm 8^\circ$), escalado ($0.9\times$ a $1.1\times$), estiramiento independiente en ejes $(x, y)$ ($\pm 5\%$) y traslación ($\pm 8\%$).
* **Simulación de ruido de sensor y oclusión:** Añade sesgo sistemático por articulación, ruido gaussiano por fotograma y simulación de pérdida breve de detección de mano (2 a 4 fotogramas en cero).
* **Balanceo automático por mediana:** Equilibra clases minoritarias hasta `mediana × factor` con un límite máximo de copias sintéticas por muestra real.

### 3. Arquitecturas Neuronales y Estrategia de Entrenamiento (`js/model.js`)
El administrador puede seleccionar entre dos arquitecturas secuenciales compiladas con optimizador **Adam** ($lr = 0.001$) y pérdida **Categorical Crossentropy** con *Label Smoothing* ($\epsilon = 0.05$):
1. **Red Convolucional Temporal (`conv` - Conv1D):** Dos bloques `Conv1D` (64 y 128 filtros, *kernel* 3, activación ReLU) con `MaxPooling1D(2)`, `Dropout(0.3)`, capa densa de 128 neuronas con regularización $L_2$ ($10^{-4}$) y salida `Softmax`. Ideal para inferencia ultrarrápida en dispositivos de bajos recursos.
2. **Red Recurrente (`gru` - Gated Recurrent Unit):** Dos capas `GRU` apiladas (64 unidades con `returnSequences: true` y 96 unidades) seguidas de `Dense(64, relu)`, `Dropout(0.4)` y `Softmax`. Recomendada para señas con transiciones dinámicas complejas.
* **Validación agrupada sin fuga de datos (*Group-aware split*):** Divide ~15 % de datos para validación agrupando las ventanas provenientes de un mismo video o sesión, evitando métricas infladas por muestras casi idénticas. Incluye *Early Stopping* restaurando los pesos de la época con menor pérdida de validación.

### 4. Integración del Asistente Virtual SAE (`js/chatbot.js`)
El chatbot actúa como capa de atención conversacional unificada:
* **Doble entrada:** Recibe tanto la oración generada automáticamente desde señas como consultas escritas directamente en el cuadro de texto.
* **Grounding institucional (RAG ligero):** Extrae el contexto oficial desde `data/respuestas.json` y `data/vocabulario.json` para evitar alucinaciones y garantizar datos exactos de la UPSJB (`sae.upsjb.edu.pe`, `helpdesk@upsjb.edu.pe`, central telefónica y WhatsApp).
* **Backend privado en Vercel:** el navegador solo consume `/api/chat`; la clave y el modelo se leen de `GROQ_API_KEY` y `GROQ_MODEL` en el servidor. GitHub Pages sirve el frontend y se conecta a la URL de Vercel.
* **Administración separada:** `admin.html` conserva captura de muestras, entrenamiento y sincronización con Supabase. No permite modificar el proveedor, modelo ni API Key del chatbot.
* **Respaldo autónomo (Offline/Sin API Key):** Si el backend no está disponible o falla la conexión, el sistema genera automáticamente una respuesta redactada y sustentada a partir de la base local sin interrumpir el servicio ni la lectura por voz.

---

## Estructura del Repositorio

```text
├── index.html                   # Módulo público de USUARIO (Cámara + Subtítulos + Chatbot SAE)
├── admin.html                   # Módulo privado de ADMINISTRACIÓN (Captura + Entrenamiento)
├── css/styles.css               # Hoja de estilos temática UPSJB (accesibilidad WCAG)
├── js/
│   ├── main.js                  # Punto de entrada público
│   ├── app.js                   # Gestión de estado, cámara y carga de recursos
│   ├── config.js                # Constantes del modelo, MediaPipe, Supabase y URL pública del backend
│   ├── vision.js                # Integración MediaPipe Pose & Hands
│   ├── features.js              # Extracción y normalización de vector 201D
│   ├── model.js                 # Definición, entrenamiento y predicción TensorFlow.js
│   ├── aumento.js               # Pipeline de Data Augmentation
│   ├── evaluacion.js            # Matriz de confusión, precisión, recall y F1-score
│   ├── frases.js                # Gramática de conversión glosas LSP -> Español
│   ├── intencion.js             # Clasificador de intención y tipo de pregunta
│   ├── chatbot.js               # Motor conversacional SAE (backend Groq + respaldo local)
│   ├── voz.js                   # Síntesis de voz Web Speech API
│   ├── traductor.js             # Controlador principal de la interfaz de usuario
│   └── [admin.js, datos.js, entrenar.js, videoimport.js, nube.js...] # Solo admin local
├── data/
│   ├── vocabulario.json         # Catálogo de 57 señas organizadas por categoría
│   ├── respuestas.json          # Base de conocimiento oficial del SAE UPSJB
│   ├── frases.json              # Plantillas sintácticas y sustantivos
│   └── dataset/                 # Datasets exportados (.json) para entrenamiento
├── model/                       # Artefactos del modelo entrenado (modelo-lsp.json, weights.bin)
├── api/                         # Funciones backend Vercel (chat, verify, models)
├── lib/groq.js                  # Cliente HTTP privado de Groq (solo servidor)
├── .env.example                 # Plantilla de variables (sin secretos)
├── vercel.json                  # Configuración de funciones Vercel
├── tests/                       # Pruebas unitarias y de humo con Node Test Runner
├── tools/
│   ├── armar_sitio.py           # Empaquetador y verificador de build para GitHub Pages
│   └── servidor.py              # Servidor HTTP local para desarrollo
└── .github/workflows/pages.yml  # Despliegue automatizado en GitHub Pages
```

---

## Ejecución Local, Pruebas y Despliegue

### Ejecutar en local
* **Windows:** Doble clic en `iniciar.bat` (usuario) o `administrador.bat` (panel de entrenamiento).
* **Linux / macOS / Terminal:**
  ```bash
  python3 tools/servidor.py
  ```
  Abrir `http://localhost:8000` (usuario) o `http://localhost:8000/admin.html` (administración).

### Ejecutar pruebas automatizadas (antes de hacer `git push`)
```bash
node --test
python3 tools/armar_sitio.py --verificar
```

### Despliegue en GitHub Pages y Vercel
* **GitHub Pages:** Al hacer `git push` a `main`, `.github/workflows/pages.yml` ejecuta `python3 tools/armar_sitio.py`, verifica que ningún script de `admin.html` se filtre y publica `_site/`.
* **Vercel (opcional):** Configurar el *Build Command* como `python3 tools/armar_sitio.py` y el *Output Directory* como `_site` para mantener exactamente la misma separación de seguridad entre usuario y administrador.


## Despliegue funcional con Groq y Vercel

El chatbot ya no lee ni guarda claves, proveedor o modelo en el navegador, `localStorage`, `admin.html` ni Supabase. El panel de administración queda dedicado a recolección de muestras, entrenamiento y sincronización de datasets/modelos con Supabase.

### Dónde colocar la API Key

- **Desarrollo local:** crea `.env.local` en la raíz del proyecto (al mismo nivel que `package.json`) y agrega `GROQ_API_KEY=gsk_...` y `GROQ_MODEL=openai/gpt-oss-120b`. `.env.local` está excluido de Git.
- **Vercel:** en el proyecto, abre Settings → Environment Variables y agrega `GROQ_API_KEY` y `GROQ_MODEL`. No subas `.env.local` a GitHub.
- **GitHub Pages:** no admite backend ni secretos. Publica el frontend en Pages y configura `CHATBOT_API_BASE_URL` en `js/config.js` con la URL pública del proyecto Vercel. Es una URL pública, no una clave.

### Dominios permitidos

En Vercel configura `ALLOWED_ORIGINS` con el origen exacto de GitHub Pages (por ejemplo `https://usuario.github.io`) y, si procede, el dominio propio. No incluyas rutas como `/repositorio`. Para pruebas locales, `localhost` y `127.0.0.1` están permitidos.

### Verificación

- `GET https://TU-PROYECTO.vercel.app/api/models`: devuelve el catálogo de modelos.
- `GET https://TU-PROYECTO.vercel.app/api/verify`: verifica la clave y el modelo configurados en el backend.
- `POST https://TU-PROYECTO.vercel.app/api/chat`: recibe los mensajes de la conversación.

Para desarrollo local instala dependencias con `npm install` y ejecuta `npm run dev` (Vercel CLI). No abras `index.html` con doble clic. Consulta `docs/DESPLIEGUE_VERCEL.md` para el procedimiento completo.


## Despliegue en Vercel

Vercel usa `tools/armar_vercel.py` para publicar el módulo de usuario, el panel `admin.html` y las funciones `/api`. Configura `GROQ_API_KEY`, `GROQ_MODEL`, `SUPABASE_URL` y `SUPABASE_ANON_KEY` en Project → Settings → Environment Variables. GitHub Pages conserva su build público limitado (`tools/armar_sitio.py`).
