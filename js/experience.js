/* Mejoras de experiencia visual. No modifica la lógica de cámara, LSP, chat ni Supabase. */
(() => {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hideLoader = () => {
    const loader = document.getElementById('saeLoader');
    if (!loader || loader.dataset.closed) return;
    loader.dataset.closed = '1';
    loader.classList.add('is-hidden');
    window.setTimeout(() => loader.remove(), reduceMotion ? 0 : 650);
  };
  const started = performance.now();
  const finish = () => window.setTimeout(hideLoader, Math.max(0, 650 - (performance.now() - started)));
  if (document.readyState === 'complete') finish();
  else window.addEventListener('load', finish, { once:true });
  // Evita una pantalla de carga permanente si algún recurso externo tarda demasiado.
  window.setTimeout(hideLoader, 8000);

  const revealTargets = document.querySelectorAll('.stage-col, .panel-col, .temas, .pie');
  revealTargets.forEach((el, i) => { el.classList.add('sae-reveal'); el.style.transitionDelay = `${Math.min(i * 75, 225)}ms`; });
  if ('IntersectionObserver' in window && !reduceMotion) {
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add('is-visible'); observer.unobserve(entry.target); }
    }), { threshold:.08 });
    revealTargets.forEach(el => observer.observe(el));
  } else revealTargets.forEach(el => el.classList.add('is-visible'));

  // Animación discreta de pulsación en botones; no intercepta su acción original.
  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || reduceMotion) return;
    const rect = button.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height) * .65;
    const ripple = document.createElement('span');
    ripple.className = 'sae-ripple';
    ripple.style.width = ripple.style.height = `${size}px`;
    ripple.style.left = `${event.clientX - rect.left - size / 2}px`;
    ripple.style.top = `${event.clientY - rect.top - size / 2}px`;
    button.appendChild(ripple);
    ripple.addEventListener('animationend', () => ripple.remove(), { once:true });
  }, { passive:true });

  // Anima mensajes nuevos sin cambiar su contenido ni el comportamiento del chat.
  const messages = document.getElementById('chatMensajes');
  if (messages && 'MutationObserver' in window) {
    const observer = new MutationObserver(records => {
      if (records.some(record => record.addedNodes.length)) messages.scrollTo({ top:messages.scrollHeight, behavior:reduceMotion ? 'auto' : 'smooth' });
    });
    observer.observe(messages, { childList:true, subtree:false });
  }
})();
