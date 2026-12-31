import { createBgm, createLoops } from './bgm.js';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement;
const LEVELS = [['home', 'Home'], ['about', 'Player Card'], ['skills', 'Skill Tree'], ['missions', 'Missions'], ['quests', 'Quest Log'], ['achievements', 'Achievements'], ['contact', 'Contact']];
const RESUME = 'assets/Avaneesh_Raj_Dubey_Resume.pdf';
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
const osCalm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = {
  get(k, d) { try { const v = localStorage.getItem('ard-' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('ard-' + k, JSON.stringify(v)); } catch { /* storage blocked */ } }
};
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => { if (v !== null && v !== undefined) e.setAttribute(k, v); });
  e.append(...kids.filter(k => k !== null && k !== undefined));
  return e;
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

const hasGL = (() => {
  try {
    const g = document.createElement('canvas').getContext('webgl2');
    g?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!g;
  } catch { return false; }
})();
const autoLite = !fine || innerWidth < 800 || (navigator.hardwareConcurrency || 8) < 4 || (navigator.deviceMemory || 8) < 4 || !hasGL || osCalm;
const state = { fx: store.get('fx', null), calm: store.get('calm', osCalm), sound: store.get('sound', true), music: store.get('music', true) };
const isLite = () => state.fx ? state.fx === 'lite' : autoLite;
const plain = () => isLite() || state.calm;

/* ---------- Audio ---------- */
let actx;
const wake = () => {
  if (!state.sound) return;
  try { actx ||= new AudioContext({ latencyHint: autoLite ? 'playback' : 'interactive' }); actx.resume().then(music); } catch { /* audio unavailable */ }
};
const SOUNDS = {
  hover: [[880, 0, .04, 'sine', .025]], click: [[330, 0, .06, 'square', .035], [660, .05, .07, 'square', .03]],
  level: [[523, 0, .1, 'square', .04], [659, .1, .1, 'square', .04], [784, .2, .1, 'square', .04], [1047, .3, .22, 'square', .04]],
  travel: [[120, 0, .5, 'sawtooth', .04, 900]], coin: [[988, 0, .08, 'square', .04], [1319, .08, .25, 'square', .04]]
};
const play = name => {
  if (!state.sound || !actx || actx.state !== 'running') return;
  SOUNDS[name].forEach(([f, at, len, type, vol, to]) => {
    const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + at;
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(.0001, t + len);
    o.connect(g).connect(actx.destination);
    o.start(t);
    o.stop(t + len);
  });
};
let bgm = null, place = 'home', warping = false;
const TRACK = { home: 'synth', missions: 'synth' };
const music = () => {
  const on = state.sound && state.music && !document.hidden && actx?.state === 'running';
  if (!on) return bgm?.stop();
  bgm ||= autoLite ? createLoops(actx) : createBgm(actx);
  bgm.zone(warping ? 'epic' : TRACK[place] || 'ambient', warping);
  bgm.start();
};
document.addEventListener('visibilitychange', music);
// Browsers differ on which event counts as the first interaction, so listen to all of them until audio runs.
['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'].forEach(n => addEventListener(n, () => { if (actx?.state !== 'running') wake(); }, true));
if (fine) document.addEventListener('pointerover', e => {
  const b = e.target.closest?.('a,button');
  if (b && !b.contains(e.relatedTarget)) play('hover');
});
document.addEventListener('click', e => { if (e.target.closest('a,button')) play('click'); });

/* ---------- Toasts and dialogs ---------- */
const toast = (title, text) => {
  const t = el('div', { class: 'ach' }, el('b', {}, title), el('span', {}, text));
  $('#toasts').append(t);
  setTimeout(() => t.remove(), 4500);
};
const got = new Set(store.get('ach', []));
const achieve = (id, title, text) => {
  if (got.has(id)) return;
  got.add(id);
  store.set('ach', [...got]);
  toast('ACHIEVEMENT: ' + title, text);
  play('level');
};
const dlg = $('#dlg'), settings = $('#settings');
[dlg, settings].forEach(d => d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) d.close(); }));
const openDlg = (kicker, title, ...body) => {
  $('.px', dlg).textContent = kicker;
  $('h2', dlg).textContent = title;
  $('.dlg-body', dlg).replaceChildren(...body);
  dlg.showModal();
  dlg.scrollTop = 0;
  syncClips();
};

