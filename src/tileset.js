// Image cache and derived canvases. Loading is fire-and-forget: a getter
// returns null until its source is ready, so a slow load never blanks the world.

const BASE = '/assets/tiny-swords/';
const images = new Map();
const derived = new Map();

export const image = (name) => {
  if (!images.has(name)) {
    const img = new Image();
    img.src = BASE + name + '.png';
    images.set(name, img);
  }
  const img = images.get(name);
  return img.complete && img.naturalWidth ? img : null;
};

export const canvas = (w, h) => {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  return cv;
};

// A canvas painted once, on first use.
export const baked = (key, w, h, paint) => {
  if (!derived.has(key)) {
    const cv = canvas(w, h);
    paint(cv.getContext('2d'), cv);
    derived.set(key, cv);
  }
  return derived.get(key);
};

const recolor = (name, variant, paint) => {
  const img = image(name);
  if (!img) return null;
  return baked(`${variant}:${name}`, img.naturalWidth, img.naturalHeight, (ctx, cv) => {
    ctx.drawImage(img, 0, 0);
    paint(ctx, cv);
  });
};

const atop = (color) => (ctx, cv) => {
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, cv.width, cv.height);
};

export const silhouette = (name, color = '#fff') => recolor(name, color, atop(color));

export const shaded = (name, color) => recolor(name, 'shade' + color, atop(color));

// The mist's version of the art: drained and cold. Painted per pixel once,
// never filtered per frame.
export const drowned = (name) => recolor(name, 'drowned', (ctx, cv) => {
  const data = ctx.getImageData(0, 0, cv.width, cv.height);
  const d = data.data;
  for (let i = 0; i < d.length; i += 4) {
    const l = d[i] * 0.3 + d[i + 1] * 0.55 + d[i + 2] * 0.15;
    d[i] = l * 0.56 + 36;
    d[i + 1] = l * 0.63 + 46;
    d[i + 2] = l * 0.72 + 70;
  }
  ctx.putImageData(data, 0, 0);
});
