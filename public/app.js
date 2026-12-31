// Ton ------------------------------------------------------------------

const root = document.documentElement;
const pads = [...document.querySelectorAll('.pads button')].map(button => ({
  button, gain: Number(button.dataset.gain ?? 1), output: null, buffer: null, asked: -Infinity, tries: 0, voices: 0, since: 0, timer: 0,
}));

const decoder = new OfflineAudioContext(1, 1, 48000);
let ctx, analyser;
let stale = false;  // Tonkanal hängt: bei der nächsten Geste durch einen neuen ersetzen
const waiting = new Set(); // angetippt, aber noch nicht hörbar (Ton nicht freigegeben oder Sound lädt noch)

function open() {
  // Ohne «playback» bleibt es auf dem iPhone stumm, wenn der Lautlos-Schalter an ist
  if (navigator.audioSession) navigator.audioSession.type = 'playback';
  ctx?.close().catch(() => {});
  ctx = new AudioContext({ latencyHint: 'interactive' });
  stale = false;

  // Viele Sounds übereinander wären zu laut und würden kratzen
  const limiter = new DynamicsCompressorNode(ctx, { threshold: -3, knee: 0, ratio: 20, attack: 0.001, release: 0.1 });
  analyser = new AnalyserNode(ctx, { fftSize: 1024, smoothingTimeConstant: 0.6 });
  limiter.connect(analyser).connect(ctx.destination);
  for (const pad of pads) {
    pad.output = new GainNode(ctx, { gain: pad.gain });
    pad.output.connect(limiter);
    count(pad, -pad.voices);
  }
  ctx.addEventListener('statechange', flush);
}

function close() {
  ctx?.close().catch(() => {});
  ctx = null;
  waiting.clear();
}

// iOS friert den Tonkanal beim App-Wechsel oder Sperren ein, danach meldet er «running» und bleibt
// stumm (WebKit 263627, 276016). Darum: beim Verlassen schliessen, beim Zurückkommen neu aufmachen.
document.addEventListener('visibilitychange', () => document.hidden ? close() : ctx ?? open());
addEventListener('pagehide', close);
addEventListener('pageshow', () => ctx ?? open());

// Browser geben Ton erst nach einer Geste frei, bei Touch zählt erst das Loslassen
function wake() {
  if (!ctx || stale) open();
  if (ctx.state === 'running') return;
  const mine = ctx;
  mine.resume().then(flush, () => {});
  setTimeout(() => { if (mine === ctx && ctx.state !== 'running') stale = true; }, 500);
}
addEventListener('pointerup', wake);
addEventListener('click', wake);

function flush() {
  if (ctx?.state !== 'running') return;
  for (const pad of waiting) {
    if (!pad.buffer) continue;
    waiting.delete(pad);
    play(pad);
  }
}

function hit(pad, x = 0, y = 0) {
  if (pad.button.dataset.sound === 'piar') beerRain();
  if (!ctx) open();
  if (pad.buffer && ctx.state === 'running') {
    play(pad);
  } else {
    waiting.add(pad);
    load(pad);
    ctx.resume().then(flush, () => {});
  }
  // Für 3D-Designs: wo auf der Taste gedrückt wurde, je von -1 bis 1
  pad.button.dispatchEvent(new CustomEvent('hit', { detail: { x, y } }));
}

// Jeder Klick ist eine eigene Stimme: beim Spammen überlagern sich die Sounds
function play(pad) {
  const mine = ctx, start = ctx.currentTime;
  const source = new AudioBufferSourceNode(ctx, { buffer: pad.buffer });
  source.connect(pad.output);
  source.onended = () => { if (mine === ctx) count(pad, -1); };
  source.start();
  count(pad, 1);
  // Steht die Uhr still, hängt der Tonkanal trotz «running»
  setTimeout(() => { if (mine === ctx && ctx.currentTime === start) stale = true; }, 300);
}

// Für die Designs: .on am Knopf und .playing am Dokument, solange etwas läuft
function count(pad, change) {
  pad.voices += change;
  pad.button.classList.toggle('on', pad.voices > 0);
  root.classList.toggle('playing', pads.some(p => p.voices > 0));
}

