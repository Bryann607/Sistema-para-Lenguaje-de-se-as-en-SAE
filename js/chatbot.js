// Asistente virtual (Chatbot) del SAE - UPSJB.
// Arquitectura compatible con estándar OpenAI Chat Completions (/chat/completions).
// El proveedor, modelo y API Key se configuran exclusivamente en el backend de Vercel.

import { CHATBOT_API_BASE_URL } from './config.js';
import { interpretarConsulta } from './intencion.js';


export class ChatbotSAE {
  constructor(app) {
    this.app = app;
    this.historial = []; // { role: 'user'|'assistant', content: string }
  }

  _apiUrl() {
    const base = (CHATBOT_API_BASE_URL || '').replace(/\/$/, '');
    return `${base}/api/chat`;
  }

  limpiarHistorial() {
    this.historial = [];
  }

  /**
   * Busca información estructurada en data/respuestas.json a partir de IDs de señas
   * o palabras clave detectadas en texto libre.
   */
  buscarContextoSAE(textoConsulta, idsSenias = []) {
    // Priorizar el tema que devuelve el análisis de la oración completa.
    // Así, señas de cortesía como «hola» no desplazan el trámite consultado.
    const coincidencias = new Set();
    if (idsSenias.length) {
      const interp = interpretarConsulta(idsSenias, this.app.vocab, this.app.frases);
      if (interp.principal) coincidencias.add(interp.principal);
      (interp.otros || []).forEach((o) => coincidencias.add(o));
    }

    const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const q = norm(textoConsulta);
    if (q) {
      for (const s of (this.app.vocab.senas || [])) {
        if (['cortesia', 'conversacion', 'preguntas'].includes(s.categoria)) continue;
        const nom = norm(s.nombre);
        if (nom.length >= 4 && q.includes(nom)) coincidencias.add(s.id);
      }
      const alias = {
        pension: ['mensualidad', 'cuota', 'boleta', 'deuda', 'vencimiento'],
        matricula: ['inscripcion', 'matricularme', 'cursos', 'creditos'],
        constancia: ['certificado de estudios', 'acreditar', 'documento de estudios'],
        carne: ['carnet', 'sunedu', 'identificacion'],
        beca: ['descuento', 'categorizacion', 'credito educativo', 'ayuda economica'],
        contrasena: ['clave', 'acceso', 'intranet', 'microsoft 365', 'correo institucional'],
        convalidacion: ['convalidar', 'traslado externo', 'homologacion'],
        justificacion: ['falta', 'inasistencia', 'descanso medico'],
        revision: ['reclamo de nota', 'recalificacion', 'examen'],
        titulo: ['bachiller', 'titulacion', 'grado', 'sustentacion'],
      };
      for (const [id, palabras] of Object.entries(alias)) {
        if (palabras.some((p) => q.includes(p))) coincidencias.add(id);
      }
    }

    const bloques = [];
    let principalData = null;
    for (const id of coincidencias) {
      const r = this.app.respuestas[id];
      if (!r) continue;
      if (!principalData) principalData = { id, ...r };
      const pasosTxt = (r.pasos || []).map((p, i) => `${i + 1}. ${p}`).join(' ');
      bloques.push(
        `[Tema: ${r.titulo}] Resumen: ${r.resumen || ''} | Pasos: ${pasosTxt} | Lugar: ${r.lugar || 'SAE / sae.upsjb.edu.pe'} | Horario: ${r.horario || 'Consultar en plataforma SAE'} | Contacto: ${r.contacto || 'helpdesk@upsjb.edu.pe'}`
      );
    }

    return {
      principal: principalData,
      resumenBase: bloques.join('\n'),
      idsEncontrados: [...coincidencias],
    };
  }

