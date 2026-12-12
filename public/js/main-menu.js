// The in-game start menu. Its three original results still go to the start script.
// Settings opens over the menu without ending the script's wait for a pick.
import { KEY, LIFT_FRAMES, Panel, Row, Switch, frameNames } from './core/panels.js';

export const CITY = 'c220bg';
// Classmates, school lockers, the camera and the stereo.
export const MENU_SCENES = ['c079', 'c115', 'c045', 'c141bg'];
const LABELS = {
  en: ['START', 'LOAD', 'ALBUM', 'SETTINGS'],
  ru: ['СТАРТ', 'ЗАГРУЗКА', 'АЛЬБОМ', 'НАСТРОЙКИ'],
  ja: ['開始', '読込', 'アルバム', '設定'],
};
// starbase is 444 × 600. Insert one more bay at the seam below Album.
const PITCH = 148, W = 444, H = 600 + PITCH;
const SERIF = '"Times New Roman", "Hiragino Mincho ProN", "Yu Mincho", serif';
const SANS = 'Helvetica, Arial, sans-serif';
const TITLES = { en: 'MAIN MENU', ru: 'ГЛАВНОЕ МЕНЮ', ja: 'メインメニュー' };
export const menuTitle = lang => TITLES[lang];

export function menuLayout(width, height) {
  const tall = width < height * 1.05;
  const s = tall ? Math.min(width * 0.98 / W, height * 0.7 / H)
    : Math.min(width * 0.435 / W, height * 0.94 / H);
  const x = (tall ? width / 2 : width * 0.764) - W * s / 2;
  const y = (tall ? height * 0.655 : height / 2) - H * s / 2;
  return { x, y, s, width, height, tall };
}

// The art includes the part of the panel behind each moving cover. The whole
// row, including the inset scene, takes a click.
class Rocker extends Switch {
  constructor(prefix, i, spriteY) {
    super(null, {
      x: 62, y: 72 + i * PITCH, closed: prefix + 'cl', open: prefix + 'op',
      lit: prefix + 'dn', frames: frameNames(prefix, LIFT_FRAMES),
    });
    this.spriteY = spriteY;
    this.covers = new WeakMap();
    this.h = PITCH;
  }

  contains(x, y) {
    return x >= 51 && x < 405 && y >= this.y && y < this.y + this.h;
  }
}

export class MainMenu extends Panel {
  constructor(settings, teamLogo) {
    super({ slide: 10, from: -600, pressFrames: 5, menuClock: true });
    this.settings = settings;
    this.teamLogo = teamLogo;
    this.row = new Row([
      new Rocker('starst', 0, 29),
      new Rocker('starld', 1, 182),
      new Rocker('starab', 2, 333),
      new Rocker('starab', 3, 333 + PITCH),
    ], KEY.up, KEY.down);
  }

  open() {
    super.open();
    this.row.keyboard = false;
    for (const sw of this.row.switches) {
      sw.phase = 0;
      sw.lit = sw.highlighted = false;
    }
  }

  under(point) {
    return this.state === 1 && !!point && this.row.switches.some(sw => sw.contains(point.x, point.y));
  }

  tick(input) {
    if (!this.state) return;
    super.tick(input);
    if (!this.state) this.back = this.console = null;
  }

  shut() {
    super.shut();
    this.back = this.console = null;
  }

  input(input) {
    if (this.state !== 1) return false;
    if (!this.picked && input.click && !this.under(input.pointer)) return false;
    if (!super.input(input)) return false;
    if (this.result !== 3) return true;
    this.settings();
    return false;
  }

  get number() {
    return this.result === undefined ? 0 : this.result + 1;
  }