// Alles vorab laden und dekodieren, damit beim Klick nichts mehr zu tun ist. Im Handynetz bleibt eine
// Anfrage auch mal hängen: dann von selbst nochmals, und beim Antippen sofort. Die erste Antwort gilt.
async function load(pad) {
  if (pad.buffer || performance.now() - pad.asked < 1500) return;
  pad.asked = performance.now();
  const again = pad.tries++ ? `?${pad.tries}` : ''; // andere Adresse, sonst wartet sie auf die hängende
  const abort = new AbortController();
  const timers = [setTimeout(() => { if (pad.tries < 8) load(pad); }, 4000), setTimeout(() => abort.abort(), 20000)];
  try {
    const res = await fetch(`sounds/${pad.button.dataset.sound}.mp3${again}`, { signal: abort.signal });
    if (!res.ok) throw res.status;
    const buffer = await decoder.decodeAudioData(await res.arrayBuffer());
    pad.buffer ??= buffer;
    clearTimeout(timers[0]);
    flush();
  } catch {} // der nächste Versuch läuft schon
  clearTimeout(timers[1]);
}

open();
pads.forEach(load);

// Piar-Regen -----------------------------------------------------------

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let rainLayer;

function beerRain() {
  if (reducedMotion.matches) return;
  if (!rainLayer) {
    rainLayer = document.createElement('div');
    rainLayer.className = 'beer-rain';
    rainLayer.setAttribute('aria-hidden', 'true');
    document.body.append(rainLayer);
  }

  // Auch beim Spammen bleibt die Anzahl gleichzeitig sichtbarer Humpen begrenzt.
  const count = 12;
  while (rainLayer.childElementCount + count > 48) rainLayer.firstElementChild.remove();

  const batch = document.createDocumentFragment();
  for (let i = 0; i < count; i++) {
    const mug = document.createElement('span');
    const duration = 1200 + Math.random() * 900;
    const delay = Math.random() * 380;
    mug.textContent = '🍺';
    mug.style.setProperty('--x', `${5 + (i + Math.random()) / count * 90}%`);
    mug.style.setProperty('--size', `${26 + Math.random() * 30}px`);
    mug.style.setProperty('--drift', `${(Math.random() - .5) * 100}px`);
    mug.style.setProperty('--tilt', `${(Math.random() - .5) * 80}deg`);
    mug.style.setProperty('--spin', `${(Math.random() - .5) * 240}deg`);
    mug.style.setProperty('--duration', `${duration}ms`);
    mug.style.setProperty('--delay', `${delay}ms`);
    mug.addEventListener('animationend', () => mug.remove(), { once: true });
    // Fallback, falls eine Animation vom Browser abgebrochen wird.
    setTimeout(() => mug.remove(), duration + delay + 100);
    batch.append(mug);
  }
  rainLayer.append(batch);
}

// Drücken und Streichen -------------------------------------------------

const board = document.querySelector('main');
const fingers = new Map(); // pro Finger: Taste darunter und letzte Position
let touched = false;

const padAt = (x, y) => {
  const button = document.elementFromPoint(x, y)?.closest('.pads button');
  return pads.find(pad => pad.button === button);
};

function press(pad, x, y) {
  const box = pad.button.getBoundingClientRect();
  hit(pad, (x - box.left) / box.width * 2 - 1, (y - box.top) / box.height * 2 - 1);
  down(pad);
}

// .down: Taste ist unten, mindestens so lange, dass man es auch bei kurzem Tippen sieht
function down(pad) {
  clearTimeout(pad.timer);
  pad.since = performance.now();
  pad.button.classList.add('down');
}
function up(pad) {
  clearTimeout(pad.timer);
  pad.timer = setTimeout(() => pad.button.classList.remove('down'), 90 - (performance.now() - pad.since));
}

// Beim Drücken abspielen, nicht erst beim Loslassen
board.addEventListener('pointerdown', event => {
  if (event.button !== 0) return;
  touched = true;
  const { clientX: x, clientY: y } = event, pad = padAt(x, y);
  fingers.set(event.pointerId, { pad, x, y });
  if (pad) press(pad, x, y);
});

