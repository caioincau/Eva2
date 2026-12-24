// The in-game start menu. Its three original results still go to the start script.
// Settings opens over the menu without ending the script's wait for a pick. So does Start, where the page gives
// the menu a `begin`: it asks New game or Continue, and only New game goes on to the script as the original's pick.
// Load goes to the script, which closes the menu and opens the system panel on a black screen; here the menu stays
// where it is behind that panel (`stays`), and goes only when a save is loaded.
import { KEY, LIFT_FRAMES, Panel, Row, Switch, frameNames } from './core/panels.js';
// The art may come upscaled, `f` of its pixels to one of the game's (picture-size.js). The places below stay in the
// game's pixels: what is made from the art is made at the art's size and marked with `f`, and `place` cuts and
// puts it in the game's pixels.
import { heightOf, paint as place, scaleOf, sized, widthOf } from './picture-size.js';

export const CITY = 'c220bg';
// Classmates, school lockers, the camera and the stereo.
export const MENU_SCENES = ['c079', 'c115', 'c045', 'c141bg'];
const LABELS = {
  en: ['START', 'LOAD', 'ALBUM', 'SETTINGS'],
  ru: ['СТАРТ', 'ЗАГРУЗКА', 'АЛЬБОМ', 'НАСТРОЙКИ'],
  ja: ['開始', '読込', 'アルバム', '設定'],
  es: ['EMPEZAR', 'CARGAR', 'ÁLBUM', 'AJUSTES'],
  pt: ['COMEÇAR', 'CARREGAR', 'ÁLBUM', 'AJUSTES'],
};
// starbase is 444 × 600. Insert one more bay at the seam below Album.
const PITCH = 148, W = 444, H = 600 + PITCH;
const SERIF = '"Times New Roman", "Hiragino Mincho ProN", "Yu Mincho", serif';
const SANS = 'Helvetica, Arial, sans-serif';
const AT_TITLE = new Set(['start', 'tsystem']); // the scripts the menu and Load's panel are worked from
// ms: the menu going once Load's panel has closed for good. Closed by its own box the script is back at the menu
// in some 220 ms (`wait 6`), well inside `after`; a load waits 2.5 s on black, the end of the game 0.5 s and a line.
const FADE = { after: 400, over: 500 };
const TITLES = { en: 'MAIN MENU', ru: 'ГЛАВНОЕ МЕНЮ', ja: 'メインメニュー', es: 'MENÚ PRINCIPAL', pt: 'MENU PRINCIPAL' };
export const menuTitle = lang => TITLES[lang];

/**
 * Where the menu's panel is on a window: on the left, with the title on the right; under the title where the
 * window is taller than wide (`tall`). `right` is the panel's right edge: the room from there to the window's
 * right edge is where Load's panel and the Pause Panel stand beside the menu (layout.js, `beside`).
 */