/* ---------- XP, coins, minimap ---------- */
const seen = new Set(store.get('seen', []).filter(id => LEVELS.some(l => l[0] === id)));
const coins = new Set(store.get('coins', []));
const drawHud = () => {
  $('#lvl').textContent = 'LVL ' + Math.max(1, seen.size);
  $('#xp').style.transform = `scaleX(${seen.size / LEVELS.length})`;
  $('#coins').textContent = `◉ ${coins.size}/5`;
  $('#coins').setAttribute('aria-label', `Coins ${coins.size} of 5`);
  $$('#minimap a').forEach(a => a.classList.toggle('seen', seen.has(a.hash.slice(1))));
};
const map = $('#minimap');
LEVELS.forEach(([id, name]) => map.append(el('a', { href: '#' + id, 'aria-label': name, title: name })));
const spy = new IntersectionObserver(es => es.forEach(e => {
  if (!e.isIntersecting) return;
  const id = place = root.dataset.zone = e.target.id;
  music();
  $$('a', map).forEach(a => a.classList.toggle('on', a.hash === '#' + id));
  if (!seen.has(id)) {
    seen.add(id);
    store.set('seen', [...seen]);
    if (seen.size > 1) play('level');
    drawHud();
  }
  if (id === 'contact') achieve('hire', 'Hire Me!', 'Opened Contact');
  if (seen.size === LEVELS.length) achieve('explorer', 'Explorer', 'Visited all sections');
}), { rootMargin: '-45% 0px -50% 0px' });
// Lite mode pauses the looping animations of sections that are off screen.
const near = new IntersectionObserver(es => es.forEach(e => e.target.classList.toggle('away', !e.isIntersecting)), { rootMargin: '100px' });
LEVELS.forEach(([id]) => near.observe(document.getElementById(id)));
const watch = () => { spy.disconnect(); LEVELS.forEach(([id]) => spy.observe(document.getElementById(id))); };

const secret = () => coins.size < 5
  ? openDlg('INVENTORY', `Coins ${coins.size}/5`, el('p', {}, 'Coins are hidden between the sections. Collect all 5 to unlock a secret message.'))
  : openDlg('SECRET UNLOCKED', 'All 5 coins found', el('p', {}, 'You check every corner, just like a good playtester. Thanks for exploring. Your reward is my resume. Let\'s build something together!'),
    el('a', { class: 'btn', href: RESUME, download: '' }, 'Collect Resume'));
$('#coins').addEventListener('click', secret);
['about', 'skills', 'missions', 'quests', 'achievements'].forEach((id, i) => {
  if (coins.has(id)) return;
  const c = el('button', { class: 'coin', type: 'button', 'aria-label': 'Hidden coin', style: `left:${[82, 12, 64, 34, 91][i]}%` });
  c.addEventListener('click', () => {
    coins.add(id);
    store.set('coins', [...coins]);
    c.remove();
    drawHud();
    play('coin');
    coins.size === 5 ? secret() : toast('COIN COLLECTED', `${coins.size}/5 found`);
  });
  document.getElementById(id).append(c);
});
document.addEventListener('click', e => {
  if (e.target.closest(`a[href="${RESUME}"]`)) achieve('resume', 'Resume Collected', 'Clicked resume');
});

