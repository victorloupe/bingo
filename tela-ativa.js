// ============================================================
// Bingo 75 — Mantém a tela acesa durante o evento
// ============================================================
// Sem isto o celular do operador bloqueia sozinho (e o sorteio automático
// para junto) e o computador do projetor pode apagar a tela do telão.
// O navegador solta a trava quando a aba sai de vista; por isso ela é
// pedida de novo ao voltar e a cada toque enquanto não estiver ativa.
(function () {
  if (!('wakeLock' in navigator)) return;
  let lock = null;
  let pending = false;

  async function keepAwake() {
    if (pending || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
    pending = true;
    try { lock = await navigator.wakeLock.request('screen'); } catch (e) { /* bateria fraca ou sem permissão */ }
    pending = false;
  }

  document.addEventListener('visibilitychange', keepAwake);
  document.addEventListener('pointerdown', keepAwake);
  keepAwake();
})();
