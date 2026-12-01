const DEFAULT_MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';

export function applyCors(req, res) {
  const origin = req.headers.origin;
  const allowed = (process.env.ALLOWED_ORIGINS || '')
    .split(',').map((x) => x.trim()).filter(Boolean);
  const local = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin || '');
  if (origin && (allowed.includes(origin) || local)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
}

export function handleOptions(req, res) {
  if (req.method === 'OPTIONS') { res.status(204).end(); return true; }
  return false;
}

export function sendError(res, status, message) {
  return res.status(status).json({ error: message });
}

export async function groqRequest(path, options = {}) {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw Object.assign(new Error('El backend no tiene configurada GROQ_API_KEY.'), { status: 503 });
  const response = await fetch(`${GROQ_BASE_URL}${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const raw = await response.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch { data = {}; }
  if (!response.ok) {
    const message = data?.error?.message || `Groq respondió HTTP ${response.status}.`;
    throw Object.assign(new Error(message), { status: response.status });
  }
  return data;
}

export { DEFAULT_MODEL };
