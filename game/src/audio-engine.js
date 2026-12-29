import { clips } from './audio-clips.js';

// Два атласа вместо запроса на каждый шаг. У меню отдельный трек, который
// освобождаем после перехода в мир, чтобы не держать в памяти стерео PCM.
const levels = { music: 58, world: 66, effects: 80 };
const S = {
  played: {},
  levels,
  loaded: {},
  menu: true,
  active: 0,
  depth: 0,
  zone: 'menu',
  context: 'idle',
  errors: [],
};
export { S as soundState };
let ctx,
  store,
  on = true,
  master,
  echo,
  foley,
  transition = 0;
const buses = {},
  loops = {},
  recent = {},
  loading = {};
const random = (a, b) => a + Math.random() * (b - a);
const level = (bus) => levels[bus] / 100;
const gain = (parent, amount = 1) => {
  const v = ctx.createGain();
  v.gain.value = amount;
  v.connect(parent);
  return v;
};
function pan(parent) {
  if (!ctx.createStereoPanner) return parent;
  const node = ctx.createStereoPanner();
  node.connect(parent);
  return node;
}
function clearLoop(key, seconds) {
  const old = loops[key];
  if (!old) return;
  delete loops[key];
  old.volume.gain.setTargetAtTime(0, ctx.currentTime, seconds / 6);
  old.src.stop(ctx.currentTime + seconds);
}
function loop(key, buffer, parent, start, duration) {
  const volume = gain(parent, 0),
    stereo = pan(volume);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  src.loopStart = start;
  src.loopEnd = start + duration;
  src.connect(stereo);
  src.start(0, start);
  return (loops[key] = { src, volume, stereo });
}
function load(key) {
  if (loading[key] || S.loaded[key]) return;
  loading[key] = fetch(new URL('../assets/sound/' + key + '.mp3', import.meta.url))
    .then((r) => {
      if (!r.ok) throw Error(String(r.status));
      return r.arrayBuffer();
    })
    .then((data) => ctx.decodeAudioData(data))
    .then((buffer) => {
      if (key === 'dawn') {
        if (!S.menu) return;
        loop('music', buffer, buses.music, 0, buffer.duration).volume.gain.setTargetAtTime(0.72, ctx.currentTime, 0.25);
      } else if (key === 'foley') foley = buffer;
      else {
        if (S.menu) return;
        for (const n of ['wind', 'deep', 'stream', 'fall', 'aura']) loop(n, buffer, buses.world, ...clips[n][0]);
      }
      S.loaded[key] = true;
    })
    .catch((err) => {
      S.errors.push(key + ' ' + err.message);
      console.warn('Звук', key, err);
    })
    .finally(() => {
      delete loading[key];
    });
}
function prepare() {
  load('foley');
  load(S.menu ? 'dawn' : 'world');
}
export function setTitleMusic(enabled) {
  if (S.menu === enabled) return;
  S.menu = enabled;
  S.zone = enabled ? 'menu' : 'world';
  if (!ctx) return;
  if (enabled) {
    for (const key of Object.keys(loops)) clearLoop(key, 1.44);
    S.loaded.world = false;
    setReverb(0);
  } else {
    clearLoop('music', 1.8);
    S.loaded.dawn = false;
  }
  if (on) prepare();
}
export function setLoop(name, vol, position = 0, tc = 0.46) {
  const l = loops[name];
  if (!l) return;
  l.volume.gain.setTargetAtTime(vol, ctx.currentTime, tc);
  l.stereo.pan?.setTargetAtTime(position, ctx.currentTime, 0.25);
}
// Треск огня: шум с редкими щелчками, собираем сами при первом пожаре
export function fireSound(vol) {
  if (!ctx || S.menu || (!loops.fire && !vol)) return;
  if (!loops.fire) {
    const n = ctx.sampleRate * 3, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    let low = 0, pop = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      low += (w - low) * 0.05;
      if (Math.random() < 14 / ctx.sampleRate) pop = 0.35 + Math.random() * 0.6;
      pop *= 0.994;
      // края сводим к нулю, чтобы стык не щёлкал
      d[i] = (low * 1.5 + w * pop * 0.55) * Math.min(1, i / 2000, (n - i) / 2000);
    }
    loop('fire', buf, buses.effects, 0, 3);
  }
  setLoop('fire', vol, 0, 0.15);
}
// Выстрел кристального автомата: короткий звонкий щелчок, тон быстро падает
let zapBuf = null, zapAt = 0;
export function zapSound(vol) {
  if (!ctx || S.menu || !audible() || vol <= 0.01 || ctx.currentTime - zapAt < 0.03) return;
  if (!zapBuf) {
    const R = ctx.sampleRate, n = Math.floor(R * 0.16), d = (zapBuf = ctx.createBuffer(1, n, R)).getChannelData(0);
    let a = 0, low = 0;
    for (let i = 0; i < n; i++) {
      const t = i / R, w = Math.random() * 2 - 1;
      a += (Math.PI * 2 * (170 + 1500 * Math.exp(-t * 42))) / R; low += (w - low) * 0.25;
      d[i] = (Math.sin(a) * 0.55 * Math.exp(-t * 26) + Math.sin(a * 2.02) * 0.18 * Math.exp(-t * 40) + low * 0.9 * Math.exp(-t * 70)) * Math.min(1, i / 40, (n - i) / 400);
    }
  }
  zapAt = ctx.currentTime;
  const src = ctx.createBufferSource(), amp = gain(buses.effects, vol);
  src.buffer = zapBuf; src.playbackRate.value = random(0.94, 1.07);
  src.connect(amp); src.onended = () => { src.disconnect(); amp.disconnect(); };
  src.start();
}
// Ветер в ушах, пока летишь на планере: мягкий шум с порывами
export function glideSound(vol) {
  if (!ctx || S.menu || (!loops.glide && !vol)) return;
  if (!loops.glide) {
    const n = ctx.sampleRate * 4, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    let a = 0, b = 0;
    for (let i = 0; i < n; i++) {
      const gust = 0.75 + 0.25 * Math.sin((i / n) * Math.PI * 6);
      a += (Math.random() * 2 - 1 - a) * 0.09; b += (a - b) * 0.09;
      d[i] = (b * 2.6 + a * 0.35) * gust * Math.min(1, i / 3000, (n - i) / 3000);
    }
    loop('glide', buf, buses.effects, 0, 4);
  }
  setLoop('glide', vol, 0, 0.3);
}
export function setReverb(amount) {
  echo.gain.setTargetAtTime(amount, ctx.currentTime, 0.44);
}
export const soundOn = () => on;
export const audible = () => !!ctx && ctx.state === 'running' && on && !document.hidden;
export const audioTime = () => ctx.currentTime;