export function menuLayout(width, height) {
  const tall = width < height * 1.05;
  const s = tall ? Math.min(width * 0.98 / W, height * 0.7 / H)
    : Math.min(width * 0.435 / W, height * 0.94 / H);
  const x = (tall ? width / 2 : width * 0.236) - W * s / 2;
  const y = (tall ? height * 0.655 : height / 2) - H * s / 2;
  return { x, y, s, width, height, tall, right: x + W * s };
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
  constructor(settings, teamLogo, begin) {
    super({ slide: 10, from: -600, pressFrames: 5, menuClock: true });
    this.settings = settings;
    this.begin = begin; // asks New game or Continue; without it Start starts a new game at once
    this.confirmed = false; // New game was chosen: Start's pick goes to the script
    this.stays = false; // Load was picked: the menu is drawn on, closed, behind the system panel
    this.gone = null; // when that panel was first seen closed with the script still in it
    this.teamLogo = teamLogo;
    this.row = new Row([
      new Rocker('starst', 0, 29),
      new Rocker('starld', 1, 182),
      new Rocker('starab', 2, 333),
      new Rocker('starab', 3, 333 + PITCH),
    ], KEY.up, KEY.down);
  }

  open() {
    const stayed = this.stays;
    super.open();
    if (stayed) { // back from Load's panel: it never left, so it does not slide in again
      this.motion = null;
      this.y = this.to;
    }
    this.stays = false;
    this.gone = null;
    this.confirmed = false;
    this.row.keyboard = false;
    for (const sw of this.row.switches) {
      sw.phase = 0;
      sw.lit = sw.highlighted = false;
    }
  }

  under(point) {
    return this.state === 1 && !!point && this.row.switches.some(sw => sw.contains(point.x, point.y));
  }

  /**
   * Whether `point`, in the window's pixels, is on the team's logo, which Russian has over the title: a click there
   * opens the team's site (main.js). A few pixels round it count too, as the logo is thin under a finger.
   */
  onLogo(point, layout, lang) {
    if (this.state !== 1 || lang !== 'ru' || !this.credit || !point) return false;
    const { x, y, k } = lockup(layout, true);
    const [left, top, w, h] = logoPlace(layout.tall);
    const px = (point.x - x) / k, py = (point.y - y) / k;
    return px >= left - 8 && px < left + w + 8 && py >= top - 8 && py < top + h + 8;
  }

  tick(input) {
    if (!this.state) return;
    super.tick(input);
    if (!this.state) this.back = this.console = null;
  }

  /** The script closes the menu before it calls the system panel. After Load it is closed at once, where it stands. */
  close() {
    if (!this.stays || this.state === 0) return super.close();
    this.state = 0;
    this.motion = null;
    this.press = null;
    this.y = this.to;
  }

  /**
   * How solid the menu is drawn, 0 to 1: whole while it is open, and while Load's panel is over it. That panel
   * closed with its script still running means a save is being loaded, or the game ended: the menu fades out.
   */
  presence(game, now = performance.now()) {
    if (this.state !== 0) return 1;
    if (!this.stays) return 0;
    // the script the line at pc is from: the system panel's is merged into the one that calls it
    const stem = String(game.program?.ins[game.pc]?.stem ?? game.program?.stem ?? '').toLowerCase();
    if (!AT_TITLE.has(stem)) { // the save is in: the game is in its scene
      this.stays = false;
      return 0;
    }
    if (stem === 'start' || game.systemPanel.state !== 0) {
      this.gone = null;
      return 1;
    }
    this.gone ??= now;
    return 1 - Math.min(1, Math.max(0, (now - this.gone - FADE.after) / FADE.over));
  }

  shut() {
    super.shut();
    this.confirmed = false;
    this.stays = false;
    this.gone = null;
    this.back = this.console = null;
  }

  /** New game, chosen where `begin` asked: the script gets Start's pick on the menu's next frame. */
  startNow() {
    if (this.state !== 1) return;
    this.result = 0;
    this.picked = this.confirmed = true;
  }

  input(input) {
    if (this.state !== 1) return false;
    if (!this.picked && input.click && !this.under(input.pointer)) return false;
    if (!super.input(input)) return false;
    if (this.result === 0 && this.begin && !this.confirmed) {
      this.begin();
      return false;
    }
    this.confirmed = false;
    this.stays = this.result === 1; // Load: its panel comes over the menu
    if (this.result !== 3) return true;
    this.settings();
    return false;
  }

  get number() {
    return this.result === undefined ? 0 : this.result + 1;
  }

  /** `solid`: `presence`, how much of the menu is still there. */
  paint(renderer, layout, y, solid = 1) {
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
    g.globalAlpha = solid * Math.min(1, (y + 600) / 240);
    g.drawImage(this.back.image, 0, 0);
    g.scale(canvas.width / width, canvas.height / height);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.translate(x, layout.y + y * (layout.y + H * s) / 600);
    g.scale(s, s);
    if (this.console) place(g, this.console.image, 0, 0);
    for (const [i, sw] of this.row.switches.entries()) {
      const sprite = renderer.keyed(sw.picture(), [255, 0, 255]);
      const pic = renderer.held(sw, sprite && switchCover(renderer, sprite, sw, i)); // never the bare bay
      if (!pic) continue;
      // The Album picture contains the shadow on the bottom rail. Only the final row keeps it.
      const h = i === 2 ? 512 - sw.spriteY : heightOf(pic);
      place(g, pic, 0, 0, widthOf(pic), h, sw.x, sw.spriteY, widthOf(pic), h);
    }
    g.restore();
  }
}

function ramp(g, x, y, w, h, colors) {
  const fill = g.createLinearGradient(x, y, x + w, y + h);
  colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color));
  return fill;
}

