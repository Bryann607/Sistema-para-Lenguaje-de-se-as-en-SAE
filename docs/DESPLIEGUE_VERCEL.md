# Despliegue del SAE: GitHub Pages + Vercel + Groq

## Arquitectura

- GitHub Pages sirve únicamente el módulo de usuario (`index.html`) mediante `tools/armar_sitio.py`. Vercel publica el módulo de usuario y el panel `admin.html` mediante `tools/armar_vercel.py`, además de las funciones serverless `/api`.
- Vercel ejecuta las funciones `api/chat.js`, `api/verify.js` y `api/models.js`.
- Groq se invoca exclusivamente desde Vercel. El navegador nunca recibe la API Key ni decide el modelo.
- `admin.html` se mantiene para grabar muestras, entrenar y trabajar con Supabase. Ya no configura el chatbot.

## 1. Crear la clave local

En la raíz del proyecto (junto a `package.json`) crea un archivo llamado `.env.local`:

```env
GROQ_API_KEY=gsk_REEMPLAZA_POR_TU_CLAVE_REAL
GROQ_MODEL=openai/gpt-oss-120b
ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
```

No escribas la clave en `js/config.js`, `admin.html`, `chatbot.js`, GitHub, Supabase ni en ningún archivo público. `.env.local` está incluido en `.gitignore`.

## 2. Probar localmente

Requiere Node.js instalado.

```bash
npm install
npm run dev
```

Abre la URL local indicada por Vercel CLI. Comprueba:

- `http://localhost:3000/api/models`
- `http://localhost:3000/api/verify`

El puerto puede cambiar; utiliza el que muestre la terminal.

## 3. Desplegar backend en Vercel

1. Sube el proyecto a un repositorio GitHub. Antes, verifica que `.env.local` no esté en los archivos preparados para commit.
2. Importa ese repositorio desde Vercel. `vercel.json` ejecuta `tools/armar_vercel.py` y publica `_site`, que incluye `index.html`, `admin.html`, los módulos del administrador y los archivos de entrenamiento necesarios.
3. En Vercel → Project → Settings → Environment Variables, agrega para **Production**:
   - `GROQ_API_KEY`: tu clave privada de Groq (solo backend).
   - `GROQ_MODEL`: `openai/gpt-oss-120b`.
   - `SUPABASE_URL`: URL del proyecto Supabase.
   - `SUPABASE_ANON_KEY`: clave `publishable` (`sb_publishable_…`) o `anon` pública (nunca `service_role`).
   - `ALLOWED_ORIGINS`: solo si el frontend llama desde otro dominio; para frontend y API en el mismo dominio no es necesario.

El build `tools/armar_vercel.py` incluye `admin.html` y el código de administración en Vercel, y copia las variables públicas de Supabase al cliente web. La clave privada de Groq no se expone. GitHub Pages sigue publicando solo el módulo de usuario mediante `tools/armar_sitio.py`.
4. Aplica las variables a Production (y Preview si corresponde).
5. Despliega o vuelve a desplegar el proyecto.
6. Comprueba `https://TU-PROYECTO.vercel.app/api/verify` y `https://TU-PROYECTO.vercel.app/api/models`.

La URL de Vercel y los endpoints son públicos. La clave de Groq permanece privada en el servidor; la clave publishable/anon de Supabase se incluye en el JavaScript del navegador por diseño y debe estar protegida mediante RLS.

## 4. Conectar GitHub Pages con Vercel

Si el frontend se publica en GitHub Pages, establece en `js/config.js` la URL base del backend Vercel, sin barra final:

```js
export const CHATBOT_API_BASE_URL = 'https://TU-PROYECTO.vercel.app';
```

Esta URL no es secreta. Después, sube el cambio a GitHub para que Actions vuelva a publicar Pages. En Vercel, confirma que `ALLOWED_ORIGINS` incluya el origen real de Pages, no la ruta del repositorio. Ejemplo: si el sitio es `https://usuario.github.io/sae/`, el origen es `https://usuario.github.io`.

Si el frontend se sirve desde el mismo proyecto y dominio de Vercel, deja `CHATBOT_API_BASE_URL = ''`; se utilizarán las rutas `/api/...` del mismo dominio.

## 5. Funciones disponibles

- `GET /api/models`: catálogo de modelos devuelto por Groq.
- `GET /api/verify`: realiza una consulta breve con el modelo configurado y comprueba que la clave funcione.
- `POST /api/chat`: procesa la conversación usando el modelo fijado en `GROQ_MODEL`.

## Seguridad y límites

- Nunca publiques `.env.local` ni copies su contenido en una captura o commit.
- No existe un campo de API Key ni selector de modelo en el panel de administración: el motor es responsabilidad del despliegue/backend.
- La contraseña del panel de administración del proyecto es una protección local del navegador; no sustituye autenticación de servidor.
- CORS limita qué sitios pueden leer las respuestas desde un navegador, pero no constituye autenticación ni evita por sí solo llamadas automatizadas. Antes de un despliegue público con uso amplio, añade control de abuso/rate limiting en una infraestructura compartida y monitoreo de consumo.
- La clave de Supabase `anon/publishable` sigue siendo pública por diseño; protege las tablas con RLS. No coloques claves `service_role` en el frontend.