  paint(renderer, layout, y) {
    const { out: g, canvas, lang } = renderer;
    const { width, height, x, s } = layout;
    const city = renderer.pic('event', CITY);
    // Tint the transparent artwork once, including on canvases without filter support.
    if (lang === 'ru' && this.teamLogo?.naturalWidth && !this.credit) {
      const { naturalWidth: w, naturalHeight: h } = this.teamLogo;
      this.credit = renderer.offscreen(w, h);
      const ink = this.credit.getContext('2d');
      ink.drawImage(this.teamLogo, 0, 0);
      ink.globalCompositeOperation = 'source-in';
      ink.fillStyle = '#fff9e9';
      ink.fillRect(0, 0, w, h);
    }
    const logo = lang === 'ru' && this.credit;
    const key = [canvas.width, canvas.height, width, height, lang, !!logo].join('/');
    if (this.back?.key !== key || this.back.city !== city) {
      const image = renderer.offscreen(canvas.width, canvas.height);
      const ctx = image.getContext('2d');
      ctx.scale(image.width / width, image.height / height);
      skyline(ctx, city, layout);
      title(ctx, layout, lang, logo);
      this.back = { image, city, key };
    }
    const base = renderer.edged('starbase');
    if (base) {
      const scenes = MENU_SCENES.map(name => renderer.pic('event', name));
      if (this.console?.base !== base || this.console.lang !== lang ||
          scenes.some((scene, i) => scene !== this.console.scenes[i])) {
        this.console = { base, lang, scenes, image: extendCase(renderer, base, scenes) };
      }
    }
    g.save();
    g.globalAlpha = Math.min(1, (y + 600) / 240);
    g.drawImage(this.back.image, 0, 0);
    g.scale(canvas.width / width, canvas.height / height);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.translate(x, layout.y + y * (layout.y + H * s) / 600);
    g.scale(s, s);
    if (this.console) g.drawImage(this.console.image, 0, 0);
    for (const [i, sw] of this.row.switches.entries()) {
      const sprite = renderer.keyed(sw.picture(), [255, 0, 255]);
      if (!sprite) continue;
      const pic = switchCover(renderer, sprite, sw, i);
      // The Album picture contains the shadow on the bottom rail. Only the final row keeps it.
      const h = i === 2 ? 512 - sw.spriteY : pic.height;
      g.drawImage(pic, 0, 0, pic.width, h, sw.x, sw.spriteY, pic.width, h);
    }
    g.restore();
  }
}

function ramp(g, x, y, w, h, colors) {
  const fill = g.createLinearGradient(x, y, x + w, y + h);
  colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color));
  return fill;
}

function skyline(g, city, { width: w, height: h, tall }) {
  g.fillStyle = '#030719';
  g.fillRect(0, 0, w, h);
  if (!city) return;
  const scale = Math.max(w / city.width, h * (tall ? 0.74 : 0.86) / city.height);
  const dh = city.height * scale, dw = city.width * scale;
  const top = h - dh;
  g.drawImage(city, (w - dw) * 0.46, top, dw, dh);
  g.fillStyle = ramp(g, 0, Math.max(top, 0), 0, h * 0.36, ['#030719', '#020620b5', '#030a2100']);
  g.fillRect(0, 0, w, h);
  g.fillStyle = ramp(g, 0, h * 0.68, 0, h * 0.32, ['#06102600', '#06102644', '#02051ce0']);
  g.fillRect(0, 0, w, h);
  // Extend the star field above the original picture on taller displays.
  for (let i = 1; i <= 140; i++) {
    const x = (i * 0.6180339 % 1) * w, y = (i * i * 0.3741 % 1) * h * 0.32;
    g.fillStyle = 'rgba(205,231,255,' + (0.2 + i % 7 / 12) + ')';
    g.fillRect(x, y, i % 4 ? 1 : 1.7, i % 4 ? 1 : 1.7);
  }
  g.fillStyle = ramp(g, 0, 0, w, 0, ['#02091c50', '#02091c00', '#02091c33']);
  g.fillRect(0, 0, w, h);
}

