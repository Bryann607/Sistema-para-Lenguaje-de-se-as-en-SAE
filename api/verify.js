import { applyCors, handleOptions, groqRequest, sendError, DEFAULT_MODEL } from '../lib/groq.js';

export default async function handler(req, res) {
  applyCors(req, res);
  if (handleOptions(req, res)) return;
  if (req.method !== 'GET' && req.method !== 'POST') return sendError(res, 405, 'Método no permitido.');
  try {
    const data = await groqRequest('/chat/completions', {
      method: 'POST',
      body: JSON.stringify({
        model: DEFAULT_MODEL,
        messages: [{ role: 'user', content: 'Responde únicamente: OK' }],
        max_completion_tokens: 128,
        temperature: 0,
        ...(DEFAULT_MODEL.startsWith('openai/gpt-oss-') ? { reasoning_effort: 'low' } : {}),
        ...(DEFAULT_MODEL.startsWith('openai/gpt-oss-') ? { include_reasoning: false } : {}),
      }),
    });
    const reply = data?.choices?.[0]?.message?.content;
    if (!(typeof reply === 'string' && reply.trim())) return sendError(res, 502, 'Groq respondió, pero no generó texto.');
    return res.status(200).json({ ok: true, model: DEFAULT_MODEL });
  } catch (error) {
    return sendError(res, error.status || 502, error.message || 'No se pudo verificar la conexión con Groq.');
  }
}
