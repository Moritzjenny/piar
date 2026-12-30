// Anzeige für «Gerät» (Leuchtpunkte) und «Fenster» (Balken): in der Mitte die tiefen Töne,
// nach aussen die hohen. In Ruhe steht eine feste Welle, gezeichnet wird nur, solange Ton läuft.
const REST = [9, 7, 5, 4, 3, 3, 2, 1, 2, 3, 2, 1, 1, 2, 4, 5, 3, 2, 1, 1, 2, 1, 3, 2, 1, 1, 1, 0, 0, 0].map(v => v / 9);

export function wave(canvas, getAnalyser) {
  const g = canvas.getContext('2d');
  const root = document.documentElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const bins = new Uint8Array(512);
  const levels = REST.slice();
  let frame = 0;

  function draw() {
    const style = getComputedStyle(canvas);
    const dots = style.getPropertyValue('--dots').trim() === '1';
    const { width: w, height: h } = canvas;
    const cell = w / (levels.length * 2 - 1), size = cell * (dots ? 0.74 : 0.55);
    g.clearRect(0, 0, w, h);
    g.fillStyle = style.color;
    levels.forEach((level, i) => {
      for (const x of i ? [w / 2 - i * cell, w / 2 + i * cell] : [w / 2]) {
        if (!dots) {
          const bar = Math.max(cell, level * h * 0.86);
          g.fillRect(x - size / 2, (h - bar) / 2, size, bar);
          continue;
        }
        const n = Math.round(level * (h / cell - 3) / 2);
        for (let j = -n; j <= n; j++) g.fillRect(x - size / 2, h / 2 + j * cell - size / 2, size, size);
      }
    });
  }

  function tick() {
    const live = root.classList.contains('playing') && !calm.matches;
    if (live) getAnalyser().getByteFrequencyData(bins);
    let moving = live;
    for (let i = 0; i < levels.length; i++) {
      const bin = 3 + Math.floor((i / levels.length) ** 1.6 * 150);
      const goal = live ? (bins[bin] / 255) ** 1.8 : REST[i];
      levels[i] += (goal - levels[i]) * (live ? 0.6 : 0.2);
      if (Math.abs(goal - levels[i]) > 0.01) moving = true;
    }
    draw();
    frame = moving ? requestAnimationFrame(tick) : 0;
  }
  const kick = () => { frame ||= requestAnimationFrame(tick); };

  const resize = new ResizeObserver(() => {
    const dpr = Math.min(devicePixelRatio, 3);
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    if (canvas.width && canvas.height) draw();
  });
  resize.observe(canvas);
  const playing = new MutationObserver(kick);
  playing.observe(root, { attributeFilter: ['class'] });

  return () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    playing.disconnect();
  };
}