/* ---------- Section transitions ---------- */
const wipe = $('#wipe'), tiles = $('.tiles', wipe), card = $('.lvl-card', wipe);
for (let i = 0; i < 96; i++) tiles.append(el('i', { style: `--t:${(Math.random() * 150 | 0)}ms` }));
const topOf = id => id === 'home' ? 0 : document.getElementById(id).getBoundingClientRect().top + scrollY - 84;
const jump = y => scrollTo({ top: y, behavior: 'instant' });
const arrive = id => {
  const s = document.getElementById(id);
  s.tabIndex = -1;
  s.focus({ preventScroll: true });
  if (location.hash !== '#' + id) history.pushState(null, '', '#' + id);
};
let trip = null;
const travel = async id => {
  if (trip) return trip.skip();
  let release;
  const skipped = new Promise(r => { release = r; }), me = { off: false, skip() { me.off = true; release(); } };
  const pause = ms => me.off ? null : Promise.race([sleep(ms), skipped]);
  trip = me;
  const n = LEVELS.findIndex(l => l[0] === id), text = `LEVEL 0${n + 1} - ${LEVELS[n][1].toUpperCase()}`;
  let k = 0;
  card.textContent = card.dataset.text = '';
  const typing = setInterval(() => { card.textContent = card.dataset.text = text.slice(0, k += 2); if (k >= text.length) clearInterval(typing); }, 20);
  wipe.classList.add('on');
  play('travel');
  await pause(280);
  const y = topOf(id), from = scrollY;
  jump(y + Math.sign(from - y) * Math.min(160, Math.abs(from - y)));
  $('#main').classList.add('shake');
  await pause(200);
  clearInterval(typing);
  wipe.classList.remove('on');
  me.off ? jump(topOf(id)) : scrollTo({ top: topOf(id), behavior: 'smooth' });
  arrive(id);
  await pause(220);
  $('#main').classList.remove('shake');
  trip = null;
};
wipe.addEventListener('click', () => trip?.skip());
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || a.matches('.skip') || e.metaKey || e.ctrlKey || e.shiftKey || plain()) return;
  const id = a.hash.slice(1);
  if (!LEVELS.some(l => l[0] === id)) return;
  e.preventDefault();
  travel(id);
});

let gl = null;
$('#enter').addEventListener('click', async () => {
  if (warping || trip) return;
  if (!gl || plain()) {
    if (!plain()) return travel('about');
    scrollTo({ top: topOf('about'), behavior: state.calm ? 'instant' : 'smooth' });
    return arrive('about');
  }
  warping = true;
  music();
  root.classList.add('warping');
  play('travel');
  await Promise.race([gl.warp(), sleep(2600)]);
  jump(topOf('about'));
  arrive('about');
  root.classList.add('flash');
  root.classList.remove('warping');
  await sleep(600);
  root.classList.remove('flash');
  warping = false;
  music();
});