  /**
   * Construye una respuesta amigable y sustentada usando la base local (respaldo sin API Key o fallo de red).
   */
  _respuestaLocalSustentada(textoConsulta, contexto, idsSenias = []) {
    const p = contexto.principal;
    if (!p) {
      return (
        `¡Hola! Soy el Asistente Virtual del Servicio de Atención al Estudiante (SAE) de la UPSJB. ` +
        `Recibí tu consulta: "${textoConsulta}". Para brindarte orientación exacta, indícame sobre qué trámite necesitas ayuda ` +
        `(por ejemplo: matrícula, pensiones, constancias, becas, carné universitario, convalidación o soporte de plataforma). ` +
        `También puedes ingresar directamente a sae.upsjb.edu.pe o escribir a helpdesk@upsjb.edu.pe.`
      );
    }

    const interp = idsSenias.length ? interpretarConsulta(idsSenias, this.app.vocab, this.app.frases) : null;
    const puntual = interp?.pregunta && p.por_pregunta?.[interp.pregunta] ? `${p.por_pregunta[interp.pregunta]} ` : '';
    const pasos = (p.pasos || []).length
      ? ` Para gestionarlo correctamente, te recomiendo seguir estos pasos: ${p.pasos.map((s, i) => `(${i + 1}) ${s}`).join(' ')}`
      : '';
    const donde = p.lugar ? ` Puedes realizar este trámite a través de ${p.lugar}.` : '';
    const horario = p.horario ? ` El horario de atención es: ${p.horario}.` : '';
    const contacto = p.contacto ? ` Si necesitas asistencia personalizada, comunícate mediante ${p.contacto}.` : '';

    return `Sobre tu consulta de ${p.titulo}: ${puntual}${p.resumen}${pasos}${donde}${horario}${contacto}`.trim();
  }

  /**
   * Genera la respuesta del chatbot (texto + versión limpia para síntesis de voz).
   * @param {string} textoUsuario Oración armada desde señas o escrita en el chat
   * @param {{idsSenias?: string[], origen?: 'senas'|'texto'}} meta
   * @returns {Promise<{texto: string, textoVoz: string, fuente: 'llm'|'local', tema?: object}>}
   */
  async responder(textoUsuario, meta = {}) {
    const consulta = (textoUsuario || '').trim();
    if (!consulta) {
      const vacio = 'No logré captar tu consulta. Por favor, realiza las señas nuevamente o escribe tu pregunta aquí.';
      return { texto: vacio, textoVoz: vacio, fuente: 'local' };
    }

    const idsSenias = meta.idsSenias || [];
    const contexto = this.buscarContextoSAE(consulta, idsSenias);
    this.historial.push({ role: 'user', content: consulta });
    if (this.historial.length > 10) this.historial = this.historial.slice(-10);

    const systemPrompt = [
      'Eres el Asistente Virtual oficial del Servicio de Atención al Estudiante (SAE) de la Universidad Privada San Juan Bautista (UPSJB) en Perú.',
      'Atiende con empatía, claridad y calidez a estudiantes, incluyendo personas sordas y usuarios de Lengua de Señas Peruana (LSP).',
      'Usa como fuente verídica la información institucional del contexto. No inventes requisitos, costos, fechas ni procedimientos.',
      'Explica de forma amigable y concisa, en 2 o 3 párrafos breves. Evita tablas y Markdown complejo porque la respuesta también se leerá en voz alta.',
      'Nunca menciones modelos, proveedores ni tecnologías externas. Preséntate como el Asistente Virtual del SAE de la UPSJB.',
      'Si falta información, deriva a sae.upsjb.edu.pe, helpdesk@upsjb.edu.pe, teléfono (01) 644 9131 (opción 2) o WhatsApp (51) 948 780 735.',
      contexto.resumenBase
        ? `\nInformación institucional del SAE relevante para esta consulta:\n${contexto.resumenBase}`
        : '\nNo se detectó un trámite específico en la base local; orienta de manera general y deriva a los canales oficiales del SAE UPSJB.',
    ].join('\n');

    try {
      const resp = await fetch(this._apiUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [ { role: 'system', content: systemPrompt }, ...this.historial ],
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error || `Error del backend (${resp.status})`);
      const respuestaIA = (data.reply || '').trim();
      if (!respuestaIA) throw new Error('El backend no devolvió contenido.');

      this.historial.push({ role: 'assistant', content: respuestaIA });
      return {
        texto: respuestaIA,
        textoVoz: this._limpiarParaVoz(respuestaIA),
        fuente: 'llm',
        tema: contexto.principal,
      };
    } catch (err) {
      console.warn('Fallback a respuesta local del SAE por error en backend:', err);
      const respLocal = this._respuestaLocalSustentada(consulta, contexto, idsSenias);
      this.historial.push({ role: 'assistant', content: respLocal });
      return {
        texto: respLocal,
        textoVoz: this._limpiarParaVoz(respLocal),
        fuente: 'local',
        tema: contexto.principal,
      };
    }
  }

  _limpiarParaVoz(texto) {
    return (texto || '')
      .replace(/[*#_`~>]/g, '')
      .replace(/https?:\/\//g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
}
