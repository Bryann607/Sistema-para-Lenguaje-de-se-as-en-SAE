// Asistente virtual (Chatbot) del SAE - UPSJB.
// Arquitectura compatible con estándar OpenAI Chat Completions (/chat/completions).
// La selección de proveedor, modelo y API Key es exclusiva del panel de administración (admin.html).

import { CHATBOT_CONFIG, MODELO_NUBE_BASE } from './config.js';
import { interpretarConsulta } from './intencion.js';

export const LS_CHATBOT_CFG_KEY = 'sae_upsjb_llm_cfg';

export class ChatbotSAE {
  constructor(app) {
    this.app = app;
    this.historial = []; // { role: 'user'|'assistant', content: string }
    this.config = this._cargarConfig();

    // Escuchar cambios hechos por el administrador desde otra pestaña en tiempo real
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('storage', (ev) => {
        if (ev.key === LS_CHATBOT_CFG_KEY) {
          this.recargarConfig();
        }
      });
    }
  }

  _cargarConfig() {
    let guardado = {};
    try {
      guardado = JSON.parse(localStorage.getItem(LS_CHATBOT_CFG_KEY) || '{}');
    } catch { /* ignorar */ }
    const proveedor = guardado.proveedor || CHATBOT_CONFIG.proveedorActivo || 'groq';
    const preset = CHATBOT_CONFIG.proveedores[proveedor] || CHATBOT_CONFIG.proveedores.groq;
    // Migración automática de configuraciones guardadas con el modelo retirado.
    const modeloGuardado = guardado.model === 'llama-3.3-70b-versatile'
      ? preset.model
      : (guardado.model || preset.model);
    return {
      proveedor,
      baseUrl: guardado.baseUrl || preset.baseUrl,
      model: modeloGuardado,
      apiKey: guardado.apiKey !== undefined ? guardado.apiKey : (preset.apiKey || ''),
      actualizado: guardado.actualizado || null,
    };
  }

  recargarConfig() {
    this.config = this._cargarConfig();
    return this.config;
  }

  /**
   * Intenta sincronizar la configuración publicada en la nube (si Supabase está activo)
   * cuando no hay una configuración local guardada en este navegador.
   */
  async sincronizarDesdeNube() {
    if (!MODELO_NUBE_BASE || typeof fetch !== 'function') return false;
    try {
      const r = await fetch(`${MODELO_NUBE_BASE}/chatbot-config.json`, { cache: 'no-cache' });
      if (!r.ok) return false;
      const remota = await r.json();
      if (remota && remota.proveedor) {
        const localActual = JSON.parse(localStorage.getItem(LS_CHATBOT_CFG_KEY) || 'null');
        if (!localActual || (remota.actualizado && (!localActual.actualizado || remota.actualizado > localActual.actualizado))) {
          this.guardarConfig(remota, { mantenerTimestamp: true });
          return true;
        }
      }
    } catch { /* sin configuración remota */ }
    return false;
  }

  guardarConfig({ proveedor, apiKey, model, baseUrl, actualizado }, { mantenerTimestamp = false } = {}) {
    const prov = proveedor || this.config.proveedor;
    const preset = CHATBOT_CONFIG.proveedores[prov] || CHATBOT_CONFIG.proveedores.groq;
    const modeloSolicitado = (model || preset.model).trim();
    const modeloActivo = prov === 'groq' && modeloSolicitado === 'llama-3.3-70b-versatile'
      ? preset.model
      : modeloSolicitado;
    this.config = {
      proveedor: prov,
      baseUrl: (baseUrl || preset.baseUrl).trim(),
      model: modeloActivo,
      apiKey: (apiKey ?? '').trim(),
      actualizado: mantenerTimestamp && actualizado ? actualizado : new Date().toISOString(),
    };
    try {
      localStorage.setItem(LS_CHATBOT_CFG_KEY, JSON.stringify(this.config));
    } catch { /* ignorar */ }
  }

  tieneApiKey() {
    return Boolean(this.config.apiKey && this.config.apiKey.trim().length > 8);
  }

  limpiarHistorial() {
    this.historial = [];
  }

  /**
   * Verifica desde administración que la API Key y el modelo respondan correctamente.
   */
  async probarConexion(cfgPrueba = null) {
    const cfg = cfgPrueba
      ? {
          proveedor: cfgPrueba.proveedor || this.config.proveedor,
          baseUrl: (cfgPrueba.baseUrl || CHATBOT_CONFIG.proveedores[cfgPrueba.proveedor || this.config.proveedor]?.baseUrl || this.config.baseUrl).trim(),
          model: (cfgPrueba.model || this.config.model).trim(),
          apiKey: (cfgPrueba.apiKey ?? this.config.apiKey).trim(),
        }
      : this.config;

    if (!cfg.apiKey || cfg.apiKey.length <= 8) {
      throw new Error('Ingresa una API Key válida antes de probar la conexión.');
    }

    const endpoint = `${cfg.baseUrl.replace(/\/$/, '')}/chat/completions`;
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        messages: [
          { role: 'system', content: 'Responde únicamente con: OK' },
          { role: 'user', content: 'Prueba de conexión.' },
        ],
        temperature: 0,
        // GPT-OSS puede reservar tokens para razonamiento y dejar content vacío
        // si el límite es demasiado bajo. Ocultamos reasoning y reservamos salida.
        max_completion_tokens: 128,
        ...(cfg.proveedor === 'groq' && cfg.model.startsWith('openai/gpt-oss-')
          ? { include_reasoning: false }
          : {}),
      }),
    });

    if (!resp.ok) {
      const errTxt = await resp.text().catch(() => '');
      throw new Error(`HTTP ${resp.status}: ${errTxt.slice(0, 140)}`);
    }
    const data = await resp.json();
    const contenidoPrueba = data?.choices?.[0]?.message?.content;
    const reply = typeof contenidoPrueba === 'string'
      ? contenidoPrueba.trim()
      : Array.isArray(contenidoPrueba)
        ? contenidoPrueba.map((parte) => parte?.text || '').join('').trim()
        : '';
    if (!reply) {
      const motivo = data?.choices?.[0]?.finish_reason;
      throw new Error(motivo
        ? `El servicio no generó texto (finish_reason: ${motivo}).`
        : 'El servicio respondió sin contenido.');
    }
    return { ok: true, modelo: cfg.model, proveedor: cfg.proveedor };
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
    // Asegurar que siempre se tome la última configuración guardada por el administrador
    this.recargarConfig();

    const consulta = (textoUsuario || '').trim();
    if (!consulta) {
      const vacio = 'No logré captar tu consulta. Por favor, realiza las señas nuevamente o escribe tu pregunta aquí.';
      return { texto: vacio, textoVoz: vacio, fuente: 'local' };
    }

    const idsSenias = meta.idsSenias || [];
    const contexto = this.buscarContextoSAE(consulta, idsSenias);
    this.historial.push({ role: 'user', content: consulta });
    if (this.historial.length > 10) this.historial = this.historial.slice(-10);

    if (!this.tieneApiKey()) {
      const respLocal = this._respuestaLocalSustentada(consulta, contexto, idsSenias);
      this.historial.push({ role: 'assistant', content: respLocal });
      return {
        texto: respLocal,
        textoVoz: this._limpiarParaVoz(respLocal),
        fuente: 'local',
        tema: contexto.principal,
      };
    }

    const systemPrompt = [
      'Eres el Asistente Virtual oficial del Servicio de Atención al Estudiante (SAE) de la Universidad Privada San Juan Bautista (UPSJB) en Perú.',
      'Tu función es atender con empatía, claridad y calidez a estudiantes (incluyendo estudiantes sordos o usuarios de Lengua de Señas Peruana - LSP).',
      'Reglas de respuesta:',
      '1. Usa SIEMPRE como base verídica la información institucional del SAE proporcionada en el contexto.',
      '2. Sustenta y explica la respuesta de forma amigable, cercana y fácil de entender (no te limites a copiar líneas secas; orienta al estudiante sobre el porqué y cómo hacerlo paso a paso).',
      '3. Mantén las respuestas concisas y bien estructuradas (máximo 2 a 3 párrafos breves o lista clara), ya que tu respuesta también será leída en voz alta mediante síntesis de voz.',
      '4. Evita usar símbolos complejos de Markdown como tablas o asteriscos excesivos para que la lectura en voz alta suene natural.',
      '5. Nunca menciones qué modelo de inteligencia artificial, proveedor o tecnología externa utilizas; preséntate únicamente como el Asistente Virtual del SAE de la UPSJB.',
      '6. Si el estudiante consulta algo fuera de los datos disponibles, oriéntalo amablemente a los canales oficiales del SAE: plataforma sae.upsjb.edu.pe, correo helpdesk@upsjb.edu.pe, teléfono (01) 644 9131 (opción 2) o WhatsApp (51) 948 780 735.',
      contexto.resumenBase
        ? `\nInformación institucional del SAE relevante para esta consulta:\n${contexto.resumenBase}`
        : '\nNo se detectó un trámite específico en la base local; orienta de manera general sobre los servicios del SAE UPSJB.',
    ].join('\n');

    try {
      const endpoint = `${this.config.baseUrl.replace(/\/$/, '')}/chat/completions`;
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.config.apiKey}`,
        },
        body: JSON.stringify({
          model: this.config.model,
          messages: [
            { role: 'system', content: systemPrompt },
            ...this.historial,
          ],
          temperature: 0.4,
          max_completion_tokens: 700,
          ...(this.config.proveedor === 'groq' && this.config.model.startsWith('openai/gpt-oss-')
            ? { include_reasoning: false }
            : {}),
        }),
      });

      if (!resp.ok) {
        const errTxt = await resp.text().catch(() => '');
        throw new Error(`HTTP ${resp.status}: ${errTxt.slice(0, 120)}`);
      }

      const data = await resp.json();
      const contenido = data?.choices?.[0]?.message?.content;
      const respuestaIA = typeof contenido === 'string'
        ? contenido.trim()
        : Array.isArray(contenido)
          ? contenido.map((parte) => parte?.text || '').join('').trim()
          : '';
      if (!respuestaIA) {
        const motivo = data?.choices?.[0]?.finish_reason;
        throw new Error(motivo
          ? `Respuesta vacía del modelo (finish_reason: ${motivo}).`
          : 'Respuesta vacía del modelo');
      }

      this.historial.push({ role: 'assistant', content: respuestaIA });
      return {
        texto: respuestaIA,
        textoVoz: this._limpiarParaVoz(respuestaIA),
        fuente: 'llm',
        tema: contexto.principal,
      };
    } catch (err) {
      console.warn('Fallback a respuesta local del SAE por error en servicio:', err);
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