// Über die Tasten streichen spielt sie der Reihe nach, wie ein Arpeggio.
// Bei schnellem Wischen liegen die gemeldeten Punkte weit auseinander, darum auch dazwischen schauen.
addEventListener('pointermove', event => {
  const finger = fingers.get(event.pointerId);
  if (!finger) return;
  const { clientX, clientY } = event;
  const dx = clientX - finger.x, dy = clientY - finger.y, steps = Math.ceil(Math.hypot(dx, dy) / 10);
  for (let i = 1; i <= steps; i++) {
    const x = finger.x + dx * i / steps, y = finger.y + dy * i / steps, pad = padAt(x, y);
    if (pad === finger.pad) continue;
    if (finger.pad) up(finger.pad);
    waiting.clear(); // sonst käme nach dem Loslassen alles auf einmal
    if (pad) press(pad, x, y);
    finger.pad = pad;
  }
  finger.x = clientX;
  finger.y = clientY;
});

function lift(event) {
  const finger = fingers.get(event.pointerId);
  if (!finger) return;
  if (finger.pad) up(finger.pad);
  fingers.delete(event.pointerId);
  setTimeout(() => { touched = false; }, 400);
}
addEventListener('pointerup', lift);
addEventListener('pointercancel', lift);

// Tastatur und Screenreader lösen nur einen Klick aus
for (const pad of pads) {
  pad.button.addEventListener('click', event => {
    if (touched && event.detail !== 0) return;
    hit(pad);
    down(pad);
    up(pad);
  });
}

// Designs --------------------------------------------------------------

// Was ein Design zusätzlich zum CSS braucht, wird erst geladen, wenn es gewählt ist
const extras = {
  geraet: [startSolids, startWave],
  kronkorken: [startSolids],
  fenster: [startWave],
};
let running = [];

async function startSolids(design) {
  const { solids } = await import('./tasten3d.js');
  return solids(design, document.querySelector('.pads'), pads.map(pad => pad.button));
}

async function startWave(design) {
  const { wave } = await import('./welle.js');
  return wave(document.querySelector(`[data-for="${design}"] canvas`), () => analyser);
}

// Es ist immer nur das CSS des gewählten Designs geladen. Als Text geholt, damit alles im selben
// Moment umschaltet: Ein <link> gilt erst irgendwann nach dem Laden.
let sheet = document.querySelector('link[href^="designs/"]:not([href*="basis"])');
let coming = '';

const styles = new Map();

async function style(design) {
  if (!styles.has(design)) {
    const res = await fetch(`designs/${design}.css`);
    if (!res.ok) throw res.status;
    styles.set(design, await res.text());
  }
  return styles.get(design);
}

async function show(design) {
  coming = design;
  const css = await style(design).catch(() => null);
  if (coming !== design || root.dataset.design === design) return;
  if (css === null) return mark();
  for (const stop of running.splice(0)) stop.then(fn => fn?.());
  root.classList.remove('solid');
  const next = document.createElement('style');
  next.textContent = css;
  sheet.replaceWith(next);
  sheet = next;
  root.dataset.design = design;
  start(design);
}

// Sind die Sounds da, die übrigen Designs im Hintergrund holen (zusammen ca. 40 KB)
async function prepare() {
  if (navigator.connection?.saveData) return;
  if (!pads.every(pad => pad.buffer)) return setTimeout(prepare, 1000);
  for (const radio of radios) await style(radio.value).catch(() => {});
  for (const font of document.fonts) if (font.status === 'unloaded') await font.load().catch(() => {});
}

function start(design) {
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(root).backgroundColor;
  running = (extras[design] ?? []).map(extra => extra(design).catch(() => {}));
}

const radios = [...document.querySelectorAll('.designs input')];
const mark = () => { for (const radio of radios) radio.checked = radio.value === root.dataset.design; };

for (const radio of radios) {
  radio.addEventListener('change', () => {
    show(radio.value);
    try { localStorage.design = radio.value; } catch {}
  });
}
mark();
// Safari führt dieses Skript manchmal aus, bevor das CSS des Designs da ist
if (sheet.sheet) start(root.dataset.design);
else sheet.addEventListener('load', () => { if (sheet.isConnected) start(root.dataset.design); }, { once: true });
setTimeout(prepare, 1000);
