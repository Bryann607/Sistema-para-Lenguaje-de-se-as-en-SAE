// Interfaz de configuración del Asistente Virtual SAE en admin.html (pestaña «Asistente SAE»).
// Solo accesible tras iniciar sesión con la contraseña de administrador.

import { CHATBOT_CONFIG } from './config.js';
import { ChatbotSAE } from './chatbot.js';

const $ = (s) => document.querySelector(s);

export function initChatbotAdmin(app) {
  const form = $('#adminChatCfgForm');
  if (!form) return;

  const chatbot = new ChatbotSAE(app);
  app.chatbot = chatbot;

  const selProv = $('#adminCfgProveedor');
  const inpModelo = $('#adminCfgModelo');
  const inpKey = $('#adminCfgApiKey');
  const chkMostrar = $('#adminCfgMostrarKey');
  const estadoActual = $('#cfgEstadoActual');
  const msg = $('#adminCfgMsg');

  const setMsg = (texto, tipo = '') => {
    msg.textContent = texto;
    msg.className = `msg ${tipo}`.trim();
  };

  function refrescarVista() {
    const cfg = chatbot.recargarConfig();
    selProv.value = cfg.proveedor;
    inpModelo.value = cfg.model;
    inpKey.value = cfg.apiKey;

    const nombreProv = cfg.proveedor === 'openai' ? 'OpenAI' : 'Groq';
    estadoActual.textContent = chatbot.tieneApiKey()
      ? `Activo: ${nombreProv} (${cfg.model})`
      : 'Sin API Key (usando guía oficial local)';
  }

  selProv.addEventListener('change', () => {
    const preset = CHATBOT_CONFIG.proveedores[selProv.value];
    if (preset) inpModelo.value = preset.model;
  });

  chkMostrar.addEventListener('change', () => {
    inpKey.type = chkMostrar.checked ? 'text' : 'password';
  });

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    chatbot.guardarConfig({
      proveedor: selProv.value,
      model: inpModelo.value,
      apiKey: inpKey.value,
    });
    refrescarVista();
    setMsg('Configuración guardada. Los cambios ya están activos en el Módulo de usuario.', 'ok');
  });

  $('#btnAdminProbarApi').addEventListener('click', async () => {
    const btn = $('#btnAdminProbarApi');
    btn.disabled = true;
    setMsg('Verificando conexión con el modelo seleccionado…');
    try {
      const res = await chatbot.probarConexion({
        proveedor: selProv.value,
        model: inpModelo.value,
        apiKey: inpKey.value,
      });
      setMsg(`Conexión exitosa con ${res.proveedor.toUpperCase()} · modelo «${res.modelo}».`, 'ok');
    } catch (e) {
      setMsg(`Error de conexión: ${e.message}`, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  $('#btnAdminLimpiarKey').addEventListener('click', () => {
    inpKey.value = '';
    chatbot.guardarConfig({
      proveedor: selProv.value,
      model: inpModelo.value,
      apiKey: '',
    });
    refrescarVista();
    setMsg('API Key eliminada. El asistente responderá usando la base oficial local.', 'ok');
  });

  refrescarVista();
}
