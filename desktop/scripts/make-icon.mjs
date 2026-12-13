/**
 * The app's icon: Asuka's face, cut from the game's own portrait of her as the page cuts its tab icon
 * (public/js/icon.js), so no copy of it is kept with the source. Run by Electron before the app is packed:
 * it draws the face in a window that is never shown and writes build/icon.png, which electron-builder turns
 * into the .exe's icon.
 *
 * It writes the Android app's icon as well (android/): the same face with more of the portrait around it,
 * since a phone cuts its icons to a shape of its own and shows only the middle two thirds of the picture.
 *
 * And the Mac app's (build/icon-mac.png): the face in the rounded square a Mac's icons are, with the clear
 * edge around it that they have, at the 1024 px a Mac asks for.
 */
import { app, BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.resolve(process.env.GOS2_SITE_DIR || path.join(HERE, '..', '..', 'dist'));
// The portrait, as public/js/icon.js names it. A static copy keeps its pictures under an id made from all of them
// (g/<id>/), one folder of it a build.
const PORTRAIT = ['en', 'face', 'fc013.webp'];
function face() {
  const sets = fs.readdirSync(path.join(SITE, 'g'), { withFileTypes: true }).filter((e) => e.isDirectory())
    .map((e) => path.join(SITE, 'g', e.name, ...PORTRAIT)).filter((f) => fs.existsSync(f));
  if (sets.length !== 1) throw new Error(`${sets.length} copies of ${PORTRAIT.join('/')} under ${path.join(SITE, 'g')}, where one is expected`);
  return sets[0];
}
// As in public/js/icon.js, in shares of the portrait (120 x 130 in the game, twice that upscaled): from her brows
// to her chin and no wider than her cheeks
const CROP = { x: 25 / 120, y: 47 / 130, size: 76 / 120 };
const SIZE = 256;
const OUT = path.join(HERE, '..', 'build', 'icon.png');
// Apple's measure for a Mac icon: a rounded square of 824 px in the middle of 1024
const MAC = { size: 1024, inset: 100, radius: 185, out: path.join(HERE, '..', 'build', 'icon-mac.png') };
// The face in the middle two thirds: the same middle, half as wide again. That reaches past the portrait's foot,
// where the icon is left black, as what lies behind it is (ic_launcher.xml); a phone's shape cuts that part off.
// 432 is the picture's size on the sharpest screens (108 dp at four pixels a dp).
const ANDROID = {
  crop: { x: CROP.x - CROP.size / 4, y: CROP.y - (CROP.size / 4) * (120 / 130), size: CROP.size * 1.5 },
  size: 432,
  out: path.join(HERE, '..', '..', 'android', 'app', 'src', 'main', 'res', 'drawable-nodpi', 'ic_launcher_foreground.png'),
};

app.disableHardwareAcceleration();
app.dock?.hide(); // a Mac: nothing of this is shown, not in the Dock either
app.whenReady().then(async () => {
  try {
    if (!fs.existsSync(path.join(SITE, 'site.json'))) {
      throw new Error(`No static copy at ${SITE}. Run "npm run build:pages" in the folder above first.`);
    }
    const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true, webSecurity: false } });
    await win.loadURL('about:blank');
    const FACE = face();
    // `crop` is in shares of the portrait's width (a square: its height is the same number of pixels); `inset` and
    // `radius`: the picture is drawn that far in from the edge, its corners rounded that much
    const cut = (crop, size, inset = 0, radius = 0) => win.webContents.executeJavaScript(`(async () => {
      const img = new Image();
      img.src = ${JSON.stringify(pathToFileURL(FACE).href)};
      await img.decode();
      const c = document.createElement('canvas');
      c.width = ${size};
      c.height = ${size};
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.fillStyle = '#000';
      if (${radius}) {
        g.beginPath();
        g.roundRect(${inset}, ${inset}, ${size - 2 * inset}, ${size - 2 * inset}, ${radius});
        g.clip();
      }
      g.fillRect(${inset}, ${inset}, ${size - 2 * inset}, ${size - 2 * inset});
      // drawn whole and placed so that the cut fills the square: a cut that reaches past the portrait leaves black
      const side = ${crop.size} * img.naturalWidth;
      const k = ${size - 2 * inset} / side;
      g.drawImage(img, ${inset} - ${crop.x} * img.naturalWidth * k, ${inset} - ${crop.y} * img.naturalHeight * k, img.naturalWidth * k, img.naturalHeight * k);
      return c.toDataURL('image/png');
    })()`);
    const write = async (out, crop, size, inset, radius) => {
      const data = await cut(crop, size, inset, radius);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, Buffer.from(data.split(',')[1], 'base64'));
      console.log(`[make-icon] ${out}`);
    };
    await write(OUT, CROP, SIZE);
    await write(ANDROID.out, ANDROID.crop, ANDROID.size);
    await write(MAC.out, CROP, MAC.size, MAC.inset, MAC.radius);
    app.exit(0);
  } catch (err) {
    console.error(`[make-icon] ${err.message}`);
    app.exit(1);
  }
});