/* ---------- Skills ---------- */
const DESC = {
  'unity 6': 'Real-time engine for games and XR apps.', 'c#': 'Main scripting language for Unity.', 'urp': 'Universal Render Pipeline, scalable rendering for mobile and standalone VR.',
  'built-in render pipeline': 'Unity\'s classic general-purpose renderer.', 'animator': 'State-machine driven animation for characters and objects.', 'ugui': 'Canvas-based UI system for menus and HUDs.',
  'unity profiler': 'CPU, GPU and memory analysis for finding bottlenecks.', 'addressables': 'Asset loading by address, for leaner memory and builds.', 'game kit controller': 'Character, vehicle and combat framework for Unity.',
  'xr interaction toolkit': 'Grab, poke, ray and locomotion interactions for XR.', 'xr hands': 'Hand-tracking joint data and gestures.', 'openxr': 'Cross-vendor standard for XR runtimes.',
  'meta quest': 'Standalone VR headset platform.', 'ar foundation': 'Cross-platform AR layer for Unity.', 'arcore': 'Google\'s motion tracking and AR for Android.', 'vuforia': 'Image Target and Object Target tracking.', 'immersal sdk': 'Visual positioning and spatial mapping.',
  'lod': 'Lower-detail meshes at a distance.', 'occlusion culling': 'Skips rendering of hidden geometry.', 'draw-call batching': 'Groups meshes to cut CPU render cost.', 'single-pass instanced stereo rendering': 'Draws both eyes in a single instanced pass.', 'profiling': 'Measure first, then optimize.',
  'c++': 'Compiled language for performance-critical code.', 'python': 'Scripting, tools and automation.', 'c': 'Low-level programming fundamentals.', 'html': 'Structure of the web.', 'css': 'Styling and motion for the web.',
  'git (github/gitlab)': 'Version control and team collaboration.', 'sourcetree': 'Visual Git client.', 'vs code': 'Lightweight code editor.', 'jetbrains rider': 'C# IDE with deep Unity support.',
  'claude code': 'Agentic coding in the terminal.', 'unity mcp': 'Connects AI assistants to the Unity Editor.', 'blender mcp': 'Creates 3D models in Blender with an AI assistant.', 'tencent hy 3d global': 'Turns photos into 3D models with AI.', 'unity yaml': 'Text format of Unity scenes and prefabs, which AI tools can read and edit.', 'google gemini': 'AI assistant from Google.', 'google flow': 'AI video creation tool from Google.', 'mixamo animations': 'Ready-made character animations and auto-rigging.', 'codex': 'AI coding agent.', 'chatgpt': 'AI assistant for research and problem solving.', 'github copilot': 'AI code completion in the editor.'
};
const HEX = ['#ff6b76', '#3fe0c5', '#ffd9a8', '#ff9d6b', '#8fd3ff', '#f4efe4'];
const chips = [];
const skills = $$('#skills .tree .panel').flatMap((p, g) => $$('li', p).map(li => {
  const name = li.textContent.trim();
  chips.push(li);
  return { name, group: $('h3', p).textContent.trim(), color: HEX[g], desc: DESC[name.toLowerCase()] || '' };
}));
const orbInfo = el('p', { class: 'orb-info', role: 'status' }), orbHint = 'Hover or tap a skill to read about it. Pick a group above to focus it.';
orbInfo.textContent = orbHint;
$('#skills .sec-h').after(el('div', { id: 'orbs' }), orbInfo);
document.body.append(el('div', { id: 'skill-pop', 'aria-hidden': 'true' }));
const showSkill = (i, pinned) => {
  const s = skills[i];
  if (s) $('#skill-pop').replaceChildren(el('b', { style: `color:${s.color}` }, s.name), el('span', {}, s.desc));
  orbInfo.replaceChildren(...s ? [el('b', { style: `color:${s.color}` }, (pinned ? '◆ ' : '') + s.name), ` ${s.desc}`] : [orbHint]);
};
chips.forEach((li, i) => {
  li.tabIndex = 0;
  li.setAttribute('aria-description', skills[i].desc);
  const on = () => gl?.focusSkill(i), off = () => gl?.focusSkill(-1);
  li.addEventListener('pointerenter', on);
  li.addEventListener('pointerleave', off);
  li.addEventListener('focus', on);
  li.addEventListener('blur', off);
});

const roster = el('div', { class: 'roster', role: 'group', 'aria-label': 'Pick a skill group' });
$$('#skills .tree .panel').forEach((p, i) => {
  const b = el('button', { type: 'button', 'aria-pressed': 'false' }, $('h3 .ic', p).cloneNode(true), el('span', {}, $('h3', p).textContent.trim()));
  b.addEventListener('click', () => {
    const on = b.getAttribute('aria-pressed') !== 'true';
    $$('button', roster).forEach(x => x.setAttribute('aria-pressed', on && x === b));
    $$('#skills .tree .panel').forEach(x => x.classList.toggle('locked', on && x === p));
    gl?.focusGroup(on ? i : -1);
  });
  roster.append(b);
});
$('#orbs').before(roster);

