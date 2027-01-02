// ============================================================
// Bingo 75 — Conferência: com o que bateu → foto ou números → vale?
// ============================================================
window.BingoConference = (function () {
  'use strict';
  const LETTERS = 'BINGO';
  const FREE = 12; // casa do meio
  const SURE = 0.98; // abaixo disso o número lido da foto precisa ser conferido

  // As 12 linhas da cartela: 5 deitadas, 5 em pé e 2 diagonais
  const five = [0, 1, 2, 3, 4];
  const LINES = [
    ...five.map((r) => five.map((c) => r * 5 + c)),
    ...five.map((c) => five.map((r) => r * 5 + c)),
    five.map((i) => i * 6), five.map((i) => i * 4 + 4)
  ];
  // Casas que formam cada prêmio: basta um dos grupos estar completo
  const GROUPS = {
    'Terno': LINES.flatMap((l) => [0, 1, 2].map((i) => l.slice(i, i + 3))),
    'Quatro Cantos': [[0, 4, 20, 24]],
    'Cinquina': LINES,
    'Cartela Cheia': [[...Array(25).keys()]]
  };

  // numbers: 25 posições, null onde não foi preenchido
  function check(numbers, drawn, type) {
    const out = new Set(drawn);
    const hit = (i) => i === FREE || (numbers[i] != null && out.has(numbers[i]));
    const groups = GROUPS[type] || GROUPS['Cartela Cheia'];
    const winner = groups.filter((g) => g.every(hit));
    if (winner.length) return { ok: true, groups: winner };
    const blank = (g) => g.some((i) => i !== FREE && numbers[i] == null);
    if (groups.some((g) => blank(g) && g.every((i) => hit(i) || numbers[i] == null))) return { ok: false, incomplete: true };
    // O que chegou mais perto, para dizer o que falta
    const near = groups.filter((g) => !blank(g)).map((g) => g.filter((i) => !hit(i))).sort((a, b) => a.length - b.length)[0] || [];
    return { ok: false, missing: near.map((i) => numbers[i]) };
  }

  function init({ getDrawn, getType }) {
    const $ = (id) => document.getElementById(id);
    const grid = $('card-grid'), verdict = $('card-verdict'), status = $('photo-status'), editor = $('card-editor');
    if (!grid) return null;
    let doubts = new Set();
    let fromPhoto = false;
    let job = 0;

    grid.innerHTML = [...LETTERS].map((l) => `<div class="cg-head letter-${l}">${l}</div>`).join('') +
      [...Array(25).keys()].map((i) => i === FREE
        ? '<div class="cg-cell is-free"><span>LIVRE</span></div>'
        : `<label class="cg-cell" data-cell="${i}"><input type="text" inputmode="numeric" maxlength="2" autocomplete="off" aria-label="Coluna ${LETTERS[i % 5]}, linha ${((i / 5) | 0) + 1}"></label>`).join('');
    const inputs = [...grid.querySelectorAll('input')];
    const cellOf = (input) => Number(input.parentNode.dataset.cell);

    // Valor de cada casa e o motivo, quando não serve
    function values() {
      const numbers = Array(25).fill(null), wrong = new Map();
      inputs.forEach((input) => {
        const i = cellOf(input), n = parseInt(input.value, 10), col = i % 5;
        if (!input.value) return;
        if (col > 0 && input.value.length === 1 && input === document.activeElement) return; // ainda digitando
        if (!(n > col * 15 && n <= col * 15 + 15)) wrong.set(i, `A coluna ${LETTERS[col]} vai de ${col * 15 + 1} a ${col * 15 + 15}.`);
        else if (numbers.includes(n)) wrong.set(i, `O número ${n} está repetido.`);
        else numbers[i] = n;
      });
      return { numbers, wrong };
    }

    function say(kind, title, text, button = '') {
      verdict.className = 'card-verdict is-' + kind;
      verdict.innerHTML = `<b></b><span></span>${button}`;
      verdict.children[0].textContent = title;
      verdict.children[1].textContent = text;
    }

    function update() {
      const { numbers, wrong } = values();
      const drawn = new Set(getDrawn());
      const key = getType(), type = BingoPrizes.base(key), name = BingoPrizes.short(key);
      const res = check(numbers, [...drawn], type);
      const winning = new Set(res.ok ? res.groups.flat() : []);
      grid.querySelectorAll('.cg-cell').forEach((cell, i) => {
        cell.classList.toggle('is-hit', numbers[i] != null && drawn.has(numbers[i]));
        cell.classList.toggle('is-win', winning.has(i));
        cell.classList.toggle('is-wrong', wrong.has(i));
        cell.classList.toggle('is-doubt', doubts.has(i) && !wrong.has(i));
      });
      if (editor.hidden) return;
      const filled = numbers.filter((n) => n != null).length;
      if (!filled && !wrong.size) return say('wait', 'Digite os números da cartela', type === 'Cartela Cheia' ? 'Preencha as 24 casas.' : `Para ${name}, basta preencher as casas que deram o prêmio.`);
      if (wrong.size) return say('wait', 'Corrija o número em vermelho', [...wrong.values()][0]);
      if (doubts.size) {
        return say('doubt', 'Confira os números em amarelo', 'Compare com a foto e corrija o que estiver diferente.',
          '<button type="button" class="btn-min" data-confirm-read>Estão certos</button>');
      }
      if (res.ok) return say('ok', `${name}: VALE!`, fromPhoto ? 'Antes de premiar, compare os números com a cartela.' : 'Todos os números do prêmio já saíram.');
      if (res.incomplete) return say('wait', 'Ainda faltam números', `Preencha o resto para conferir ${name}.`);
      const list = res.missing;
      say('no', `${name}: NÃO VALE`, (list.length === 1 ? 'Ainda não saiu: ' : 'Ainda não saíram: ') + list.map((n) => `${LETTERS[((n - 1) / 15) | 0]} ${n}`).join(', ') + '.');
    }

    function fill(numbers) {
      inputs.forEach((input) => { input.value = numbers[cellOf(input)] ?? ''; });
    }

    function clear() {
      job++;
      doubts = new Set();
      fromPhoto = false;
      fill([]);
      grid.querySelectorAll('canvas').forEach((c) => c.remove());
      grid.classList.remove('has-photo');
      status.textContent = '';
      status.className = 'photo-status';
    }

    function open() { editor.hidden = false; }

    async function readPhoto(file) {
      if (!file) return;
      clear();
      const mine = job;
      editor.hidden = true;
      status.textContent = 'Lendo a cartela...';
      status.classList.add('is-busy');
      await new Promise((r) => setTimeout(r, 60)); // deixa a mensagem aparecer
      let res = null, failed = false;
      try { res = await BingoCardReader.read(file); } catch (e) { failed = true; console.warn('[Conferência] leitura da foto:', e); }
      if (mine !== job) return; // o operador já começou outra conferência
      status.classList.remove('is-busy');
      open();
      if (!res) {
        status.classList.add('is-error');
        status.textContent = failed
          ? 'Não consegui abrir a foto ou o leitor. Veja a internet e tente de novo, ou digite os números.'
          : 'Não achei a cartela. Tire outra foto de frente, com a cartela inteira e boa luz, ou digite os números.';
        return update();
      }
      fromPhoto = true;
      fill(res.cells.map((c) => (c ? c.n : null)));
      res.cells.forEach((c, i) => { if (c && c.p < SURE) doubts.add(i); });
      grid.classList.add('has-photo');
      grid.querySelectorAll('.cg-cell').forEach((cell, i) => cell.prepend(res.thumbs[i]));
      status.textContent = 'Em cima está a foto; embaixo, o número que o app leu.';
      update();
      verdict.scrollIntoView({ block: 'start' });
    }

    ['photo-camera', 'photo-gallery'].forEach((id) => {
      $(id).addEventListener('change', (e) => { const file = e.target.files[0]; e.target.value = ''; readPhoto(file); });
      // adianta o carregamento do leitor enquanto a pessoa tira a foto
      $(id).addEventListener('click', () => BingoCardReader.load().catch(() => {}));
    });
    $('btn-type-numbers').addEventListener('click', () => {
      clear(); open(); update(); inputs[0].focus();
    });

    grid.addEventListener('input', (e) => {
      const input = e.target;
      input.value = input.value.replace(/\D/g, '').slice(0, 2);
      doubts.delete(cellOf(input));
      update();
      // passa para a próxima casa quando o número está completo
      const col = cellOf(input) % 5, n = Number(input.value);
      const complete = input.value.length === 2 || (n > 1 && col === 0);
      if (complete && !fromPhoto && e.inputType !== 'deleteContentBackward') inputs[inputs.indexOf(input) + 1]?.focus();
    });
    grid.addEventListener('focusout', () => setTimeout(update));
    grid.addEventListener('focusin', (e) => e.target.select?.());
    grid.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault(); // não registrar o ganhador sem querer
      inputs[inputs.indexOf(e.target) + 1]?.focus();
    });
    verdict.addEventListener('click', (e) => {
      if (e.target.closest('[data-confirm-read]')) { doubts.clear(); update(); }
    });

    return { update, reset() { clear(); editor.hidden = true; } };
  }

  // ---------- Pedra maior: desempate entre duas ou mais pessoas ----------
  function initTieBreak({ getType, onAdd, onWinner }) {
    const $ = (id) => document.getElementById(id);
    const box = $('tie-box'), list = $('tie-list'), result = $('tie-result');
    let type = '';
    if (!box) return null;

    const rows = () => [...list.children].map((el) => {
      const [name, stone] = el.querySelectorAll('input');
      const n = parseInt(stone.value, 10);
      return { el, name, stone, n: n >= 1 && n <= 75 ? n : null };
    });

    function addRow(name = '') {
      const el = document.createElement('div');
      el.className = 'tie-row';
      el.innerHTML = `<input type="text" class="form-control tie-name" placeholder="Nome" aria-label="Nome da pessoa" autocomplete="off">
        <input type="text" class="form-control tie-stone" inputmode="numeric" maxlength="2" placeholder="Pedra" aria-label="Pedra tirada" autocomplete="off">
        <button type="button" class="btn-min" aria-label="Tirar esta pessoa">✕</button>`;
      el.firstElementChild.value = name;
      list.appendChild(el);
      return el;
    }

    function clear() { list.innerHTML = ''; result.innerHTML = ''; box.hidden = true; type = ''; $('btn-tie-add').hidden = false; }

    function show(kind, title, text, winner) {
      result.innerHTML = `<div class="card-verdict is-${kind}"><b></b><span></span></div>`;
      result.querySelector('b').textContent = title;
      result.querySelector('span').textContent = text;
      if (!winner) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-min';
      btn.textContent = `Registrar ${winner}`;
      btn.addEventListener('click', () => onWinner(winner, type));
      result.firstElementChild.appendChild(btn);
    }

    function update() {
      const all = rows();
      all.forEach((r) => r.el.classList.remove('is-top'));
      result.innerHTML = '';
      const bad = all.find((r) => r.stone.value && r.n == null);
      if (bad) return show('no', 'Pedra inválida', 'A pedra vai de 1 a 75.');
      if (all.length < 2 || all.some((r) => r.n == null)) return;
      const top = Math.max(...all.map((r) => r.n)), winners = all.filter((r) => r.n === top);
      if (winners.length > 1) return show('doubt', 'Empate na pedra maior', 'Confira as pedras ou sorteie de novo.');
      winners[0].el.classList.add('is-top');
      const name = winners[0].name.value.trim(), ball = `${LETTERS[((top - 1) / 15) | 0]} ${top}`;
      if (!name) return show('doubt', `Pedra maior: ${ball}`, 'Escreva o nome de quem tirou essa pedra.');
      show('ok', `${name} ganhou!`, `Pedra maior: ${ball}.`, name);
    }

    $('btn-tie-add').addEventListener('click', () => {
      type = getType();
      $('tie-title').textContent = `Pedra maior: ${BingoPrizes.short(type)}`;
      const field = $('name');
      addRow(field.value.trim());
      addRow();
      field.value = '';
      box.hidden = false;
      $('btn-tie-add').hidden = true;
      onAdd();
      const empty = rows().find((r) => !r.name.value);
      box.scrollIntoView({ block: 'start' });
      empty?.name.focus({ preventScroll: true });
    });
    $('btn-tie-person').addEventListener('click', () => { addRow().firstElementChild.focus(); update(); });
    $('btn-tie-cancel').addEventListener('click', clear);
    $('btn-tie-draw').addEventListener('click', () => {
      // Pedras diferentes para todos, para nunca empatar
      const pot = [...Array(75).keys()].map((i) => i + 1);
      rows().forEach((r) => {
        const limit = Math.floor(2 ** 32 / pot.length) * pot.length;
        let x;
        do { x = crypto.getRandomValues(new Uint32Array(1))[0]; } while (x >= limit);
        r.stone.value = pot.splice(x % pot.length, 1)[0];
      });
      update();
    });
    list.addEventListener('input', (e) => {
      if (e.target.classList.contains('tie-stone')) e.target.value = e.target.value.replace(/\D/g, '');
      update();
    });
    list.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
    list.addEventListener('click', (e) => {
      if (!e.target.closest('button')) return;
      e.target.closest('.tie-row').remove();
      if (!list.children.length) clear(); else update();
    });
    return { clear };
  }

  return { init, initTieBreak, check };
})();
