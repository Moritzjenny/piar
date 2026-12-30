// Echte 3D-Tasten und Kronkorken, direkt in WebGL (keine Bibliothek, ein paar KB).
// Lage, Grösse, Schrift und Farben kommen aus dem CSS der Knöpfe; die Leinwand liegt nur dahinter.
// Gerechnet wird in CSS-Pixeln, gezeichnet nur, solange sich etwas bewegt.

const VERTEX = `
attribute vec3 p, n;
uniform vec2 size, mid, eye, key;
uniform float dist, range, depth;
uniform vec4 push; // Kippen um x und y, Drehen um z, Weg nach unten
varying vec3 P, N;
varying vec2 uv;
void main() {
  uv = p.xy / key + .5;
  float cx = cos(push.x), sx = sin(push.x), cy = cos(push.y), sy = sin(push.y), cz = cos(push.z), sz = sin(push.z);
  mat3 turn = mat3(cy, 0, -sy, 0, 1, 0, sy, 0, cy) * mat3(1, 0, 0, 0, cx, sx, 0, -sx, cx) * mat3(cz, sz, 0, -sz, cz, 0, 0, 0, 1);
  P = turn * (p + vec3(0, 0, depth)) - vec3(0, 0, depth + push.w);
  N = turn * n;
  float w = 1. - P.z / dist;
  gl_Position = vec4((P.xy + mid - eye + eye * w) * 2. / size, -P.z / range * w, w);
}`;

const FRAGMENT = `
precision highp float;
uniform sampler2D label;
uniform vec2 mid, eye, key;
uniform vec3 base;
uniform vec4 push;
uniform float dist, depth, metal, lit;
varying vec3 P, N;
varying vec2 uv;
float hash(vec2 v) { return fract(sin(dot(v, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 n = normalize(N), light = normalize(vec3(-.4, .66, .74));
  vec3 view = normalize(vec3(eye - mid - P.xy, dist - P.z));
  vec4 ink = texture2D(label, uv);
  vec3 color = base + (hash(floor(gl_FragCoord.xy)) - .5) * .022;
  color = pow(clamp(color * (1. - ink.a) + ink.rgb, 0., 1.), vec3(2.2));

  float open = smoothstep(-depth * 1.05, -depth * .12, P.z);           // unten im Schacht ist es dunkel
  float edge = smoothstep(push.w * .3, push.w * 1.5 + 1., key.y * .5 - P.y); // Schatten vom oberen Rand
  float diffuse = max(dot(n, light), 0.) * mix(.35, 1., edge);
  vec3 ambient = mix(vec3(.17, .14, .13), vec3(.56, .55, .54), .5 + .5 * n.y);
  vec3 result = color * (ambient * mix(.25, 1., open) + vec3(1., .97, .9) * .92 * diffuse * mix(.4, 1., open));

  float shine = pow(max(dot(n, normalize(light + view)), 0.), mix(22., 70., metal));
  vec3 r = reflect(-view, n);
  float sky = smoothstep(.1, .75, r.y - r.x * .35) * metal;
  result += (shine * mix(.13, .5, metal) + sky * .3) * open * edge * (1. - ink.a * .5);
  result += color * lit;
  gl_FragColor = vec4(pow(clamp(result, 0., 1.), vec3(1. / 2.2)), 1.);
}`;

// Formen: Ringe von aussen unten nach innen oben, jeder Ring gegen den Uhrzeigersinn ----------

function roundedRing(w, h, r, up) {
  const ring = [], arc = 10, edge = 10;
  const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  corners.forEach(([sx, sy], c) => {
    const cx = sx * (w - r), cy = sy * (h - r), start = c * Math.PI / 2;
    for (let i = 0; i <= arc; i++) {
      const a = start + i / arc * Math.PI / 2;
      ring.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r + up]);
    }
    const [x0, y0] = ring.at(-1), [nx, ny] = corners[(c + 1) % 4];
    const a = start + Math.PI / 2, x1 = nx * (w - r) + Math.cos(a) * r, y1 = ny * (h - r) + Math.sin(a) * r + up;
    for (let i = 1; i < edge; i++) ring.push([x0 + (x1 - x0) * i / edge, y0 + (y1 - y0) * i / edge]);
  });
  return ring;
}

