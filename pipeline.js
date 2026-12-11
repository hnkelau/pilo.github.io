(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const bg = document.querySelector('.bg'), stage = bg.querySelector('.stage');
  const layer = (c) => bg.querySelector('.' + c);

  const div = (cls, parent, box) => {
    const e = document.createElement('div');
    e.className = cls;
    if (box) Object.assign(e.style, { left: box[0] + 'px', top: box[1] + 'px', width: box[2] + 'px', height: box[3] + 'px' });
    parent.append(e);
    return e;
  };

  const el = (tag, attrs, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.append(e);
    return e;
  };

  let seed = Number(new URLSearchParams(location.search).get('seed')) || (Math.random() * 2 ** 32) >>> 0;
  let st;
  const rnd = () => {
    st = (st + 0x6D2B79F5) | 0;
    let t = Math.imul(st ^ (st >>> 15), 1 | st);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const between = (a, b) => a + rnd() * (b - a);
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  const MIN_GAP = 88;
  const GX = 60, BOX = 24, SPEED = 220, TW = 150, TH = 60;
  const TILES = {
    simple: [['chart']],
    complex: [['chart', 'shapes'], ['total', 'latency']],
    very: [['chart', 'shapes', 'total', 'latency'], ['rate', 'hops', 'load', 'sources']],
  };
  let GY = 80;
  const STEP = { up: [0, -1], left: [-1, 0], right: [1, 0] };
  const UPSTREAM_OUT = { up: 'down', left: 'right', right: 'left' };
  const LAMBDA = 'M-6 -10Q-2 -11 0 -5L7 10M1 -2L-7 10';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const LEVELS = {
    simple:  { speed: 1, depth: [2, 3], maxIn: 2, reach: 4, src: [2, 3], lams: 2, min: 3, max: 5 },
    complex: { speed: 1, depth: [3, 4], maxIn: 3, reach: 4, src: [3, 6], lams: 4, max: 12 },
    very:    { speed: 1, depth: [5, 7], maxIn: 3, reach: 6, src: [6, 16], lams: 8, min: 12, max: 40, many: true, gap: 76, srcP: .55 },
  };
  const ORDER = ['simple', 'complex', 'very'];

  const KEY = 'pilo-lineage-level';
  let level = 'simple';
  try { const v = localStorage.getItem(KEY); if (v in LEVELS) level = v; } catch {}

  const INFLUX_KEY = 'pilo-influx', STEPS = [1 / 3, 1, 3];
  let step = 1;
  try { const v = Number(localStorage.getItem(INFLUX_KEY)); if (v in STEPS) step = v; } catch {}
  let influx = STEPS[step];
  const pending = new Set();
  let frozen = false;
  const arm = (t) => { t.due = performance.now() + t.left; t.id = setTimeout(() => { pending.delete(t); t.fn(); }, t.left); };
  const later = (fn, ms) => {
    const t = { fn, left: Math.max(0, ms) };
    pending.add(t);
    if (!frozen) arm(t);
    return t;
  };
  const cancel = (t) => { if (t) { clearTimeout(t.id); pending.delete(t); } };
  const freeze = () => {
    frozen = true;
    const now = performance.now();
    for (const t of pending) { clearTimeout(t.id); t.left = Math.max(0, t.due - now); }
  };
  const thaw = () => { frozen = false; for (const t of pending) arm(t); };
  let rescheduleDrops = () => {};
  let gen = 0;

  function measure() {
    const r = bg.getBoundingClientRect();
    const s = Math.min(1.1, Math.max(.43, r.width / 900));
    const W = r.width / s, H = r.height / s;
    Object.assign(stage.style, { width: W + 'px', height: H + 'px', transform: `scale(${s})` });
    const tracks = layer('tracks');
    tracks.setAttribute('width', W); tracks.setAttribute('height', H);
    const unit = (b) => ({ l: b.left / s, r: b.right / s, t: b.top / s, b: b.bottom / s });

    const area = (q, whole) => {
      const e = document.querySelector(q);
      if (!e) return null;
      let b = e.getBoundingClientRect();
      if (!whole) { const rg = document.createRange(); rg.selectNodeContents(e); b = rg.getBoundingClientRect(); }
      return b.width ? unit(b) : null;
    };

    const rotArea = () => {
      const e = document.querySelector('main .rot');
      const b = e && e.getBoundingClientRect();
      if (!b || !b.width) return null;
      const ctx = document.createElement('canvas').getContext('2d');
      const cs = getComputedStyle(e);
      ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const list = ['Data', ...(typeof words !== 'undefined' ? words : ['AI Interfaces'])];
      const w = Math.max(...list.map((t) => ctx.measureText(t).width)) + 8;
      const cx = b.left + b.width / 2;
      return unit({ left: cx - w / 2, right: cx + w / 2, top: b.top, bottom: b.bottom });
    };
    const typing = rotArea() || area('main .static');
    const text = [area('main h1'), typing, area('main .track'), area('main .avail')].filter(Boolean);
    return { s, W, H, text, typing, foot: area('footer') };
  }

  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.setAttribute('aria-hidden', 'true');
  document.body.append(tip);
  let tipTimer;
  const hideTip = () => { clearInterval(tipTimer); tip.classList.remove('on'); };

  function build() {
    const my = ++gen;
    for (const c of ['tracks', 'pkts', 'nodes']) layer(c).replaceChildren();
    bg.classList.remove('focus', 'bright');
    hideTip();
    for (const t of pending) clearTimeout(t.id);
    pending.clear();
    st = seed;

    const { s, W, H, text, typing, foot } = measure();
    const BUF = (W * s < 600 ? 16 : 24) / s;

    const narrow = W * s < 600;
    GY = narrow ? 64 : 80;
    const textBottom = text.length ? Math.max(...text.map((h) => h.b)) : H / 2;
    const footTop = foot ? foot.t : H;

    const grid = TILES[level], DW = grid[0].length * TW / 2, DH = grid.length * TH / 2;
    const dk = Math.max(.5, Math.min(1, (footTop - textBottom - 2 * BUF) / (2 * DH))), dw = DW * dk, dh = DH * dk;
    const dispY = Math.max(textBottom + BUF + dh, (textBottom + footTop) / 2);
    const COLS = Math.floor((W - 80) / GX) + 1, x0 = (W - (COLS - 1) * GX) / 2;
    const lowest = Math.min(dispY - dh - BOX - 90, typing ? (typing.t + typing.b) / 2 : Infinity);
    const ROWS = Math.max(1, Math.floor((lowest - (narrow ? 40 : 60)) / GY) + 1);
    const X = (i) => x0 + i * GX, Y = (j) => (narrow ? 40 : 60) + j * GY;

    const inHole = (i, j) => text.some((h) =>
      X(i) + BOX + BUF > h.l && X(i) - BOX - BUF < h.r && Y(j) + BOX + BUF > h.t && Y(j) - BOX - BUF < h.b);

    function attempt() {
      const used = new Set(), nodes = [], key = (i, j) => i + ',' + j;
      const inGrid = (i, j) => i >= 0 && i < COLS && j >= 0 && j < ROWS;

      const pts = (i0, j0, i1, j1) => {
        const n = Math.max(Math.abs(i1 - i0), Math.abs(j1 - j0)), si = Math.sign(i1 - i0), sj = Math.sign(j1 - j0), r = [];
        for (let k = 1; k <= n; k++) r.push([i0 + si * k, j0 + sj * k]);
        return r;
      };

      const free = (p) => p.every(([i, j]) => inGrid(i, j) && !used.has(key(i, j)));
      const crowded = (i, j) => nodes.some((m) => Math.hypot(m.x - X(i), m.y - Y(j)) < (L.gap || MIN_GAP));
      const take = (p) => p.forEach(([i, j]) => used.add(key(i, j)));
      const add = (i, j, type, outSide, out) => {
        const n = { i, j, x: X(i), y: Y(j), type, outSide, out, ins: 0, src: false };
        nodes.push(n); out.ins++;
        return n;
      };

      function grow(n, depth) {
        let sides;
        if (depth === 0) sides = ['up'];
        else sides = shuffle(['up', 'left', 'right'].filter((sd) => sd !== n.outSide)).slice(0, 1 + Math.floor(rnd() * L.maxIn));

        for (const sd of sides) {
          if (sd === 'up' && (depth === 0 || rnd() < (L.srcP || .3))) {
            const p = pts(n.i, n.j, n.i, 0);
            if (free(p)) { take(p); n.src = true; }
            continue;
          }
          if (depth === 0) continue;
          const [di, dj] = STEP[sd];

          const reach = sd === 'up' ? (narrow ? 16 : 6) : L.reach * (narrow ? 1 : 2);
          const steps = [...Array(reach).keys()].map((k) => k + 1).filter((k) => sd === 'up' || k >= 2);
          for (const k of shuffle(steps)) {
            const i = n.i + di * k, j = n.j + dj * k, p = pts(n.i, n.j, i, j);
            if (!free(p) || inHole(i, j) || crowded(i, j)) continue;
            take(p);
            grow(add(i, j, 'lam', UPSTREAM_OUT[sd], n), depth - 1);
            break;
          }
        }
      }

      const cols = [...Array(COLS).keys()].filter((i) => X(i) - DW - 10 > 0 && X(i) + DW + 10 < W);
      if (!cols.length) return null;
      const di = cols[Math.floor(rnd() * cols.length)];
      const disp = { type: 'disp', x: X(di), y: dispY, ins: 0 };

      const rows = [...Array(ROWS).keys()].filter((j) => !inHole(di, j)).slice(-3);
      if (!rows.length) return null;
      const j0 = rows[Math.floor(rnd() * rows.length)];
      take(pts(di, j0 - 1, di, ROWS - 1));
      grow(add(di, j0, 'lam', 'down', disp), L.depth[0] + Math.floor(rnd() * (L.depth[1] - L.depth[0] + 1)));

      const srcs = nodes.filter((n) => n.src).length, lams = nodes.filter((n) => n.type === 'lam').length;
      if (nodes.some((n) => n.ins === 0 && !n.src) || srcs < L.src[0] || srcs > L.src[1] || lams < L.lams || nodes.length < (L.min || 0) || nodes.length > L.max) return null;

      const nAgg = Math.min(nodes.length - 1, nodes.filter(() => rnd() < .2).length);
      for (const n of shuffle([...nodes]).slice(0, nAgg)) {
        n.type = 'q'; n.cap = 2 + Math.floor(rnd() * 2); n.queue = [];
      }
      const lamsLeft = nodes.filter((n) => n.type === 'lam');
      const nWin = Math.min(lamsLeft.length - 1, nodes.filter(() => rnd() < .2).length);
      for (const n of shuffle(lamsLeft).slice(0, Math.max(0, nWin))) {
        n.type = 'w'; n.period = 1000 + rnd() * 2000; n.queue = [];
      }
      return { nodes, disp };
    }

    const spread = ({ nodes }) => {
      const cells = new Set(nodes.map((n) => Math.min(3, Math.floor(n.x / W * 4)) + ',' + Math.min(3, Math.floor(n.y / dispY * 4))));
      const nn = nodes.reduce((sum, n) => sum + Math.min(...nodes.filter((m) => m !== n).map((m) => Math.hypot(m.x - n.x, m.y - n.y))), 0);
      return cells.size * 1000 + nn / nodes.length;
    };

    const f = Math.min(2, Math.max(1, (W * H) / (1300 * 740)));
    const dense = (P) => f === 1 ? P : {
      ...P,
      depth: P.depth.map((d) => d + Math.round(f - 1)),
      src: P.many ? [P.src[0], Math.round(P.src[1] * f)] : P.src.map((n) => Math.round(n * f)),
      lams: P.many ? P.lams : Math.round(P.lams * f),
      min: P.many ? P.min : Math.round((P.min || 0) * f),
      max: Math.round(P.max * f),
    };
    let g = null, L;
    for (let k = ORDER.indexOf(level); k >= 0 && !g; k--) {
      L = dense(LEVELS[ORDER[k]]);
      const found = [];
      for (let t = 0, want = L.many ? 60 : 30; t < 4000 && found.length < want; t++) { const c = attempt(); if (c) found.push(c); }
      const score = (c) => (L.many ? (c.nodes.length + 2 * c.nodes.filter((n) => n.src).length) * 1e4 : 0) + spread(c);
      for (const c of found) if (!g || score(c) > score(g)) g = c;
    }
    if (!g) return;
    const { nodes, disp } = g;

    for (const n of nodes) if (n.src) n.srcLine = el('path', { class: 'wire crawl', d: `M${n.x} -20V${n.y}` }, layer('tracks'));

    const DIR = { down: [0, 1], left: [-1, 0], up: [0, -1], right: [1, 0] };
    const SIDE_AT = { 0: 'down', 90: 'left', 180: 'up', 270: 'right' };
    function targetOf(n, side = n.outSide) {
      const [dx, dy] = DIR[side];
      let best = null, bestD = Infinity;
      for (const m of [...nodes, disp]) {
        if (m === n) continue;
        const hw = m === disp ? dw - 24 * dk : BOX, hh = m === disp ? dh : BOX;
        const ahead = (m.x - n.x) * dx + (m.y - n.y) * dy;
        const onLine = dx ? Math.abs(m.y - n.y) < hh : Math.abs(m.x - n.x) < hw;
        if (ahead > 0 && onLine && ahead < bestD) { bestD = ahead; best = m; }
      }
      return best;
    }

    function end(n, side = n.outSide, out = n.out) {
      const [dx, dy] = DIR[side];
      if (out) return dx ? [out.x, n.y] : [n.x, out.y];
      return [dx > 0 ? W + 30 : dx < 0 ? -30 : n.x, dy > 0 ? H + 30 : dy < 0 ? -30 : n.y];
    }

    const drawLine = (n) => {
      const [x, y] = end(n);
      n.line.setAttribute('d', n.out ? `M${n.x} ${n.y}L${x} ${y}` : '');
      if (n.line2) { const [x2, y2] = end(n, n.side2, n.out2); n.line2.setAttribute('d', n.out2 ? `M${n.x} ${n.y}L${x2} ${y2}` : ''); }
    };
    const outs = (m) => [m.out, m.out2].filter(Boolean);

    function reaches(a, n) {
      const seen = new Set(), todo = [a];
      while (todo.length) {
        const m = todo.pop();
        if (m === n) return true;
        if (!m || m === disp || seen.has(m)) continue;
        seen.add(m); todo.push(...outs(m));
      }
      return false;
    }

    let nDup = nodes.filter(() => rnd() < .2).length;
    const sideTo = (n, m) => Math.abs(m.x - n.x) > Math.abs(m.y - n.y) ? (m.x > n.x ? 'right' : 'left') : (m.y > n.y ? 'down' : 'up');
    const inSides = (n) => new Set([...(n.src ? ['up'] : []), ...nodes.filter((m) => m.out === n).map((m) => sideTo(n, m))]);
    const lamCount = () => nodes.filter((n) => n.type === 'lam').length;
    for (const n of shuffle(nodes.filter((m) => m.type === 'lam'))) {
      if (!nDup || lamCount() < 2) break;
      const busy = inSides(n);
      const sides = shuffle(['left', 'right', 'down'].filter((sd) => sd !== n.outSide && !busy.has(sd)));
      for (const sd of sides) {
        const t = targetOf(n, sd);
        if (t && !reaches(t, n)) { n.type = 'dup'; n.side2 = sd; n.out2 = t; nDup--; break; }
      }
    }

    const canHover = matchMedia('(hover: hover)').matches;
    const stats = (n) => {
      const now = performance.now();
      n.times = (n.times || []).filter((t) => now - t < 5000);
      const rate = (n.times.length / 5).toFixed(1);
      const fill = n.type === 'q' ? ` · ${n.queue.length}/${n.cap} buffered` : n.type === 'w' ? ` · ${n.queue.length} waiting` : '';
      return `${rate}/s · ${n.seen || 0} total${fill}`;
    };
    function showTip(n) {
      Object.assign(tip.style, { left: n.x * s + 'px', top: (n.y - (n === disp ? dh : BOX)) * s - 8 + 'px' });
      const update = () => { tip.textContent = stats(n); };
      update();
      clearInterval(tipTimer);
      tipTimer = setInterval(update, 250);
      tip.classList.add('on');
    }

    function lineage(n) {
      const lit = new Set([n]);

      for (const todo = outs(n); todo.length;) {
        const m = todo.pop();
        if (lit.has(m)) continue;
        lit.add(m); if (m !== disp) todo.push(...outs(m));
      }

      const up = new Set([n]);
      for (let grew = true; grew;) {
        grew = false;
        for (const m of nodes) if (!up.has(m) && outs(m).some((o) => up.has(o))) { up.add(m); grew = true; }
      }
      for (const m of up) lit.add(m);
      for (const m of nodes) {
        m.g.classList.toggle('lit', lit.has(m));
        m.line.classList.toggle('lit', lit.has(m) && !!m.out && (up.has(m) || lit.has(m.out)));
        if (m.line2) m.line2.classList.toggle('lit', lit.has(m) && !!m.out2 && (up.has(m) || lit.has(m.out2)));
        if (m.srcLine) m.srcLine.classList.toggle('lit', up.has(m));
      }
      disp.g.classList.toggle('lit', lit.has(disp));
      bg.classList.add('focus');
    }
    function unfocus() {
      bg.classList.remove('focus');
      for (const e of bg.querySelectorAll('.lit')) e.classList.remove('lit');
    }

    const nodesL = layer('nodes');
    for (const n of nodes) {
      n.line = el('path', { class: 'wire crawl' }, layer('tracks'));
      if (n.type === 'dup') n.line2 = el('path', { class: 'wire crawl' }, layer('tracks'));
      drawLine(n);
      const outer = n.g = div('node', nodesL, [n.x - BOX, n.y - BOX, 2 * BOX, 2 * BOX]);

      const body = n.body = div('body', outer);
      div('box', body);
      n.flash = div('flash', body);
      const vb = `${-BOX} ${-BOX} ${2 * BOX} ${2 * BOX}`;
      const grp = el('svg', { class: 'ico', viewBox: vb }, body);
      if (n.type === 'lam') {
        el('path', { class: 'glyph', d: LAMBDA, transform: `scale(${BOX / 20})` }, grp);
      } else if (n.type === 'w') {
        const g = el('g', { transform: `scale(${BOX / 20})` }, grp);
        el('circle', { class: 'clock', r: 11 }, g);
        n.pie = el('circle', { class: 'pie', r: 5.5, pathLength: 1, transform: 'rotate(-90)' }, g);
        n.hand = el('line', { class: 'hand', x1: 0, y1: 0, x2: 0, y2: -11 }, g);
      } else if (n.type === 'dup') {
        el('path', { class: 'glyph', d: 'M0 10V1M0 1L-7 -8M0 1L7 -8', transform: `scale(${BOX / 20})` }, grp);
      } else {
        el('path', { class: 'glyph', d: 'M7 -9H-6L2 0L-6 9H7', transform: `translate(-3 0) scale(${BOX / 20})` }, grp);
        n.slots = Array.from({ length: n.cap }, (_, k) =>
          el('circle', { class: 'cell', cx: BOX - 7.5, cy: ((n.cap - 1) / 2 - k) * 8, r: 2.8 }, grp));
      }

      n.rot = { down: 0, left: 90, up: 180, right: 270 }[n.outSide];
      n.chev = div('chev', outer);
      el('path', { class: 'out', d: `M-4 ${BOX + 3}L0 ${BOX + 7}L4 ${BOX + 3}` }, el('svg', { class: 'ico', viewBox: vb }, n.chev));
      n.chev.style.transform = `rotate(${n.rot}deg)`;
      if (n.type === 'dup') {
        n.rot2 = { down: 0, left: 90, up: 180, right: 270 }[n.side2];
        n.chev2 = div('chev', outer);
        el('path', { class: 'out', d: `M-4 ${BOX + 3}L0 ${BOX + 7}L4 ${BOX + 3}` }, el('svg', { class: 'ico', viewBox: vb }, n.chev2));
        n.chev2.style.transform = `rotate(${n.rot2}deg)`;
      }

      outer.addEventListener('click', () => {
        let k = 1;
        if (n.type === 'dup') {
          const ok = (k) => [n.rot, n.rot2].every((r) => {
            const t = targetOf(n, SIDE_AT[(r + 90 * k) % 360]);
            return !t || !reaches(t, n);
          });
          while (k < 4 && !ok(k)) k++;
          if (k === 4) return;
          n.rot2 += 90 * k;
          n.chev2.style.transform = `rotate(${n.rot2}deg)`;
          n.side2 = SIDE_AT[n.rot2 % 360];
          n.out2 = targetOf(n, n.side2);
        }
        n.rot += 90 * k;
        n.chev.style.transform = `rotate(${n.rot}deg)`;
        n.outSide = SIDE_AT[n.rot % 360];
        n.out = targetOf(n);
        drawLine(n);
        if (bg.classList.contains('focus')) lineage(n);
      });
      if (canHover) {
        outer.addEventListener('mouseenter', () => { lineage(n); showTip(n); });
        outer.addEventListener('mouseleave', () => { unfocus(); hideTip(); });
      }
    }
    disp.g = div('disp', nodesL, [disp.x - DW, disp.y - DH, 2 * DW, 2 * DH]);
    if (dk < 1) disp.g.style.transform = `scale(${dk})`;
    if (canHover) {
      disp.g.addEventListener('mouseenter', () => bg.classList.add('bright'));
      disp.g.addEventListener('mouseleave', () => bg.classList.remove('bright'));
    }
    const dg = disp.body = div('body', disp.g);
    div('box', dg);
    disp.flash = div('flash', dg);

    const at = {};
    grid.forEach((row, r) => row.forEach((name, c) => { at[name] = [c * TW, r * TH]; }));
    for (let c = 1; c < grid[0].length; c++) div('split', dg, [c * TW, 10, 0, 2 * DH - 20]);
    for (let r = 1; r < grid.length; r++) div('split', dg, [10, r * TH, 2 * DW - 20, 0]);
    const MARKS = ['M-3.5 0a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0', 'M0 -4.4L4.4 3.4H-4.4Z', 'M-3.1 -3.1H3.1V3.1H-3.1Z', 'M0.00 -4.20L1.12 -1.14L4.37 -1.02L1.81 0.99L2.70 4.12L0.00 2.30L-2.70 4.12L-1.81 0.99L-4.37 -1.02L-1.12 -1.14Z'];
    const ui = {};
    const stat = (name, label) => {
      const [x, y] = at[name];
      const c = div('stat', dg, [x, y, TW, TH]);
      div('stat-label', c).textContent = label;
      const v = div('stat-val', c);
      v.textContent = '–';
      return v;
    };

    if (at.rate) {
      const [x, y] = at.rate;
      const c = div('stat', dg, [x, y, TW, TH]);
      div('stat-label', c).textContent = 'throughput';
      const pair = div('stat-pair', c);
      const cell = (cap) => {
        const k = div('', pair);
        const v = div('stat-val', k);
        v.textContent = '–';
        div('stat-cap', k).textContent = cap;
        return v;
      };
      const now = cell('now'), max = cell('max');
      ui.rate = () => {
        const t = performance.now();
        disp.times = (disp.times || []).filter((h) => t - h < 5000);
        now.textContent = (disp.times.length / 5).toFixed(1) + '/s';
        if (hi > -Infinity) max.textContent = hi.toFixed(1) + '/s';
      };
    }
    if (at.shapes) {
      const [ox, oy] = at.shapes;
      const tally = [0, 0, 0, 0];
      const legend = el('svg', { class: 'ico', viewBox: `0 0 ${2 * DW} ${2 * DH}` }, dg);
      const bars = tally.map((_, k) => {
        const x = ox + 30 * (k + 1);
        el('path', { class: 'mark', d: MARKS[k], transform: `translate(${x} ${oy + TH - 10})` }, legend);
        return div('bar', dg, [x - 6, oy + 12, 12, TH - 30]);
      });
      ui.shape = (k) => {
        tally[k]++;
        const top = Math.max(...tally);
        bars.forEach((b, i) => { b.style.transform = `scaleY(${tally[i] / top})`; });
      };
    }
    if (at.total) {
      const [ox, oy] = at.total;
      const total = div('total', dg, [ox, oy, TW, TH - 14]);
      total.textContent = '0';
      const bits = Array.from({ length: 12 }, (_, k) => div('bit', dg, [ox + TW / 2 + (k - 5.5) * 11, oy + TH - 12]));
      ui.total = (v) => {
        total.textContent = v.toLocaleString('en');
        bits.forEach((b, k) => b.classList.toggle('on', ((v % 4096) >> (11 - k)) & 1));
      };
    }
    if (at.latency) {
      const v = stat('latency', 'avg latency');
      let sum = 0, n = 0;
      ui.latency = (ms) => { sum += ms; n++; v.textContent = (sum / n / 1000).toFixed(1) + 's'; };
    }
    if (at.hops) {
      const v = stat('hops', 'avg hops');
      let sum = 0, n = 0;
      ui.hops = (h) => { sum += h; n++; v.textContent = (sum / n).toFixed(1); };
    }
    if (at.load) {
      const v = stat('load', 'moving + held');
      ui.load = (a, b) => { v.textContent = `${a} + ${b}`; };
    }
    if (at.sources) {
      const v = stat('sources', 'arrivals per source');
      v.textContent = '';
      const bars = nodes.filter((n) => n.src).map(() => div('src-bar', v));
      const hits = bars.map(() => 0);
      ui.source = (k) => {
        hits[k]++;
        const top = Math.max(...hits);
        bars.forEach((b, i) => { b.style.transform = `scaleY(${hits[i] / top})`; });
      };
    }

    const plotBox = div('plot', dg, [...at.chart, TW, TH]), series = div('series', plotBox);

    const chart = el('svg', { width: 170, height: 80 }, series);
    const line = el('path', {}, chart);
    const vals = [];
    const dots = Array.from({ length: 8 }, () => el('path', { class: 'dot' }, chart));
    const marks = [];
    const px = (k) => 15 + k * 20;
    let py, lo = Infinity, hi = -Infinity;
    const plot = () => {
      py = (v) => hi > lo ? TH - 12 - (TH - 26) * (v - lo) / (hi - lo) : TH / 2 + 1;
      dots.forEach((d, k) => {
        d.setAttribute('visibility', k < vals.length ? 'visible' : 'hidden');
        if (k < vals.length) { d.setAttribute('d', MARKS[marks[k]]); d.setAttribute('transform', `translate(${px(k)} ${py(vals[k])})`); }
      });
      line.setAttribute('d', vals.map((v, k) => (k ? 'L' : 'M') + px(k) + ' ' + py(v)).join(''));
    };
    plot();

    let slide = null;
    const settle = () => {
      if (!slide) return;
      vals.shift(); marks.shift(); plot();
      slide.cancel(); slide = null;
    };
    const push = (v, mark) => {
      settle();
      lo = Math.min(lo, v); hi = Math.max(hi, v);
      vals.push(v); marks.push(mark); plot();
      if (vals.length < 8) return;
      slide = series.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-20px)' }],
        { duration: 300, easing: 'ease-out', fill: 'forwards' });
      slide.onfinish = settle;
    };

    if (reduce) return;

    const pkts = layer('pkts');

    const shape = (stage) => div('pkt s' + (stage % 4), pkts);

    function travel(stage, x1, y1, x2, y2, done, skip = 0, to = null, hops = 0, m = null) {
      const p = shape(stage);
      const r0 = 0, r1 = stage % 4 === 0 ? 360 * (rnd() < .5 ? 1 : -1) : r0;
      const duration = Math.hypot(x2 - x1, y2 - y1) / (SPEED * L.speed * between(.85, 1.15)) * 1000;
      const a = p.animate([
        { transform: `translate(${x1}px,${y1}px) rotate(${r0}deg)` },
        { transform: `translate(${x2}px,${y2}px) rotate(${r1}deg)` },
      ], { duration });
      a.currentTime = skip * duration;
      if (frozen) a.pause();
      const len = Math.hypot(x2 - x1, y2 - y1) || 1;

      if (to) {
        const edge = (to === disp ? (x1 === x2 ? dh : dw) : BOX) + 6;
        const t = duration * (1 - edge / len) - a.currentTime;
        later(() => { if (my === gen) impact(to, stage, hops, m); }, t);
      }
      a.onfinish = () => { p.remove(); if (my === gen) done(); };
      return p;
    }

    const flash = (n) => n.flash.animate([{ opacity: 0 }, { opacity: .45 }, { opacity: 0 }], { duration: 500 });

    const bump = (n) => n.body.animate([
      { transform: 'scale(1)' },
      { transform: 'scale(1.03)', offset: .08 },
      { transform: 'scale(1)' },
    ], { duration: 350, easing: 'ease-out' });

    const DWELL = 30;
    const MAX_PKTS = 120;
    const MAX_HOPS = 24;

    const impact = (n, stage, hops, m) => {
      if (n !== disp && !(bg.classList.contains('focus') && !n.g.classList.contains('lit'))) { flash(n); bump(n); }
      if (n === disp) {
        disp.seen = (disp.seen || 0) + 1;
        (disp.times ||= []).push(performance.now());
        const now = performance.now();
        disp.times = disp.times.filter((t) => now - t < 5000);
        push(disp.times.length / 5, stage % 4);
        ui.rate?.();
        ui.shape?.(stage % 4);
        ui.total?.(disp.seen);
        ui.hops?.(hops);
        if (m) { ui.latency?.(now - m.born); ui.source?.(m.src); }
      }
    };

    function receive(n, stage, hops = 0, m = null) {
      if (n === disp) return;
      if (hops >= MAX_HOPS) return;
      n.seen = (n.seen || 0) + 1;
      const now = performance.now();
      n.times = (n.times || []).filter((t) => now - t < 5000);
      n.times.push(now);

      if (n.type === 'w') { n.queue.push([stage, hops, m]); return; }
      if (n.type === 'q') {
        n.queue.push([stage, hops, m]);
        showSlots(n);
        if (n.queue.length >= n.cap && !n.flushing) flush(n);
        return;
      }
      later(() => { if (my === gen) emit(n, stage, hops, m); }, DWELL);
    }

    function emit(n, stage, hops, m) {
      const next = n.type === 'lam' ? stage + 1 : stage;

      const send = (side, to) => {
        const [x, y] = end(n, side, to);

        const skip = Math.min(.9, (BOX - 7) / (Math.hypot(x - n.x, y - n.y) || 1));
        travel(next, n.x, n.y, x, y, () => { if (to) receive(to, next, hops + 1, m); }, skip, to, hops + 1, m);
      };
      send(n.outSide, n.out);

      if (n.type === 'dup' && !(n.out2 && reaches(n.out2, n)) && pkts.childElementCount < MAX_PKTS) send(n.side2, n.out2);
    }

    const showSlots = (n) => n.slots.forEach((r, k) => r.classList.toggle('full', k < n.queue.length));

    function flush(n) {
      n.flushing = true;
      later(() => {
        if (my !== gen) return;
        const batch = n.queue.splice(0, n.cap);
        emit(n, ...batch[0]);
        showSlots(n);
        n.flushing = false;
        if (n.queue.length >= n.cap) flush(n);
      }, DWELL);
    }

    for (const n of nodes.filter((m) => m.type === 'w')) {
      const phase = rnd();
      const lap = { duration: n.period, iterations: Infinity };
      for (const a of [
        n.pie.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], lap),
        n.hand.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], lap),
      ]) {
        a.currentTime = phase * n.period;
        if (frozen) a.pause();
      }
      const release = () => {
        if (my !== gen) return;
        if (n.queue.length) {
          const batch = n.queue.splice(0);
          emit(n, ...batch[0]);
        }
        later(release, n.period);
      };
      later(release, (1 - phase) * n.period);
    }

    const statTick = () => {
      if (my !== gen) return;
      ui.rate?.();
      ui.load?.(pkts.childElementCount, nodes.reduce((a, n) => a + (n.queue ? n.queue.length : 0), 0));
      later(statTick, 200);
    };
    later(statTick, 200);

    const wait = () => between(1200, 2800) / influx;
    const srcs = nodes.filter((n) => n.src);
    rescheduleDrops = () => { for (const n of srcs) { cancel(n.timer); n.timer = later(n.drop, wait() * rnd()); } };
    const warmM = () => ({ born: performance.now() - between(500, 3000), src: Math.floor(rnd() * srcs.length) });
    srcs.forEach((n, k) => {
      const drop = n.drop = () => {
        if (my !== gen) return;

        if (!document.hidden) {
          const m = { born: performance.now(), src: k };
          const p = travel(0, n.x, -30, n.x, n.y, () => receive(n, 0, 0, m), 0, n);
          p.animate([{ opacity: 0 }, { opacity: .5 }], { duration: 400 });
        }
        n.timer = later(drop, wait());
      };

      const m0 = { born: performance.now(), src: k };
      travel(0, n.x, -30, n.x, n.y, () => receive(n, 0, 0, m0), between(.3, .9), n);
      n.timer = later(drop, wait());
    });

    for (const n of nodes) n.inStage = 0;
    for (const n of [...nodes].reverse()) {
      n.outStage = n.inStage + (n.type === 'lam' ? 1 : 0);
      if (n.out !== disp) n.out.inStage = Math.max(n.out.inStage, n.outStage);
    }
    for (const n of nodes.filter((n) => n.type === 'q')) {
      n.queue = Array.from({ length: Math.floor(rnd() * n.cap) }, () => [n.inStage, 0, warmM()]);
      showSlots(n);
    }
    for (const n of nodes.filter((n) => n.type === 'w')) n.queue = Array.from({ length: Math.floor(rnd() * 3) }, () => [n.inStage, 0, warmM()]);
    for (const n of nodes) {
      if (rnd() < .7) { const m = warmM(); travel(n.outStage, n.x, n.y, n.out.x, n.out.y, () => receive(n.out, n.outStage, 1, m), between(.1, .9), n.out, 1, m); }
    }
  }

  let lastW = innerWidth, rt;
  addEventListener('resize', () => {
    if (innerWidth === lastW) return;
    lastW = innerWidth;
    clearTimeout(rt);
    rt = setTimeout(build, 250);
  });

  document.addEventListener('click', (e) => {
    if (document.documentElement.classList.contains('menu-open') && !e.target.closest('.burger, .menu-panel, .scheme, .flow, .lvl')) setMenu(false);
  });

  const whenIdle = (f) => ('requestIdleCallback' in window ? requestIdleCallback(f, { timeout: 1500 }) : setTimeout(f, 200));
  document.fonts.ready.then(() => whenIdle(build));

  const sync = () => {
    const off = document.hidden || !document.hasFocus();
    if (off === frozen) return;
    if (off) freeze(); else thaw();
    for (const a of bg.getAnimations({ subtree: true })) {
      if (off && a.playState === 'running') a.pause();
      else if (!off && a.playState === 'paused') a.play();
    }
  };
  document.addEventListener('visibilitychange', sync);
  addEventListener('blur', sync);
  addEventListener('focus', sync);

  const track = (event, props) => { try { window.posthog?.capture(event, props); } catch {} };
  const burger = document.querySelector('.burger');
  const setMenu = (open) => {
    document.documentElement.classList.toggle('menu-open', open);
    burger.setAttribute('aria-expanded', String(open));
  };
  burger.addEventListener('click', () => {
    const open = !document.documentElement.classList.contains('menu-open');
    setMenu(open);
    track(open ? 'menu_opened' : 'menu_closed');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.documentElement.classList.contains('menu-open')) { setMenu(false); burger.focus(); }
  });

  const schemeBtns = document.querySelectorAll('.scheme button');
  const setScheme = (c) => {
    const root = document.documentElement.style;
    for (const o of schemeBtns) {
      const on = o.dataset.scheme === c;
      o.setAttribute('aria-pressed', String(on));
      if (on) { root.setProperty('--scene', c); root.setProperty('--scene-opacity', o.dataset.opacity); bg.style.color = c; }
    }
    stage.style.display = 'none';
    void stage.offsetHeight;
    stage.style.display = '';
  };
  try { const c = localStorage.getItem('pilo-scheme'); if ([...schemeBtns].some((o) => o.dataset.scheme === c)) setScheme(c); } catch {}
  for (const b of schemeBtns) {
    b.addEventListener('click', () => {
      setScheme(b.dataset.scheme);
      track('menu_scheme_changed', { scheme: b.getAttribute('aria-label') });
      try { localStorage.setItem('pilo-scheme', b.dataset.scheme); } catch {}
    });
  }

  const flowBtns = document.querySelectorAll('.flow button'), meter = document.querySelector('.flow .meter');
  const showFlow = () => {
    meter.querySelectorAll('i').forEach((b, k) => b.classList.toggle('on', k <= step));
    meter.setAttribute('aria-label', `Influx ${['low', 'normal', 'high'][step]}`);
    flowBtns[0].disabled = step === 0;
    flowBtns[1].disabled = step === STEPS.length - 1;
  };
  showFlow();
  for (const b of flowBtns) {
    b.addEventListener('click', () => {
      step = Math.min(STEPS.length - 1, Math.max(0, step + Number(b.dataset.step)));
      influx = STEPS[step];
      try { localStorage.setItem(INFLUX_KEY, step); } catch {}
      rescheduleDrops();
      showFlow();
      track('menu_influx_changed', { influx: ['low', 'normal', 'high'][step] });
    });
  }

  const buttons = document.querySelectorAll('.lvl button');
  for (const o of buttons) o.setAttribute('aria-pressed', String(o.dataset.level === level));
  for (const b of buttons) {
    b.addEventListener('click', () => {
      level = b.dataset.level;
      for (const o of buttons) o.setAttribute('aria-pressed', String(o === b));
      try { localStorage.setItem(KEY, level); } catch {}
      track('menu_level_changed', { level });
      seed = (Math.random() * 2 ** 32) >>> 0;
      build();
    });
  }
})();
