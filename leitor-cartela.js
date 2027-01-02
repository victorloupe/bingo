// ============================================================
// Bingo 75 — Leitor de cartela por foto
// ============================================================
// Roda inteiro no aparelho: a foto não é enviada para lugar nenhum. Duas redes
// neurais pequenas (pesos em leitor-cartela.bin): a primeira acha o centro das
// 25 casas, a segunda lê o número de cada uma, mesmo riscado ou circulado.
window.BingoCardReader = (function () {
  'use strict';
  const DET = 160;   // lado da imagem que entra na busca das casas
  const CELL = 40;   // lado do recorte de cada casa
  let modelPromise = null;

  // ---------- Redes ----------
  async function loadModel() {
    const src = [...document.scripts].map((s) => s.src).find((s) => /leitor-cartela\.js/.test(s)) || '';
    const res = await fetch('leitor-cartela.bin' + (src.match(/\?.*$/) || [''])[0]);
    if (!res.ok) throw new Error('Leitor não carregou');
    return parseModel(await res.arrayBuffer());
  }

  // Arquivo: [tamanho do índice][índice JSON][dados]. Pesos em 8 bits, com uma
  // escala por filtro, para o arquivo ficar pequeno.
  function parseModel(buf) {
    const size = new DataView(buf).getUint32(0, true);
    const index = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, size)));
    const start = 4 + size;
    const layers = {};
    index.forEach(({ name, out, inp, k, at }) => {
      const per = inp * k * k;
      const scale = new Float32Array(buf.slice(start + at, start + at + out * 4));
      const bias = new Float32Array(buf.slice(start + at + out * 4, start + at + out * 8));
      const q = new Int8Array(buf, start + at + out * 8, out * per);
      const w = new Float32Array(q.length);
      for (let i = 0; i < q.length; i++) w[i] = q[i] * scale[(i / per) | 0];
      layers[name] = { out, inp, k, w, bias };
    });
    return layers;
  }

  // Convolução com borda zero; t = { d, c, h, w }
  function conv(L, t, relu = true) {
    const { out, inp, k, w, bias } = L;
    const W = t.w, H = t.h, pad = k >> 1, size = W * H;
    const res = new Float32Array(out * size);
    for (let o = 0; o < out; o++) {
      const base = o * size;
      for (let i = 0; i < inp; i++) {
        const src = i * size;
        for (let ky = 0; ky < k; ky++) {
          const dy = ky - pad, y0 = Math.max(0, -dy), y1 = Math.min(H, H - dy);
          for (let kx = 0; kx < k; kx++) {
            const v = w[((o * inp + i) * k + ky) * k + kx];
            if (!v) continue;
            const dx = kx - pad, x0 = Math.max(0, -dx), x1 = Math.min(W, W - dx);
            for (let y = y0; y < y1; y++) {
              let a = base + y * W + x0, b = src + (y + dy) * W + x0 + dx;
              for (let x = x0; x < x1; x++) res[a++] += v * t.d[b++];
            }
          }
        }
      }
      const bi = bias[o];
      for (let p = base; p < base + size; p++) { const v = res[p] + bi; res[p] = relu && v < 0 ? 0 : v; }
    }
    return { d: res, c: out, h: H, w: W };
  }

  function pool(t) {
    const h = t.h >> 1, w = t.w >> 1, d = new Float32Array(t.c * h * w);
    for (let c = 0, o = 0; c < t.c; c++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++, o++) {
      const p = c * t.h * t.w + 2 * y * t.w + 2 * x;
      d[o] = Math.max(t.d[p], t.d[p + 1], t.d[p + t.w], t.d[p + t.w + 1]);
    }
    return { d, c: t.c, h, w };
  }

  function upAdd(t, s) { // amplia 2x e soma
    const d = new Float32Array(s.d.length);
    for (let c = 0, o = 0; c < s.c; c++) for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++, o++) {
      d[o] = s.d[o] + t.d[(c * t.h + (y >> 1)) * t.w + (x >> 1)];
    }
    return { d, c: s.c, h: s.h, w: s.w };
  }
  const up = (t) => upAdd(t, { d: new Float32Array(t.d.length * 4), c: t.c, h: t.h * 2, w: t.w * 2 });

  function normalize(a) {
    let m = 0, s = 0;
    for (const v of a) m += v;
    m /= a.length;
    for (const v of a) s += (v - m) * (v - m);
    s = Math.sqrt(s / (a.length - 1)) + 8;
    return Float32Array.from(a, (v) => (v - m) / s);
  }

  // Centro das 25 casas na imagem DET x DET
  function detect(M, img) {
    let a = pool(conv(M['det.c1'], { d: normalize(img), c: 1, h: DET, w: DET }));
    a = conv(M['det.c3'], pool(conv(M['det.c2'], a)));
    const b = conv(M['det.c4'], pool(a));
    let u = conv(M['det.c7'], conv(M['det.c6'], conv(M['det.c5'], pool(b))));
    // mesma ordem do treino: amplia, filtra e só então soma com a etapa anterior
    u = add(conv(M['det.u1'], up(u)), b);
    u = add(conv(M['det.u2'], up(u)), a);
    const o = conv(M['det.o'], u, false), n = o.h * o.w, pts = [];
    for (let c = 0; c < 25; c++) {
      let max = -Infinity, sum = 0, x = 0, y = 0, top = 0;
      for (let i = 0; i < n; i++) max = Math.max(max, o.d[c * n + i]);
      for (let i = 0; i < n; i++) {
        const p = Math.exp(o.d[c * n + i] - max);
        sum += p; x += p * (i % o.w); y += p * ((i / o.w) | 0); top = Math.max(top, p);
      }
      pts.push({ x: (x / sum + .5) * 4 - .5, y: (y / sum + .5) * 4 - .5, p: top / sum });
    }
    return pts;
  }
  function add(t, s) { const d = t.d; for (let i = 0; i < d.length; i++) d[i] += s.d[i]; return t; }

  // Probabilidade dos 15 números possíveis na coluna
  function readCell(M, cell, col) {
    let x = pool(conv(M['dig.c1'], { d: normalize(cell), c: 1, h: CELL, w: CELL }));
    x = pool(conv(M['dig.c3'], conv(M['dig.c2'], x)));
    x = conv(M['dig.c5'], pool(conv(M['dig.c4'], x)));
    const { w, bias, inp } = M['dig.f'], per = inp * 25, s = [];
    for (let n = col * 15; n < col * 15 + 15; n++) {
      let v = bias[n];
      for (let i = 0; i < per; i++) v += w[n * per + i] * x.d[i];
      s.push(v);
    }
    const m = Math.max(...s), e = s.map((v) => Math.exp(v - m)), t = e.reduce((p, q) => p + q, 0);
    return e.map((v) => v / t);
  }

  // Cada número só aparece uma vez na coluna: escolhe a melhor combinação
  function pickColumn(rows) {
    let best = new Map([[0, { score: 0, pick: [] }]]);
    for (let n = 0; n < 15; n++) {
      const next = new Map(best);
      best.forEach(({ score, pick }, mask) => rows.forEach((p, r) => {
        if (mask & (1 << r)) return;
        const s = score + Math.log(p[n] + 1e-9), m = mask | (1 << r);
        if (!next.has(m) || next.get(m).score < s) { const q = pick.slice(); q[r] = n; next.set(m, { score: s, pick: q }); }
      }));
      best = next;
    }
    return best.get((1 << rows.length) - 1).pick;
  }

  // ---------- Geometria ----------
  function solve(A, b) {
    const n = b.length;
    for (let i = 0; i < n; i++) {
      let p = i;
      for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
      [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
      if (Math.abs(A[i][i]) < 1e-12) return null;
      for (let r = i + 1; r < n; r++) {
        const f = A[r][i] / A[i][i];
        for (let c = i; c < n; c++) A[r][c] -= f * A[i][c];
        b[r] -= f * b[i];
      }
    }
    for (let i = n - 1; i >= 0; i--) { for (let c = i + 1; c < n; c++) b[i] -= A[i][c] * b[c]; b[i] /= A[i][i]; }
    return b;
  }

  // Plano em perspectiva que melhor encaixa as casas (coluna, linha) -> foto
  function fitPlane(pts, weight) {
    const A = Array.from({ length: 8 }, () => new Array(8).fill(0)), b = new Array(8).fill(0);
    let mx = 0, my = 0, sc = 1;
    pts.forEach((p) => { mx += p.x / 25; my += p.y / 25; });
    sc = Math.max(1e-6, Math.sqrt(pts.reduce((s, p) => s + (p.x - mx) ** 2 + (p.y - my) ** 2, 0) / 25));
    pts.forEach((p, i) => {
      const w = weight[i], c = i % 5 - 2, r = ((i / 5) | 0) - 2, X = (p.x - mx) / sc, Y = (p.y - my) / sc;
      [[[c, r, 1, 0, 0, 0, -c * X, -r * X], X], [[0, 0, 0, c, r, 1, -c * Y, -r * Y], Y]].forEach(([row, v]) => {
        for (let j = 0; j < 8; j++) { b[j] += w * row[j] * v; for (let k = 0; k < 8; k++) A[j][k] += w * row[j] * row[k]; }
      });
    });
    const h = solve(A, b);
    if (!h) return null;
    return (c, r) => { const d = h[6] * c + h[7] * r + 1; return { x: (h[0] * c + h[1] * r + h[2]) / d * sc + mx, y: (h[3] * c + h[4] * r + h[5]) / d * sc + my }; };
  }

  // Descarta casas fora do lugar e mede se o conjunto parece mesmo uma cartela
  function regularize(pts) {
    let weight = pts.map(() => 1), plane = null, pitch = 1, err = [];
    for (let k = 0; k < 8; k++) {
      plane = fitPlane(pts, weight);
      if (!plane) return null;
      const a = plane(-2, -2), b = plane(2, 2), c = plane(2, -2), d = plane(-2, 2);
      pitch = (Math.hypot(a.x - b.x, a.y - b.y) + Math.hypot(c.x - d.x, c.y - d.y)) / (8 * Math.SQRT2);
      err = pts.map((p, i) => { const q = plane(i % 5 - 2, ((i / 5) | 0) - 2); return Math.hypot(p.x - q.x, p.y - q.y) / pitch; });
      weight = err.map((e) => 1 / (1 + (e / .15) ** 4));
    }
    const centers = pts.map((p, i) => { const q = plane(i % 5 - 2, ((i / 5) | 0) - 2); return err[i] < .3 ? { x: p.x, y: p.y } : q; });
    const good = err.filter((e) => e < .3).length;
    return { centers, pitch, ok: good >= 17 && pitch > 4 && pitch < 45, good };
  }

  // ---------- Imagem ----------
  // Canal mais claro: caneta e marca-texto coloridos quase somem, o impresso fica
  function toGray({ data, width, height }) {
    const g = new Float32Array(width * height);
    for (let i = 0, p = 0; i < g.length; i++, p += 4) g[i] = Math.max(data[p], data[p + 1], data[p + 2]);
    return { g, w: width, h: height };
  }

  // Quadrado (x, y, lado) da foto reduzido para DET x DET, pela média da área
  function square(im, x0, y0, side) {
    const out = new Float32Array(DET * DET), st = side / DET, sub = Math.max(1, Math.min(8, Math.round(st)));
    for (let y = 0; y < DET; y++) for (let x = 0; x < DET; x++) {
      let s = 0;
      for (let j = 0; j < sub; j++) for (let i = 0; i < sub; i++) {
        const px = Math.round(x0 + (x + (i + .5) / sub) * st - .5), py = Math.round(y0 + (y + (j + .5) / sub) * st - .5);
        s += im.g[Math.min(im.h - 1, Math.max(0, py)) * im.w + Math.min(im.w - 1, Math.max(0, px))];
      }
      out[y * DET + x] = s / (sub * sub);
    }
    return out;
  }

  function axes(C, i) {
    const r = (i / 5) | 0, c = i % 5, a = C[r * 5 + Math.min(4, c + 1)], b = C[r * 5 + Math.max(0, c - 1)], e = C[Math.min(4, r + 1) * 5 + c], f = C[Math.max(0, r - 1) * 5 + c];
    const nx = Math.min(4, c + 1) - Math.max(0, c - 1), ny = Math.min(4, r + 1) - Math.max(0, r - 1);
    return { ux: (a.x - b.x) / nx, uy: (a.y - b.y) / nx, vx: (e.x - f.x) / ny, vy: (e.y - f.y) / ny };
  }

  function cropCell(im, C, i) {
    const { ux, uy, vx, vy } = axes(C, i), p = C[i], out = new Float32Array(CELL * CELL);
    const sub = Math.max(1, Math.min(6, Math.round(Math.max(Math.hypot(ux, uy), Math.hypot(vx, vy)) / CELL)));
    for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
      let s = 0;
      for (let j = 0; j < sub; j++) for (let k = 0; k < sub; k++) {
        const tx = (x + (k + .5) / sub) / CELL - .5, ty = (y + (j + .5) / sub) / CELL - .5;
        const X = Math.min(im.w - 1.001, Math.max(0, p.x + ux * tx + vx * ty)), Y = Math.min(im.h - 1.001, Math.max(0, p.y + uy * tx + vy * ty));
        const xi = X | 0, yi = Y | 0, fx = X - xi, fy = Y - yi, o = yi * im.w + xi;
        s += (im.g[o] * (1 - fx) + im.g[o + 1] * fx) * (1 - fy) + (im.g[o + im.w] * (1 - fx) + im.g[o + im.w + 1] * fx) * fy;
      }
      out[y * CELL + x] = s / (sub * sub);
    }
    return out;
  }

  // Acha as casas: primeiro na foto inteira, depois de perto
  function locate(M, im) {
    const long = Math.max(im.w, im.h), short = Math.min(im.w, im.h), cx = im.w / 2, cy = im.h / 2;
    let best = null;
    const attempt = (x, y, side) => {
      const fit = regularize(detect(M, square(im, x - side / 2, y - side / 2, side)));
      if (!fit) return;
      const k = side / DET;
      const centers = fit.centers.map((p) => ({ x: (p.x + .5) * k + x - side / 2 - .5, y: (p.y + .5) * k + y - side / 2 - .5 }));
      if (!best || fit.ok > best.ok || (fit.ok === best.ok && fit.good >= best.good)) best = { centers, pitch: fit.pitch * k, ok: fit.ok, good: fit.good };
    };
    attempt(cx, cy, long);
    if (!best || !best.ok) [[0, 0], [0, -.15], [0, .15]].forEach(([, d]) => { if (!best || !best.ok) attempt(cx, cy + d * long, short); });
    for (let k = 0; k < 2 && best && best.ok; k++) {
      const c = best.centers[12];
      attempt(c.x, c.y - best.pitch * .2, best.pitch * 7.6);
    }
    return best;
  }

  function readGray(M, im) {
    const found = locate(M, im);
    if (!found || !found.ok) return null;
    const probs = found.centers.map((_, i) => (i === 12 ? null : readCell(M, cropCell(im, found.centers, i), i % 5)));
    const cells = new Array(25).fill(null);
    for (let c = 0; c < 5; c++) {
      const rows = [0, 1, 2, 3, 4].filter((r) => r * 5 + c !== 12);
      pickColumn(rows.map((r) => probs[r * 5 + c])).forEach((n, k) => {
        const i = rows[k] * 5 + c;
        cells[i] = { n: c * 15 + n + 1, p: probs[i][n] };
      });
    }
    const read = cells.filter(Boolean);
    return { cells, centers: found.centers, score: read.reduce((s, x) => s + x.p, 0) / 24 };
  }

  function rotate(im) { // 90 graus
    const g = new Float32Array(im.g.length);
    for (let y = 0; y < im.h; y++) for (let x = 0; x < im.w; x++) g[x * im.h + im.h - 1 - y] = im.g[y * im.w + x];
    return { g, w: im.h, h: im.w };
  }

  // Foto deitada ou de cabeça para baixo: tenta os outros lados
  function readBestSide(M, gray) {
    let best = null, im = gray;
    for (let turn = 0; turn < 4; turn++) {
      const res = readGray(M, im);
      if (res && (!best || res.score > best.score)) best = { ...res, turn };
      if (best && best.score > .8) break;
      im = rotate(im);
    }
    return best && best.score > .45 ? best : null;
  }

  const load = () => (modelPromise = modelPromise || loadModel().catch((e) => { modelPromise = null; throw e; }));

  // Lê a foto e devolve os 25 números com a certeza de cada um e um recorte de
  // cada casa, para o operador comparar. Devolve null se não achar a cartela.
  async function read(file) {
    const model = load();
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const k = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
      let canvas = document.createElement('canvas');
      canvas.width = Math.round(img.naturalWidth * k); canvas.height = Math.round(img.naturalHeight * k);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const res = readBestSide(await model, toGray(ctx.getImageData(0, 0, canvas.width, canvas.height)));
      if (!res) return null;
      for (let t = 0; t < res.turn; t++) {
        const c = document.createElement('canvas');
        c.width = canvas.height; c.height = canvas.width;
        const x = c.getContext('2d');
        x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(canvas, 0, 0);
        canvas = c;
      }
      const thumbs = res.centers.map((p, i) => {
        const { ux, uy, vx, vy } = axes(res.centers, i), c = document.createElement('canvas'), W = 120, H = 96;
        c.width = W; c.height = H;
        const det = ux * vy - uy * vx, x = c.getContext('2d');
        // leva os eixos da casa (u, v) para a largura e a altura do recorte
        const a = vy / det * W, b = -uy / det * H, e = -vx / det * W, d = ux / det * H;
        x.setTransform(a, b, e, d, W / 2 - a * p.x - e * p.y, H / 2 - b * p.x - d * p.y);
        x.drawImage(canvas, 0, 0);
        return c;
      });
      return { cells: res.cells, thumbs, score: res.score };
    } finally { URL.revokeObjectURL(url); }
  }

  return { load, read, _test: { parseModel, readBestSide, detect, readCell } };
})();
