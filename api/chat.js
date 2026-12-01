import { applyCors, handleOptions, groqRequest, sendError, DEFAULT_MODEL } from '../lib/groq.js';

export default async function handler(req, res) {
  applyCors(req, res);
  if (handleOptions(req, res)) return;
  if (req.method !== 'POST') return sendError(res, 405, 'Método no permitido.');

  const messages = req.body?.messages;
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > 12) {
    return sendError(res, 400, 'La conversación debe contener entre 1 y 12 mensajes.');
  }
  const valid = messages.every((m) => m && ['system', 'user', 'assistant'].includes(m.role)
    && typeof m.content === 'string' && m.content.length > 0 && m.content.length <= 8000);
  if (!valid) return sendError(res, 400, 'Formato de mensajes no válido.');

  try {
    const data = await groqRequest('/chat/completions', {
      method: 'POST',
      body: JSON.stringify({
        model: DEFAULT_MODEL,
        messages,
        temperature: 0.4,
        max_completion_tokens: 700,
        ...(DEFAULT_MODEL.startsWith('openai/gpt-oss-') ? { reasoning_effort: 'low' } : {}),
        ...(DEFAULT_MODEL.startsWith('openai/gpt-oss-') ? { include_reasoning: false } : {}),
      }),
    });
    const content = data?.choices?.[0]?.message?.content;
    const reply = typeof content === 'string' ? content.trim()
      : Array.isArray(content) ? content.map((part) => part?.text || '').join('').trim() : '';
    if (!reply) return sendError(res, 502, 'El modelo no devolvió contenido.');
    return res.status(200).json({ reply });
  } catch (error) {
    return sendError(res, error.status || 502, error.message || 'Error al consultar el asistente.');
  }
}
