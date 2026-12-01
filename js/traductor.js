// Vista "Traductor": reconoce señas con la cámara, arma la oración en subtítulos
// y envía la consulta al Asistente Virtual SAE (Chatbot) con respuesta sustentada y voz.

import { SEQ_LEN, REPOSO } from './config.js';
import { flattenSequence } from './features.js';
import { componerFrase } from './frases.js';
import { interpretarConsulta } from './intencion.js';
import { Voz } from './voz.js';
import { ChatbotSAE } from './chatbot.js';

const $ = (s) => document.querySelector(s);

export function initTraductor(app) {
  let buffer = [], manos = [], votos = [], tick = 0;
  let ultimo = { id: null, t: 0 };
  const fichas = $('#fichas');
  const voz = new Voz();
  const chatbot = new ChatbotSAE(app);
  app.chatbot = chatbot;

  // ---------- elementos del Chatbot ----------
  const chatMensajes = $('#chatMensajes');
  const chatForm = $('#chatForm');
  const chatInput = $('#chatInput');
  const btnChatEnviar = $('#btnChatEnviar');
  const chatEstadoProvider = $('#chatEstadoProvider');
  if (chatEstadoProvider) chatEstadoProvider.textContent = 'En línea · Atención en Lengua de Señas y Texto';

  // Sincronizar configuración publicada en la nube (si aplica) sin exponer detalles al usuario
  chatbot.sincronizarDesdeNube();

  function agregarBurbujaUsuario(texto, origen = 'texto') {
    const wrap = document.createElement('div');
    wrap.className = 'msg-user';
    const burbuja = document.createElement('div');
    burbuja.className = 'burbuja';
    burbuja.textContent = texto;
    const meta = document.createElement('div');
    meta.className = 'msg-meta';
    meta.textContent = origen === 'senas' ? '🤟 Consulta por señas' : '⌨️ Consulta escrita';
    wrap.append(burbuja, meta);
    chatMensajes.appendChild(wrap);
    chatMensajes.scrollTop = chatMensajes.scrollHeight;
  }

  function agregarIndicadorEscribiendo() {
    const wrap = document.createElement('div');
    wrap.className = 'msg-bot msg-typing';
    wrap.innerHTML = '<div class="burbuja"><span class="typing-dots">Analizando consulta en el SAE…</span></div>';
    chatMensajes.appendChild(wrap);
    chatMensajes.scrollTop = chatMensajes.scrollHeight;
    return wrap;
  }

  function agregarBurbujaBot(texto, textoVoz, fuente = 'local') {
    const wrap = document.createElement('div');
    wrap.className = 'msg-bot';
    const burbuja = document.createElement('div');
    burbuja.className = 'burbuja';

    // Dividir en párrafos limpios para buena legibilidad
    texto.split(/\n+/).filter(Boolean).forEach((linea) => {
      const p = document.createElement('p');
      p.textContent = linea;
      burbuja.appendChild(p);
    });

    const meta = document.createElement('div');
    meta.className = 'msg-meta';
    const etiqueta = document.createElement('span');
    etiqueta.textContent = 'Asistente SAE';

    const btnLeer = document.createElement('button');
    btnLeer.type = 'button';
    btnLeer.className = 'btn-voz-mini';
    btnLeer.textContent = '🔊 Escuchar';
    btnLeer.title = 'Leer esta respuesta en voz alta';
    btnLeer.addEventListener('click', () => {
      voz.decir(textoVoz || texto, { forzar: true });
    });

    meta.append(etiqueta, btnLeer);
    wrap.append(burbuja, meta);
    chatMensajes.appendChild(wrap);
    chatMensajes.scrollTop = chatMensajes.scrollHeight;
  }

  // ---------- ficha institucional complementaria ----------
  function actualizarFichaSAE(id, ctx = {}) {
    const box = $('#respuesta');
    if (!id || !app.respuestas[id]) {
      box.hidden = true;
      return;
    }
    const e = app.respuestas[id];
    $('#rTitulo').textContent = e.titulo;
    const filas = [['#rLugar', e.lugar], ['#rHorario', e.horario], ['#rContacto', e.contacto]];
    filas.forEach(([sel, v]) => {
      $(sel).textContent = v || '';
      $(sel).parentElement.hidden = !v;
    });
    document.querySelector('.datos-r').hidden = !filas.some(([, v]) => v);
    $('#rPendiente').hidden = e.verificado !== false;

    const otros = $('#rOtros');
    otros.replaceChildren();
    (ctx.otros || []).forEach((oid) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tema';
      b.textContent = app.nombreDe(oid);
      const resto = [id, ...(ctx.otros || []).filter((x) => x !== oid)];
      b.addEventListener('click', () => {
        actualizarFichaSAE(oid, { otros: resto });
        procesarConsultaChatbot(`También quiero información sobre ${app.nombreDe(oid)}.`, { idsSenias: [oid], origen: 'texto' });
      });
      otros.appendChild(b);
    });
    $('#rOtrosWrap').hidden = !(ctx.otros || []).length;
    box.hidden = false;
  }

  // ---------- flujo central de consulta hacia el Chatbot ----------
  async function procesarConsultaChatbot(textoConsulta, { idsSenias = [], origen = 'texto' } = {}) {
    const limpio = (textoConsulta || '').trim();
    if (!limpio) return;

    agregarBurbujaUsuario(limpio, origen);
    const typing = agregarIndicadorEscribiendo();
    btnChatEnviar.disabled = true;

    // Mostrar tarjeta de datos institucionales si hay tema identificado
    if (idsSenias.length) {
      const c = interpretarConsulta(idsSenias, app.vocab, app.frases);
      if (c.principal) actualizarFichaSAE(c.principal, { otros: c.otros });
    }

    try {
      const resp = await chatbot.responder(limpio, { idsSenias, origen });
      typing.remove();
      agregarBurbujaBot(resp.texto, resp.textoVoz, resp.fuente);
      if (resp.tema?.id && !idsSenias.length) {
        actualizarFichaSAE(resp.tema.id);
      }
      // Leer en voz alta la respuesta del chatbot si la voz está activada
      voz.decir(resp.textoVoz, { onPalabra: resaltar, onFin: quitarResalte });
    } catch (err) {
      typing.remove();
      const fallback = 'Ocurrió un inconveniente al procesar tu consulta. Por favor intenta nuevamente o comunícate al SAE (sae.upsjb.edu.pe).';
      agregarBurbujaBot(fallback, fallback, 'local');
    } finally {
      btnChatEnviar.disabled = false;
      programarReinicio();
    }
  }

  // ---------- subtítulos + voz ----------
  let frase = [], tFrase = null, ultimaFrase = '', palabras = [];
  const subFrase = $('#subFrase');

  function mostrarFrase(texto, estado) {
    subFrase.replaceChildren(); palabras = [];
    subFrase.className = `sub-frase ${estado === 'final' ? '' : estado}`.trim();
    let pos = 0;
    for (const trozo of texto.split(/(\s+)/)) {
      if (!trozo) continue;
      if (/^\s+$/.test(trozo)) subFrase.appendChild(document.createTextNode(trozo));
      else {
        const sp = document.createElement('span');
        sp.textContent = trozo;
        subFrase.appendChild(sp);
        palabras.push({ ini: pos, fin: pos + trozo.length, el: sp });
      }
      pos += trozo.length;
    }
  }
  function resaltar(charIndex) {
    palabras.forEach((p) => p.el.classList.toggle('hablando', charIndex >= p.ini && charIndex < p.fin));
  }
  const quitarResalte = () => palabras.forEach((p) => p.el.classList.remove('hablando'));

  function sumarASubtitulo(id) {
    voz.cancelar();
    frase.push(id);
    $('#subGlosas').textContent = frase.map((i) => app.nombreDe(i).toUpperCase()).join(' · ');
    mostrarFrase(componerFrase(frase, app.vocab, app.frases), 'provisional');
    clearTimeout(tFrase);
    tFrase = setTimeout(cerrarFrase, Number($('#pausa').value) * 1000);
  }

  function cerrarFrase() {
    clearTimeout(tFrase);
    if (!frase.length) return;
    const ids = [...frase];
    const texto = componerFrase(ids, app.vocab, app.frases);
    frase = [];
    if (!texto) return;
    ultimaFrase = texto;
    mostrarFrase(texto, 'final');
    // Enviar la oración compuesta directamente al Chatbot para que sustente y responda con voz
    procesarConsultaChatbot(texto, { idsSenias: ids, origen: 'senas' });
  }

  $('#vozOn').addEventListener('change', (e) => {
    voz.activa = e.target.checked;
    if (!voz.activa) voz.cancelar();
  });
  $('#btnRepetir').addEventListener('click', () => {
    if (ultimaFrase) voz.decir(ultimaFrase, { forzar: true, onPalabra: resaltar, onFin: quitarResalte });
  });
  $('#pausa').addEventListener('input', (e) => { $('#pausaOut').textContent = `${e.target.value} s`; });
  if (!voz.disponible) {
    $('#vozOn').checked = false;
    $('#vozOn').disabled = true;
    $('#btnRepetir').hidden = true;
  }

  // ---------- eventos del formulario y configuración del Chatbot ----------
  chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const txt = chatInput.value.trim();
    if (!txt) return;
    chatInput.value = '';
    procesarConsultaChatbot(txt, { origen: 'texto' });
  });

  // Botón escuchar en mensaje de bienvenida inicial
  chatMensajes.querySelectorAll('.btn-voz-mini').forEach((btn) => {
    btn.addEventListener('click', () => {
      voz.decir(btn.dataset.texto || '', { forzar: true });
    });
  });

  $('#btnChatReset').addEventListener('click', () => {
    chatbot.limpiarHistorial();
    limpiar();
    chatMensajes.innerHTML = `
      <div class="msg-bot">
        <div class="burbuja">
          <p>Conversación reiniciada. ¿En qué trámite o consulta del <strong>SAE UPSJB</strong> puedo ayudarte hoy?</p>
        </div>
        <div class="msg-meta">
          <span>Asistente SAE</span>
          <button class="btn-voz-mini" type="button" data-texto="Conversación reiniciada. ¿En qué trámite o consulta del SAE UPSJB puedo ayudarte hoy?">🔊 Escuchar</button>
        </div>
      </div>`;
    chatMensajes.querySelector('.btn-voz-mini').addEventListener('click', (ev) => {
      voz.decir(ev.target.dataset.texto, { forzar: true });
    });
  });

  // ---------- fichas de señas acumuladas ----------
  function agregarFicha(id) {
    fichas.querySelector('.vacio')?.remove();
    const li = document.createElement('li');
    li.textContent = app.nombreDe(id);
    fichas.appendChild(li);
    while (fichas.children.length > 8) fichas.firstElementChild.remove();
  }

  let temporizador = null;
  function programarReinicio() {
    clearTimeout(temporizador);
    temporizador = setTimeout(limpiar, 90000);
  }

  function confirmar(id) {
    agregarFicha(id);
    sumarASubtitulo(id);
    programarReinicio();
  }
  const confirmarToque = confirmar;
  $('#btnListo').addEventListener('click', cerrarFrase);

  function limpiar() {
    clearTimeout(temporizador);
    voz.cancelar(); clearTimeout(tFrase); frase = []; ultimaFrase = '';
    $('#subGlosas').textContent = '';
    mostrarFrase('Los subtítulos aparecerán aquí.', 'vacio');
    fichas.replaceChildren();
    const li = document.createElement('li');
    li.className = 'vacio';
    li.textContent = 'Sin señas acumuladas';
    fichas.appendChild(li);
    $('#respuesta').hidden = true;
    ultimo = { id: null, t: 0 };
  }
  $('#btnLimpiar').addEventListener('click', limpiar);

  // ---------- indicadores ----------
  const out = $('#umbralOut'), umbral = $('#umbral');
  umbral.addEventListener('input', () => { out.textContent = `${umbral.value} %`; });
  function mostrarVivo(id, p) {
    const el = $('#senaActual');
    el.textContent = id ? app.nombreDe(id) : '—';
    el.classList.toggle('vacio', !id);
    $('#confBar').style.width = `${Math.round(p * 100)}%`;
    $('#confWrap').setAttribute('aria-valuenow', Math.round(p * 100));
  }

  // ---------- reconocimiento ----------
  function onSample(f, info) {
    buffer.push(f); manos.push(info.left || info.right);
    if (buffer.length > SEQ_LEN) { buffer.shift(); manos.shift(); }
    if (!app.recognizer || buffer.length < SEQ_LEN) return;
    if (++tick % 3) return;

    const activo = manos.filter(Boolean).length / SEQ_LEN;
    if (activo < 0.25) { mostrarVivo(null, 0); votos = []; return; }

    const probs = app.recognizer.predict(flattenSequence(buffer));
    let b = 0; for (let i = 1; i < probs.length; i++) if (probs[i] > probs[b]) b = i;
    const id = app.recognizer.labels[b], p = probs[b];
    if (id === REPOSO || p < Number(umbral.value) / 100) { mostrarVivo(null, p); votos = []; return; }

    mostrarVivo(id, p);
    votos.push(id); if (votos.length > 3) votos.shift();
    const estable = votos.length === 3 && votos.every((v) => v === id);
    const enfriado = id !== ultimo.id || performance.now() - ultimo.t > 2500;
    if (estable && enfriado) {
      ultimo = { id, t: performance.now() };
      buffer = []; manos = []; votos = [];
      confirmar(id);
    }
  }

  app.vistaListeners.push((v) => {
    if (v === 'traductor') { app.onSample = onSample; buffer = []; manos = []; votos = []; }
  });
  app.onSample = onSample;

  // ---------- temas frecuentes (acceso táctil) ----------
  const cont = $('#temas');
  for (const cat of app.vocab.categorias) {
    if (cat.id === 'preguntas') continue;
    const senas = app.vocab.senas.filter((s) => s.categoria === cat.id);
    if (!senas.length) continue;
    const g = document.createElement('div'); g.className = 'grupo';
    const h = document.createElement('h3'); h.textContent = cat.nombre;
    const fila = document.createElement('div');
    senas.forEach((s) => {
      const b = document.createElement('button'); b.className = 'tema'; b.type = 'button'; b.textContent = s.nombre;
      b.addEventListener('click', () => confirmarToque(s.id));
      fila.appendChild(b);
    });
    g.append(h, fila); cont.appendChild(g);
  }
}
