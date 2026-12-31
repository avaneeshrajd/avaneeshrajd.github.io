// Three generated tracks share one clock, tempo (90 BPM) and chord loop, so crossfades stay on the beat.
const STEP = 60 / 90 / 4, FADE = 24, FAST = 6, LEVEL = .5;
const hz = n => 440 * 2 ** ((n - 69) / 12);
const CHORDS = [[33, 57, 60, 64], [29, 57, 60, 65], [36, 55, 60, 64], [31, 55, 59, 62]];
const NAMES = ['synth', 'ambient', 'epic'];
const TRIM = { synth: 1.1, ambient: .8, epic: .9 };

export function createBgm(ctx) {
  const master = ctx.createGain(), limit = ctx.createDynamicsCompressor();
  master.gain.value = 0;
  limit.threshold.value = -14;
  limit.ratio.value = 8;
  master.connect(limit).connect(ctx.destination);

  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const room = ctx.createConvolver(), ir = ctx.createBuffer(2, ctx.sampleRate * 2.4, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
  }
  room.buffer = ir;
  room.connect(master);

  const tracks = {};
  NAMES.forEach(name => {
    const bus = ctx.createGain(), wet = ctx.createGain(), duck = ctx.createGain(), delay = ctx.createDelay(1), back = ctx.createGain();
    bus.gain.value = 0;
    wet.gain.value = name === 'synth' ? .22 : .5;
    delay.delayTime.value = STEP * 3;
    back.gain.value = .34;
    bus.connect(master);
    bus.connect(wet).connect(room);
    duck.connect(bus);
    delay.connect(back).connect(delay);
    delay.connect(bus);
    tracks[name] = { bus, duck, delay, share: 0, active: false, bars: 0 };
  });

  const tone = (out, type, note, t, len, vol, { cut = 8000, to = cut, attack = .008, release = .08, detune = 0, q = .7 } = {}) => {
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = type;
    o.frequency.value = hz(note);
    o.detune.value = detune;
    f.type = 'lowpass';
    f.Q.value = q;
    f.frequency.setValueAtTime(cut, t);
    f.frequency.linearRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.setValueAtTime(vol, Math.max(t + attack, t + len));
    g.gain.linearRampToValueAtTime(0, Math.max(t + attack, t + len) + release);
    o.connect(f).connect(g);
    [out].flat().forEach(n => g.connect(n));
    o.start(t);
    o.stop(Math.max(t + attack, t + len) + release + .02);
  };
  const drum = (out, from, to, t, len, vol) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + len * .4);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(.0005, t + len);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + len + .02);
  };
  const hiss = (out, type, freq, t, len, vol, rise = false) => {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise;
    s.loop = true;
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (rise) {
      f.frequency.exponentialRampToValueAtTime(freq * 9, t + len);
      g.gain.setValueAtTime(.0005, t);
      g.gain.exponentialRampToValueAtTime(vol, t + len * .94);
      g.gain.linearRampToValueAtTime(0, t + len);
    } else {
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(.0005, t + len);
    }
    s.connect(f).connect(g).connect(out);
    s.start(t);
    s.stop(t + len + .02);
  };

  const score = {
    synth(k, s, bar, t, fresh) {
      const [root, ...ch] = CHORDS[bar % 4], left = (16 - s) * STEP;
      if (s === 0 || fresh) ch.forEach((n, i) => [-9, 9].forEach(d => tone(k.duck, 'sawtooth', n, t, left, .028, { cut: 700, to: 1500, attack: .12, release: .35, detune: d + i })));
      if (s % 4 === 0) {
        drum(k.bus, 130, 42, t, .3, .26);
        k.duck.gain.setValueAtTime(.6, t);
        k.duck.gain.linearRampToValueAtTime(1, t + STEP * 3);
      } else tone(k.bus, 'sawtooth', root + (s % 4 === 3 ? 12 : 0), t, STEP * .7, .15, { cut: 620, to: 180, release: .04, q: 4 });
      if (s % 8 === 4) { hiss(k.bus, 'bandpass', 1700, t, .2, .1); drum(k.bus, 210, 150, t, .14, .06); }
      if (s % 4 === 2) hiss(k.bus, 'highpass', 8000, t, .05, .06);
      if (s % 2 === 0) tone([k.bus, k.delay], 'square', ch[[0, 1, 2, 1][s / 2 % 4]] + 12, t, STEP * .6, .022, { cut: 2400, to: 900 });
      const lead = { 4: { 0: 76, 6: 74, 8: 72 }, 5: { 0: 69, 8: 72 }, 6: { 0: 67, 6: 72, 8: 76 }, 7: { 0: 74, 8: 71 } }[bar % 8]?.[s];
      if (lead) tone([k.bus, k.delay], 'sawtooth', lead, t, STEP * 5, .035, { cut: 2600, to: 1200, attack: .03, release: .2 });
    },
    ambient(k, s, bar, t, fresh) {
      const [root, ...ch] = CHORDS[bar % 4], left = (16 - s) * STEP;
      if (s === 0 || fresh) {
        [[root + 12, .15], [root + 19, .07]].forEach(([n, v]) => tone(k.bus, 'triangle', n, t, left, v, { cut: 420, attack: .7, release: 1.3 }));
        ch.forEach((n, i) => tone(k.bus, 'sine', n, t, left, .042, { attack: .9, release: 1.4, detune: i * 5 - 5 }));
      }
      if (s === 0 || s === 3) drum(k.bus, 74, 44, t, .34, s ? .12 : .2);
      if (s % 8 === 4) tone(k.bus, 'sine', ch[0] + 12, t, STEP, .022, { attack: .05, release: .3 });
      const bell = [[0, 81], [10, 76], [6, 79], [12, 74]][bar % 4];
      if (s === bell[0]) tone([k.bus, k.delay], 'sine', bell[1], t, .06, .045, { release: 1.3 });
    },
    epic(k, s, bar, t, fresh) {
      const [root, ...ch] = CHORDS[bar % 4], left = (16 - s) * STEP, build = Math.min(1, k.bars / 4), full = k.bars >= 4;
      if (s === 0 || fresh) {
        ch.forEach((n, i) => [-7, 7].forEach(d => tone(k.bus, 'sawtooth', n, t, left, .026 + .012 * build, { cut: 420 + 700 * build, to: 800 + 1900 * build, attack: .25, release: .4, detune: d + i })));
        tone(k.bus, 'triangle', root + 12, t, left, .16, { cut: 500, attack: .05, release: .3 });
      }
      if (s % 2 === 0) tone(k.bus, 'sawtooth', root + (s % 8 === 6 ? 31 : 24), t, STEP * .7, .045 + .03 * build, { cut: 700 + 900 * build, to: 350 });
      if (k.bars >= 2 && [0, 6, 8, 14].includes(s)) { drum(k.bus, 105, 40, t, .5, s % 8 ? .24 : .42); hiss(k.bus, 'lowpass', 500, t, .12, .16); }
      if (full && s % 8 === 4) hiss(k.bus, 'bandpass', 1300, t, .3, .2);
      if (k.bars % 4 === 3 && s === 0) hiss(k.bus, 'bandpass', 500, t, left, .13, true);
      if (full && k.bars % 4 === 0 && s === 0) hiss(k.bus, 'highpass', 4500, t, 1.8, .12);
      const rise = [[0, 69], [4, 72], [8, 76], [12, 81]].find(r => r[0] === s);
      if (full && rise) tone([k.bus, k.delay], 'sawtooth', bar % 4 === 3 ? rise[1] - 2 : rise[1], t, STEP * 3.4, .042, { cut: 2000, to: 3400, attack: .04, release: .2 });
    }
  };

  let want = 'synth', goal = null, rate = 1 / FADE, hurry = false, step = 0, next = 0, timer = 0;

  const tick = t => {
    const s = step % 16, bar = Math.floor(step / 16);
    if (goal !== want && (goal === null || hurry || s % 4 === 0)) {
      if (goal === null) tracks[want].share = 1;
      goal = want;
      rate = 1 / (hurry ? FAST : FADE);
      // Only a fast switch (the headset warp) plays the full arrangement; the menu keeps the quiet opening.
      tracks[goal].loud = hurry;
      if (hurry) tracks[goal].bars = Math.max(4, tracks[goal].bars);
    }
    const g = tracks[goal];
    const before = 1 - g.share;
    g.share = Math.min(1, g.share + rate);
    if (g.share > .9999) g.share = 1;
    NAMES.forEach(name => {
      const k = tracks[name];
      if (name !== goal) k.share = before > 0 ? k.share * (1 - g.share) / before : 0;
      k.bus.gain.linearRampToValueAtTime(Math.sqrt(k.share) * TRIM[name], t + STEP);
      if (k.share <= 0) { k.active = false; k.bars = 0; return; }
      const fresh = !k.active;
      k.active = true;
      if (s === 0 && !fresh && (k.loud || k.bars < 1)) k.bars++;
      score[name](k, s, bar, t, fresh);
    });
    hurry = false;
    step++;
  };
  const pump = until => { while (next < until) { tick(next); next += STEP; } };
  const volume = (v, s) => {
    const t = ctx.currentTime;
    master.gain.cancelScheduledValues(t);
    master.gain.setTargetAtTime(v, t, s);
  };

  return {
    pump, master,
    zone(name, fast = false) { if (name === want) return; want = name; hurry = fast; },
    start() {
      if (timer) return;
      next = Math.max(next, ctx.currentTime + .06);
      volume(LEVEL, .5);
      timer = setInterval(() => {
        if (next < ctx.currentTime) next = ctx.currentTime + .03;
        pump(ctx.currentTime + .2);
      }, 40);
    },
    stop() {
      if (!timer) return;
      clearInterval(timer);
      timer = 0;
      volume(0, .12);
    }
  };
}

