(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = document.documentElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const hero = $('#home');

  /* Boot screen */
  const booted = new Promise(done => {
    const boot = $('#boot'), start = $('#start');
    if (root.classList.contains('booted')) return done();
    const behind = [$('main'), $('.hud'), $('footer'), $('.skip')];
    behind.forEach(e => { e.inert = true; });
    let finished = false;
    boot.style.animation = 'none';
    const finish = () => {
      if (finished) return;
      finished = true;
      try { sessionStorage.setItem('booted', '1'); } catch (e) { /* storage blocked */ }
      removeEventListener('keydown', onKey);
      behind.forEach(e => { e.inert = false; });
      boot.classList.add('out');
      setTimeout(() => root.classList.add('booted'), 450);
      done();
    };
    const onKey = e => { if (['Enter', ' ', 'Escape'].includes(e.key)) { e.preventDefault(); finish(); } };
    addEventListener('keydown', onKey);
    start.addEventListener('click', finish);
    setTimeout(() => {
      if (finished) return;
      start.classList.add('show');
      start.focus({ preventScroll: true });
    }, 1400);
  });

  /* Navigation */
  const nav = $('#nav'), menu = $('.menu');
  const setMenu = open => { nav.classList.toggle('open', open); menu.setAttribute('aria-expanded', open); };
  menu.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
  nav.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && nav.classList.contains('open')) { setMenu(false); menu.focus(); }
  });
  const links = $$('a', nav);
  const spy = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    links.forEach(a => {
      const on = a.hash === '#' + e.target.id;
      a.classList.toggle('on', on);
      on ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current');
    });
  }), { rootMargin: '-45% 0px -50% 0px' });
  $$('main > section').forEach(s => spy.observe(s));

  /* Scroll health bar */
  const hp = $('.health i');
  let ticking = false;
  const progress = () => {
    ticking = false;
    const max = root.scrollHeight - innerHeight;
    hp.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
  };
  const queue = () => { if (!ticking) { ticking = true; requestAnimationFrame(progress); } };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  progress();

  /* Reveal, XP bars and count-up */
  $$('.bar[data-from]').forEach(b => {
    const from = Date.parse(b.dataset.from), to = Date.parse(b.dataset.to);
    b.style.setProperty('--p', Math.max(0, Math.min(1, (Date.now() - from) / (to - from))));
  });
  const count = el => {
    const end = +el.dataset.count, suffix = el.dataset.suffix || '', t0 = performance.now();
    const step = t => {
      const p = Math.min(1, Math.max(0, (t - t0) / 1400));
      el.textContent = Math.round(end * (1 - (1 - p) ** 3)).toLocaleString('en-US') + suffix;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  booted.then(() => {
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      e.target.classList.add('in');
      if (!calm) $$('[data-count]', e.target).forEach(count);
    }), { threshold: .08 });
    $$('.rv').forEach(e => io.observe(e));
  });

  /* Load the icon font only when the skills section is near */
  const iconIO = new IntersectionObserver(es => {
    if (!es.some(e => e.isIntersecting)) return;
    iconIO.disconnect();
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = 'https://cdn.jsdelivr.net/gh/devicons/devicon@v2.16.0/devicon.min.css';
    document.head.append(l);
  }, { rootMargin: '500px' });
  iconIO.observe($('#skills'));

  /* Typing effect */
  if (!calm) booted.then(() => {
    const out = $('#typed'), words = ['Unity Developer', 'VR / AR Engineer', 'Gameplay Programmer'];
    let w = 0, n = words[0].length, erase = true;
    const type = () => {
      n += erase ? -1 : 1;
      out.textContent = words[w].slice(0, n);
      let wait = erase ? 38 : 80;
      if (erase && n === 0) { erase = false; w = (w + 1) % words.length; wait = 300; }
      else if (!erase && n === words[w].length) { erase = true; wait = 1800; }
      setTimeout(type, wait);
    };
    setTimeout(type, 1800);
  });

  /* Project filters */
  const tabs = $$('.tabs button');
  tabs.forEach(b => b.addEventListener('click', () => {
    tabs.forEach(t => t.setAttribute('aria-pressed', t === b));
    $$('.mission').forEach(m => { m.hidden = b.dataset.f !== 'all' && m.dataset.cat !== b.dataset.f; });
    queue();
  }));

  /* Phone reveal */
  $('#phone').addEventListener('click', e => {
    const b = e.currentTarget, a = document.createElement('a');
    a.className = 'btn';
    a.href = 'tel:' + b.dataset.a + b.dataset.b;
    a.textContent = b.dataset.a + ' ' + b.dataset.b;
    b.replaceWith(a);
    a.focus();
  });

  /* Click ripple */
  if (!calm) document.addEventListener('click', e => {
    const b = e.target.closest('.btn');
    if (!b) return;
    const r = b.getBoundingClientRect(), s = document.createElement('span');
    s.className = 'rip';
    s.style.left = (e.detail ? e.clientX - r.left : r.width / 2) + 'px';
    s.style.top = (e.detail ? e.clientY - r.top : r.height / 2) + 'px';
    s.addEventListener('animationend', () => s.remove());
    b.append(s);
  });

  /* Fine pointer effects: tilt, magnetic buttons, parallax, crosshair */
  const mouse = { x: 0, y: 0 };
  if (fine && !calm) {
    // Loaded here so phones, which never use it, do not wait for it.
    const tilt = document.createElement('script');
    tilt.src = 'https://cdn.jsdelivr.net/npm/vanilla-tilt@1.8.1/dist/vanilla-tilt.min.js';
    tilt.addEventListener('load', () => VanillaTilt.init($$('.card'), { max: 5, speed: 600, glare: true, 'max-glare': .22, perspective: 1200 }));
    document.head.append(tilt);

    $$('.btn').forEach(b => {
      b.addEventListener('pointermove', e => {
        const r = b.getBoundingClientRect();
        b.style.setProperty('--tx', (e.clientX - r.left - r.width / 2) * .16 + 'px');
        b.style.setProperty('--ty', (e.clientY - r.top - r.height / 2) * .28 + 'px');
      });
      b.addEventListener('pointerleave', () => { b.style.removeProperty('--tx'); b.style.removeProperty('--ty'); });
    });

    hero.addEventListener('pointermove', e => {
      mouse.x = e.clientX / innerWidth * 2 - 1;
      mouse.y = e.clientY / innerHeight * 2 - 1;
      hero.style.setProperty('--mx', mouse.x.toFixed(3));
      hero.style.setProperty('--my', mouse.y.toFixed(3));
    });

    const make = c => { const d = document.createElement('div'); d.className = c; d.setAttribute('aria-hidden', 'true'); document.body.append(d); return d; };
    const cur = make('cur'), dots = Array.from({ length: 6 }, () => ({ el: make('dot'), x: 0, y: 0 }));
    let cx = 0, cy = 0, live = false, seen = false;
    const trail = () => {
      let px = cx, py = cy, moving = false;
      dots.forEach((d, i) => {
        d.x += (px - d.x) * .42;
        d.y += (py - d.y) * .42;
        if (Math.abs(px - d.x) + Math.abs(py - d.y) > .3) moving = true;
        d.el.style.transform = `translate(${d.x}px,${d.y}px) scale(${1 - i * .12})`;
        px = d.x; py = d.y;
      });
      dots.forEach((d, i) => { d.el.style.opacity = moving ? .7 - i * .1 : 0; });
      live = moving;
      if (moving) requestAnimationFrame(trail);
    };
    addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse') return;
      cx = e.clientX; cy = e.clientY;
      if (!seen) { seen = true; root.classList.add('cursor'); dots.forEach(d => { d.x = cx; d.y = cy; }); }
      cur.style.opacity = 1;
      cur.style.transform = `translate(${cx}px,${cy}px)`;
      cur.classList.toggle('hot', !!e.target.closest?.('a,button'));
      if (!live) { live = true; requestAnimationFrame(trail); }
    }, { passive: true });
    root.addEventListener('pointerleave', () => { cur.style.opacity = 0; });
  }

  /* Starfield */
  {
    const cv = $('#stars'), g = cv.getContext('2d');
    const colors = ['#00f0ff', '#ff2bd6', '#8a5cff', '#e8e6ff'];
    let W, H, raf = 0, last = 0, stars = [];
    const draw = dt => {
      g.clearRect(0, 0, W, H);
      stars.forEach(s => {
        s.y -= s.v * dt;
        if (s.y < -4) { s.y = H + 4; s.x = Math.random() * W; }
        g.globalAlpha = s.a;
        g.fillStyle = s.c;
        g.fillRect(s.x, s.y, s.r, s.r);
      });
    };
    const size = () => {
      const d = Math.min(devicePixelRatio || 1, 1.5);
      W = innerWidth; H = innerHeight;
      cv.width = W * d; cv.height = H * d;
      g.setTransform(d, 0, 0, d, 0, 0);
      const n = Math.min(60, Math.round(W / 16));
      while (stars.length < n) stars.push({
        x: Math.random() * W, y: Math.random() * H, r: 1 + Math.random() * 1.8,
        v: 5 + Math.random() * 16, a: .25 + Math.random() * .6, c: colors[Math.random() * 4 | 0]
      });
      stars.length = n;
      draw(0);
    };
    const loop = t => { draw(Math.min(.05, (t - last) / 1000)); last = t; raf = requestAnimationFrame(loop); };
    const run = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !calm && !root.classList.contains('gl-on')) { last = performance.now(); raf = requestAnimationFrame(loop); }
    };
    size();
    run();
    addEventListener('resize', size);
    document.addEventListener('visibilitychange', run);
    // The 3D scene hides this canvas, so stop drawing it while the scene is on.
    new MutationObserver(run).observe(root, { attributes: true, attributeFilter: ['class'] });
  }

  /* Hero 3D scene */
  const scene3D = async () => {
    const T = await import('https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js');
    const box = $('#scene');
    const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    box.append(renderer.domElement);
    const scene = new T.Scene(), cam = new T.PerspectiveCamera(45, 1, .1, 50), group = new T.Group();
    cam.position.z = 9;
    scene.add(group);
    const add = (geo, color, x, y, z, s) => {
      const o = new T.Group();
      o.add(new T.Mesh(geo, new T.MeshBasicMaterial({ color, transparent: true, opacity: .09, depthWrite: false })));
      o.add(new T.LineSegments(new T.EdgesGeometry(geo, 1), new T.LineBasicMaterial({ color, transparent: true, opacity: .95, blending: T.AdditiveBlending })));
      o.position.set(x, y, z);
      o.userData = { y, s };
      group.add(o);
      return o;
    };
    const items = [
      add(new T.IcosahedronGeometry(1.35, 0), 0x00f0ff, 0, .7, 0, .3),
      add(new T.TorusGeometry(.72, .25, 6, 14), 0xff2bd6, 1.95, 2, -1, .45),
      add(new T.OctahedronGeometry(.68, 0), 0xb6ff3b, -1.9, 2, -.6, .55)
    ];
    const fit = () => {
      const w = box.clientWidth, h = box.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
      group.position.x = Math.tan(Math.PI / 8) * 9 * cam.aspect * .5;
    };
    fit();
    addEventListener('resize', fit);
    let raf = 0;
    const frame = ms => {
      const t = ms / 1000;
      items.forEach((o, i) => {
        o.rotation.set(t * o.userData.s * .6, t * o.userData.s, 0);
        o.position.y = o.userData.y + Math.sin(t * .8 + i * 2) * .16;
      });
      group.rotation.y += (mouse.x * .3 - group.rotation.y) * .05;
      group.rotation.x += (mouse.y * .18 - group.rotation.x) * .05;
      renderer.render(scene, cam);
      raf = requestAnimationFrame(frame);
    };
    new IntersectionObserver(es => {
      cancelAnimationFrame(raf);
      if (es[es.length - 1].isIntersecting) raf = requestAnimationFrame(frame);
    }).observe(hero);
  };
  if (!calm && fine && innerWidth >= 900 && !$('#gl')) booted.then(() => {
    const go = () => scene3D().catch(() => { /* scene is decorative */ });
    window.requestIdleCallback ? requestIdleCallback(go, { timeout: 2000 }) : setTimeout(go, 600);
  });

  /* Konami code */
  const confetti = () => {
    const cv = document.createElement('canvas'), g = cv.getContext('2d');
    cv.className = 'confetti';
    cv.width = innerWidth; cv.height = innerHeight;
    document.body.append(cv);
    const colors = ['#00f0ff', '#ff2bd6', '#8a5cff', '#b6ff3b', '#ffb800'];
    const bits = Array.from({ length: 160 }, (_, i) => ({
      x: cv.width / 2, y: cv.height * .6, vx: (Math.random() - .5) * 1100, vy: -350 - Math.random() * 850,
      r: Math.random() * 6, s: 6 + Math.random() * 8, c: colors[i % 5]
    }));
    const t0 = performance.now();
    let last = t0;
    const step = t => {
      const dt = Math.min(.04, Math.max(0, (t - last) / 1000)), life = (t - t0) / 3800;
      last = t;
      if (life >= 1) return cv.remove();
      g.clearRect(0, 0, cv.width, cv.height);
      g.globalAlpha = Math.min(1, (1 - life) * 3);
      bits.forEach(b => {
        b.vy += 1000 * dt; b.vx *= .99;
        b.x += b.vx * dt; b.y += b.vy * dt; b.r += 6 * dt;
        g.save();
        g.translate(b.x, b.y);
        g.rotate(b.r);
        g.fillStyle = b.c;
        g.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2);
        g.restore();
      });
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  const code = 'ArrowUp ArrowUp ArrowDown ArrowDown ArrowLeft ArrowRight ArrowLeft ArrowRight b a';
  const toast = $('#toast');
  let keys = [], hide;
  addEventListener('keydown', e => {
    keys = [...keys, e.key.length === 1 ? e.key.toLowerCase() : e.key].slice(-10);
    if (keys.join(' ') !== code) return;
    keys = [];
    toast.textContent = 'CHEAT ACTIVATED: +9999 XP';
    toast.classList.add('show');
    clearTimeout(hide);
    hide = setTimeout(() => toast.classList.remove('show'), 4000);
    if (!calm) confetti();
  });
})();
