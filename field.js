(() => {
  const canvas = document.getElementById('c'), btn = document.getElementById('snd'), Q = new URLSearchParams(location.search);
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) { document.getElementById('no').style.display = 'grid'; btn.hidden = true; return; }

  const program = (vs, fs) => {
    const p = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    return { p, u };
  };
  const P = {
    wind: program(GLSL.quad, GLSL.wind), air: program(GLSL.quad, GLSL.air), grass: program(GLSL.quad, GLSL.grass), sky: program(GLSL.quad.replace('0.,1.);}', '1.,1.);}'), GLSL.sky),
    canopy: program(GLSL.canopyV, GLSL.canopyF), blade: program(GLSL.bladeV, GLSL.bladeF), petal: program(GLSL.petalV, GLSL.petalF),
    tuft: program(GLSL.quad, GLSL.tuft), blend: program(GLSL.quad, GLSL.blend), post: program(GLSL.quad, GLSL.post),
  };

  const target = (w, h) => {
    const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    return { t, f, w, h, free() { gl.deleteTexture(t); gl.deleteFramebuffer(f); } };
  };

  // Camera: still, as in the original. 45 degrees tall, looking slightly down.
  const cam = { eye: 1.62, T: .4142, A: 16 / 9, s: 0, c: 1 };
  const setCam = a => { cam.A = a; cam.T = .4142 * Math.min(1.5, Math.max(1, (1.777 / a) ** .4)); const ph = Math.atan(.24 * cam.T); cam.s = Math.sin(ph); cam.c = Math.cos(ph); };
  const ss = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
  const terrain = (x, z) => { const k = Math.max(z, 0) / 85; return (4.1 - .043 * x) * k ** 1.6 * (1 - ss(.92, 1.7, k)) + .10 * Math.sin(x * .35 + z * .21) * ss(4, 20, z) * (1 - .6 * ss(50, 85, z)); };
  // Where a point on screen (0..1) meets the field, `up` metres above the soil.
  const pick = (fx, fy, up, A = cam.A, T = cam.T) => {
    const X = (fx * 2 - 1) * A * T, Y = (1 - fy * 2) * T, dy = Y * cam.c - cam.s, dz = Y * cam.s + cam.c;
    let a = .5, prev = .5;
    for (; a < 95; a *= 1.04) { if (cam.eye + dy * a < terrain(X * a, dz * a) + up) break; prev = a; }
    if (a >= 95) return null;
    for (let i = 0; i < 12; i++) { const m = (prev + a) / 2; if (cam.eye + dy * m < terrain(X * m, dz * m) + up) a = m; else prev = m; }
    return [X * a, dz * a];
  };

  // Planting
  let seed = 7; const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const mesh = (data, sizes, div) => {
    const vao = gl.createVertexArray(), b = gl.createBuffer(), stride = sizes.reduce((a, c) => a + c) * 4; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    let o = 0; sizes.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, o); gl.vertexAttribDivisor(i, div); o += n * 4; });
    gl.bindVertexArray(null); return { vao, n: data.length * 4 / stride };
  };
  const strands = (n, z0, z1, pow, seg, len, wid) => {
    const d = new Float32Array(n * 8);
    for (let i = 0; i < n; i++) {
      const z = z0 * (z1 / z0) ** (rnd() ** pow), x = (rnd() * 2 - 1) * 1.22 * (z + 1.5);
      const tuft = .5 + .25 * Math.sin(x * 5.1 + z * 2.3) + .25 * Math.sin(x * 2.2 - z * 6.7 + 1.3), tall = .35 + rnd() * .4 + tuft * .3; d.set([x, z, len * (.55 + .5 * tall), wid * (.6 + .8 * rnd()), rnd(), rnd(), rnd(), 0], i * 8);
    }
    return { ...mesh(d, [4, 4], 1), seg };
  };
  setCam(16 / 9);
  const lods = [strands(40000, .95, 10, .8, 8, .96, .0185), strands(84000, 9, 32, .85, 4, .86, .0125), strands(84000, 28, 98, .85, 2, .84, .015)];

  // Flower patches, placed where they sit in the original frame: x, y, half width, heads, share of violet
  const patches = [[.115, .498, .066, 260, .25], [.165, .515, .03, 24, .6], [.215, .570, .070, 420, .10], [.305, .582, .035, 60, .85], [.065, .402, .032, 60, .4], [.165, .425, .02, 12, .3], [.325, .465, .032, 70, .5], [.40, .52, .035, 50, .35], [.44, .55, .03, 40, .3], [.54, .585, .022, 48, .15], [.47, .62, .02, 12, .4], [.52, .635, .02, 10, .3],
    [.285, .73, .055, 20, .05], [.24, .725, .02, 8, .05], [.36, .725, .025, 13, .2], [.29, .83, .022, 13, .05], [.145, .80, .01, 4, .05], [.19, .805, .015, 5, .1], [.42, .78, .025, 9, .15], [.45, .835, .022, 8, .1], [.34, .81, .02, 8, .15], [.53, .915, .008, 5, 0], [.545, .835, .012, 5, .1], [.235, .93, .015, 6, .05], [.395, .93, .022, 6, .2], [.2, .67, .02, 9, .1], [.10, .63, .012, 3, .2], [.625, .665, .01, 3, .1], [.668, .64, .005, 1, 0], [.70, .665, .005, 1, .2], [.95, .842, .014, 4, .6], [.56, .68, .012, 5, 1], [.52, .905, .02, 4, 1], [.35, .86, .02, 4, .9], [.39, .70, .01, 4, .1], [.065, .597, .01, 2, 0]];
  const stems = [], petals = [];
  for (const [fx, fy, hw, n, vio] of patches) for (let i = 0; i < n; i++) {
    const a = rnd() * 6.283, r = Math.sqrt(rnd()) * (rnd() < .12 ? 1.5 : 1), q = pick(fx + Math.cos(a) * r * hw, fy + Math.sin(a) * r * hw * (hw > .05 ? .30 : .42), .78, 16 / 9, .4142); if (!q) continue;
    const [x, z] = q, L = .80 + rnd() * .16, r1 = rnd(), r2 = rnd(), r3 = rnd(), side = Math.cos(a) * r, v = rnd() < vio + side * .22 ? .65 + .35 * rnd() : .22 * rnd();
    stems.push(x, z, L, .0065, r1, r2, r3, 1);
    if (z < 14) for (let k = 0; k < 5; k++) stems.push(x + (rnd() - .5) * .04, z + (rnd() - .5) * .04, L * (.35 + .5 * rnd()), .017 + .012 * rnd(), rnd(), rnd(), rnd(), 2);
    const m = z < 6 ? 13 : z < 14 ? 8 : 5, R = (z < 6 ? .017 : .024) + .020 * rnd();
    for (let k = 0; k < m; k++) { const b = rnd() * 6.283, c = Math.sqrt((k + .3) / m); petals.push(x, z, L, (z < 6 ? .0064 : .0082) + .0046 * rnd(), Math.cos(b) * c * R, (1 - c * c) * R * .42 - c * c * R * .22 + (rnd() - .5) * .008, Math.sin(b) * c * R, v, r1, r2, r3, rnd()); }
  }
  // Seed stalks, mostly right of centre
  for (let i = 0; i < 210; i++) { const z = 1.7 * (14 / 1.7) ** rnd(), x = (rnd() ** .75 * 1.5 - .45) * .8 * (z + 1.5); stems.push(x, z, .92 + .2 * rnd(), .0042, rnd(), rnd() * .7, rnd(), 3); }
  const stem = { ...mesh(new Float32Array(stems), [4, 4], 1), seg: 9 }, petal = mesh(new Float32Array(petals), [4, 4, 4], 1);

  const GX = 260, GY = 300, grid = new Float32Array((GX + 1) * (GY + 1) * 2), idx = new Uint32Array(GX * GY * 6);
  for (let y = 0, k = 0; y <= GY; y++) for (let x = 0; x <= GX; x++) { grid[k++] = x / GX; grid[k++] = y / GY; }
  for (let y = GY - 1, k = 0; y >= 0; y--) for (let x = 0; x < GX; x++) { const a = y * (GX + 1) + x, b = a + GX + 1; idx[k++] = a; idx[k++] = b; idx[k++] = a + 1; idx[k++] = a + 1; idx[k++] = b; idx[k++] = b + 1; }
  const canopy = mesh(grid, [2], 0); gl.bindVertexArray(canopy.vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  const empty = gl.createVertexArray();

  let air = [target(256, 256), target(256, 256)], lawn = [target(400, 440), target(400, 440)];
  const wind = target(400, 440);
  let W = 0, H = 0, ms, hist, solved, scale = +Q.get('scale') || 1, fresh = true;
  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2), cap = Math.min(1, Math.sqrt(2.1e6 / (innerWidth * innerHeight * dpr * dpr)));
    const w = Math.max(2, Math.round(innerWidth * dpr * cap * scale)), h = Math.max(2, Math.round(innerHeight * dpr * cap * scale));
    if (w === W && h === H) return; W = canvas.width = w; H = canvas.height = h; setCam(w / h);
    if (ms) { gl.deleteFramebuffer(ms.f); gl.deleteRenderbuffer(ms.c); gl.deleteRenderbuffer(ms.d); hist.forEach(t => t.free()); gl.deleteTexture(solved.t); gl.deleteFramebuffer(solved.f); }
    ms = { f: gl.createFramebuffer(), c: gl.createRenderbuffer(), d: gl.createRenderbuffer() }; const n = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms.f);
    gl.bindRenderbuffer(gl.RENDERBUFFER, ms.c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.RGBA8, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, ms.c);
    gl.bindRenderbuffer(gl.RENDERBUFFER, ms.d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, ms.d);
    const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); solved = { t, f };
    hist = [target(w, h), target(w, h)]; fresh = true;
  };

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const hand = { x: .5, y: .5, seen: false, last: null, v: [0, 0], r: 1, speed: 0, near: 0, at: 0 };
  let time = +(Q.get('t') ?? 46), jit = [0, 0];
  const use = (p, dt) => {
    gl.useProgram(p.p); const u = p.u;
    if (u.uT) gl.uniform1f(u.uT, time); if (u.uA) gl.uniform1f(u.uA, cam.A); if (u.uCam) gl.uniform4f(u.uCam, cam.eye, cam.s, cam.c, cam.T);
    if (u.uJit) gl.uniform2f(u.uJit, jit[0], jit[1]); if (u.uDt) gl.uniform1f(u.uDt, dt); if (u.uPx) gl.uniform1f(u.uPx, 2 * cam.T / H);
    return u;
  };
  const bind = (loc, i, t) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, i); };
  const full = t => { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.f : null); gl.viewport(0, 0, t ? t.w ?? W : W, t ? t.h ?? H : H); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); };

  const simulate = dt => {
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    // The cursor drags air along the ground under it.
    let seg = [0, 0, 0, 0], push = [0, 0]; hand.speed *= Math.exp(-dt * 9);
    const p = hand.seen && pick(hand.x, hand.y, .55);
    if (p) {
      if (hand.last) {
        const dx = p[0] - hand.last[0], dz = p[1] - hand.last[1], z = p[1], sp = Math.hypot(dx, dz) / dt, scr = sp / (z + 1.5);
        if (sp > .05 && Math.hypot(dx, dz) < 3 + z) {
          const k = Math.min(1, scr / 1.5) ** .8 * (9.5 + Math.min(5, z * .15)) / sp; push = [dx / dt * k, dz / dt * k]; seg = [...hand.last, ...p];
          hand.speed = Math.max(hand.speed, Math.min(1, scr / 2.6)); hand.near = 1 - ss(3, 40, z);
        }
      }
      hand.r = .40 + p[1] * .105; hand.last = p;
    } else hand.last = null;
    use(P.wind, dt); full(wind);
    let u = use(P.air, dt); bind(u.uM, 0, air[0].t); bind(u.uG, 1, wind.t); gl.uniform4f(u.uSeg, ...seg); gl.uniform3f(u.uHand, push[0], push[1], hand.r); full(air[1]); air.reverse();
    for (let i = 0; i < 2; i++) { u = use(P.grass, dt / 2); bind(u.uS, 0, lawn[0].t); bind(u.uM, 1, air[0].t); bind(u.uG, 2, wind.t); gl.uniform1f(u.uCalm, calm.matches ? .35 : 1); full(lawn[1]); lawn.reverse(); }
  };

  // Where the grass grows thick or thin never changes, so work it out once.
  const tufts = target(512, 512); use(P.tuft, 0); full(tufts);

  const hal = (i, b) => { let f = 1, r = 0; while (i) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
  let frame = 0;
  const draw = dt => {
    frame++; jit = [(hal(frame % 8 + 1, 2) - .5) * 1.0 / W, (hal(frame % 8 + 1, 3) - .5) * 1.0 / H];
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms.f); gl.viewport(0, 0, W, H); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    let u = use(P.blade); bind(u.uS, 0, lawn[0].t); bind(u.uG, 1, wind.t); bind(u.uN, 2, tufts.t);
    for (const l of [lods[0], stem, lods[1], lods[2]]) { gl.uniform1i(u.uSeg, l.seg); gl.bindVertexArray(l.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, l.seg * 2 + 2, l.n); }
    u = use(P.petal); bind(u.uS, 0, lawn[0].t); bind(u.uG, 1, wind.t); gl.bindVertexArray(petal.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, petal.n);
    u = use(P.canopy); bind(u.uS, 0, lawn[0].t); bind(u.uG, 1, wind.t); bind(u.uN, 2, tufts.t); gl.bindVertexArray(canopy.vao); gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_INT, 0);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); use(P.sky); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); // last, so it only fills what the hill leaves open
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, solved.f); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    u = use(P.blend); bind(u.uC, 0, solved.t); bind(u.uH, 1, hist[0].t); gl.uniform1f(u.uK, fresh ? 1 : 1 - Math.exp(-dt * 48)); full(hist[1]); hist.reverse(); fresh = false;
    u = use(P.post); bind(u.uC, 0, hist[0].t); gl.uniform2f(u.uR, W, H); full(null);
  };

  // Pointer
  let idle; const awake = () => { document.body.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => document.body.classList.add('idle'), 1800); };
  const move = e => { hand.x = e.clientX / innerWidth; hand.y = e.clientY / innerHeight; hand.seen = true; awake(); };
  addEventListener('pointermove', move); addEventListener('pointerdown', e => { hand.last = null; move(e); });
  addEventListener('pointerup', e => { if (e.pointerType === 'touch') hand.seen = false; }); document.addEventListener('pointerleave', () => { hand.seen = false; });

  // Sound: browsers only allow it after a click or a touch
  let ctx, sound, on = false; const hint = matchMedia('(hover: none)').matches ? 'Tap anywhere for sound' : 'Click anywhere for sound';
  const label = () => { const live = on && ctx.state === 'running'; btn.textContent = live ? 'Sound on' : on || !ctx ? hint : 'Sound off'; btn.setAttribute('aria-pressed', live); document.body.classList.toggle('on', live); };
  const toggle = v => {
    on = v; if (on && !ctx) { ctx = new (window.AudioContext || window.webkitAudioContext)(); sound = makeSound(ctx); ctx.onstatechange = label; }
    if (on) { ctx.resume(); sound.volume(.9, 2.6); } else sound?.volume(0, .5);
    label();
  };
  const start = () => { if (!ctx) toggle(true); else if (on && ctx.state !== 'running') ctx.resume(); };
  label();
  btn.addEventListener('click', e => { e.stopPropagation(); if (on && ctx.state !== 'running') ctx.resume(); else toggle(!on); });
  canvas.addEventListener('click', start); canvas.addEventListener('touchend', start, { passive: true }); // a drag counts too

  let dirty = false; resize(); addEventListener('resize', () => { dirty = true; });
  for (let i = 0; i < 180; i++) { simulate(1 / 60); time += 1 / 60; } // let the grass settle into the wind first

  const step = dt => { time += dt; simulate(dt); };
  window.hillside = { step(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) { step(dt); draw(dt); } gl.finish(); }, get time() { return time; }, set time(t) { time = t; }, hand, get size() { return [W, H, scale]; }, get counts() { return { blades: lods.map(l => l.n), stems: stem.n, petals: petal.n }; }, err: () => gl.getError() };
  if (Q.has('hold')) { draw(1 / 60); return; }

  let then = performance.now(), slow = 0, seen = 0, tick = 0;
  const loop = now => {
    const raw = (now - then) / 1000, dt = Math.min(1 / 24, Math.max(1 / 240, raw)); then = now;
    if (dirty) { dirty = false; resize(); } // resizing wipes the canvas, so only ever do it right before drawing
    step(dt); draw(dt);
    if (sound && on && now - tick > 45) { tick = now; sound.update(time, { x: hand.last ? hand.last[0] : 0, z: hand.last ? hand.last[1] : 3, near: hand.near, speed: hand.speed }); }
    if (++seen > (raw > .05 ? 12 : 60) && raw < 1) { slow += raw > .0215 ? Math.min(8, Math.floor(raw / .0215)) : -1; slow = Math.max(0, slow); if (slow > 45 && scale > .55) { scale *= .86; slow = 0; seen = 0; dirty = true; } }
    requestAnimationFrame(loop);
  };
  document.addEventListener('visibilitychange', () => { then = performance.now(); if (ctx && on) document.hidden ? ctx.suspend() : ctx.resume(); });
  awake(); requestAnimationFrame(loop);
})();