/* ---------- Quest map and compass ---------- */
const quests = $$('.line > li'), strip = el('div', {});
for (let i = -12; i <= 36; i++) {
  const d = ((i * 15) % 360 + 360) % 360, n = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[d];
  strip.append(el('span', { class: n ? 'n' : null }, n || String(d)));
}
const mapIn = el('div', { class: 'map-in' });
mapIn.innerHTML = `<svg viewBox="0 0 300 300" aria-hidden="true"><rect width="300" height="300" fill="#2f6f86"/>
<path d="M18 60Q40 8 110 22T226 20Q292 40 284 120T276 240Q240 296 160 282T40 262Q4 200 18 60Z" fill="#8f9a56"/>
<path d="M60 70Q90 44 130 66T150 130Q110 160 78 134T60 70ZM180 190Q220 166 250 196T226 252Q186 262 180 190Z" fill="#6d7c3c"/>
<path d="M196 58Q226 44 244 70T222 112Q192 108 196 58Z" fill="#b3a467"/>
<path d="M0 176Q60 160 104 186T190 160T300 150" fill="none" stroke="#2f6f86" stroke-width="9"/>
<path d="M44 252L96 206L150 150L214 92L262 54M96 206L206 224M150 150L70 96" fill="none" stroke="#d9cfa2" stroke-width="3"/>
<g fill="#d9d2b8" stroke="#5f4630">${[[88, 198], [104, 212], [84, 212], [208, 84], [222, 98], [226, 80], [60, 90], [76, 104], [204, 218], [216, 232]].map(([x, y]) => `<rect x="${x}" y="${y}" width="9" height="7"/>`).join('')}</g>
<path d="M75 0V300M150 0V300M225 0V300M0 75H300M0 150H300M0 225H300" stroke="#10140a" stroke-opacity=".35"/>
<path d="M0 262L300 22" stroke="#fff" stroke-width="2" stroke-dasharray="9 7"/>
<circle cx="172" cy="138" r="46" fill="none" stroke="#fff" stroke-width="2.5"/>
<circle id="zone" cx="164" cy="144" r="190" fill="none" stroke="#3f9cff" stroke-width="5"/></svg>`;
const pins = quests.map((q, i) => {
  const [x, y] = [[70, 34], [48, 62], [24, 82]][i], b = el('button', { type: 'button', style: `left:${x}%;top:${y}%`, 'aria-label': 'Go to ' + $('h3', q).textContent }, String(quests.length - i));
  b.addEventListener('click', () => q.scrollIntoView({ block: 'center', behavior: state.calm ? 'instant' : 'smooth' }));
  mapIn.append(b);
  return b;
});
const field = el('div', { class: 'field' });
$('.line').before(el('div', { class: 'compass', 'aria-hidden': 'true' }, strip), field);
field.append($('.line'), el('div', { class: 'map', role: 'group', 'aria-label': 'Quest map' }, mapIn));
const zone = $('#zone');
const scout = () => {
  const r = $('#quests').getBoundingClientRect();
  if (r.bottom < 0 || r.top > innerHeight) return;
  const p = Math.min(1, Math.max(0, (innerHeight * .7 - r.top) / r.height));
  strip.style.transform = `translateX(${-32 - 64 * (12 + p * 22)}px)`;
  zone.setAttribute('r', (190 - 136 * p).toFixed(1));
  let best = 0, d = 1e9;
  quests.forEach((q, i) => { const b = q.getBoundingClientRect(), k = Math.abs((b.top + b.bottom) / 2 - innerHeight / 2); if (k < d) { d = k; best = i; } });
  quests.forEach((q, i) => { q.classList.toggle('live', i === best); pins[i].classList.toggle('live', i === best); });
};
addEventListener('scroll', () => requestAnimationFrame(scout), { passive: true });
scout();

