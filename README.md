# Girlfriend of Steel 2nd

**[Play in your browser](https://second.ayanami.date/)** · [Play the first game](https://ayanami.date/) · [Engine specification](docs/engine-spec.md)

An unofficial browser port of GAINAX’s 2003 PC game *Neon Genesis Evangelion: Girlfriend of Steel 2nd*. Switch between English, Russian and Japanese mid-scene, revisit dialogue in the message log, or use the flowchart to explore other routes.

## Playing

| Action | Keyboard, mouse or touch |
| --- | --- |
| Advance dialogue | Click, tap, Enter or Space |
| Pause | P, Esc, the top tab or a swipe down |
| Skip to the next choice | Hold Ctrl or press and hold with two fingers |
| Switch language | L or the pause menu |

Saves stay in your browser. Before clearing site data or switching devices, open **Pause → Save data → Export**. Choose **Import** on the other device to restore them.

## Run locally

Use Node.js with full ICU support and npm. The project has no npm dependencies. The repository contains the player and build tools. Supply your own game files in the following directories, or set the corresponding environment variables.

| Directory | Environment variable | Edition |
| --- | --- | --- |
| `game-data/en/` | `GOS2_EN_DIR` | PC with Pearce Hillock’s 2015 English translation and the Kaworu-kun Ending Patch |
| `game-data/ru/` | `GOS2_RU_DIR` | PC with Evangelion Not End’s 2012 Russian translation |
| `game-data/ja/` | `GOS2_JA_DIR` | Optional Japanese PS2 edition (SLPM-65867) |

Both PC directories need `exec`, `event`, `FACE` and `imgfrm` archive pairs (each with an `.idx` and an `.lb5` file), plus the `mpi1/` and `mpi2/` sound folders. For Japanese, place `001.AFS`, `001.IDX`, `002.AFS` and `002.IDX` under `game-data/ja/RES/`.

Run `npm run dev` and open [localhost:5174](http://localhost:5174/). Set `PORT` to change the port.

The player reads the archives in place. It restores the original ending choices and applies [script corrections](server/script-fixes.mjs) in memory. The [language notes](docs/engine-spec.md#languages) explain how the translations and PS2 text line up with the PC scripts.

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
