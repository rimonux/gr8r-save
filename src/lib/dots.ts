// Cursor-reactive dot-matrix canvases (<canvas class="dots">).
//
// Idle: every dot twinkles slowly at its own phase.
// Hover: dots inside the cursor radius light up fast and crisp, take their
// colour from a left-to-right gradient, and are pushed away from the cursor.
//
// data-gap     grid spacing in CSS px (default 10)
// data-text    text drawn as a dot matrix
// data-logo    "1" to draw the pixel download-arrow before the text
// data-theme   "dark" (default) or "light"
// data-field   "0" to hide the faint background dots
// data-radius  cursor radius in px (default 170)

type RGB = [number, number, number];
type Theme = { ink: RGB; twinkle: number; field: RGB; lit: RGB[]; fieldLit: RGB };

const THEMES: Record<string, Theme> = {
  // footer: grey dots, white → silver → white sheen under the cursor
  dark: { ink: [44, 44, 47], twinkle: 18, field: [26, 26, 28], lit: [[255, 255, 255], [196, 196, 202], [255, 255, 255]], fieldLit: [70, 70, 75] },
  // light sections: ink dots, orange sheen under the cursor
  light: { ink: [20, 20, 20], twinkle: 0, field: [221, 221, 218], lit: [[255, 122, 69], [255, 77, 18], [214, 52, 0]], fieldLit: [170, 170, 166] },
};

const LOGO = [[2,0],[2,1],[0,2],[2,2],[4,2],[1,3],[2,3],[3,3],[2,4],[0,5],[1,5],[2,5],[3,5],[4,5]];
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mixRGB = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const css = (c: RGB) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
function gradient(stops: RGB[], t: number): RGB {
  const s = Math.min(stops.length - 1.0001, Math.max(0, t * (stops.length - 1)));
  const i = Math.floor(s);
  return mixRGB(stops[i], stops[i + 1], s - i);
}

function rasterize(text: string, logo: boolean, cols: number, rows: number): Uint8Array {
  const c = document.createElement('canvas');
  c.width = cols; c.height = rows;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const pad = Math.max(1, Math.round(rows * 0.08));
  const capRows = rows - pad * 2;

  let size = capRows * 1.32;
  const logoW = logo ? capRows * 5 / 6 : 0;
  const gapW = logo ? capRows * 0.35 : 0;
  g.font = `700 ${size}px Inter, sans-serif`;
  const scale = Math.min(1, (cols - pad * 2) / (g.measureText(text).width + logoW + gapW));
  size *= scale;
  g.font = `700 ${size}px Inter, sans-serif`;
  const w = g.measureText(text).width + (logoW + gapW) * scale;

  let x = Math.round((cols - w) / 2);
  g.fillStyle = '#000';
  if (logo) {
    const cell = (capRows * scale) / 6;
    const top = Math.round(rows / 2 - (capRows * scale) / 2);
    for (const [cx, cy] of LOGO) g.fillRect(x + cx * cell, top + cy * cell, Math.ceil(cell), Math.ceil(cell));
    x += Math.round((logoW + gapW) * scale);
  }
  g.fillText(text, x, Math.round(rows / 2 + size * 0.36));

  const data = g.getImageData(0, 0, cols, rows).data;
  const mask = new Uint8Array(cols * rows);
  for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3] > 110 ? 1 : 0;
  return mask;
}

function setup(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  const host = (canvas.closest('[data-dots-host]') as HTMLElement) || canvas.parentElement!;
  const theme = THEMES[canvas.dataset.theme || 'dark'];
  const showField = canvas.dataset.field !== '0';
  const R = Number(canvas.dataset.radius || 170);

  let W = 0, H = 0, gap = 10, cols = 0, rows = 0, ox = 0, oy = 0;
  let mask = new Uint8Array(0);
  let phase = new Float32Array(0);
  // target pointer, eased pointer, and hover strength (fades in/out)
  let tx = -1e4, ty = -1e4, px = -1e4, py = -1e4, hover = 0, inside = false;
  let visible = false, raf = 0;

  function layout() {
    const r = canvas.getBoundingClientRect();
    if (!r.width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const base = Number(canvas.dataset.gap || 10);
    gap = W < 640 ? Math.max(4.5, base * 0.52) : base;
    cols = Math.floor(W / gap); rows = Math.floor(H / gap);
    ox = (W - (cols - 1) * gap) / 2; oy = (H - (rows - 1) * gap) / 2;
    mask = canvas.dataset.text || canvas.dataset.logo
      ? rasterize(canvas.dataset.text || '', canvas.dataset.logo === '1', cols, rows)
      : new Uint8Array(cols * rows);
    phase = new Float32Array(cols * rows).map(() => Math.random() * 6.283);
    frame(performance.now());
  }

  function frame(now: number) {
    const el = now / 1000;
    // ease the pointer so the glow glides instead of snapping
    if (inside) {
      if (px < -1e3) { px = tx; py = ty; }
      px = lerp(px, tx, 0.22); py = lerp(py, ty, 0.22);
    }
    hover = lerp(hover, inside ? 1 : 0, 0.12);
    const push = gap; // how far dots get pushed at the centre

    ctx.clearRect(0, 0, W, H);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i;
        const on = mask[k] === 1;
        if (!on && !showField) continue;
        let x = ox + i * gap, y = oy + j * gap;
        const dx = x - px, dy = y - py, dd = Math.hypot(dx, dy);
        const p = dd < R ? (1 - dd / R) * hover : 0;

        if (on) {
          const tw = RM ? 0.5 : 0.5 + 0.5 * Math.sin(el * 0.9 + phase[k]);
          const idle: RGB = [theme.ink[0] + tw * theme.twinkle, theme.ink[1] + tw * theme.twinkle, theme.ink[2] + tw * theme.twinkle];
          const k2 = Math.min(1, p * 2.2); // light up fast: crisp edge, solid centre
          const col = k2 > 0 ? mixRGB(idle, gradient(theme.lit, x / W), k2) : idle;
          if (dd) { x += (dx / dd) * p * push; y += (dy / dd) * p * push; }
          ctx.fillStyle = css(col);
          ctx.beginPath(); ctx.arc(x, y, gap * 0.34, 0, 6.283); ctx.fill();
        } else {
          const col = p > 0 ? mixRGB(theme.field, theme.fieldLit, Math.min(1, p * 1.6)) : theme.field;
          if (dd) { x += (dx / dd) * p * push * 0.6; y += (dy / dd) * p * push * 0.6; }
          ctx.fillStyle = css(col);
          ctx.beginPath(); ctx.arc(x, y, gap * 0.11, 0, 6.283); ctx.fill();
        }
      }
    }
    // keep animating while on screen (twinkle) or while the glow is fading
    const twinkles = theme.twinkle > 0 && !RM;
    raf = visible && (twinkles || inside || hover > 0.01) ? requestAnimationFrame(frame) : 0;
  }

  const wake = () => { if (!raf && visible) raf = requestAnimationFrame(frame); };
  host.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    tx = e.clientX - r.left; ty = e.clientY - r.top; inside = true;
    wake();
  });
  host.addEventListener('pointerleave', () => { inside = false; wake(); });

  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) wake(); }).observe(canvas);
  let t: number | undefined;
  new ResizeObserver(() => { clearTimeout(t); t = window.setTimeout(layout, 80); }).observe(canvas);
  document.fonts.ready.then(layout);
}

document.querySelectorAll<HTMLCanvasElement>('canvas.dots').forEach(setup);
