// The gusts. The same maths runs here (for the sound) and in shaders.js (for the grass).
const WIND = {
  dir: [0.937, -0.349], speed: 6.6, length: 17,
  // The same smooth noise the shader uses, so both see the same gusts.
  hash(x, y) { const f = v => v - Math.floor(v); let a = f(x * .1031), b = f(y * .1031), c = a; const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; return f((a + b) * c); },
  noise(x, y) { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const h = this.hash; return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; },
  // How hard the wind is blowing at a spot in the field: x to the right, z ahead, metres.
  at(x, z, t) {
    const s = x * this.dir[0] + z * this.dir[1], q = -x * this.dir[1] + z * this.dir[0], N = (a, b) => this.noise(a, b), ss = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
    const tau = (t * this.speed - s) / this.length + (N(s * .15 - t * .5, q * .19) - .5) * .36 + (N(s * .34 - t * .95 + 7, q * .46 + 7) - .5) * .20, n = Math.floor(tau); let out = 0;
    const w = q + (N(s * .13 - t * .25 + 9, q * .11) - .5) * 6 + (N(s * .37 - t * .4 + 17, q * .30 + 17) - .5) * 2.4;
    for (let i = n - 1; i <= n + 1; i++) {
      const f = tau - i - (N(w * .075, i * 5.7) - .5) * .80 - (N(w * .21 + s * .04, i * 3.1 + 40) - .5) * .30;
      const whole = .45 + .61 * ss(.20, .52, N(w * .15 + s * .035, i * 9.1 + 11));
      const amp = .52 + .48 * ss(.15, .75, .5 + .5 * Math.sin(i * 2.399 + w * .06 + 1.9 * Math.sin(i * 1.3)));
      const reach = .18 + .82 * ss(.60, .92, .5 + .5 * Math.sin(i * 2.1 + .6 + w * .05)); // the ones you see hit the foreground sound biggest
      out += amp * whole * (.30 + .70 * reach) * ss(.04, .60, f) * (1 - ss(.88, 1.03, f)) * (1 - out);
    }
    return out;
  },
};