// Set the title as a single lockup, using the full width of each line.
function title(g, { width, height, tall, y }, lang, logo) {
  const widthPx = tall ? Math.min(width * 0.84, y * (logo ? 1.5 : 1.74)) : Math.min(width * 0.46, height * 0.96);
  g.save();
  g.translate(width * (tall ? 0.5 : 0.3), tall ? y * (logo ? 0.6 : 0.52) : height * 0.365);
  g.scale(widthPx / 500, widthPx / 500);
  const ivory = '#fff9e9';
  function line(text, x, y, size, w, face = SERIF, color = ivory, italic = false) {
    g.save();
    g.font = (italic ? 'italic ' : '') + 'bold ' + size + 'px ' + face;
    g.fillStyle = color;
    g.textAlign = 'center';
    g.translate(x, y);
    g.scale(w / g.measureText(text).width, 1);
    g.fillText(text, 0, 0);
    g.restore();
  }
  g.shadowColor = '#01051e';
  g.shadowBlur = 9;
  g.shadowOffsetY = 3;
  if (logo) {
    const w = tall ? 198 : 162;
    g.save();
    g.imageSmoothingQuality = 'high';
    g.drawImage(logo, -w / 2, -147 - w / 6, w, w / 6);
    g.restore();
  }
  line('N E O N   G E N E S I S', 0, -90, 21, 238, SANS);
  g.fillStyle = ivory;
  for (const x of [-246, 134]) g.fillRect(x, -99, 112, 2);
  line('EVANGELION', 0, 5, 116, 505);
  g.fillRect(-246, 15, 492, 3);
  const name = { en: 'Girlfriend of Steel', ru: 'Стальная подружка', ja: '鋼鉄のガールフレンド' }[lang];
  line(name, -46, 78, lang === 'ja' ? 40 : 58, 394, SERIF, ivory, lang !== 'ja');
  line('2', 192, 85, 86, 52, SERIF, '#ff503d', true);
  line('nd', 233, 52, 32, 36, SERIF, '#ff503d', true);
  line(lang === 'ja' ? 'G I R L F R I E N D   O F   S T E E L' : '鋼 鉄 の ガ ー ル フ レ ン ド', 0, 123, 18, 265);
  g.restore();
}

// Turn only the purple enamel amber. The neutral metal, threaded collar,
// shadows and highlights keep the original shading in every frame.
function amber(data) {
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    if (r <= g + 9 || b <= g + 9 || !data[i + 3]) continue;
    data[i] = b * 1.09;
    data[i + 1] = g + (b - g) * 0.5;
    data[i + 2] = g * 0.7;
  }
}

// The printed face rotates out of view as the cover lifts. Track its centre
// in each original animation and put the name on the inner lip when open.
const LETTER_Y = [
  [113,112,108,102,94,85,74,62,50,39,28,21,15,10],
  [110,109,105,100,92,82,71,59,47,36,26,17,11],
  [111,110,107,101,94,84,73,61,49,36,26,18,11,6],
];
const LETTER_H = [11,11,11,11,11,11,11,10,8,7,5,4,2,1];
const START_TOP = [41,41,41,41,41,41,41,39,35,29,24,18,13,9,2,0];

