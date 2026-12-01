import { applyCors, handleOptions, groqRequest, sendError } from '../lib/groq.js';

export default async function handler(req, res) {
  applyCors(req, res);
  if (handleOptions(req, res)) return;
  if (req.method !== 'GET') return sendError(res, 405, 'Método no permitido.');
  try {
    const data = await groqRequest('/models');
    const models = (data.data || [])
      .filter((m) => m.active !== false && m.id)
      .map((m) => ({ id: m.id, name: m.id, active: m.active !== false }))
      .sort((a, b) => a.id.localeCompare(b.id));
    return res.status(200).json({ models });
  } catch (error) {
    return sendError(res, error.status || 502, error.message || 'No se pudo consultar el catálogo de modelos.');
  }
}