// Phones play the same three tracks from files. Playback runs on the audio thread, so a busy page cannot make it stutter.
// Each file holds the 8-bar loop with half a second of the neighbouring bars on both sides, which hides the seam.
const LOOP = STEP * 128, PAD = .5;
export function createLoops(ctx) {
  const master = ctx.createGain(), tracks = {};
  master.gain.value = 0;
  master.connect(ctx.destination);
  let want = 'synth', quick = false, on = false, origin = null;

  const load = name => tracks[name] ||= fetch(`assets/music/${name}.mp3`)
    .then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
    .then(data => new Promise((ok, fail) => ctx.decodeAudioData(data, ok, fail)))
    .then(buffer => {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(master);
      return { buffer, gain, source: null };
    })
    .catch(() => { delete tracks[name]; return null; });
  const fade = (param, to, seconds) => {
    const t = ctx.currentTime;
    param.cancelScheduledValues(t);
    param.setTargetAtTime(to, t, seconds / 4);
  };
  const silence = (k, seconds) => {
    if (!k.source) return;
    fade(k.gain.gain, 0, seconds);
    k.source.stop(ctx.currentTime + seconds * 2);
    k.source = null;
  };
  const sync = async () => {
    const name = want, seconds = quick ? .8 : 3, next = await load(name);
    if (!on || name !== want || !next) return;
    Object.entries(tracks).forEach(([other, p]) => { if (other !== name) p.then(k => { if (k && want !== other) silence(k, seconds); }); });
    if (next.source) return;
    const t = ctx.currentTime + .05;
    origin ??= t;
    const source = next.source = ctx.createBufferSource();
    source.buffer = next.buffer;
    source.loop = true;
    source.loopStart = PAD;
    source.loopEnd = PAD + LOOP;
    source.connect(next.gain);
    source.start(t, PAD + (t - origin) % LOOP);
    fade(next.gain.gain, 1, seconds);
  };

  return {
    master,
    zone(name, fast = false) { if (name === want) return; want = name; quick = fast; if (on) sync(); },
    start() {
      if (on) return;
      on = true;
      fade(master.gain, 1, 1);
      sync();
    },
    stop() {
      if (!on) return;
      on = false;
      fade(master.gain, 0, .4);
      Object.values(tracks).forEach(p => p.then(k => { if (k && !on) silence(k, .4); }));
    }
  };
}
