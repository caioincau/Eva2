# Girlfriend of Steel 2nd

**[Play in your browser](https://second.ayanami.date/)** · [Play the first game](https://ayanami.date/) · [Engine specification](docs/engine-spec.md)

An unofficial browser port of GAINAX’s 2003 PC game *Neon Genesis Evangelion: Girlfriend of Steel 2nd*. Switch between English, Russian, Japanese, Spanish and Brazilian Portuguese mid-scene, revisit dialogue in the message log, or use the flowchart to explore other routes.

## Apps

The apps hold the whole game and play offline.

| | Download |
| --- | --- |
| Windows | [GirlfriendOfSteel2nd-Setup.exe](https://github.com/waifwu/Eva2/releases/latest/download/GirlfriendOfSteel2nd-Setup.exe), about 470 MB, Windows 10 or later |
| macOS | [GirlfriendOfSteel2nd.dmg](https://github.com/waifwu/Eva2/releases/latest/download/GirlfriendOfSteel2nd.dmg), about 480 MB, Apple silicon, macOS 13 or later |
| Android | [GirlfriendOfSteel2nd.apk](https://github.com/waifwu/Eva2/releases/latest/download/GirlfriendOfSteel2nd.apk), about 385 MB, Android 8 or later |

Neither desktop app is signed with a publisher’s certificate. On Windows choose **More info**, then **Run anyway**. On a Mac, try to open the app, close the notice, then choose **Open Anyway** under **System Settings → Privacy & Security**.

## Playing

| Action | Keyboard, mouse or touch |
| --- | --- |
| Advance dialogue | Click, tap, Enter or Space |
| Pause | P, Esc, the top tab or a swipe down |
| Skip to the next choice | Hold Ctrl or press and hold with two fingers |
| Switch language | L or the pause menu. English, Russian, Japanese, Spanish and Brazilian Portuguese |

Saves stay in your browser. Before clearing site data or switching devices, open **Pause → Save data → Export**. Choose **Import** on the other device to restore them.

## Run locally

Use Node.js with full ICU support and npm. The project has no npm dependencies. The repository contains the player and build tools. Supply your own game files in the following directories, or set the corresponding environment variables.

| Directory | Environment variable | Edition |
| --- | --- | --- |
| `game-data/en/` | `GOS2_EN_DIR` | PC with Pearce Hillock’s 2015 English translation and the Kaworu-kun Ending Patch |
| `game-data/ru/` | `GOS2_RU_DIR` | PC with Evangelion Not End’s 2012 Russian translation |
| `game-data/ja/` | `GOS2_JA_DIR` | Optional Japanese PS2 edition (SLPM-65867) |
| `game-data/psp/SCRIPT.THFS` | `GOS2_PSP_FILE` | Optional PSP edition with BlackLabel’s 2016 English translation: `PSP_GAME/USRDIR/SCRIPT.THFS`, or the disc image itself |
| `game-data/es/` | `GOS2_ES_DIR` | Optional script JSONs with mariosubaru’s Spanish translation (`script/en/*.json` or `*.json`) |
| `data/pt/` | `GOS2_PT_DIR` | Brazilian Portuguese line maps, one JSON a script, keyed by instruction index |

Both PC directories need `exec`, `event`, `FACE` and `imgfrm` archive pairs (each with an `.idx` and an `.lb5` file), plus the `mpi1/` and `mpi2/` sound folders. For Japanese, place `001.AFS`, `001.IDX`, `002.AFS` and `002.IDX` under `game-data/ja/RES/`. The game’s English text is the PSP translation’s, lined up through the PS2 scripts: the site build needs both.

`game-data/psp/edits.json` (or the file `GOS2_PSP_EDITS` names) holds the lines of that translation that have been reworded. Without it, the game shows the translation as it is. The [language notes](docs/engine-spec.md#languages) give its format. Restart the server after changing it.

Run `npm run dev` and open [localhost:5174](http://localhost:5174/). Set `PORT` to change the port.

The player reads the archives in place. It restores the original ending choices and applies [script corrections](server/script-fixes.mjs) in memory. The [language notes](docs/engine-spec.md#languages) explain how the translations, the PS2 text and the PSP translation line up with the PC scripts.

## Checks

| Command | What it checks |
| --- | --- |
| `npm run check` | Engine behavior |
| `npm run check-extras` | Player controls, settings and saves |
| `npm run check-languages` | Dialogue and speaker alignment |
| `npm run check-hints` | Hints across story routes |
| `npm run verify` | Game archives, script corrections and local server responses |

## Static build

Put FFmpeg with libopus and FLAC support, plus `cwebp` and `dwebp` from libwebp, on your `PATH`.

```sh
npm run build:pages
npm run check:pages
```

The first command writes the site to `dist/` and caches converted media in `.cache/`. The second compares the static files with the development server’s responses. Serve `dist/` at the root of a domain. The live site uses Cloudflare Workers Static Assets.

Keep `game-data/`, `dist/` and `.cache/` out of Git. They contain game files or converted media.

## Building the apps

The Windows, Mac and Android apps hold the static build. Build `dist/` first.

```sh
cd desktop
npm ci
npm run icon
npm run build:mac
npm run build:win
```

The disk image and the installer are written to `desktop/release/`. `npm start` runs the app from the folder without packing it.

```sh
cd android
./gradlew assembleDebug
```

The Android build needs the Android SDK, named in `android/local.properties`, and the icon that `npm run icon` draws. A release build, `./gradlew assembleRelease`, is signed with the key that `android/keystore.properties` names, or the properties file given with `-Pkeys=<path>`. Keep the key and its properties file out of Git: an app signed with another key cannot be installed over this one.

The apps take their version from `desktop/package.json` and look for a newer one in this repository’s releases. To put out a version, raise it there, build the three apps and make a release tagged `v` and that version, from `desktop/`:

```sh
gh release create v1.8.0 release/latest.yml release/GirlfriendOfSteel2nd-Setup.exe release/GirlfriendOfSteel2nd-Setup.exe.blockmap release/GirlfriendOfSteel2nd.dmg ../android/app/build/outputs/apk/release/GirlfriendOfSteel2nd.apk --title 1.8 --notes "What changed" --draft
gh release edit v1.8.0 --draft=false --latest
```

The Windows app updates itself from `latest.yml`, the installer and its `.blockmap`. The Mac and Android apps say a newer version is out and link to its file. Every release holds all five files under the same names, since the download links and the apps ask for the newest release’s files by name. Keep older releases up.