/* ---------- Mission cartridges ---------- */
const games = $$('.mission').map((m, i) => {
  const txt = s => $(s, m)?.textContent.trim() || '', shot = $('.shot', m), a = $('a.btn', m);
  return {
    m, num: '0' + (i + 1), cat: txt('.px'), title: txt('h3'), sub: txt('.sub'), badge: txt('.badge'), style: shot.getAttribute('style'),
    pts: $$('.pts li', m).map(x => x.textContent), tags: $$('.tags li', m).map(x => x.textContent),
    href: a.href, store: a.textContent.trim(), logo: $('.logo', m)?.getAttribute('src'), clip: m.dataset.clip
  };
});
const logoOf = g => {
  const num = () => el('span', { class: 'num', 'aria-hidden': 'true' }, g.num);
  if (!g.logo) return num();
  const i = el('img', { class: 'cart-logo', src: g.logo, alt: g.title + ' logo', width: 160, height: 160, loading: 'lazy', draggable: 'false' });
  i.addEventListener('error', () => i.replaceWith(num()));
  return i;
};
// Card clips are decorative and get their sources only when the deck is near; the briefing has a version with controls.
const clipOf = (g, controls) => {
  const v = el('video', { class: 'clip', loop: '', playsinline: '', preload: 'none', width: 1280, height: 720 });
  v.muted = true;
  if (controls) {
    v.controls = true;
    v.poster = `${g.clip}.jpg`;
    v.src = `${g.clip}.mp4`;
    v.setAttribute('aria-label', g.title + ' gameplay clip, no sound');
  } else v.setAttribute('aria-hidden', 'true');
  return v;
};
const artOf = g => {
  if (!g.clip) return el('div', { class: 'cart-art' }, logoOf(g));
  g.video = clipOf(g, false);
  return el('div', { class: 'cart-art has-clip' }, g.video, logoOf(g));
};
const list = (cls, items) => el('ul', { class: cls }, ...items.map(t => el('li', {}, t)));
const storeLink = g => el('a', { class: 'btn', href: g.href, target: '_blank', rel: 'noopener' }, g.store);
const brief = g => {
  const role = g.badge.startsWith('Role:') ? g.badge.slice(5).trim() : '';
  const row = (k, ...v) => el('section', { class: 'row' }, el('h3', {}, k), ...v);
  openDlg('MISSION BRIEFING ' + g.num, g.title, ...[
    g.clip ? clipOf(g, true) : el('div', { class: 'brief-top', style: g.style }, logoOf(g)),
    row('Objective', el('p', {}, g.sub)),
    role ? row('Role', el('p', {}, role)) : null,
    g.badge && !role ? row(g.badge.startsWith('Client') ? 'Contract' : 'Status', el('p', {}, g.badge)) : null,
    g.tags.length ? row('Loadout', list('tags', g.tags)) : null,
    row('Results', list('pts', g.pts)), storeLink(g)
  ].filter(Boolean));
};
const deck = el('div', { id: 'deck', role: 'group', 'aria-roledescription': 'carousel', 'aria-label': 'Projects. Arrow keys browse, Enter opens the briefing, F flips.', tabindex: '0' });
games.forEach(g => {
  g.back = el('div', { class: 'face back' }, el('p', { class: 'px' }, 'LOADOUT'), el('h3', {}, g.title), g.tags.length ? list('tags', g.tags) : el('p', {}, g.pts[0]), g.badge ? el('p', { class: 'badge' }, g.badge) : null, storeLink(g));
  g.el = el('div', { class: 'cart', style: g.style }, el('div', { class: 'cart-in' },
    el('div', { class: 'face front' }, artOf(g), el('p', { class: 'px' }, g.cat), el('h3', {}, g.title), el('p', { class: 'sub' }, g.sub), el('i', { class: 'foil' })), g.back));
  g.el.addEventListener('pointermove', e => {
    const r = g.el.getBoundingClientRect();
    g.el.style.setProperty('--fx', ((e.clientX - r.left) / r.width * 100).toFixed(1) + '%');
    g.el.style.setProperty('--fy', ((e.clientY - r.top) / r.height * 100).toFixed(1) + '%');
  });
  deck.append(g.el);
});
const btn = (text, name, f) => { const b = el('button', { type: 'button', 'aria-label': name }, text); b.addEventListener('click', f); return b; };
const nowPlaying = el('p', { class: 'sr', 'aria-live': 'polite' });
let live = games, cur = 0, flipped = false, deckSeen = false;
const syncClips = () => games.forEach(g => {
  const v = g.video;
  if (!v) return;
  const on = deckSeen && live[cur] === g && !flipped && !state.calm && !dlg.open && !navigator.connection?.saveData;
  if (!on) return v.pause();
  if (!v.src) v.src = `${g.clip}.mp4`;
  v.play().catch(() => { /* the poster stays visible */ });
});
new IntersectionObserver((es, io) => {
  if (!es.some(e => e.isIntersecting)) return;
  io.disconnect();
  games.forEach(g => { if (g.video) g.video.poster = `${g.clip}.jpg`; });
}, { rootMargin: '600px' }).observe(deck);
new IntersectionObserver(es => { deckSeen = es[es.length - 1].isIntersecting; syncClips(); }, { threshold: .25 }).observe(deck);
dlg.addEventListener('close', () => { $$('video', dlg).forEach(v => v.pause()); syncClips(); });
const layout = () => {
  games.forEach(g => { g.el.hidden = !live.includes(g); });
  live.forEach((g, i) => {
    const o = i - cur, side = Math.abs(o), me = !o;
    g.el.style.transform = `translate(-50%,0) translateX(${Math.sign(o) * (side ? 34 + side * 34 : 0)}%) translateZ(${-side * 170}px) rotateY(${-Math.sign(o) * Math.min(side * 34, 50)}deg)`;
    g.el.style.zIndex = 20 - side;
    g.el.style.opacity = side > 2 ? 0 : 1 - side * .28;
    g.el.classList.toggle('now', me);
    g.el.classList.toggle('flip', me && flipped);
    g.el.setAttribute('aria-hidden', !me);
    g.back.inert = !(me && flipped);
  });
  syncClips();
  nowPlaying.textContent = live[cur] ? `${live[cur].title}, ${cur + 1} of ${live.length}` : '';
};
const step = d => { cur = (cur + d + live.length) % live.length; flipped = false; layout(); };
const flip = () => { flipped = !flipped; layout(); };
$('.missions').after(el('div', { id: 'deck-wrap' }, deck, nowPlaying, el('div', { class: 'deck-ctl' },
  btn('◀', 'Previous project', () => step(-1)), btn('FLIP', 'Flip cartridge', flip), btn('BRIEFING', 'Open mission briefing', () => brief(live[cur])), btn('▶', 'Next project', () => step(1)))));