function resume() {
  // Состояние не проверяем: если игру свернули и тут же открыли, контекст ещё «running», но уже засыпает.
  if (ctx && on && !document.hidden) ctx.resume().catch(() => {});
}
function sleep() {
  if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {});
}
// После сворачивания звук иногда числится включённым, а его часы стоят: тогда звуки копятся и молчат. Перезапускаем.
let clockT = 0;
function checkClock() {
  clearTimeout(clockT);
  clockT = setTimeout(() => {
    if (!audible()) return;
    const t = ctx.currentTime;
    clockT = setTimeout(() => { if (audible() && ctx.currentTime === t) ctx.suspend().then(resume).catch(() => {}); }, 700);
  }, 800);
}
export function initSound(st) {
  store = st;
  on = store.get('bezdna.snd', '1') !== '0';
  for (const key of Object.keys(levels)) {
    const v = Number(store.get('bezdna.volume.' + key, levels[key]));
    if (Number.isFinite(v)) levels[key] = Math.max(0, Math.min(100, v));
  }
  for (const ev of ['pointerdown', 'keydown', 'touchend'])
    addEventListener(ev, unlockSound, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) sleep(); else { resume(); checkClock(); } });
  addEventListener('pagehide', sleep);
  addEventListener('pageshow', resume);
  // Android WebView разрешает старт сразу. Браузер может оставить контекст
  // приостановленным до первого касания, в том числе в старых сохранениях.
  if (on) unlockSound();
}
export function setSoundOn(value) {
  on = !!value;
  store?.set('bezdna.snd', on ? '1' : '0');
  clearTimeout(transition);
  if (!ctx) {
    if (on) unlockSound();
    return;
  }
  master.gain.setTargetAtTime(on ? 0.95 : 0, ctx.currentTime, 0.026);
  if (on) {
    resume();
    prepare();
  } else transition = setTimeout(sleep, 180);
}
export function setVolume(key, value) {
  if (!Object.hasOwn(levels, key) || !Number.isFinite(value)) return;
  levels[key] = Math.max(0, Math.min(100, Math.round(value)));
  store?.set('bezdna.volume.' + key, String(levels[key]));
  if (buses[key]) buses[key].gain.setTargetAtTime(level(key), ctx.currentTime, 0.028);
}
export function unlockSound() {
  if (!on) return;
  if (ctx) {
    resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  try {
    ctx = new AC({ latencyHint: 'interactive' });
  } catch {
    return;
  }
  ctx.onstatechange = () => {
    S.context = ctx.state;
  };
  S.context = ctx.state;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -10;
  limiter.knee.value = 9;
  limiter.ratio.value = 5;
  limiter.attack.value = 0.004;
  limiter.release.value = 0.15;
  limiter.connect(ctx.destination);
  master = gain(limiter, 0.95);
  for (const key of Object.keys(levels)) buses[key] = gain(master, level(key));
  // Один общий акустический отклик, посылаем в него только звуки в мире.
  const verb = ctx.createConvolver(),
    n = Math.floor(ctx.sampleRate * 1.52);
  const ir = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = ir.getChannelData(c);
    let sample = 0;
    for (let i = 0; i < n; i++) {
      sample = sample * 0.74 + Math.random() - 0.5;
      data[i] = sample * Math.min(1, i / 900) * (1 - i / n) ** 3;
    }
  }
  verb.buffer = ir;
  verb.connect(buses.effects);
  echo = gain(verb, 0);
  prepare();
  resume();
}
const fixedPitch = new Set(['bellfruit', 'seal', 'gate', 'study', 'chest', 'hurt', 'click']);
const ui = new Set(['click', 'page', 'equip', 'bag', 'get', 'craft', 'study']);
const ambient = new Set(['bird', 'drip']);
const voices = new Set();
export function sfx(name, vol = 1, position = 0) {
  if (!foley || !audible() || vol <= 0 || !Object.hasOwn(clips, name)) return;
  const now = ctx.currentTime,
    last = recent[name];
  if (last && now - last.at < (name === 'get' ? 0.25 : 0.065)) return;
  // Не перекрываем характерный звук сундука или сбора вторым сигналом уведомления.
  if (
    name === 'get' &&
    ['pick', 'shroom', 'bag', 'chest', 'bellfruit', 'crystalBreak'].some((k) => now - recent[k]?.at < 0.16)
  )
    return;
  const choices = clips[name];
  let idx = Math.floor(Math.random() * choices.length);
  if (idx === last?.idx && choices.length > 1) idx = (idx + 1) % choices.length;
  recent[name] = { at: now, idx };
  const [offset, duration] = choices[idx];
  const nature = ambient.has(name);
  const bus = buses[nature ? 'world' : 'effects'];
  if (voices.size >= 16) {
    const oldest = voices.values().next().value;
    voices.delete(oldest);
    oldest.stop();
  }
  const src = ctx.createBufferSource();
  src.buffer = foley;
  src.playbackRate.value = fixedPitch.has(name) ? 1 : random(0.93, 1.065);
  const balance = position ? pan(bus) : bus;
  balance.pan?.setValueAtTime(position, now);
  const amp = gain(
    balance,
    Math.min(1.35, vol) * (name.startsWith('step_') ? 0.47 : nature ? 0.24 : ui.has(name) ? 0.41 : 0.68)
  );
  if (!ui.has(name) && !nature) amp.connect(echo);
  src.connect(amp);
  voices.add(src);
  S.active = voices.size;
  src.onended = () => {
    voices.delete(src);
    S.active = voices.size;
    src.disconnect();
    amp.disconnect();
    if (balance !== bus) balance.disconnect();
  };
  src.start(now, offset, duration);
  S.played[name] = (S.played[name] || 0) + 1;
}