// Tastenkappe: steile Schürze, abgeschrägte Seiten, oben leicht eingedellt
function keycap(w, h, { bevel, dish, radius }) {
  const u = Math.min(w, h), depth = u * 0.3, rings = [];
  const add = (inset, z, r) => rings.push(
    roundedRing(w / 2 - inset * u, h / 2 - inset * u, r * u, inset * u * 0.22).map(([x, y]) => [x, y, z * depth]));
  add(0, -1, radius); add(0, -0.62, radius); add(0.006, -0.52, radius); add(0.02, -0.43, radius);
  add(0.04, -0.36, radius); add(bevel * 0.55, -0.2, radius); add(bevel * 0.85, -0.075, radius * 0.95);
  add(bevel * 0.95, -0.03, radius * 0.92); add(bevel * 1.05, -0.006, radius * 0.9); add(bevel * 1.15, 0, radius * 0.88);
  const rim = rings.at(-1), up = bevel * 1.15 * u * 0.22;
  const a = w / 2 - bevel * 1.15 * u, b = h / 2 - bevel * 1.15 * u;
  for (const s of [0.98, 0.95, 0.91, 0.86, 0.8, 0.72, 0.63, 0.53, 0.42, 0.3, 0.16, 0])
    rings.push(rim.map(([x, y]) => {
      const px = x * s, py = (y - up) * s;
      return [px, py + up, -dish * depth * (1 - (px / a) ** 2) * (1 - (py / b) ** 2)];
    }));
  return { rings, depth };
}

// Kronkorken: 21 Zacken wie in echt
function crowncap(w, h) {
  const R = Math.min(w, h) / 2, depth = R * 0.34, steps = 21 * 12;
  const profile = [ // Radius, Höhe, Stärke der Zacken
    [0.955, -1, 1], [0.965, -0.93, 1], [0.955, -0.8, 1], [0.935, -0.62, 0.85], [0.912, -0.45, 0.6], [0.89, -0.3, 0.34],
    [0.865, -0.17, 0.14], [0.84, -0.075, 0.04], [0.81, -0.02, 0], [0.78, 0, 0], [0.74, 0.004, 0], [0.5, 0.02, 0], [0.25, 0.03, 0], [0, 0.03, 0]];
  const rings = profile.map(([r, z, teeth]) => Array.from({ length: steps }, (_, i) => {
    const a = i / steps * 2 * Math.PI, wave = Math.cos(a * 21);
    const radius = R * (r + teeth * 0.045 * Math.sign(wave) * Math.abs(wave) ** 0.7);
    return [Math.cos(a) * radius, Math.sin(a) * radius, z * depth];
  }));
  return { rings, depth };
}

function mesh({ rings, depth }) {
  const n = rings[0].length, data = [], index = [];
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  rings.forEach((ring, r) => ring.forEach((point, i) => {
    const a = sub(ring[(i + 1) % n], ring[(i + n - 1) % n]);
    const b = sub((rings[r + 1] ?? ring)[i], (rings[r - 1] ?? ring)[i]);
    let normal = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const length = Math.hypot(...normal);
    normal = length > 1e-6 ? normal.map(v => v / length) : [0, 0, 1];
    data.push(...point, ...normal);
    if (r + 1 < rings.length) {
      const q = r * n + i, s = r * n + (i + 1) % n;
      index.push(q, s, q + n, s, s + n, q + n);
    }
  }));
  return { data: new Float32Array(data), index: new Uint16Array(index), depth };
}

// ---------------------------------------------------------------------------------------------

const number = (style, name, otherwise) => parseFloat(style.getPropertyValue(name)) || otherwise;

// Beschriftung als Textur, in derselben Schrift wie der Knopf
function drawLabel(button, style, w, h, scale) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const g = canvas.getContext('2d');
  g.scale(scale, scale);
  g.translate(w / 2, h / 2);
  const ink = style.getPropertyValue('--ink'), size = parseFloat(style.fontSize), text = button.innerText.trim();
  g.fillStyle = g.strokeStyle = ink;
  const shape = style.getPropertyValue('--shape').trim();
  if (shape === 'korken') {
    g.lineWidth = w * 0.013;
    g.beginPath();
    g.arc(0, 0, Math.min(w, h) * 0.385, 0, 7);
    g.stroke();
  }
  if (shape === 'schild') {
    const inset = h * 0.13;
    g.lineWidth = h * 0.022;
    g.beginPath();
    const x = w / 2 - inset, y = h / 2 - inset, r = h * 0.1;
    g.moveTo(0, -y);
    for (const [ax, ay, bx, by] of [[x, -y, x, 0], [x, y, 0, y], [-x, y, -x, 0], [-x, -y, 0, -y]]) g.arcTo(ax, ay, bx, by, r);
    g.closePath();
    g.stroke();
  }
  g.font = `${style.fontWeight} ${size}px ${style.fontFamily}`;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  const arrow = number(style, '--arrow', 0) * size, box = g.measureText(text);
  const upper = g.measureText('J').actualBoundingBoxAscent, small = g.measureText('x').actualBoundingBoxAscent;
  const y = (text === text.toUpperCase() ? upper : (upper + small) / 2) / 2;
  g.fillText(text, arrow * 0.6, y);
  if (arrow) {
    const x = arrow * 0.6 - box.width / 2 - arrow * 1.2, a = arrow / 2;
    g.lineJoin = 'round';
    g.lineWidth = arrow * 0.16;
    g.beginPath();
    g.moveTo(x, -a); g.lineTo(x + arrow * 0.86, 0); g.lineTo(x, a);
    g.closePath();
    g.fill();
    g.stroke();
  }
  return canvas;
}