// Sound: nothing is recorded. Filtered noise placed around your head, driven by the same gusts and by the cursor.
function makeSound(ctx, out = ctx.destination) {
  const rate = ctx.sampleRate;
  const noise = (secs, kind) => {
    const n = Math.floor(rate * secs), b = ctx.createBuffer(1, n, rate), fade = Math.floor(rate * .5), raw = new Float32Array(n + fade); let l = 0, p0 = 0, p1 = 0, p2 = 0;
    for (let i = 0; i < raw.length; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'brown') { l = (l + .02 * w) / 1.02; raw[i] = l * 3.5; }
      else if (kind === 'pink') { p0 = .99765 * p0 + w * .099046; p1 = .963 * p1 + w * .2965164; p2 = .57 * p2 + w * 1.0526913; raw[i] = (p0 + p1 + p2 + w * .1848) * .2; }
      else raw[i] = w * .5;
    }
    const d = b.getChannelData(0); d.set(raw.subarray(0, n));
    for (let i = 0; i < fade; i++) { const k = i / fade; d[i] = raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k); } // seamless loop
    return b;
  };
  const bufs = { brown: noise(17, 'brown'), pink: noise(19, 'pink'), white: noise(13, 'white') };
  // Slow random bursts, so leaves crackle and air buffets instead of hissing evenly.
  const bursts = (perSec, up, down) => {
    const n = Math.floor(rate * 9), b = ctx.createBuffer(1, n, rate), d = b.getChannelData(0); let a = 0, g = 0;
    for (let i = 0; i < n; i++) { if (Math.random() < perSec / rate) g = Math.random() ** 2.2; a += (g - a) * (g > a ? up : down); d[i] = a * Math.min(1, i / 4000, (n - i) / 4000); }
    return b;
  };
  const flick = bursts(24, .004, .0006), buffet = bursts(5, .0004, .00012);
  const loop = (buf, r = 1) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = r; s.start(0, Math.random() * buf.duration); return s; };
  const filt = (type, f, q = .7, g = 0) => { const x = ctx.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; x.gain.value = g; return x; };
  const gain = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const chain = (...n) => { for (let i = 1; i < n.length; i++) n[i - 1].connect(n[i]); return n[n.length - 1]; };
  const to = (p, v, k, at) => p.setTargetAtTime(v, at, k);
  const ss = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };

  const master = gain(0), glue = ctx.createDynamicsCompressor();
  glue.threshold.value = -9; glue.ratio.value = 5; glue.attack.value = .006; glue.release.value = .3;
  chain(master, gain(.60), glue, out);

  // A spot in the field heard with two ears: arrival time, ear shadow and level all change with direction.
  // A little plain left/right is mixed in so it still reads as wide on laptop speakers.
  const place = (x, z) => {
    const inn = gain(1), h = ctx.createPanner(), p = ctx.createStereoPanner();
    h.channelCount = 1; h.channelCountMode = 'explicit'; h.panningModel = 'HRTF'; h.rolloffFactor = 0;
    inn.connect(h); chain(h, gain(.95), master); chain(inn, p, gain(.42), master);
    const move = (x, z, at, k = .04) => {
      const r = Math.hypot(x, z) || 1;
      if (at === undefined) { h.positionX.value = x / r; h.positionY.value = -.15; h.positionZ.value = -z / r; p.pan.value = x / r * .95; }
      else { to(h.positionX, x / r, k, at); to(h.positionZ, -z / r, k, at); to(p.pan, x / r * .95, k, at); }
    };
    move(x, z); return { inn, move };
  };

  // Eight patches of grass in a ring around you, each with its own leaves and its own air.
  const ring = [-88, -58, -30, -6, 22, 52, 86, 178].map((deg, i) => {
    const a = deg * Math.PI / 180, R = 6, x = Math.sin(a) * R, z = Math.cos(a) * R, spot = place(x, z), v = 1 + ((i * 37) % 11 - 5) * .022;
    const leaf = gain(0), crackle = gain(.30), top = filt('lowpass', 5000, .5), air = gain(0), band = filt('bandpass', 380, .6);
    chain(loop(flick, v), gain(1.6), crackle.gain);
    chain(loop(bufs.white, v), filt('highpass', 1500, .5), filt('peaking', 3300, .8, 5), top, crackle, leaf, spot.inn);
    chain(loop(bufs.pink, 1 / v), band, air, spot.inn);
    return { x, z, leaf, top, air, band, back: Math.abs(deg) > 120 ? .5 : 1 };
  });

  // Wind on each ear. It comes from the left, so the left ear takes more of it.
  const merge = ctx.createChannelMerger(2); chain(merge, master);
  const ears = [0, 1].map(c => {
    const g = gain(0), flap = gain(.25), low = filt('lowpass', 210, .6);
    chain(loop(buffet, c ? .91 : 1.07), gain(2.6), flap.gain);
    chain(loop(bufs.brown, c ? .96 : 1.05), low, flap, g); g.connect(merge, 0, c); return { g, low };
  });

  // The swish where the cursor touches the field.
  const hand = place(0, 3), swF = filt('bandpass', 1200, .7), sw = gain(0), swC = gain(.45);
  chain(loop(flick, 1.5), gain(1.4), swC.gain); chain(loop(bufs.white, 1.05), swF, swC, sw, hand.inn);

  return {
    master, ring,
    volume(v, secs = 1.2) { to(master.gain, v, secs / 3, ctx.currentTime); },
    // t: scene time. c: the cursor {x, z: metres in the field, near: 0..1, speed: 0..1}
    update(t, c, at = ctx.currentTime) {
      for (const e of ring) {
        const g = WIND.at(e.x, e.z, t), open = ss(.10, .85, g);
        to(e.leaf.gain, (.020 + open ** 1.3 * .28) * e.back, .11, at); to(e.top.frequency, 3400 + open * 6200, .14, at);
        to(e.air.gain, (.065 + open ** 1.3 * .70) * e.back, .17, at); to(e.band.frequency, 230 + open * 480, .2, at);
      }
      ears.forEach((e, i) => { const g = ss(.12, .85, WIND.at(i ? .6 : -.6, 1, t)); to(e.g.gain, (.14 + g * .66) * (i ? .72 : 1), .2, at); to(e.low.frequency, 130 + g * 220, .2, at); });
      const h = Math.min(1, c.speed);
      to(sw.gain, h ** 1.2 * (.5 + 1.5 * c.near), h > .05 ? .05 : .2, at); to(swF.frequency, 650 + h * 1700, .06, at); hand.move(c.x, Math.max(.4, c.z), at);
    },
  };
}