// Голоса животных (beasts.js) собираются на ходу: [вид волны, частота от, до, секунд, дрожь Гц, глубина дрожи, фильтр Гц, шум, повторов]
const CRIES = {
  ushan: { fear: ['triangle', 900, 1700, 0.13, 0, 0, 3200, 0, 2], death: ['triangle', 1300, 420, 0.35, 0, 0, 2600, 0.05, 1] },
  dolgonog: { fear: ['sawtooth', 330, 560, 0.55, 17, 0.12, 1500, 0.04, 1], death: ['sawtooth', 420, 130, 1.1, 11, 0.14, 1100, 0.08, 1] },
  valunnik: { rage: ['sawtooth', 62, 84, 0.8, 23, 0.25, 480, 0.35, 1], death: ['sawtooth', 78, 34, 1.4, 14, 0.2, 380, 0.3, 1] },
  cherepolov: { rage: ['sawtooth', 120, 92, 0.75, 31, 0.3, 900, 0.3, 1], bite: ['sawtooth', 150, 270, 0.3, 38, 0.3, 1500, 0.4, 1], death: ['sawtooth', 210, 60, 0.9, 24, 0.3, 800, 0.25, 1] },
};
let hiss;
export function cry(kind, mood, vol = 1) {
  const c = CRIES[kind]?.[mood];
  if (!c || !foley || !audible() || vol <= 0.02) return;
  const [wave, f0, f1, long, wob, deep, cut, noise, times] = c, tune = random(0.92, 1.09);
  if (!hiss) {
    hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  for (let n = 0; n < times; n++) {
    const t0 = ctx.currentTime + n * long * 1.3, t1 = t0 + long, amp = gain(buses.effects, 0), low = ctx.createBiquadFilter(), o = ctx.createOscillator(), all = [amp, low, o];
    low.type = 'lowpass'; low.frequency.value = cut; low.Q.value = 3; low.connect(amp); amp.connect(echo);
    o.type = wave; o.frequency.setValueAtTime(f0 * tune, t0); o.frequency.exponentialRampToValueAtTime(f1 * tune, t1); o.connect(low);
    if (wob) { const w = ctx.createOscillator(), k = gain(o.frequency, f0 * deep); w.frequency.value = wob; w.connect(k); w.start(t0); w.stop(t1); all.push(w, k); }
    if (noise) { const s = ctx.createBufferSource(), k = gain(low, noise); s.buffer = hiss; s.loop = true; s.connect(k); s.start(t0); s.stop(t1); all.push(s, k); }
    amp.gain.setValueAtTime(0, t0); amp.gain.linearRampToValueAtTime(0.3 * Math.min(1, vol), t0 + long * 0.15); amp.gain.setValueAtTime(0.3 * Math.min(1, vol), t0 + long * 0.55); amp.gain.linearRampToValueAtTime(0, t1);
    o.start(t0); o.stop(t1);
    o.onended = () => { for (const q of all) q.disconnect(); };
  }
}