/** The night city behind the menu, on a window `width` × `height`; the album has it behind it too. */
export function skyline(g, city, { width: w, height: h, tall }) {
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

/** Where the title's lockup is on the window: its middle, and `k` of the window's pixels to one of its own 500. */
function lockup({ width, height, tall, y }, logo) {
  const widthPx = tall ? Math.min(width * 0.84, y * (logo ? 1.5 : 1.74)) : Math.min(width * 0.46, height * 0.96);
  return { x: width * (tall ? 0.5 : 0.7), y: tall ? y * (logo ? 0.6 : 0.52) : height * 0.365, k: widthPx / 500 };
}

/** The team's logo over the title, in the lockup's own pixels: x, y, width, height. */
function logoPlace(tall) {
  const w = tall ? 198 : 162;
  return [-w / 2, -147 - w / 6, w, w / 6];
}

// Set the title as a single lockup, using the full width of each line.
function title(g, layout, lang, logo) {
  const at = lockup(layout, logo);
  g.save();
  g.translate(at.x, at.y);
  g.scale(at.k, at.k);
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
    g.save();
    g.imageSmoothingQuality = 'high';
    g.drawImage(logo, ...logoPlace(layout.tall));
    g.restore();
  }
  line('N E O N   G E N E S I S', 0, -90, 21, 238, SANS);
  g.fillStyle = ivory;
  for (const x of [-246, 134]) g.fillRect(x, -99, 112, 2);
  line('EVANGELION', 0, 5, 116, 505);
  g.fillRect(-246, 15, 492, 3);
  const name = { en: 'Girlfriend of Steel', ru: 'Стальная подружка', ja: '鋼鉄のガールフレンド', es: 'Girlfriend of Steel', pt: 'Girlfriend of Steel' }[lang];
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
  const f = scaleOf(sprite);
  const crop = sized(renderer.offscreen(72 * f, sprite.height), f);
  const ctx = crop.getContext('2d');
  ctx.drawImage(sprite, 0, 0);
  const pixels = ctx.getImageData(0, 0, crop.width, crop.height);
  const data = pixels.data;
  const phase = sw.lit ? 15 : sw.phase;
  if (i === 0) {
    for (let y = 0; y < 41 * f; y++) {
      for (let x = 0; x < crop.width; x++) {
        if (y < START_TOP[phase] * f || x < 4 * f || x >= 62 * f) data[(y * crop.width + x) * 4 + 3] = 0;
      }
    }
  }
  if (i === 3) {
    // The original Album bay includes two pixels of the spine on its left.
    for (let y = 46 * f; y < 138 * f; y++) {
      const k = y * crop.width * 4;
      data.copyWithin(k, k + 8 * f, k + 16 * f);
    }
    amber(data);
  }
  const cy = LETTER_Y[Math.min(i, 2)][phase];
  if (cy !== undefined) {
    // Carry the enamel grain through the old lettering before sizing the
    // same switch name for the wider face.
    const half = Math.ceil(LETTER_H[phase] / 2);
    for (let y = (cy - half) * f; y < (cy + half + 1) * f; y++) {
      const start = (y * crop.width + 11 * f - 1) * 4; // the pixel next to the lettering, on its left
      for (let x = 11 * f; x < 56 * f; x++) {
        const k = (y * crop.width + x) * 4;
        data.copyWithin(k, start, start + 3);
      }
    }
  }
  ctx.putImageData(pixels, 0, 0);
  const image = sized(renderer.offscreen(117 * f, sprite.height), f);
  const g = image.getContext('2d');
  g.drawImage(crop, 0, 0, image.width, image.height);
  g.scale(f, f);
  // Widen the enamel lid but preserve the circular collar underneath.
  if (phase >= 9) {
    const y = [115, 102, 89, 82, 78, 76, 76][phase - 9] + [7, 2, 0, 0][i];
    const h = 153 - y;
    place(g, crop, 6, y, 10, h, 10, y, 26, h);
    place(g, crop, 16, y, 38, h, 36, y, 38, h);
    place(g, crop, 54, y, 8, h, 74, y, 27, h);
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
  const f = scaleOf(base);
  const image = sized(renderer.offscreen(W * f, H * f), f);
  const g = image.getContext('2d');
  g.scale(f, f);
  g.imageSmoothingEnabled = false;
  // Keep the original top plate and spine. Extend the edge below the spine
  // and move the bottom rail, including its bolts, down by one row.
  place(g, base, 0, 0, W, 512, 0, 0, W, 512);
  for (let y = 512; y < 649; y += 21) {
    const h = Math.min(21, 649 - y);
    place(g, base, 0, 477, 63, h, 0, y, 63, h);
  }
  place(g, base, 63, 364, W - 63, 137, 63, 512, W - 63, 137);
  place(g, base, 0, 501, W, 99, 0, 649, W, 99);

  // Replace the printed START with the localized menu heading.
  for (let y = 37; y < 59; y++) {
    place(g, base, 65, 36, 110, 1, 65, y, 110, 1);
    g.globalAlpha = (y - 36) / 23;
    place(g, base, 65, 59, 110, 1, 65, y, 110, 1);
    g.globalAlpha = 1;
  }
  g.fillStyle = '#494638';
  g.textAlign = 'center';
  g.font = 'bold 28px ' + SERIF;
  g.fillText({ en: 'MENU', ru: 'МЕНЮ', ja: 'メニュー', es: 'MENÚ', pt: 'MENU' }[renderer.lang], 119, 57, 107);

  // Span both old labels with one photograph. Preserve the four original
  // screw heads and enamel border by widening just the centre of each frame.
  for (const [i, scene] of scenes.entries()) {
    const srcY = 79 + Math.min(i, 2) * PITCH;
    const y = 79 + i * PITCH;
    place(g, base, 252, srcY, 20, 130, 179, y, 20, 130);
    place(g, base, 272, srcY, 98, 130, 199, y, 171, 130);
    place(g, base, 370, srcY, 20, 130, 370, y, 20, 130);
    if (i === 3) {
      const frame = g.getImageData(179 * f, y * f, 211 * f, 130 * f); // read and put back in the canvas's own pixels
      amber(frame.data);
      g.putImageData(frame, 179 * f, y * f);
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