function switchCover(renderer, sprite, sw, i) {
  const label = LABELS[renderer.lang][i];
  const cached = sw.covers.get(sprite);
  if (cached?.label === label) return cached.image;

  // Crop off the old plaque at the right of every frame. Widen only the
  // switch and its shadow, leaving the header and the binding undistorted.
  const crop = renderer.offscreen(72, sprite.height);
  const ctx = crop.getContext('2d');
  ctx.drawImage(sprite, 0, 0);
  const pixels = ctx.getImageData(0, 0, crop.width, crop.height);
  const data = pixels.data;
  const phase = sw.lit ? 15 : sw.phase;
  if (i === 0) {
    for (let y = 0; y < 41; y++) {
      for (let x = 0; x < crop.width; x++) {
        if (y < START_TOP[phase] || x < 4 || x > 61) data[(y * crop.width + x) * 4 + 3] = 0;
      }
    }
  }
  if (i === 3) {
    // The original Album bay includes two pixels of the spine on its left.
    for (let y = 46; y < 138; y++) {
      const k = y * crop.width * 4;
      data.copyWithin(k, k + 8, k + 16);
    }
    amber(data);
  }
  const cy = LETTER_Y[Math.min(i, 2)][phase];
  if (cy !== undefined) {
    // Carry the enamel grain through the old lettering before sizing the
    // same switch name for the wider face.
    const half = Math.ceil(LETTER_H[phase] / 2);
    for (let y = cy - half; y <= cy + half; y++) {
      const start = (y * crop.width + 10) * 4;
      for (let x = 11; x <= 55; x++) {
        const k = (y * crop.width + x) * 4;
        data.copyWithin(k, start, start + 3);
      }
    }
  }
  ctx.putImageData(pixels, 0, 0);
  const image = renderer.offscreen(117, sprite.height);
  const g = image.getContext('2d');
  g.drawImage(crop, 0, 0, image.width, image.height);
  // Widen the enamel lid but preserve the circular collar underneath.
  if (phase >= 9) {
    const y = [115, 102, 89, 82, 78, 76, 76][phase - 9] + [7, 2, 0, 0][i];
    const h = 153 - y;
    g.drawImage(crop, 6, y, 10, h, 10, y, 26, h);
    g.drawImage(crop, 16, y, 38, h, 36, y, 38, h);
    g.drawImage(crop, 54, y, 8, h, 74, y, 27, h);
  }
  if (cy !== undefined || phase >= 14) {
    g.translate(54, cy ?? (i === 0 ? 47 : 49));
    g.scale(1, cy === undefined ? 0.82 : LETTER_H[phase] / 11);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'bold 22px ' + SERIF;
    g.fillStyle = '#fffdf0';
    g.shadowColor = '#141320aa';
    g.shadowOffsetY = 1;
    g.shadowBlur = 2;
    g.fillText(label, 0, 1, 76);
  }
  sw.covers.set(sprite, { label, image });
  return image;
}

function extendCase(renderer, base, scenes) {
  const image = renderer.offscreen(W, H);
  const g = image.getContext('2d');
  g.imageSmoothingEnabled = false;
  // Keep the original top plate and spine. Extend the edge below the spine
  // and move the bottom rail, including its bolts, down by one row.
  g.drawImage(base, 0, 0, W, 512, 0, 0, W, 512);
  for (let y = 512; y < 649; y += 21) {
    const h = Math.min(21, 649 - y);
    g.drawImage(base, 0, 477, 63, h, 0, y, 63, h);
  }
  g.drawImage(base, 63, 364, W - 63, 137, 63, 512, W - 63, 137);
  g.drawImage(base, 0, 501, W, 99, 0, 649, W, 99);

  // Replace the printed START with the localized menu heading.
  for (let y = 37; y < 59; y++) {
    g.drawImage(base, 65, 36, 110, 1, 65, y, 110, 1);
    g.globalAlpha = (y - 36) / 23;
    g.drawImage(base, 65, 59, 110, 1, 65, y, 110, 1);
    g.globalAlpha = 1;
  }
  g.fillStyle = '#494638';
  g.textAlign = 'center';
  g.font = 'bold 28px ' + SERIF;
  g.fillText({ en: 'MENU', ru: 'МЕНЮ', ja: 'メニュー' }[renderer.lang], 119, 57, 107);

  // Span both old labels with one photograph. Preserve the four original
  // screw heads and enamel border by widening just the centre of each frame.
  for (const [i, scene] of scenes.entries()) {
    const srcY = 79 + Math.min(i, 2) * PITCH;
    const y = 79 + i * PITCH;
    g.drawImage(base, 252, srcY, 20, 130, 179, y, 20, 130);
    g.drawImage(base, 272, srcY, 98, 130, 199, y, 171, 130);
    g.drawImage(base, 370, srcY, 20, 130, 370, y, 20, 130);
    if (i === 3) {
      const frame = g.getImageData(179, y, 211, 130);
      amber(frame.data);
      g.putImageData(frame, 179, y);
    }
    g.save();
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.beginPath();
    g.roundRect(193, y + 9, 180, 115, 5);
    g.clip();
    if (scene) {
      const scale = Math.max(180 / scene.width, 115 / scene.height);
      const w = scene.width * scale, h = scene.height * scale;
      g.drawImage(scene, 283 - w / 2, y + 66.5 - h / 2, w, h);
    } else {
      g.fillStyle = '#23261e';
      g.fill();
    }
    g.restore();
  }
  return image;
}
