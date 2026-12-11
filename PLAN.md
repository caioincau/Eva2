# Plan: Porting Girlfriend of Steel 2nd

The goal is to port **Neon Genesis Evangelion: Girlfriend of Steel 2nd** (GAINAX, PC 2003) the way the first game was ported. That means:

- a browser port with no dependencies, served from the game's own files;
- live language switching;
- the Pause Panel extras;
- a static copy for Cloudflare Pages;
- Windows, Mac and Android apps.

This file is the plan. The port lives in a repository of its own, apart from the first game's (`waifwu/Eva`).

## What We Have

| Copy | Where | What it is |
| --- | --- | --- |
| English | `~/Downloads/Neon Genesis Evangelion Girlfriend of Steel 2nd/` | The Japanese PC release with the 2015 English fan patch (Pearce Hillock) applied. `event.xdelta` is that patch's picture part. It is already applied: all 69 checksummed blocks of its output match `event.lb5` byte for byte. |
| Russian | `~/Downloads/Neon Genesis Evangelion Girlfriend of Steel 2nd RU/` | The 2012 Evangelion Not End translation (credits in its `links/readme.txt`). It was unpacked with 7-Zip from the NSIS installer in `~/Downloads/gos2.rar` (`gos2.exe`), which was never run. Its installer plugins and uninstaller were left out. |
| Japanese (PS2) | `~/Downloads/Shin Seiki Evangelion - Koutetsu no Girlfriend 2nd (Japan)/` | The PlayStation 2 edition (SLPM-65867, November 2004), for its Japanese text and original title cards. Copied out of the disc image in `~/Downloads/Shin Seiki Evangelion - Koutetsu no Girlfriend 2nd (Japan).zip`: `SYSTEM.CNF`, and from `RES/` the scripts (`002.AFS`, `002.IDX`) and pictures (`001.AFS`, `001.IDX`), 985 MB. The page offers Japanese only when these are there. |

- **The exe.** Both copies hold the same original `test03.exe`, byte for byte. The Russian copy adds a patched `test03_ru.exe`, which draws one letter a byte, 38 columns to a line, in a Russian font (spec, Text Window, Russian text).
- **Sound.** All 2,913 `.mpi` files are the same in both copies, byte for byte, so the port serves one set of sound for every language.

## What Carries Over from the First Game, and What Does Not

**The same as the first game**

- The `.idx`/`.lb5` archive layout.
- `BP3` 24-bit pictures (`0x88888888`).
- The script encryption (`0x0E - b`, keeping tab, CR and LF).
- Indented `if`/`loop` blocks, `call`/`return`, `#labels`, variables and arrays.
- Masks given as a second picture with an `m` suffix (`c059a1` / `c059a1m`), which `and-mask.js` already lays.

**Different**

- **Size.** One resolution: 800 x 600. Pictures are 800 x 436 above a 164-pixel text band. There are no HD sets, no ZDF films and no opening movie, so trimming, tiers and the movie replay drop out.
- **Sound.** 2,913 loose `.mpi` files in `mpi1/` (music, sound effects) and `mpi2/` (voices): 3.2 hours, 22,050 Hz, 16-bit. They are WAV files with `RIFF`/`WAVE` renamed to `MOPI`/`GEPO`, so swapping 8 bytes makes a WAV. Voices are one file per line, not one recording per scene.
- **Scripts.** 103 scripts in `exec.lb5` (Shift-JIS in English, cp1251 in Russian) in a different dialect of about 200 dotted commands: `anime.*` (about 45), `bmp.*`, `event2/3.*`, `face.*`, `text.*`, `print`, `select.*`, `command.*`, `se`/`se2`/`music`/`voice`/`sound`, `timer.*`, `savepoint`, `on.skip`. The full list is in `test03.exe`'s strings.
- **Text is typed, not pictures.** `print"..."` in pieces timed to the voice by `timer.wait`, with the codes `@c` and `@n`. From their use they look like "new page" and "new row"; phase 2 confirms it. This needs no line pictures and no OCR. `girl02.ini` names the font: DFP Pop in the English copy, Verdana in the Russian one, which also turns on a mode that looks like a letter-by-letter reveal (`MOJIOKURI_MODE=1`).
- **Menus are native code.** The start panel, system (save/load) panel, album, exploration command menu, choice window, text window and face frames are drawn by `test03.exe` from `imgfrm.lb5` art (`star*`, `span*`, `cm*`, `frm*`, `alb*`, `sysp*`). In the first game they were scripts. Their layout and timing have to be read from the exe.
- **Structure.** The story is exploration-heavy: 590 command menus and 565 choice windows. It has a partner route (`param[1]`: Asuka, Ayanami, Kaworu), 8 chapters plus a prologue (`dai0`–`dai8`), 6 game overs (`t9901`–`t9906`) and endings in `t81xx`.

## Languages

**Script text**

| Language | Source | Notes |
| --- | --- | --- |
| EN | English copy, 103 scripts | One, `t8104`, is a fan patch's draft the port leaves out (Decision 3) |
| RU | Russian copy, 102 scripts | |
| 日本語 | PS2 edition, 182 scripts | Laid over the English scripts, as Russian is: their text only (spec, Languages, Japanese). Neither PC copy has it: the English one keeps 59 commented-out Japanese lines, the Russian one 18 |

**Story pictures**

- The two copies differ in 97 of 1,330 pictures.
- **The English copy** relettered only the title cards and the copyright screen: `dai0`–`dai8`, `dai0e`, `daieva`, `c082` ("And now, Sunday"), `c233` ("Ten years later") and `z1`. Its signs and maps are still the Japanese originals; checked on `md006`, `c062`, `ma001`, `mq034` and `map01`. The original map panel already carries small English names.
- **The Russian copy** added Russian lettering to signs, maps and the chapter cards. It kept the original `z1`, and it adds two credit screens (`ene`, `list`).
- **The Japanese originals** of most of the 97 are therefore on hand: signs and maps from the English copy, `z1` from the Russian one. The title cards are not, in either copy (the Russian ones keep the Japanese words and add Russian under them, seen on `c082` and `c233`); the PS2 edition has all 13 in plain Japanese, smaller, and Japanese shows those.
- Phase 1 read the exact list from the patch itself: those 14, each almost wholly redrawn. Every other picture in the English `event.lb5` is one whole copy from the patch's source file, the release it was made for, so the other 83 of the 97 are as that release had them (the Japanese originals, though no Japanese copy is on hand to confirm it). (`npm run compare-pictures`, written to `data/picture-differences.json`.)

