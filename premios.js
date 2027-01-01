// Prêmios da rodada. Cada tipo pode se repetir: o primeiro usa o nome puro
// ("Quatro Cantos") e os seguintes levam o número ("2º Quatro Cantos"). Esse
// nome é a chave do prêmio e também o tipo gravado junto do ganhador.
window.BingoPrizes = (function () {
  'use strict';
  const TYPES = ['Terno', 'Quatro Cantos', 'Cinquina', 'Cartela Cheia'];
  const CHEIA = 'Cartela Cheia';

  const base = (key) => String(key || '').replace(/^\d+[ºª] /, '');
  const number = (key) => parseInt((/^(\d+)[ºª] /.exec(key) || [])[1], 10) || 1;
  const keyFor = (type, n) => (n > 1 ? `${n}${/^C/.test(type) ? 'ª' : 'º'} ${type}` : type); // 2ª Cinquina, 2º Terno
  const short = (key) => String(key).replace('Quatro Cantos', '4 Cantos');

  // Prêmios preenchidos, sempre na mesma ordem (o banco não guarda a ordem)
  function keys(prizes) {
    const rank = (k) => { const i = TYPES.indexOf(base(k)); return i < 0 ? TYPES.length : i; };
    return Object.keys(prizes || {})
      .filter((k) => String(prizes[k] || '').trim())
      .sort((a, b) => rank(a) - rank(b) || number(a) - number(b));
  }

  const ofType = (prizes, type) => keys(prizes).filter((k) => base(k) === type);

  // Próximo prêmio desse tipo ainda sem ganhador (todos já saíram: o último)
  function nextOpen(prizes, ranking, type) {
    const list = ofType(prizes, type);
    return list.find((k) => !(ranking || []).some((r) => r.type === k)) || list[list.length - 1] || type;
  }

  // A rodada acaba quando todas as Cartelas Cheias tiverem ganhador
  function isRoundOver(prizes, ranking) {
    const list = ofType(prizes, CHEIA);
    return (list.length ? list : [CHEIA]).every((k) => (ranking || []).some((r) => r.type === k));
  }

  // Resumo em texto: "Cartela Cheia: X | Terno: Y • 4 Cantos: Z"
  function describe(prizes, format = (k, v) => `${k}: ${v}`, separator = ' | ') {
    const list = keys(prizes);
    const line = (cheia) => list.filter((k) => (base(k) === CHEIA) === cheia)
      .map((k) => format(short(k), String(prizes[k]).trim(), cheia)).join(' • ');
    return [line(true), line(false)].filter(Boolean).join(separator);
  }

  return { TYPES, CHEIA, base, keyFor, short, keys, ofType, nextOpen, isRoundOver, describe };
})();