$('.tabs').addEventListener('click', e => {
  if (!e.target.closest('button')) return;
  live = games.filter(g => !g.m.hidden);
  cur = 0;
  flipped = false;
  layout();
});
deck.addEventListener('keydown', e => {
  if (e.target !== deck) return;
  const act = { ArrowLeft: () => step(-1), ArrowRight: () => step(1), Enter: () => brief(live[cur]), f: flip, F: flip }[e.key];
  if (act) { e.preventDefault(); act(); }
});
let downX = null, moved = 0;
deck.addEventListener('pointerdown', e => { downX = e.clientX; moved = 0; });
addEventListener('pointerup', e => {
  if (downX === null) return;
  moved = e.clientX - downX;
  downX = null;
  if (Math.abs(moved) > 45) step(moved > 0 ? -1 : 1);
});
addEventListener('pointercancel', () => { downX = null; });
deck.addEventListener('click', e => {
  if (Math.abs(moved) > 8) return e.preventDefault();
  if (e.target.closest('a')) return;
  const i = live.findIndex(g => g.el.contains(e.target));
  if (i < 0) return;
  if (i === cur) return brief(live[cur]);
  cur = i;
  flipped = false;
  layout();
});
layout();

/* ---------- Hotspots ---------- */
const hots = $('#hots');
const closeHots = () => $$('button', hots).forEach(b => b.setAttribute('aria-expanded', 'false'));
hots.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const open = b.getAttribute('aria-expanded') !== 'true';
  closeHots();
  b.setAttribute('aria-expanded', open);
});
addEventListener('keydown', e => { if (e.key === 'Escape') closeHots(); });
document.addEventListener('click', e => { if (!e.target.closest('#hots')) closeHots(); });

/* ---------- Laser cursor ---------- */
if (fine) {
  const cv = el('canvas', { id: 'laser', 'aria-hidden': 'true' }), g = cv.getContext('2d');
  document.body.append(cv);
  const fit = () => { cv.width = innerWidth; cv.height = innerHeight; };
  fit();
  addEventListener('resize', fit);
  let pts = [], busy = false;
  const draw = t => {
    pts = pts.filter(p => t - p.t < 220);
    g.clearRect(0, 0, cv.width, cv.height);
    g.lineCap = 'round';
    for (let i = 1; i < pts.length; i++) {
      const k = Math.max(0, 1 - (t - pts[i].t) / 220);
      [[9, .16, '#ff2bd6'], [2.5, .95, '#00f0ff']].forEach(([w, a, c]) => {
        g.globalAlpha = a * k;
        g.lineWidth = w * k + .5;
        g.strokeStyle = c;
        g.beginPath();
        g.moveTo(pts[i - 1].x, pts[i - 1].y);
        g.lineTo(pts[i].x, pts[i].y);
        g.stroke();
      });
    }
    busy = pts.length > 0;
    if (busy) requestAnimationFrame(draw);
  };
  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || plain()) return;
    pts.push({ x: e.clientX, y: e.clientY, t: performance.now() });
    if (!busy) { busy = true; requestAnimationFrame(draw); }
  }, { passive: true });
}