**Menu art (`imgfrm`)**

- The English copy has the original Japanese art, which the English patch left alone.
- The Russian copy relettered it, for example 見る → СМОТРЕТЬ and 終了 → ВЫХОД. All 322 pictures differ in bytes, but only 152 in pixels.
- English needs English lettered over the Japanese art at run time, as the first port does for Russian.
- Settled in phase 5: most of the art's Japanese stands beside English it already has (見る under "command: look", 開始 by START, 記録 by SAVE, システム by SYSTEM) and stays, as the English release had it. Three labels have no English: 終了 under the End switch (on the command bar and the system panel) and the system panel's knob labels 音声出力 and 文字送り遅延. The page letters them END, SOUND and TEXT DELAY (`public/js/lettering.js`).

**How the two script sets compare**

- **The same:** 94 of the 102 shared scripts, instruction for instruction.
- **Waits:** `t1110`, `t2104` and `t6402` each have one `timer.wait` shorter in Russian, and `t2103` drops four. Russian keeps its own.
- **`tsystem`** builds its save-slot messages differently.
- **`tinit`** adds the Russian team's credit screens.
- **`t2203`** differs only because the English copy has an unclosed quote at line 324, which the port closes (Decision 6, `server/script-fixes.mjs`).
- **`t2205`**: the English patch left one narration line in Japanese, at `#MM017` (lines 622 and 634), which the Russian copy translates. The port puts it in English (Decision 7).
- **`t5101`**: the English patch names the wrong speaker at line 158 (Shinji for Asuka). The port names Asuka (Decision 8).
- **`t8101`**, the branch at the climax, differs because the English copy carries a fan's patch:
  - The Russian copy has the original: two answers, the answer kept in `param[7]`, then `t8103` or `t8102`.
  - The English one has the [Kaworu-kun Ending Patch](https://www.tumblr.com/17th-angel/126473070916/neon-genesis-evangelion-girlfriend-of-steel-2nd), a fan's, made over the English translation: a third answer, "Find Kaworu-kun", goes to an English-only section headed "Kaworu Ending" (`#start09`, about 225 lines, 30 printed lines), which plays `c136`–`c138` and goes to the staff roll. Its author built it from `t4201`'s `c136`–`c138` and lines from other parts of the game, which is why all its voices are original files and its comments Japanese. The game has no Kaworu ending.
  - Phase 1 took the section for original material, from those voices and comments; the patch's release post settled it in phase 5. The scripts agree: the developers' comment at the choice in the Russian copy names two answers (１＝綾波を連れて立ち去る、２＝アスカとこの場に残る), and the English copy keeps a cut-down copy of it.
- **`t8104`**, headed カヲル君と一緒 (with Kaworu-kun), is the patch's earlier draft of the same scene: only in the English copy, and nothing loads it.

**Recommendation**

- The English scripts drive the game. Russian text is mapped onto them line by line.
- Settled in phase 5: the port leaves the Kaworu-kun Ending Patch out in both languages (Decision 3, `server/script-fixes.mjs`). The English climax is put back as the original has it, so the English `t8101` is the Russian copy's instruction for instruction, and `t8104` isn't served.

## Reuse Map from the First Port

Provisional: sorted from the modules' imports and roles, not yet read line by line.

| Kind | Files |
| --- | --- |
| **Probably reusable as is** | `decoded-cache.js`, `gl-quads.js`, `and-mask.js`, `orientation.js`, `site.js`, `asset-paths.js` (new routes), `icon.js` (new face), `fonts.js`, `prefetch.js` |
| **Reuse with rework** | `audio.js`: Web Audio, fades and loops carry over, but it was built around scene-long recordings, and the channels become music / se / se2 / voice / sound. `main.js`: wiring; keyboard, touch and gestures carry over. `front.js`: the start page. `panel-pause.js` and `panel-data.js`: the extras, redrawn in this game's art. `lookahead.js`: drives the new VM. `ui-words.js` / `lettering.js`: the approach carries over; the words are new. |
| **Rewrite** | `vm.js` command dispatch (keep its expression evaluator, labels, blocks and call stack), `stage.js` / `stage-core.js`, `panel-select02.js`, `panel-save.js`, `panel-album.js`, `title-layers.js`, `title-logo.js`, `flow.js` / `panel-flow.js`, `hint.js` |
| **Server** | `decoders.mjs`: keep the lb5 reader, `BP3`, PNG and decryption (add a charset), drop ZDF, `.bin` and the 1997 RU bitmaps, add the `.mpi` reader. `script-parser.mjs`: rewritten in phase 1 to tokenize as the exe does (spec, Script Runner, Tokens); the first port's comment, indent and label rules don't fit this engine. `server.mjs`: keep `/api/script`, `/api/img`, `/api/face`, `/api/audio`, drop `zdf`, `sub` and `lines`. |
| **Build** | `convert-sound`, `convert-pictures`, `build-pages`, `check-pages`, `page-preloads` and `picture-lookups` are adapted; `trim-pictures` is dropped; `verify-scripts` is rewritten. `desktop/` and `android/` are copied with a new identity. |

## Phases

Each phase ends in something that can be checked.

**0. Set-up**

- Done:
  - The Russian copy is unpacked next to the English one.
  - Their sound files are compared (the same).
  - The repository is started at `~/Desktop/Eva2`.
- Left: the GitHub repository; its name, and the Pages project's, are still to choose.
- The data paths are `GOS2_EN_DIR`, `GOS2_RU_DIR` and `GOS2_JA_DIR` (the PS2 edition's files, else `game-data/ja`, else the folder in What We Have).
- *Done when* the server lists all four archives of both copies and every `.mpi`. Met in phase 1: `/api/info`.

**1. Data layer**

- Decoders, `.mpi` to WAV, script decryption per charset, routes.
- `npm run verify` decrypts and parses all 205 scripts and resolves every picture, face and sound they name in both copies.
- Also:
  - Count the `imgfrm` pictures that differ in pixels.
  - List the pictures the English patch changed, from its instructions.
  - A short list of script fixes, applied after decryption and kept apart from the original files, each with its reason. The first: close the quote on English `t2203` line 324 (Decision 6). `verify` checks that each fix still finds the exact line it replaces.
- *Done when* verify passes with zero missing references, or with a short list of real ones from the original.
- Done. `npm run verify` passes in about 4 seconds:
  - The parse of the original scripts gives the totals the spec was written from: English 57,527 command lines using 138 commands, 1,378 assignments, 3,797 `if` and 15 `loop`; Russian 57,258, 138, 1,379, 3,796 and 15. Every command word is one of the exe's 174. Every `if` and `loop` goes where its indentation means. The parser's tokens were also compared with the emulation's on every line of both copies (185,816 lines, no difference), and verify checks the argument counts of every `print` and `select.ic` line.
  - Names: 13,731 in the English scripts (13,643 once the port leaves the Kaworu-kun Ending Patch out, Decision 3) and 13,646 in the Russian are looked up (pictures, portraits, sounds, scripts and labels, read per argument as the exe does, `public/js/core/commands.js`). No other argument in the scripts matches a file name. None that can be reached is missing. The original names two sounds it doesn't have, on three lines: music `aa_10` and `aa_27` (in `t4102` and `t4201`, played only `if flagMusic==1`, and `flagMusic` is never set to 1). The English copy's `t8104` also calls 11 labels it doesn't have, but nothing loads it. Verify checks both reasons, not only the names.
  - About 1,900 names in each copy are written in another case than the file, so the port looks every name up ignoring case.
  - One name comes from a variable: `bmp.load s1` in `talbum`, the album entry just picked, which is one of the 81 `album.prefile` names.
  - All 3,638 pictures in both copies decode, and all 2,913 sounds are 22,050 Hz 16-bit PCM (2,802 mono, 111 stereo).
  - The fix list (`server/script-fixes.mjs`) holds one fix, `t2203:324`, and verify checks it still finds its line.
  - `npm run compare-pictures`: 152 of the 322 `imgfrm` pictures differ in pixels, and the English patch changed 14 `event` pictures, all title cards and `z1` (see Languages, Story pictures). It writes `data/picture-differences.json`.
  - The server (`server/`) answers `/api/info`, `/api/script`, `/api/img` (event), `/api/frm` (imgfrm), `/api/face` and `/api/audio` (WAV) for both copies; verify calls each route without opening a port.

**2. Command spec from the exe**

- Static analysis of `test03.exe` with REA, written up in [docs/engine-spec.md](docs/engine-spec.md).
- Read so far:
  - all of `anime.*`: the command map, the layer tick (shake + two scroll slots + `locate`), all 8 motion curves, `SetHikariMonoMode` (additive "light" drawing, flickering at random in modes 3 and 4), frame animation (`SetTimeTable` / `SetTimeCount`), masks (black opaque, white transparent; 10 of the 218 masks use colour), the viewports, `mirror` (a copy, not a flip) and `CopyScroll` / `CopyJoGeDo`;
  - the frame clock: 37 ms, about 27 fps, traced from the main loop to the layer tick. `girl02.ini` can change it, and the Russian copy's does: 41 ms (24 fps);
  - the config file `girl02.ini`: the frame rate, the font (a Japanese pop font in the English copy, Verdana in the Russian), the line-break list, and the player's setting for whether text types out or appears at once;
  - the script runner: lines run back to back until one waits; the tokenizer; a missing argument reads as 0;
  - control flow: `goto`, `call`, `return`, indented `if` blocks, `loop` as a do-while, bare-label calls, `load` with `tsystem` merged in;
  - waits: `timer.wait` counts 10 ms units on its own clock, `wait n` counts frames, `text.wait` waits for the text and then a click, `voice.wait` for the voice to end; left click or Enter / Space goes on, and right click or Esc skips (it cuts timer, voice and text waits short);
  - the text window: its pictures and place, `print`, the `@c` / `@n` codes, one character a frame when typing, 4 lines of 41 byte-columns, 38 in the Russian exe (63 forced wraps in the English text, 18 of them splitting a word), the font and colour, the "NEXT" marker;
  - choices: `select` / `select.ic`, picking and cancelling, mouse and keyboard, and the box's pictures and sizing;
  - the command bar: five covered switches along the bottom edge (Look, Talk, Move, System, End), whose covers lift when highlighted and which light for 3 frames when pressed; Left and Right step through them; Look, Talk and Move are 1–3, and System and End call `TSYSTEM` and `TSYSTEM_END`;
  - backgrounds: `bmp.load` swaps at once, or pans a picture larger than 800 × 436 over 70 frames; `bmp.overlap` is a cumulative blend that eases out (18 frames at the default speed); showing one of 81 listed pictures unlocks its album entry;
  - portraits: five windows at fixed places, two frame styles (the metal frame, and an orange "ON LINE" frame added to the picture), instant open and close;
  - event windows: `event2` shows a photo in a framed 320 × 240 view and `event3` without a frame, with a camera flash (white, clearing to the photo), a pan, a fade and a shake;
  - sound: four channels (voice, se, se2, music) that `sound.*` also reaches by number; volume 0–1000 and a balance pan 0–2000, both linear; fades of about 2.8 s in and 1.8 s out, timed by the audio stream and not the frame rate; a voice counts as playing until 250 ms after its end; `voice name` queues a voice behind the current one;
  - variables: 48 built-ins (`param[40]`, `flags[100]`, `select.number`, `savepoint.flag` and others) last the whole game, while a script's own `.name=` variables last until the next `load`; an unknown name is an error;
  - saves: `savepoint` marks where a scene starts; a save keeps that place, the call stack, the music, each channel's volume and pan, and every variable as it is at save time; a load replays the scene from the line after the savepoint, and `savepoint.flag` lets the scene skip its arrival text;
  - `on.skip`: Esc during any wait jumps once to a label, used to skip the opening and the credits.
  - blocks: indentation only matters to a false `if` (skip to the next line at its indent or less) and to `loop` (back to the first line of the block above); checked over every `if` and `loop` in the scripts;
  - expressions: `* / %` bind tighter, and everything else, `&&` and `||` included, runs left to right; all 1,352 distinct expressions in the scripts give the same result as in C except three typos (`if x=1` reads as `if x`), one of which (`t1105`) shows the player three remarks in a row, which the port fixes (Decision 5);
  - the panels: the start panel (Start, Load, Album), the system panel (8 save slots with Save, Load and Void switches, End, a sound on/off knob and the text type-out knob) and the album (9 pages of 3 × 3 thumbnails the engine scales down from the pictures); their places, slides, picks, keys and results, checked by putting the pictures together; only the system panel's switches (black) and the start panel's (magenta) have a transparent colour; the album's unlocks and the text setting are kept in `girl02.ini`, while the sound knob lasts the session only. The album's presses last 2 frames, a page fills in one thumbnail a frame, the page number sits between the arrows and the highlight is an orange ring; on the system panel, Up and Down keep the column, and a knob highlighted by a key likely nudges 2 px. All read from the exe, not seen running.
  - drawing: each frame the scene is restored, then the anime layers, start panel, system panel, text window, choice box, `event2`, `event3`, portraits, album and command bar draw into one buffer in that order; the countdowns after closing only wipe the strip under the picture; the choice highlight loops 5 frames of 6 ticks; `event3.load a,b` shows `a` at once, cutting a running fade; the background's colour fade is never started; errors show an Abort / Retry / Ignore box; the debug keys are off in both copies.
  - coverage: the exe's handlers compare 174 command names; emulating its tokenizer over the raw bytes of every line in both copies finds 138 in use, the same set in both, all described in the spec. One English line breaks in the original and is fixed in the port (Decision 6); the Russian copy puts a space at the end of its strings, so a final Cyrillic letter (a Shift-JIS lead byte to the engine) takes the space instead of the closing quote.
- Tools:
  - Ghidra 12.2 (Homebrew, with OpenJDK 25) decompiles the whole exe in under a minute, through REA's command line (`rea decompile-all`).
  - Ghidra's settings are saved in REA's own config (`~/.config/rea/rea.json`). After a restart, the REA server inside Claude lists Ghidra as available; the exe has not been opened through it yet, since the command line's output covers the work so far.
  - Functions Ghidra didn't mark (the layer tick `0x40ed90`, the top loop `0x4170f0`, the frame loop `0x405330`) are read from the raw disassembly (`objdump`, or Hopper through REA), found by scanning for calls and jumps.
- Phase 2 is done: every command the scripts use has a written meaning. What is left unread (spec, Still To Read) is detail the port can do without, or decide by playing the original.
- Phase 1's parser tokenizes as the engine does (spec, Script Runner, Tokens), lead bytes inside strings included, and `verify` checks its totals against the emulation the spec was written from.
- *Done when* every command in the scripts has a written meaning. This is the longest unknown in the plan.

**3. Vertical slice (English)**

- `tinit` → `start` (start panel) → `t1100` → `t1101`, the heavily animated opening (`c001`–`c004`) → `t1102`, the first exploration with the command menu.
- *Done when* it plays through with voice, music, sound effects, faces and text, and every command does what the phase 2 spec says.
- Optional reference: the original running under Wine (`wine64` is installed), started by you, for side-by-side screens. No phase depends on it.
- Done. `npm run dev` and open http://localhost:5174/ (`?lang=ru` for the Russian copy, not checked yet).
  - **The engine core** (`public/js/core/`, no browser code): the script runner with the original's top loop (after any wait, one line runs before the wait state is looked at again), expressions, variables, waits in the frame loop's order, the timer clock, the text window, choices, the command bar and the start panel, the four sound channels as the script sees them, and the picture area (`stage.js`: the background and its fades, the 30 anime layers with their motions, frames, masks, light modes and clips, and the portraits). The page and the headless player drive it the same way, through one `env`.
  - **The page** (`public/js/`): files load as the lines need them, and each script's pictures and sounds start loading when the script arrives; a line whose files aren't in yet waits, while the 10 ms clock and the sounds run on. Canvas 2D draws the whole frame in the original's order: grey masks become alpha, colour masks take two draws, light mode is `lighter` (or `lighten`) at the flickering strength, and a fade starts from the scene as last shown. Web Audio plays the channels with the original's volume, balance pan and fades. Real time drives the clock, and it stops while the page is hidden.
  - **Read from the exe for this:** 30 layers, each hidden until `anime.init` shows them, drawn 0 to 29, and what `init` and `DeleteAll` reset (spec, Layers); and a choice leaves the wait state at 1, so the line after a pick runs at once and the one after it only when the box has closed (spec, Choices, After a choice).
  - **Not built yet, and said so on screen:** the system panel answers as if its close box were picked, saving and loading do nothing, and the album is cancelled at once, so Load and Album on the start panel, and System on the bar, come back with a notice. They are phase 4.
  - **`npm run check`** (under 2 s) checks the core against the spec: every expression reads as C would except the known typos; the text layout gives 63 wraps and 29 scrolls in English (96 and 18 in Russian); the scroll curves, the first pass of a time table, the looping shake's envelope and `bmp.overlap`'s length at every speed the scripts use; the frames after a choice; and the slice, played headless, reaches `t1102` with no error, no missing file and no command left undone. Esc skips from `t1100` and `t1101`, and Load and Album come back to the start panel. `npm run play-headless` prints a run.
  - **Seen in the browser:** the copyright card, the start panel's slide and lifts, the titles, all four scenes of the opening (layers moving, masks, light, steam), text typing out with the NEXT marker, Esc skipping, the command bar's lifts and presses, a choice by mouse and by keys, moving home, System's and Load's notices (again on a second press), End's question, End → Yes → the thank-you line → Play again, and both portrait styles (opened from the console: the slice's scripts only close them; `t1103` opens the first). The sound channels were read from the audio graph at the script's volumes and pans, not listened to.
  - **Real time:** 26.96 frames a second over 64 s (37 ms a frame), and the scripts arrive at the same frames as in the headless run (`start` 221, `t1100` 280, `t1101` 610, `t1102` 2,120). Lines waited on files for 16 ticks in 82 s, all at a script's start: a `load` doesn't fetch the next script ahead, so its first files load then (8 ticks, 0.3 s, at `t1102` from the local server). Over the network this pause grows; the look-ahead prefetch (phase 6) fetches the next script early. Prefetched sounds are never dropped either; phase 4 needs a bound.
  - **Left for later:** the scripts after the slice play headless until the auto-player's fixed picks loop in `t1103`'s exploration; phase 4 follows every route. The text is lettered in a sans face at 24 px; the original's pop font fills more of the line.

**4. The rest of the engine**

- Choices, every exploration, `event2`/`event3` windows and shake, `bmp.overlap` / `bmp.flash`.
- The system panel with save, load and delete; the album (9 pages of 9 plus viewing); the staff roll; game overs; endings.
- *Done when* a headless run follows every route to every ending and game over with no unknown command and no missing file. In detail (`npm run explore`):
  - every script the `load` lines reach from `tinit` is visited, and every ending (`t8102` and `t8103` through the staff roll) and game over (`t9901`–`t9906` through `t9999`) gets back to `start`;
  - every command line runs at least once, or is listed with its reason (the only expected ones are those `verify` already explains: `t8104`, since left out (Decision 3), and the `aa_10` / `aa_27` music lines). *That expectation was wrong: the scripts hold hundreds of lines no flow can reach, under labels nothing names (see the results below).*
  - no errors, missing files, commands not done or stubs; each problem comes with the picks that lead to it;
  - the album is explored with every entry unlocked, each entry picked;
  - at each command bar's first visit, a save, a load and a run to the next bar, with any variable that differs from the run without the load reported (the spec says this was not checked scene by scene).
- How the explorer works: the real engine, driven through its frame loop as a player would (right click cuts timer and voice waits, text shows at once). At each choice, command bar, panel pick (start panel, system panel, every album entry) and `random`, and at Esc where a skip target is set, it forks: the script, the line, the call stack, the variables, the skip target and the last choice number. States already seen are not run again; a merge audit (`--audit N`) checks that merged states lead to the same places. System and End are taken at one command bar only. Every leg starts with the same saves, so saving and loading don't spread through the search; they are checked on their own at each bar.
  - **Order.** Each way into a script starts a context, worked depth first; a context with nothing new for 5,000 branches is parked (500 for ways into a script past its first eight on the same route, `param[1]`). Then random walks from the parked contexts look for exits deeper than the search went, and what they find in other scripts is searched in turn. Depth first alone parked inside the exploration loops, whose exits take up to several hundred picks: route 1 never got past `t2104`, which the album's `c088` and `c089` showed (every album picture is shown somewhere in play, so one no route shows is a route missed).
  - **Reasons** (`scripts/unrun-reasons.mjs`): a static reach over each script's flow, merged with `tsystem`, finds the lines that can't run in the original either. For the rest it names the test, pick or loop that no route followed got past, and whether the search parked in that script. `--reasons file` writes every line.
- Done, but for what's listed as left. `npm run explore` takes about 4½ minutes and 1 GB; `npm run check` still under 2 s.
  - **The engine core** gained the photo windows (`event-window.js`: `event2` in its frame, `event3` without, the colour fades, the scroll, `loadOverLap`, the pair load and the shake); the system panel (Save, Load and Void over eight slots, End, the close box, the sound and text knobs); saves (`saves.js`, a record per slot in the browser's storage: the savepoint's script and line, the call stack, the music, the channel levels and every variable, placed again by line and command word when the script's index no longer fits); and the album (`album.js`: nine pages of nine, unlocked by the five picture commands and kept in the browser's storage, thumbnails one a frame, keys, pointer and presses as the exe reads). `print` reads indexed names (`countSchool[4]` in `t3104`), which the first full run turned up. No stubs are left.
  - **The page** draws the system panel, the album (thumbnails scaled without smoothing, through `alb1msk`) and both photo windows. Decoded pictures and sounds are kept up to about 384 MB (one script's prefetch can pass 200 MB, most of it music): files used and idle longest go first, then prefetched files not used yet, the furthest ahead first, and nothing used or loaded in the last 5 s; a dropped file is fetched again when a line or a draw asks for it. The baked masks and thumbnails are kept up to 160 MB.
  - **Read from the exe for this:** the album's pointer and keys (`0x406a40`) and picks (`0x4077f0`), the system panel's highlight and keys (`0x40b5c0`), and the event windows (spec, Event Windows).
  - **Explored** (`npm run explore`, English): all 102 scripts the `load` lines reach; every ending through the staff roll and every game over back to `start`; no errors, missing files, commands not done or stubs; the merge audit clean (1,000 merged states, 81,461 branches). The album: all 81 entries picked and viewed, and all 81 of its pictures shown in play. Save and load at 587 bars' first visits: 536 back as they were, 51 with a counter one higher (the original does the same: see spec, Saves), none otherwise different.
  - **Lines not run:** 895 of 58,762. 473 can't run in the original either (399 under labels nothing names, 48 under labels only those name, 26 after a jump). The other 422 are behind tests that never passed (232) or always passed (185) on the routes followed, and 5 behind an `on.goto` or `select.goto` that always jumped, a pick never made or a `saveload.load` that always loaded. 340 of those 422 are in scripts where the search parked.
  - **Seen in the browser:** the system panel from Load (switches, lamps, knobs; Esc back to the start panel) and from System on `t1102`'s bar: Save to slot 2 (its question, the lamp, the record in the browser's storage), Load from it (the variables as saved, play on from the savepoint through the arrival text back to the same bar) and Void (the lamp off, the record gone); then a save at `t1502`'s bar, a page reload, and Load from the start panel into `t1502` before the page had fetched it: back at the same bar with all 46 story variables as saved, music `m208` and the background; the cache through four large scripts in a row (609 files dropped, settling at 288 MB, the scene still drawing), and the on-screen background dropped by hand, back in 64 ms; the album with nothing unlocked, then with every entry unlocked from the console: page 2's thumbnails, an entry viewed and back on the same page, keys to the arrows and back, a page turned by Enter, Esc back to the start panel; and the photo windows in `t1106` (the scroll), `t1502` (the white fade-in, `event3`'s shake over `event2`) and `t2104` (the `loadOverLap` chain and the pair load). Reached by jumping to their labels from the console, so the scenes around them weren't played.
  - **Quirks of the original the port keeps:** a load runs the arrival lines between the savepoint and the bar again (51 bars bump a counter twice; at `t2106`'s bar at line 1017 the load runs the second of Hyuga's arrival talks, which also sets the story flag `param[3]`, as moving away and back to the place would); `t1103`'s bar at line 137 needs two picks, the first only ending a wait left over; a pointer resting on an album thumbnail takes the highlight back from the keys every frame.
  - **Left for later:** "every branch followed" holds for 2 scripts only. The search is bounded (parking, the walks, 800,000 states), so the 422 lines above are unproven either way; a longer search reaches a few more (2 million states ran 10 more lines). Russian is phase 5.

**5. Languages**

- A build-time line map from the English scripts to the Russian ones: by instruction index in the matching scripts, aligned by hand in the rest, with voice ids as anchors.
- Live `L` switching; Russian pictures and menu art in Russian; English lettering over the Japanese menu art.
- The `#start09` handling from Languages above (in the end, leaving the patch out: Decision 3).
- *Done when* switching mid-scene shows the same line in the other language in every script.
- Done. `npm run check-languages` takes about 35 s, Japanese included.
  - **The line map** (`server/line-map.mjs`, spec, Languages) pairs the scripts' lines by index or by their longest common run, in under 50 ms for all of them: 8,187 English lines get Russian (8,127 argument lists, 56 text assignments, 4 waits skipped). The Russian copy's `t2104` line 1852 loses its quote to a Shift-JIS lead byte; the map takes its text, though nothing runs it.
  - **The engine** keeps each line's text in both languages and switches between them mid-scene: the text window lays its text out again as far through as it had typed, an open choice gives its items in the other language, text variables follow, and saves keep the language and both texts. The page fetches the Russian copy's own pictures and menu art while Russian is shown, drawing the English ones until they are in; `L` switches, and the page starts in `?lang=` or the language last shown.
  - **Checked against the Russian copy** (`npm run check-languages`): statically, both copies have the same scripts, every English text line has its Russian twin, every Russian line is an English line's twin but `tinit`'s, and the English climax is the Russian copy's instruction for instruction. Played from every script with random picks, the native Russian scripts and the English ones showing Russian give the same 195,093 texts, choices and waits (5,241 of the 7,549 print lines among them). 21,326 switches after a print and 28,144 at a choice lay out what a run in Russian holds and come back as they were, in every script with text but `talbum` (its text shows over unlocked album pictures only, seen in the browser); 188 switches that stay give the same 89,459 events after them as a run in Russian all along, and the same window at the 101 where a print's window could be compared (78 while text typed); a save made with text variables set loads in the other language with them in it.
  - **Seen in the browser:** the start panel, command bar, choice box, system panel and album in both languages; a switch while text types (the same share typed, typing going on in the other language), with a choice open (the highlight kept), and on the save question (`Сохранить в № 00?`); a save made in Russian loaded in English; the Russian chapter card in `t1102b`; a start in Russian through the Russian team's credit screens; `L` with a Russian keyboard layout (read by the key's place, `KeyL`, where it types д); and, after the caches' keys changed, the four-script cache test again (597 files dropped, settling at 287 MB) and the album's pages. With the patch left out, the climax (`t8101` from `#aaaaa`) offers its two answers in English and Russian, and the first sets `param[7]` to 1 and goes on to `t8103`.
  - **English lettering** (`public/js/lettering.js`): END, SOUND and TEXT DELAY over the three Japanese-only labels, on the 36 English pictures that hold part of them, as each arrives. The Japanese strokes are taken out row by row from the plate on either side, keeping the switch's shadow, and the English is set in the same place in a switch's frames as on the plate under them, shaded as the plate is; every frame of both End switches was checked over its plate. Each of the 36 has its own Russian version, which Russian shows (checked).
  - **The Kaworu-kun Ending Patch left out** (Decision 3, `server/script-fixes.mjs`): seven lines of the English `t8101` put back as the original has them (two answers, `param[7]`, `t8103` or `t8102`), its `#start09` section cut and `t8104` not served. `npm run explore` after: all 102 scripts the `load` lines reach, 57,732 of 58,626 lines run (136 fewer in all, the patch's; 894 not run, one fewer), every ending through the staff roll and every game over back to `start`, the same 587 bars, and no errors, missing files, commands not done or stubs.
  - **Japanese, from the PS2 edition** (Decision 2; spec, Languages, Japanese): its scripts are the Windows ones' language, so its lines pair with the English ones as the Russian do. 8,206 of the 8,209 English text lines have their Japanese (three print a text variable): 8,188 by the longest common run, 3 by hand, and the 15 of `tsystem` and `talbum`, which the PS2 edition hasn't got, written by the port in the system panel's own words (記録, 読込, 抹消, 終了). Speakers are written as the Windows Japanese does, アスカ「見ないでよ」. Its timing and routes are the English scripts', so English and Japanese play the same; the PS2 staging isn't used. `L` goes English, Russian, Japanese; `?lang=ja` starts in it. Japanese shows its original title cards, the copyright notice and the menu art without the port's English lettering, and its letters are widened to the original's 30 px a character, so a line fills the window as it did. `npm run check-languages` plays every route in Japanese against English and switches through all three languages.
  - **The story's `rand`** depends on frames: the stage's effects draw from the same numbers every frame, as in the original, so English and Russian can go different ways where the scripts roll a die. The check gives the stage its own numbers to compare the two.

**6. Port extras**

- Start page (About / Download / Play), Pause Panel (skip, quick save and load, log, chapter jump, settings, export and import), Font setting, touch gestures, pause when hidden, look-ahead prefetch.
- Three need a new design for this game:
  - **Pacing.** Voices are per line, so it becomes an auto-advance setting.
  - **Wide layout.** The text band and faces move onto an enlarged 800 x 436 picture.
  - **Hint and flowchart.** With 590 menus and route flags, the hint (run ahead, fewest picks) should carry over; the flowchart is designed after phase 4.
- *Done when* each extra works with mouse, keyboard and touch.
- Done, but for what's listed as left. `npm run check-extras` (41 checks, under a second) and `npm run check-hints` (about 22 s) are new; `check`, `check-languages`, `explore` and `verify` pass as before. Each extra was also used in the browser: every Pause Panel row, the strip, the switches and the close box with the mouse; the same by the keys alone, the strip's buttons through Tab; taps, holds, swipes and two fingers as touch events.
  - **In the 2nd game's own art.** Nothing of the first port's look is carried over, only what its extras do. The Pause Panel is the album panel (`albm01`), the one panel of this game that is a screen in a frame: its plate relettered PAUSE PANEL (ПАНЕЛЬ ПАУЗЫ on the Russian copy's art, in its own face), its nine screens joined into one for lists and kept as nine for the chapters, its two rocker switches turning pages, its close box, and its LED digits showing the page or the chapter. Inside, the text window's amber on its brown, rows lettered as the choice box letters its items, and the choice box's own highlight. It slides in as the album does. The strip at the top edge is the original's own full-screen strip (`frmbar1`) with Pause and Fullscreen in place of Exit and Fullscreen. The start page is HTML drawn after the same panel (`public/css/site.css`). Art is made in `public/js/panel-art.js`, the panel is `pause-panel.js`.
  - **The original's keys stay.** Right click and Esc are its skip, so they do not open the Pause Panel: `P`, the strip, or a swipe down do. Inside the panel right click, Esc or a long press goes back a page.
  - **Pause Panel:** Return to the game, Skip to the next choice, Quick save, Quick load, Hint, Message log, Chapters, Flowchart, Settings (language, text type-out, auto-advance, font, layout, full screen, voice, music and sound-effect volumes), Save data (to a file, from a file), Return to the start panel. While it is open the game's clock and sound stand still. It opens by itself when the page is hidden during a scene, and the clock stops while hidden in any case.
  - **Skip** is the original's skip repeated, 24 frames a display frame, until a choice or a command bar: Ctrl held, two fingers held, or the panel's row (a click stops that one). It cuts waits, voices and text as right click does; fades run their length, as in the original.
  - **Pacing became auto-advance** (Settings, off at first): a read line is clicked on by itself, half a second after its voice ends, or after 0.7 s and 55 ms a letter where there is none. Only a text's click wait is touched; choices, bars and panels wait for the player.
  - **Checkpoints** (`core/game.js`, behind `settings.extras`, so the engine checks run as before): the game notes a record at each script's first line, each savepoint and each command bar. A record made at a bar is the original's own save: the last savepoint's place with the variables as they stand, so a load starts again from that savepoint. Quick save keeps the last record (`gos2.quick`); the record made on entering each scene is kept (`gos2.entries`, built-in variables only) for the jumps. A jump or quick load clears the screen and sound, then loads the record as `saveload.load` does. Checked: 64 scenes of a whole play entered again from their records each left for the same script with the same variables as the play had.
  - **Chapters and flowchart.** `npm run flow` reads the scripts' `load` lines into `public/js/flow-data.js`: 96 scenes in 9 chapters with 109 links (`check-extras` fails if the file is stale). Chapters shows the nine title cards on the album's nine screens; the flowchart shows every scene, lit once played, with its picture and where the game is now. Both go back only to scenes already entered, after a Yes.
  - **Hint** (`public/js/hint.js`): a copy of the game with nothing drawn or heard is run ahead from where the player stands, every pick tried breadth first, until a `load` that is not a game over. Counters (variables a line adds to) are left out when two places are compared, or every Talk would make a new place; a rougher leg-by-leg way is found first (under 25 ms) and given if the fewest picks are not found in 4 s. Checked by playing on hints alone: three seeds from Start reach the staff roll (68 to 72 scripts, about 40 hints each), and each of the 90 scenes played from its own first line leaves it. The longest hint is 23 steps (`t1105`), the slowest about 2 s; most are under 10 steps and 0.2 s. A play on the rougher way alone also reaches the staff roll (its longest hint 100 steps, its slowest 20 ms). At a choice of the story's own the hint says so and names no pick. The original's bar that needs a second pick after a wait (spec, Command bar) is handled.
  - **Font** (sans-serif, serif, rounded; from the computer's own faces) and **wide layout** (`public/js/layout.js`): the 800 x 436 picture alone, with the text window (86% solid), the choice box, the portraits and the command bar moved up 164 rows onto it, the black round the bar's plates cleared; the pointer is moved back by the same table. Original is the layout at first, since it is the game as made; the first port starts wide. Panels, the title, the album and the staff roll use the full 800 x 600.
  - **Volumes:** voice, music and sound effects, ten steps each, as gains after the scripts' own (`audio.js`).
  - **Touch:** tap is a click (on lifting, so the highlight follows the finger first), a half-second hold is right click, a swipe down opens the Pause Panel, a tap at the top edge brings the strip down, a drag moves the log and the flowchart, two fingers held skip. The strip's two buttons are also real buttons for the Tab key and screen readers.
  - **Look-ahead** (`assets.js`): on entering a script, each script its `load` lines name is fetched with its first 16 files; the rest of a script's files are asked for only once the game enters it. Skipping through `t1101` into `t1102` from the local server: 11 frames waited on files with it, 35 without (`?ahead=0`), one run each.
  - **Start page:** Play (start, language, the controls) and About. There is nothing to download until phase 8, so Download is a paragraph in About, not a tab.
  - **The Pause Panel on a phone** (`layout.js`, `phoneLayout`). On the game's picture a row of the panel is 29 rows tall, about 14 px on a phone held upright. So where the screen is worked by touch (a coarse pointer, or the last pointer a finger) and a row would be under 44 px, the panel takes a second form on a canvas of its own (`#panel-screen`) that is as large as the screen, inside its safe area, in the screen's own pixels; the game's canvas under it is left as it is. The chassis is the same art put together again at that size (`makePhoneChassis`): the plate cut short and lettered with the page's name, the rail, the screen's frame as corners and whole edges, the switches' housing and the digits scaled. Rows are 44 to 52 px tall; a list longer than the screen moves with the finger, shows how far down it is, and the two switches page it; each setting shows its value between two marks, and a tap on a mark lowers or raises it; Chapters is a list of nine; the flowchart's boxes are 34 px tall on a 48 px pitch with the picture beside the chart, or under it where the screen is narrow; a note shows over the screen's foot; a Back plate and a larger close box stand in for the right button. A screen larger than the panel (a tablet: the panel stops at 640 x 920) darkens round it. Turning the phone lays the panel out again where it stands. `check-extras` holds the layout at twelve screens from 320 x 568 to 1024 x 768: every control at least 44 x 44, on the screen, clear of the others, four rows or more showing. The desktop's panel is drawn by the same code from its old numbers: its eleven pages were hashed before and after, and are the same pixel for pixel.
  - **Left:** touch was tried with synthetic touch events, not on a phone. The phone panel was looked at and tapped through at 320 x 568, 375 x 667, 568 x 320, 667 x 375 and 768 x 1024, each page in English or Russian and Settings in Japanese; the other sizes `check-extras` names are held by its numbers alone. The keys were tried in it too (the highlight stays in view as it moves down a long list), and a screen turned or resized while it is open, to the desktop's form and back. Off the Pause Panel a phone's targets are still the game's own size: the strip's two buttons are about 60 x 15 px on a phone held upright (the swipe down is the way in by touch), and the choice box and the command bar are the game's art, scaled with its picture. In Russian at 320 px wide the two longest setting values are set in smaller, narrowed letters to fit between their marks. Full screen: the button asks the browser for it, and says so if the browser refuses; the test browser's pane never answered the request, so the change itself was not seen there. The save file was made and read back through the page (a good file and one that is not a save file), but no real download or file dialog was clicked. A save file's settings apply at once; its language and type-out setting at the next start. Going from the wide layout into a panel changes the picture's shape at once, with no transition.

**7. Smaller files and the Pages build**

- Sound to Opus and FLAC, checked against the WAV lengths. Pictures to lossless WebP, with the Russian set as overrides.
- `build:pages` and `check:pages`. Expected size: a few hundred MB and about 5,000 files, well inside Pages' limits.
- *Done when* `check:pages` matches the server byte for byte.

**8. Apps**

- `desktop/` and `android/` with a new app id, product name and icon. The updater points at this game's releases.
- Android signing: a new key, or the existing one reused. A new app id works with either. The existing key is never replaced or printed.
- *Done when* all three install and play offline.

**9. README and credits**

- In the first README's style. Credit the English patch and Evangelion Not End's Russian team.

## Risks

- **Phase 2 sets the pace.** The `anime.*` motion math and the native panels can only be read from the exe. With Ghidra it goes quickly: the `anime.*` effects, the hardest part, were read in one session.
- **Japanese came from another edition.** Neither PC copy has the Japanese text, so it is the PS2 edition's (2004), which may word some lines differently from the PC release of 2003; no unpatched PC copy is on hand to compare. The PS2 edition also drops a few lines and adds others, which Japanese doesn't show, as it runs the PC scripts.

## Decisions for You

1. **Where it lives.** Decided: a new repository and a Pages project of its own, the two sites linking to each other. The first game's updater, Download buttons and in-app notices read the newest release of `waifwu/Eva` under fixed file names, which a second game's releases there would have broken. The 2nd game gets its own app id (for example `date.ayanami.gos2`) and its own save storage. Still to choose: the repository's name and the Pages project's.
2. **Japanese.** Decided: added now, before phase 6, from the PS2 edition's scripts (`~/Downloads/Shin Seiki Evangelion - Koutetsu no Girlfriend 2nd (Japan).zip`), as no unpatched PC copy is on hand. Its text is laid over the English scripts and speakers are shown as the Windows Japanese does, アスカ「見ないでよ」 (the PS2 draws a name box the Windows engine hasn't got). The 15 system and album messages, which the PS2 edition does differently, are the port's own Japanese. An unpatched PC copy's `exec.lb5` would still give the PC wording.
3. **The Kaworu ending.** Decided: leave it out, in both languages. It was first decided as "offer it in Russian too, labelled by the port", while the English copy's third answer at the climax was taken for original material. It is the [Kaworu-kun Ending Patch](https://www.tumblr.com/17th-angel/126473070916/neon-genesis-evangelion-girlfriend-of-steel-2nd), a fan's addition made over the English translation, and the game has no Kaworu ending; the developers' own comment at the choice, kept in the Russian copy, names two answers. The climax offers the original's two answers, as the Russian copy does, and `t8104`, the patch's draft, isn't served (`server/script-fixes.mjs`).
4. **Game speed.** Decided: 37 ms a frame in both languages, drawn at the display's rate. The same exe reads its frame rate from `girl02.ini`. The English copy's file leaves it at the engine's default of 37 ms a frame (about 27 fps); the Russian copy's sets 41 ms (24 fps), about 10 % slower. Everything in the game counts frames (scrolls, fades, typing, waits), so a faster clock would only play it faster. The port keeps the 37 ms clock and draws between frames (`public/js/smooth.js`, spec, Frame Clock): layer scrolls, the background's fades, the panels' slides and the photo windows' pans and fades glide at the display's rate, while shakes, animation frames, typing and blinking step with the game. `?smooth=0` draws each frame as it is. `npm run check` plays three routes with and without it and gets the same lines, waits and random numbers.
5. **The `t1105` typo.** Decided: fix it. On the school rooftop (`#DLG_MG010`), three conditions use `=` instead of `==`, so the original shows the first three remarks in a row on every visit (and the fourth after them from the fourth visit on), where the writers meant one per visit. The port reads the three as `==` in both languages (`server/script-fixes.mjs`), so each visit has its own remark.
6. **The `t2203` missing quote.** Decided: fix it. In the English patch, Kensuke's voiced line at `#MM002_b` ("We mustn't turn back. Let's keep moving ahead.") has no closing quote, so by the code the original shows an Abort / Retry / Ignore error box and then `0` in the text window, with his voice playing (read from the exe, not seen running). The port shows the line as written, closing the quote; the Russian copy has the line intact.
7. **The `t2205` line left in Japanese.** Decided: put it in English. In the mine shaft at `#MM017`, on arriving and on Look, the English copy shows 坑道・ＭＭ０１１地点だ。フダが壊れてるけど…… untranslated, the one narration line the English patch missed; the Russian copy has «Шахта 011. Правда, табличка покосилась.». The port shows "It's Tunnel Point MM011. / The sign's broken, though……", worded as the patch words the other points ("It's Tunnel Point MM012.") (`server/script-fixes.mjs`).
8. **The `t5101` speaker.** Decided: fix it. At `#c141` Shinji says "Asuka's mobile is ringing." and the answer, voiced by Asuka (`v14107`), reads "Shinji: Shinji's mobile." in the English copy. The Russian copy (Аска: «Это твой телефон.») and the PS2 edition (アスカ「シンジの携帯」) name her. The port shows "Asuka: Shinji's mobile." (`server/script-fixes.mjs`). Found by the Japanese check of speakers' names, the only English name of 2,304 that disagreed.
