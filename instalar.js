// ============================================================
// Bingo 75 — Instalação como aplicativo
// ============================================================
(function () {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('[Bingo] app offline indisponível:', e.message));
    });
  }

  const btn = document.getElementById('btn-install');
  const installed = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (!btn || installed) return;

  let promptEvent = null;
  btn.removeAttribute('hidden');

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    promptEvent = e;
  });
  window.addEventListener('appinstalled', () => btn.setAttribute('hidden', ''));

  btn.addEventListener('click', async () => {
    if (promptEvent) {
      const ev = promptEvent;
      promptEvent = null; // o navegador só aceita usar cada aviso uma vez
      ev.prompt();
      return;
    }
    // iPhone não tem aviso automático, e alguns navegadores o escondem
    const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    window.BingoDialog?.alert({
      title: 'Instalar o Bingo 75',
      message: isIOS
        ? 'Toque no botão <b>Compartilhar</b> do navegador e escolha <b>Adicionar à Tela de Início</b>.'
        : 'Abra o menu do navegador (<b>⋮</b>) e escolha <b>Instalar aplicativo</b> ou <b>Adicionar à tela inicial</b>.'
    });
  });
})();