/* ---------- Gyro ---------- */
const gyro = $('#gyro');
let gyroOn = false, zero = null;
gyro.hidden = fine || !('DeviceOrientationEvent' in window);
const tilt = e => {
  if (e.gamma === null) return;
  zero ??= e.beta;
  gl?.look(e.gamma / 28, (e.beta - zero) / 28);
};
gyro.addEventListener('click', async () => {
  if (!gyroOn && DeviceOrientationEvent.requestPermission) {
    const ok = await DeviceOrientationEvent.requestPermission().catch(() => 'denied');
    if (ok !== 'granted') return toast('TILT TO LOOK', 'Motion permission was denied');
  }
  gyroOn = !gyroOn;
  zero = null;
  gyro.setAttribute('aria-pressed', gyroOn);
  gyroOn ? addEventListener('deviceorientation', tilt) : removeEventListener('deviceorientation', tilt);
  if (!gyroOn) gl?.look(0, 0);
});

/* ---------- Platform picker ---------- */
const picks = $$('.dev-pick button');
const markDevice = i => picks.forEach((b, k) => b.setAttribute('aria-pressed', k === i));
picks.forEach((b, i) => b.addEventListener('click', () => { closeHots(); gl?.setDevice(i); }));

/* ---------- Modes ---------- */
let token = 0, glKey = '';
const stopGL = () => {
  token++;
  root.classList.remove('gl-on');
  if (!gl) return;
  gl.dispose();
  gl = null;
  const old = $('#gl');
  old.replaceWith(old.cloneNode());
};
const startGL = async () => {
  const mine = ++token;
  try {
    const { createScene } = await import('./scene3d.js');
    const made = await createScene({
      canvas: $('#gl'), lite: isLite(), calm: state.calm, alive: () => mine === token, skills, hots, onSkill: showSkill, onDevice: markDevice,
      onExplode: () => achieve('engineer', 'Headset Engineer', 'Used the explode view')
    });
    if (mine !== token) return made.dispose();
    gl = made;
    markDevice(0);
    $('#gl').addEventListener('webglcontextlost', () => { if (gl === made) stopGL(); });
    root.classList.add('gl-on');
  } catch { root.classList.remove('gl-on'); }
};
const apply = () => {
  const { calm, sound } = state;
  Object.entries({ calm, game: true, lite: isLite() }).forEach(([c, on]) => root.classList.toggle(c, on));
  $('#mute').setAttribute('aria-pressed', sound);
  $('#mute').textContent = sound ? '♪' : '✕♪';
  $('#mute').setAttribute('aria-label', sound ? 'Mute sound' : 'Turn sound on');
  $('#s-sound').checked = sound;
  $('#s-calm').checked = calm;
  $('#s-music').checked = state.music;
  syncClips();
  music();
  $(`input[name=fx][value=${isLite() ? 'lite' : 'ultra'}]`).checked = true;
  const k = !hasGL ? '' : `gl-${isLite()}-${calm}`;
  if (k !== glKey) { glKey = k; stopGL(); if (k) startGL(); }
};
const set = (k, v) => { state[k] = v; store.set(k, v); if (k === 'sound') wake(); apply(); };
$('#s-sound').addEventListener('change', e => set('sound', e.target.checked));
$('#s-music').addEventListener('change', e => set('music', e.target.checked));
$('#s-calm').addEventListener('change', e => set('calm', e.target.checked));
$$('input[name=fx]').forEach(r => r.addEventListener('change', () => set('fx', r.value)));
$('#mute').addEventListener('click', () => set('sound', !state.sound));
$('#cfg').addEventListener('click', () => settings.showModal());

/* ---------- Start ---------- */
// The 3D scene loads behind the boot screen, so it is ready when the visitor clicks START.
apply();
drawHud();
await new Promise(done => {
  const check = () => root.classList.contains('booted') && (mo.disconnect(), done());
  const mo = new MutationObserver(check);
  mo.observe(root, { attributes: true, attributeFilter: ['class'] });
  check();
});
watch();
// Plays right away where the browser allows it; otherwise the first click or key press starts it.
wake();