let canvas, gl, at, program;
let owner; // welches Design die Leinwand gerade braucht

function setup() {
  canvas = document.createElement('canvas');
  canvas.className = 'solids';
  canvas.setAttribute('aria-hidden', 'true');
  gl = canvas.getContext('webgl', { antialias: true, alpha: true });
  if (!gl) return false;
  program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
  gl.useProgram(program);
  at = new Proxy({}, { get: (cache, name) => cache[name] ??= gl.getUniformLocation(program, name) });
  gl.enable(gl.DEPTH_TEST);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  return true;
}

export async function solids(design, board, buttons) {
  // Im Kontrastmodus von Windows zählen klare Rahmen, nicht 3D: dann bleibt es beim CSS
  if (matchMedia('(forced-colors: active)').matches) return;
  if (!program && !setup()) return;
  const me = owner = {};
  const root = document.documentElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const first = getComputedStyle(buttons[0]);
  await document.fonts.load(`${first.fontWeight} 20px ${first.fontFamily}`).catch(() => {});
  if (owner !== me || root.dataset.design !== design) return;

  const abort = new AbortController();
  const keys = buttons.map(button => ({ button, x: 0, v: 0, lit: 0, tilt: [0, 0], spin: 0, turn: 0 }));
  const eye = { x: 0, y: 0, goalX: 0, goalY: 0 };
  let frame = 0, last = 0, size = [0, 0], scale = 1;

  function build() {
    scale = Math.min(devicePixelRatio, 3);
    size = [board.clientWidth, board.clientHeight];
    if (!size[0] || !size[1]) return;
    canvas.width = Math.round(size[0] * scale);
    canvas.height = Math.round(size[1] * scale);
    for (const key of keys) {
      const { button } = key, style = getComputedStyle(button);
      let w = button.offsetWidth, h = button.offsetHeight;
      key.mid = [button.offsetLeft + w / 2 - size[0] / 2, size[1] / 2 - button.offsetTop - h / 2];
      const cap = style.getPropertyValue('--shape').trim() === 'korken';
      if (cap) w = h = Math.min(w, h);
      key.size = [w, h];
      const form = mesh(cap ? crowncap(w, h) : keycap(w, h, {
        bevel: number(style, '--bevel', 0.12), dish: number(style, '--dish', 0.0001), radius: number(style, '--radius', 0.13) }));
      key.depth = form.depth;
      key.count = form.index.length;
      key.metal = number(style, '--metal', 0);
      key.loose = number(style, '--loose', 0);
      key.base = style.getPropertyValue('--key').match(/[\da-f]{2}/gi).map(v => parseInt(v, 16) / 255);
      gl.bindBuffer(gl.ARRAY_BUFFER, key.points ??= gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, form.data, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, key.faces ??= gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, form.index, gl.STATIC_DRAW);
      gl.bindTexture(gl.TEXTURE_2D, key.label ??= gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, drawLabel(button, style, w, h, scale));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    draw();
  }

  function draw() {
    const far = Math.max(...size) * 2.2;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform2f(at.size, ...size);
    gl.uniform2f(at.eye, eye.x * size[0] * 0.9, eye.y * size[1] * 0.5);
    gl.uniform1f(at.dist, far);
    gl.uniform1f(at.range, far / 2);
    const p = gl.getAttribLocation(program, 'p'), n = gl.getAttribLocation(program, 'n');
    gl.enableVertexAttribArray(p);
    gl.enableVertexAttribArray(n);
    for (const key of keys) {
      gl.uniform2f(at.mid, ...key.mid);
      gl.uniform2f(at.key, ...key.size);
      gl.uniform3f(at.base, ...key.base);
      gl.uniform1f(at.depth, key.depth);
      gl.uniform1f(at.metal, key.metal);
      gl.uniform1f(at.lit, key.lit * 0.12);
      const lean = calm.matches ? 0 : key.x * (key.loose ? 0.2 : 0.1);
      gl.uniform4f(at.push, -key.tilt[1] * lean, key.tilt[0] * lean, key.turn, key.x * key.depth * 0.62);
      gl.bindTexture(gl.TEXTURE_2D, key.label);
      gl.bindBuffer(gl.ARRAY_BUFFER, key.points);
      gl.vertexAttribPointer(p, 3, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(n, 3, gl.FLOAT, false, 24, 12);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, key.faces);
      gl.drawElements(gl.TRIANGLES, key.count, gl.UNSIGNED_SHORT, 0);
    }
  }

  // Jede Taste ist eine gedämpfte Feder
  function tick(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    let moving = false;
    for (const key of keys) {
      const goal = key.button.classList.contains('down') ? 1 : 0, glow = key.button.classList.contains('on') ? 1 : 0;
      if (calm.matches) { key.x = goal; key.v = 0; key.lit = glow; continue; }
      const stiff = goal ? 3600 : 1100, damp = 2 * Math.sqrt(stiff) * (goal ? 0.9 : key.loose ? 0.22 : 0.5);
      for (let i = 0; i < 8; i++) {
        key.v += ((goal - key.x) * stiff - key.v * damp) * dt / 8;
        key.x += key.v * dt / 8;
      }
      key.lit += (glow - key.lit) * Math.min(1, dt * 18);
      key.turn += (key.spin - key.turn) * Math.min(1, dt * 14);
      if (Math.abs(goal - key.x) + Math.abs(key.v) / 60 + Math.abs(glow - key.lit) + Math.abs(key.spin - key.turn) > 0.004) moving = true;
      else { key.x = goal; key.v = 0; key.lit = glow; }
    }
    eye.x += (eye.goalX - eye.x) * Math.min(1, dt * 9);
    eye.y += (eye.goalY - eye.y) * Math.min(1, dt * 9);
    if (Math.abs(eye.goalX - eye.x) + Math.abs(eye.goalY - eye.y) > 0.002) moving = true;
    draw();
    frame = moving ? requestAnimationFrame(tick) : 0;
  }
  function kick() {
    if (frame) return;
    last = performance.now() - 8;
    frame = requestAnimationFrame(tick);
  }

  for (const key of keys) {
    key.button.addEventListener('hit', ({ detail }) => {
      key.tilt = [detail.x, -detail.y];
      key.x = Math.max(key.x, 0.5); // schon im ersten Bild sichtbar unten
      if (key.loose && !calm.matches) key.spin = (Math.random() - 0.5) * 0.5;
      kick();
    }, { signal: abort.signal });
  }
  // Mit der Maus schaut man leicht um die Tasten herum
  addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || calm.matches) return;
    eye.goalX = event.clientX / innerWidth * 2 - 1;
    eye.goalY = 1 - event.clientY / innerHeight * 2;
    kick();
  }, { signal: abort.signal, passive: true });

  const classes = new MutationObserver(kick);
  for (const button of buttons) classes.observe(button, { attributeFilter: ['class'] });
  const resize = new ResizeObserver(build);
  resize.observe(board);
  canvas.addEventListener('webglcontextlost', () => { root.classList.remove('solid'); program = null; }, { signal: abort.signal });

  // Zeichnet die Grafikeinheit nicht jede Taste, bleibt es bei der CSS-Version
  function complete() {
    const pixel = new Uint8Array(4);
    return keys.every(({ mid }) => {
      gl.readPixels((size[0] / 2 + mid[0]) * scale, (size[1] / 2 + mid[1]) * scale, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return pixel[3] > 0;
    });
  }

  const stop = () => {
    abort.abort();
    cancelAnimationFrame(frame);
    classes.disconnect();
    resize.disconnect();
    if (owner === me) {
      canvas.remove();
      root.classList.remove('solid');
    }
    for (const key of keys) { gl.deleteBuffer(key.points); gl.deleteBuffer(key.faces); gl.deleteTexture(key.label); }
  };

  try {
    board.prepend(canvas);
    build();
    if (!complete()) throw new Error('unvollständig');
  } catch {
    return stop();
  }
  root.classList.add('solid');
  return stop;
}
