# Engine Spec: Read from `test03.exe`

What the original engine does, read from `test03.exe` (sha256 `6f55973d…9d33e29`, identical in the English and Russian copies) by static analysis with REA, using Ghidra 12.2 and Hopper. Nothing here comes from running the game.

- Each entry says how sure it is.
- Addresses are virtual addresses in the exe (image base `0x400000`).
- "Uses" counts lines in the 103 English scripts, leaving out commented-out lines.

## Notation

- **Division.** All integer division is C division, rounding toward zero. `a / 4096` below is that, which the exe writes as `(a + (a<0 ? 0xfff : 0)) >> 12`.
- **`S(x)` and `C(x)`** are the engine's fixed-point sine and cosine (`0x423d10`, `0x423cf0`):

  ```
  S(x) = trunc(sin(x · 2π / 4096) · 4096)
  C(x) = trunc(cos(x · 2π / 4096) · 4096)
  ```

  So there are 4096 angle units to a turn (1024 is a right angle), and the result is a 12-bit fixed-point fraction. The conversion is MSVC `_ftol2`, which truncates toward zero.

## Frame Clock

Established, except where marked.

| Timer | Period | What its callback does |
| --- | --- | --- |
| Frame clock (`0x430870`) | `1000 / n` ms when `n` (`0x44cacc`, the ini key `DEBUG_SYSTEM_TIMER`) is 10–50, otherwise **37 ms (about 27 fps)** | Sets the frame event (`0x45d410`) |
| Fast timer (`0x430790`) | 10 ms | Takes 10 off each of four millisecond countdowns (`0x45d3f0`–`0x45d3fc`), then services two other routines (`0x430620`, `0x431cf0`) |

- **The frame rate comes from `girl02.ini`.** `0x44cacc` is field `+0xcc` of the config object at `0x44ca00`, which `0x42bec0` fills from the key `DEBUG_SYSTEM_TIMER` (see Config File). An earlier byte scan for the absolute address missed this, because the write goes through the object's base.
  - The English copy's ini has no such key, so its clock runs at the 37 ms default.
  - The Russian copy's ini sets `DEBUG_SYSTEM_TIMER=24`, so it runs at `1000 / 24` = 41 ms (24 fps), about 10 % slower.
  - No script command sets the frame rate.
- **Each pass of the main loop** (`0x405330`, disassembled at `0x405420`–`0x405530`):
  1. calls the panel and screen helpers. One of them (`0x404c30`) hands the mouse position and key codes to the open panels, the command bar and the select box (see Panels). The others were not read (likely drawing the panels);
  2. calls `0x404f90`, which calls the anime manager's tick (`0x40db10` → `0x40d1e0`), which runs every layer's tick (`0x40ed90`), and then draws the windows and panels (see Drawing);
  3. makes more calls, likely the screen flip and sound update (not read);
  4. calls `0x40feb0`, which handles the mouse and polls the frame event until it is set, then loops.

  So one anime "tick" or "step" below is one frame: 37 ms, or 41 ms in the Russian copy. Ghidra did not mark `0x40d1e0`, `0x40db10` or `0x40ed90` as functions; they were found by scanning for call and jump instructions.

**For the port:** one frame every 37 ms in both languages, and the screen drawn at the display's rate (`public/js/main.js`, `public/js/smooth.js`). Before each frame the page notes where the moving things stand, and each draw places them between that and the frame's result, by how far the clock has come toward the next frame. So the display runs up to one frame behind the game.
- **What glides:** layer scrolls (slots A and B; along each motion's curve unrounded, since a slow pan's whole pixels come several frames apart), the background's `bmp.overlap` fade and its last step, the panels' slides, and the photo windows' scroll, colour fade and overlap.
- **Motion boundaries.** A new motion, a loop restart, a jump to the end, a `locate` or an interrupted fade normally takes effect immediately. Each scroll slot is judged by itself, so one that restarts leaves the other gliding.
- **Loops that carry on.** A looping scroll of n steps takes n + 1 frames, the last of them its jump back to the start. 17 pictures are drawn to be carried on through that jump, and `public/js/core/loops.js` lists them with how. The scroll's length in frames stays the original's.
  - *The picture repeats, a step or so past the scroll's end* (`c161bb1`, `c189e1`): the glide goes on to the next lap.
  - *The picture repeats exactly at the scroll's end* (`light9`, `light9s`, `light10`, `c041bg1`, `c076bg`, `c148bg1`, `c148h1`, `c212h`, `c212k`): the original shows the same view twice and so stands still for a frame each lap, one frame in five in `c041bg1`. The port spreads the lap evenly over its frames instead.
  - *The picture's two ends differ* (the roadside `c002`, the speed lines `c011`, `c011r1` and `c011r2`, the hills `mw001bg` behind the monorail): the original cuts. The renderer blends the two ends into each other once. The first lap of `mw001bg` still opens on the picture as drawn.
  - *The ends differ and a lap is shorter than the screen* (the sky `mn006bg` over the hangar, 640 pixels a lap): the lap before dissolves into the next over 54 frames (2 seconds), both still moving.
  - Any other loop jumps back as the original's does. `?smooth=0` draws every loop at its scripted positions using the original pictures, without panorama blending or crossfades between laps.
- **Frame strips.** A linear edge scroll that moves one whole view per tick selects animation frames. The three monorail pictures (`mw001`, `mw001n`, `mw001s`) each hold four 800 × 436 frames side by side. The train and its mask advance together in whole frames while the scenery behind them scrolls smoothly.
- **What steps with the frame, as in the original:** shakes (they change direction every frame), animation frames, light flicker, typing, faces, the select box and the blinking marks.
- Nothing the game reads changes. `npm run check` plays three routes with and without it and gets the same lines, waits and random numbers.
- **`DDX_DDFLIP_WAIT`** in `girl02.ini` (0 in both copies) has not been traced.
- Likely: the four countdowns back the script's `timer.*` commands.

## Config File

Established, from the loader `0x42bec0` and the savers `0x42c1e0` and `0x42c110`. At start-up the engine reads `girl02.ini` (section `[GirlFrend 02 for windowsXP]`) into the config object at `0x44ca00`, key by key, with `GetPrivateProfileStringA`. Numbers go through `atol`, so a missing key reads as 0.

| Key | Field | English copy | Russian copy | Used for |
| --- | --- | --- | --- | --- |
| `DEBUG_SYSTEM_TIMER` | `+0xcc` (`0x44cacc`) | missing, so 0 | 24 | The frame clock: `1000 / n` ms for `n` of 10–50, otherwise 37 ms |
| `MOJIOKURI_MODE` | `+0x44` (`0x44ca44`) | 0 | 1 | 0: `print` shows its text at once. Otherwise the text types out (see Text Window). It is a player setting: the system panel's text knob changes it, and the panel writes it back (`0x42c1e0`) on every pick and on close (see Panels) |
| `FONTNAME` | `+0x9c` (string, buffer `0x44caa0`) | `ＤＦＰPOP1体W9` | `Verdana` | The face of every font the engine creates (`0x42e3a0`) |
| `KINSOKU` | `+0xac` (string, buffer `0x44cab0`) | `"、。」"` | the same | Characters that may hang past the end of a line (`0x411a80`, see Text Window) |
| `MASTER_VOLUME` | `+0x40` | 1000 | 1000 | Not traced |
| `DDX_DDFLIP_WAIT` | `+0x48` | 0 | 0 | Not traced |
| `ALBUM01`–`ALBUM09` | `+0xd0`, an array of 9 | −65536 | −65536 | The album's unlocks (see Backgrounds, Album unlocks). Written back by `0x42c110` on every `load` (`0x417400`) and when the game ends (`0x41aca0`), as 9 keys numbered `01`–`09` on a prefix built at run time (`0x44cbf4`), so likely `ALBUM01`–`ALBUM09`. `ALBUM10` is in both files, but only 9 are read |

- The other keys are paths and debug switches the port doesn't need: `INSTALLMODE`, `PATHCDROM`, `PATHCDROMMPI2`, `PATHLIBREAD`, `PATHLIBTEXT`, `PATHWAVEMPI1`, `PATHWAVEMPI2`, `PATHEVENT`, `DEBUG_KEY`, `DEBUG_BLACKBMP`, `DEBUG_TEXTLOAD`, `NETWORK_MODE`. `DEBUG_KEY` (`+0x38`, `0x44ca38`) turns on the debug keys and `DEBUG_BLACKBMP` is `+0x34` (`0x44ca34`); both are 0 in both copies (see Drawing, Debug keys).
- The exe has the string `標準ゴシック` (Standard Gothic) next to the file name. Whether it is the font used when `FONTNAME` is missing was not traced.
- The exe is the same in both copies, so the two copies differ in speed and font only through this file.
- `MOJIOKURI_MODE` is saved whenever the player changes it, so each copy's value is likely what its last player chose, not a default. With the key missing it reads 0: text at once.
- Nothing writes `DEBUG_SYSTEM_TIMER` back, so the Russian copy's 24 was put there on purpose.

## Script Commands

**Dispatch.** Each command family is a chain of name comparisons against the line's command word (`0x420f60`), with one handler per name. `anime.*` is `0x4182e0`.

- **Routing** (`0x41a560`). The main dispatcher sends a line to a family by a case-sensitive prefix test on the command word (`0x420f90`, `strncmp`): `text.`, `event2.`, `event3.`, `bmp.`, `anime.`, `timer.`, `select`, `face`, `album`, `command`, `startpanel`, `systempanel`, `sound`, `voice`, `se2`, `se`, `music`, `saveload` and `savepoint`, in that order, with the single words (`print`, `wait`, `load`, `goto`, `if`, …) checked between them. A word that only starts with a prefix still goes there: an assignment to a variable named `seen` would reach the `se` family. Within a family, an unknown name reports an error (`0x401770`). Names compare case-sensitively; labels don't (see Control Flow).
- **Coverage.** The handlers Ghidra marked compare 174 command names (a handler it missed would only add unused ones). Tokenizing every line of both copies the engine's way (an emulation of `0x4237e0` and the routing) finds 138 of them in use, the same set in both, each described in this spec. No line is misrouted by a prefix, and no bare-label call is used. The other 36 are unused; the ones not covered elsewhere:

  | Command | Effect |
  | --- | --- |
  | `bgfunction n` | Sets a background field (`0x410290`: `+0xb18`) and clears the unused colour fade |
  | `loadMerge name,name2` | Loads `name` with `name2` merged in, where `load` merges `tsystem` (`0x417400`; `load` also calls `0x417200` first) |
  | `sleep ms` | Blocks the whole program for `ms` (`Sleep`) |
  | `memory_check_point`, `memory_check_dump` | Debug log (`0x41e760`) |

- **Extra arguments are ignored.** `anime.load c163,1` (2 uses, `t6101` and `talbum`) and `voice jinari2,1` (2, `t7101`) read only the name. Missing ones read 0 (below), as in `anime.locate 500` (`t9902`), the six-argument `SetScroll02` / `SetScroll03` lines (18) and the four-argument `SetTimeTable` lines (31).

**Arguments.**

- `0x421000(n)` on the argument reader at `0x44c8d8` reads argument `n` (1-based) as a number. It is evaluated as an expression (`0x41d450`), so a variable name or a sum works wherever a number does.
- `0x421330(n)` reads it as a string.
- `0x4210e0()` gives the token count, the command word included. So `SetShow 3,4` has a count of 3, and its loop reads arguments 1 to count − 1.
- **A missing argument reads as 0.** The tokens live in a pool of nodes that is reused from line to line (`0x423500` clears them to an empty string, `0x423710` fills them). An argument past the end therefore reads a cleared node, the empty string, which evaluates to 0.
  - One exception: if the line is the longest the session has tokenized so far, there is no spare node, and the lookup (`0x41d940`) stops on the last token. The missing argument then reads as the last argument. Early lines such as `anime.SetScroll02 …,1,1` (8 tokens) make this rare. The port should read 0.
  - `SetTimeCount` reads one more argument than it was given. That extra 0 leaves the entry alone.

**Layers.**

- The anime manager is the object at `0x448834`.
- `anime.c n` / `anime.current n` selects layer `n`. Most commands then act on that layer, reached as `[[mgr+0x10]+8]`.
- Each layer embeds a picture object at `+0x5c` (class constructor `0x4042b0`). A field at layer `+X` is at `+(X − 0x5c)` in that object's own methods.
- **There are 30 layers**, 0–29, made once at start-up (`0x40db40`, called at `0x40dc36` with 30) as a linked list at manager `+0xc`. Nothing adds or removes layers later; `anime.c` past the end selects the last.
- **A new layer starts hidden**: the layer constructor (`0x40e560`) sets hidden (`+0`) to 1 and state (`+4`) to 0. So nothing draws until `anime.init` (which shows them all) or `SetShow`.
- **The layers draw in list order, 0 at the back** (`0x40d1e0` walks the list from its head and calls the layer tick `0x40ed90` on each).
- **Show and hide** (`0x40cf20`, on a layer or the manager): showing sets hidden 0 and state 1; hiding sets hidden 1, state 3 and a count of 2.
- **`anime.init`** (`0x40dc40`): `DeleteAll`; then every layer is reset (`0x40e6d0`: both scroll slots and the shake off, position 0,0), its crop and screen clip are switched off (`0x40cfa0`, `0x40d040`) and its light mode cleared; the manager is shown (`0x40d080`); the handler then sets `viewport 0,0,800,436` and shows every layer.
- **`DeleteAll`** (`0x40d2d0`) hides the manager (`0x40d090`), so no layer draws until `init` or `DrawEnable`, and clears every layer's frames, masks and time table (`0x40e710` → `0x4028f0`), selecting layer 0. It leaves positions and motions alone.

### `anime.*` Command Map

| Command | Uses | Arguments → handler | Known so far |
| --- | ---: | --- | --- |
| `load name` | 1349 | `0x40d3e0` | Loads a picture into the layer |
| `locate x,y` | 792 | `0x40d9e0` | Sets the layer's base position (`+0xc`, `+0x10`) |
| `c n`, `current n` | 1083 | `0x40d370` | Selects the layer |
| `SetHikariMonoMode mode,a,b,c` | 527 | `0x40da30` | Light (additive) drawing; see below |
| `SetScroll02 x0,y0,x1,y1,steps,type,loop` | 438 | `0x40d5a0` → `0x40e7f0` | Scroll slot A; see below |
| `SetShow n,…` / `SetHidden n,…` | 407 / 404 | `0x40d320(n, 0 or 1)` → `0x40cf20` | Show or hide each listed layer. A hidden layer is not ticked at all (see Layer Tick) |
| `init` | 338 | `0x40dc40`, viewport 0,0,800,436, show all | Resets the layers |
| `SetJoGeDo dx,dy,steps,loop` | 181 | `0x40d7f0` → `0x40e950` | Decaying shake; see below |
| `SetTimeCount d1,d2,…` | 167 | `0x40d4b0` → picture `0x401e60` | Sets the duration of time-table entries 0, 1, … in order; a 0 leaves one alone. See Picture Frames |
| `LoadAndMask pic,mask` | 159 | `0x40d430` → `0x402b50`, `0x4034d0` | Loads `pic` as the next frame (like `load`) and `mask` as the mask of the same frame number. See Masks |
| `lm name` | 146 | `0x40d430(name, name+"m")` | Same as `LoadAndMask name,namem` |
| `SetScroll dir,steps,type,loop` | 102 | `0x40d550` → `0x40ea50` | Edge-to-edge scroll in slot A; see below |
| `SetScroll03 x0,y0,x1,y1,steps,type,loop` | 100 | `0x40d600` → `0x40e840` | Scroll slot B; see below |
| `DeleteAll` | 89 | `0x40d2d0` | |
| `viewport x1,y1,x2,y2` | 63 | `0x40cfe0` → `0x40e7a0` on every layer | Sets every existing layer's screen clip. See Viewports |
| `mirror a,b` | 58 | `0x40d8c0` → `0x40e9d0` → picture `0x403480` | Not a flip. Appends copies of all of layer `a`'s frames (and their masks) to layer `b`, each with a default time-table entry |
| `SetPictureScroll02` / `SetPictureScroll` / `SetPictureScroll03` | 58 / 40 / 5 | Same handlers as `SetScroll02` / `SetScroll` / `SetScroll03` | Aliases |
| `SetTimeTable i,frame,dur,mode,next,count` | 38 | `0x40d4f0` → picture `0x403780` | Sets time-table entry `i`. See Picture Frames |
| `SetHiddenAll` / `SetShowAll` | 34 / 10 | `0x40cf60(1)` / `0x40cf60(0)` | |
| `CopyScroll a,b` | 23 | `0x40d770` → `0x40e8f0` | From `a` to `b`: copies each slot that is on in `a`, mid-run state included, and switches it on in `b`. `b` keeps its own `loop` and finished flags |
| `SetScroll02Loc01Dir01Rad40960 dir,phase` | 18 | `0x40d660` | Circle motion in slot A; see type 1 |
| `CopyJoGeDo a,b` | 17 | `0x40d840` → `0x40e990` | From `a` to `b`: copies `a`'s shake, mid-run state included, if it is on. `b` keeps its own `loop` flag, so the scripts run `SetJoGeDo` on `b` first |
| `CurrentViewPort` / `CurrentScreenViewPort x1,y1,x2,y2` | 15 / 11 | `0x40d940` → `0x40e760` / `0x40d990` → `0x40e7a0` | Picture crop / screen clip for the current layer. See Viewports |
| `CurrentBmpDelete` | 4 | `0x40d390` | |
| `SetScroll03Loc01Dir01Rad40960 dir,phase` | 2 | `0x40d6c0` | Circle motion in slot B |
| `SetScrollEnd n,…` | 1 | `0x40d720` → `0x40e8a0` | Stops both slots and jumps them to their end (circles just stop) |
| `DrawDisable` / `DrawEnable` | 1 / 1 | `0x40cf20(1)` / `0x40cf20(0)` | |

## Layer Tick

Established, from `0x40ed90`, which Ghidra did not mark as a function; it was read from Hopper and the raw bytes. Each tick:

0. **Skip.** The layer does nothing this tick if it is hidden (`+0`, set by `SetHidden`), if its state (`+4`) is 0 (`SetShow` sets it to 1; a new layer starts at 0, see Layers), or if it has no frames (`0x40ea00` returns 1 when the frame list is empty).
   - So a hidden layer's shake, scrolls and frame animation are paused, not just invisible. They carry on from where they were when it is shown again. A scroll set on a hidden layer starts when the layer is shown.
   - `SetHidden` also sets state 3 with a 2-tick countdown that ends in state 0. Since the hidden flag already stops the tick, this changes nothing visible.
   - If `CurrentViewPort` is set (`+0x34`), the picture crop is applied to every frame and mask (`0x403b00`); otherwise any crop is cleared (`0x4020d0`). See Viewports.
1. **Shake.** If the shake is on (`+0x2c`), step it (motion at `+0x63c`, type 7 below) and take its position as the shake offset. Once it has finished:
   - if `loop` (`+0x30`) is set, only its tick counter is zeroed, every tick from then on, so it never stops. See "Looping" under `SetJoGeDo`.
   - otherwise the shake is switched off.
2. **Scroll.**
   - If slot A (`+0x14`) and slot B (`+0x28`) are both on, step both, and the scroll offset is A's position plus B's.
   - If only A is on, step A, and the offset is A's position.
   - Slot B on its own does nothing, and `SetScroll03` is refused unless A is on.
   - A slot that finishes restarts cleanly if its `loop` flag is 1: its set-up is run again with the stored arguments (`0x40e2f0`). A circle never finishes. Without `loop`, the slot is marked finished and keeps its end position.
3. **Draw** at `locate + shake offset + scroll offset + parent offset` (`0x4018a0`, then `0x406130`).
   - If the layer has a screen clip (`CurrentScreenViewPort` or `viewport`, `+0x48`), it is set on the screen for this draw only, then cleared.
   - The draw path (`0x406130`):
     - with the light flag on, the light blit (`0x404040`), and any masks are ignored;
     - otherwise, if the layer has masks, the masked blit (`0x404740` → `0x403cf0`). A flag at picture `+0x26c` would turn masks off, but only constructors write it, with 0;
     - otherwise the plain blit (`0x404770` → `0x403ed0`).
   - All three paths end by stepping the frame animation (`0x403930`). See Picture Frames.

## Motion Curves

Established. Scroll slots and the shake share one motion library. A slot's `type` picks the curve; the default type is 2.

| Type | Set-up / tick | Curve |
| ---: | --- | --- |
| 1 | `0x423d30` / `0x423dd0` | Circle or ellipse: `x0,y0` is the centre, `x1,y1` the radii |
| 2 | `0x423e90` / `0x423f00` | Linear |
| 3 | `0x423fe0` / `0x424070` | Ease out (quarter sine) |
| 4 | `0x423fe0` / `0x424100` | Ease in (`1 − cos`) |
| 5 | none | Nothing happens |
| 6 | `0x4241a0` / `0x424230` | Ease in and out (`(1 − cos)/2` over half a turn) |
| 7 | `0x4242e0` / `0x424360` | Decaying shake about `x0,y0` with amplitude `x1,y1` (the same curve as `SetJoGeDo`) |
| 8 | `0x4244d0` / `0x424550` | Ease out to the midpoint, then ease in to the end |

**Shared rules for types 2–8**

- `steps` is at least 1.
- Types 3, 4, 6, 7 and 8 cap it at 1024; type 1 caps it at 4096.
- Each tick shows the position worked out on the previous tick. Tick 1 shows `(x0, y0)`, except for type 7, which starts at `(x0 + x1, y0 + y1)`.
- Once `steps` ticks have run, the next tick shows `(x1, y1)` exactly (for type 7, `(x0, y0)`), and the motion is finished.

**Type definitions.** Below, `d = x1 − x0` (and the same for y), `k` is the tick count after it is incremented, and `φ` is the phase after it is incremented.

- **Type 2.**
  - `step = (d·100) / steps`.
  - On tick `k ≤ steps`, the position shown is `(x0·100 + (k−1)·step) / 100`.
- **Type 3.**
  - `φ` goes up by `P = 102400 / steps` each tick.
  - `next = x0 + d·S(φ/100) / 4096`.
- **Type 4.**
  - `P` as in type 3.
  - `next = x0 + d·(4096 − S(1024 − φ/100)) / 4096`.
- **Type 6.**
  - `P = 2·(102400 / steps)`.
  - `next = x0 + (d·(4096 − S(1024 − φ/100)) / 4096) / 2`.
- **Type 8.**
  - `P` as in type 6.
  - While `k < steps/2`: `next = x0 + (d·|S(2048 − φ/100)| / 4096) / 2`.
  - After that: `next = x0 + d − (d·|S(φ/100)| / 4096) / 2`.
- **Type 1.**
  - The phase `φ` runs from 0 to 40846 in steps of `40960 / steps`.
  - `x = x0 + S(φ/10)·x1 / 4096`; `y = y0 + C(φ/10)·y1 / 4096`.
  - The phase starts at 0 and counts up. `…Loc01Dir01Rad40960 dir,phase` sets the starting phase (in 40960ths of a turn) and the direction (non-zero counts down). It writes the slot's circle fields directly.
  - A circle runs until it is stopped.

### `anime.SetScroll02` / `SetScroll03 x0,y0,x1,y1,steps,type,loop`

- Slot A (`SetScroll02`) or slot B (`SetScroll03`) runs curve `type` from `(x0, y0)` to `(x1, y1)` over `steps` ticks.
- The result is an offset added to the layer's `locate` position.
- Example: `SetScroll02 -10,0,0,0,100,2` slides from 10 px left of the layer's position to the position itself, linearly, over 100 ticks (3.7 s).

### `anime.SetScroll dir,steps,type,loop`

Slot A scrolls the picture from one edge of the layer's clip rectangle to the other. Here `W` is the clip rectangle's right edge (default 800) minus the picture's width, and `H` is the same for the bottom and the height. For a picture larger than the view, these are negative.

| `dir` | From | To |
| ---: | --- | --- |
| 0 | 0, 0 | W, 0 |
| 1 | W, 0 | 0, 0 |
| 2 | 0, 0 | 0, H |
| 3 | 0, H | 0, 0 |
| 4 | 0, 0 | W, H |
| 5 | W, H | 0, 0 |
| 6 | 0, H | W, 0 |
| 7 | W, 0 | 0, H |

Likely: that `W` and `H` use the picture's size. `0x402620`, which returns that size, has not been read.

### `anime.SetJoGeDo dx,dy,steps,loop`

- Type 7 about `(0, 0)` with amplitude `(dx, dy)`, in its own motion slot (`+0x63c`), so it adds to any scroll.
- The name means 上下動, up-and-down motion, but it is a **decaying shake**, not a smooth bob.
- Example: `anime.SetJoGeDo 0,7,20,1` shakes 7 px up and down over 20 ticks, looping.

**Set-up.**

- `steps` is clamped to 1–1024.
- Two phases start:
  - `A = 102400`, decreasing by `102400 / steps` each tick;
  - `B = 0`, increasing by 64000 each tick.

**Each tick, while ticks remain.**

1. The tick count goes up by one, and the offset shown becomes the one worked out on the previous tick. The first tick shows the full `(dx, dy)`.
2. **Envelope.**
   - `A −= 102400 / steps`.
   - `e = S(A/100)`, which falls from 4096 to 0.
   - `ampX = dx·e / 4096` and `ampY = dy·e / 4096`.
3. **Jitter.**
   - `B += 64000`; if `B > 102400`, then `B −= 102400`.
   - `s = S(B/100)`, which is between 0 and 4096.
   - `j = (s·amp + 4095) / 4096`.
   - The next offset is `+j` if `B ≤ 51200`, otherwise `−j`.
4. **Pattern.** `B` runs through 8 values and repeats, so the shake is a fixed 8-tick pattern scaled by the envelope:

   | Tick | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
   | --- | --- | --- | --- | --- | --- | --- | --- | --- |
   | Factor | −0.83 | +0.38 | −0.98 | +0.71 | +0.20 | −0.92 | +0.56 | −1.00 |

**Finishing.** After `steps` ticks, one tick shows (0, 0) and the motion is marked finished. Nothing clears that mark again.

**Looping** (`loop` = 1, in 134 of the 181 uses). Established from `0x40ed90` (`0x40ee39`) and `0x424360`. The step function decides "finished" from the tick counter alone (counter ≥ `steps`: show the start point and set the done flag); it never looks at the done flag, so once the counter is zeroed it computes the next position as usual.

- The layer zeroes only the tick counter, and it does so on every tick after the first finish.
- So the shake never stops. Phases `A` and `B` carry on from where they were.
- `A` keeps falling below zero, so the envelope `e = S(A/100)` continues as a cosine:
  - it is 0 at `steps` ticks;
  - it is back to full size, with the sign flipped, at `2·steps`;
  - it repeats every `4·steps`.
- In effect, a looping shake dies away and swells back without end, rather than restarting at full strength.
- Example: with `steps` = 20, `e` sampled every 4 ticks runs 4082, 3784, 3113, 2138, 952, −320, …, −4083, …, 3982.

## `anime.SetHikariMonoMode mode,a,b,c`

Established. This is light (additive) drawing. It is used on glow pictures (`light6`, `light11` and others) and on some story pictures.

**Storing the settings.**

- The handler (`0x40da30`) stores `mode, a, b, c` on the layer at `+0x2b8`–`+0x2c4` and sets the light flag at `+0x2b4`. In the embedded picture object these are `+0x25c`–`+0x268` and `+0x258`.
- The picture constructor's defaults are: flag off, mode 3, `a` = 100.

**Drawing.**

- When the flag is on, the layer is drawn by `0x404040` → `0x427ec0` → `0x4276b0` instead of the normal blit.
- `0x4276b0` locks both DirectDraw surfaces and blends in software, per channel, at any colour depth (8, 16, 24 or 32 bit).
- With strength `L` in percent, the blend is: `dst = min(255, dst + (src·L) / 100)`.
  - Pure-black source pixels are skipped.
  - `L` is worked out again every time the layer is drawn, so modes 3 and 4 flicker every frame.

| Mode | Uses | Blend |
| ---: | ---: | --- |
| 0 | 0 | Full additive (`L` = 100) |
| 1 | 8 | Lighten: per-channel `max(src, dst)` |
| 2 | 16 | Additive, `L = a` |
| 3 | 467 | Additive, `L = max(b − rand() % a, 0)`: flickers between `b − a + 1` and `b` |
| 4 | 35 | Additive, `L = 100 − rand() % a`: flickers between `101 − a` and 100 |
| 5, 6, 8, 9 | 0 | Other blends, not read |
| 7 | 1 | Additive at `a`%, skipping pure-green as well as black source pixels |

**Common values.** Most uses are mode 3 with small ranges, for example:

- `3,5,30`: 26–30 %;
- `3,10,20`: 11–20 %;
- `3,10,50`: 41–50 %;
- `4,30`: 71–100 %.

**For the port.** `globalCompositeOperation = 'lighter'` with `globalAlpha = L/100` matches this to within one level per channel. Mode 1 is `'lighten'`.

**Open questions.**

- `3,c1,c1` (6 uses): `c1` is a script variable, set to 10 just before and changed as the scene runs, since arguments are expressions.
- One use of mode 3 has only `a`, so `b` reads as 0 and `L` = 0.
- Modes 3 and 4 compute `rand() % a` with no check, so `a` = 0 would crash the original. The port should treat it as 0.
- The picture method `0x408f00` switches light mode 3,10,100 on for portrait windows of style 10–19 (see Portraits).

## Picture Frames

Established, from `0x402b50`, `0x403700`, `0x403780`, `0x4037d0`, `0x401e60`, `0x401820` and `0x403930`.

**Frames.** A layer holds a list of frames (picture `+0x288`) and a time table (`+0x274`) of entries:

| Field | Meaning |
| --- | --- |
| `frame` | Which frame to show (0-based) |
| `dur` | Ticks to stay on this entry; 0 counts as 1 |
| `mode` | What to do when `dur` runs out |
| `next` | Entry to jump to (modes 2 and 3) |
| `count` | Times to play a mode-3 loop |

**Adding frames.**

- Each `load`, `LoadAndMask`, `lm` or `mirror` appends a frame and a default entry: show that frame for 1 tick, then go on (mode 1).
- So several `load`s into one layer, with nothing else, cycle through the frames one per tick (27 a second), forever.
- After a load, the layer shows frame 0.

**`SetTimeCount d1,d2,…`** sets `dur` of entries 0, 1, … in order (`d1` goes to entry 0). A 0 leaves an entry alone; extra values past the last entry are ignored. It then moves the table back to entry 0, without resetting the entries' tick counters. Example: `load a`, `load b`, `SetTimeCount 2,2` alternates `a` and `b` every 2 ticks.

**`SetTimeTable i,frame,dur,mode,next,count`** writes entry `i`, adding blank entries first if the table is shorter. Blank entries are all 0: frame 0, 1 tick, mode 0. It then restarts the table at entry 0.

**Each tick** (`0x403930`, after the draw):

1. The entry's tick counter goes up by 1. While it is below `dur`, the entry stays.
2. When it reaches `dur`, the counter is reset and the mode decides:

| Mode | Uses | Effect |
| --- | ---: | --- |
| 0 | 0 | Jump to entry 0 |
| 1 | 34 | Go on to the next entry; after the last, back to entry 0 |
| 2 | 0 | Jump to entry `next` |
| 3 | 0 | Jump to `next` until this has happened `count` − 1 times, then go on to the next entry, so the stretch plays `count` times in all |
| 4 | 4 | Stop: stay on this entry for good |

3. The step stores the current entry's frame number (`+0x250`) before moving on, and the next draw selects that frame (`0x403ac0`, at the start of every draw path). So the frame chosen at a tick's step is the one drawn on the next tick, and the animation lags the table by one tick, as the motions do. Entry 0's frame is already showing on the first tick, so on the first pass entry 0 lasts `dur` + 1 ticks.

- A `frame` past the last frame shows the last frame (`0x41d940` stops on the tail).
- With masks loaded, the mask with the same number as the frame is selected alongside it.
- Mode 4 also clears a "running" flag (`+0x24c`) every `dur` ticks. `0x401ca0` reads it; what for has not been traced.
- Only modes 1 and 4 appear in the scripts, for example `SetTimeTable 0,0,3,1` … `3,3,3,4` (four frames, 3 ticks each, then hold the last).

## Masks

Established, from `0x403cf0` → `0x427640(screen, frame, mask)` → `0x4255e0`, the masked blit, which locks the three surfaces in that order. Checked on the data: decoding `mw001`/`mw001m` and `c001a1`/`c001a1m` with the first port's BP3 decoder, the picture is pure black (0,0,0) wherever its mask is white, and holds the image where the mask is black.

- **Loading.** `LoadAndMask pic,mask` loads `pic` as the next frame and `mask` into a separate mask list (`0x4034d0`). `lm name` is `LoadAndMask name,name+"m"`. Frame `k` uses mask `k`.
- **Per pixel and per channel**, with mask value `m` (0–255) for that channel:
  - mask black (0,0,0): the frame's pixel is copied as is;
  - mask white (255,255,255): the screen is left alone;
  - anything else, per channel: `out = (255 − m)·frame/255 + m·screen/255`. Each term is truncated to an integer before they are added.
- So the mask is an inverted alpha: black is opaque, white is transparent, greys blend. The colour channels blend separately.
- The 24- and 32-bit paths were read; the 16-bit path follows the same pattern but was not read line by line.
- **The masks on disk** (all 218 picture/mask pairs in the four archives, decoded):
  - 213 have grey levels between black and white, so soft edges matter.
  - 10 have pixels whose channels differ: `c069c1m`, `c156a1m`, `c156lcdm`, `c161bb1m`, `c165bm`, `c166ba1m`, `c177b1m`, `c212carm`, `mq013a1m`, `mq013a2m`. For these a single alpha is not exact.
- **For the port:**
  - Grey masks: alpha = 255 − m, baked into the frame at build time. Exact, apart from the blit's truncation.
  - Coloured masks: two draws give the same result. First `multiply` the screen by the mask (`out = screen·m/255`), then add a build-time image `frame·(255 − m)/255` with `lighter`. Or use WebGL, as the first port's `gl-quads.js` does.

## Viewports

Established, from `0x40e760`, `0x40e7a0`, the layer tick, `0x426ac0`, `0x424a40` and `0x42e730`.

- **Rectangles** are `x1,y1,x2,y2`, with `x2` and `y2` exclusive. A reversed pair is swapped (`0x426ac0`).
- **Screen clip.** `CurrentScreenViewPort x1,y1,x2,y2` (layer `+0x4c`, flag `+0x48`) clips where the current layer may draw on the screen.
  - `viewport` sets the same clip on every existing layer.
  - `anime.init` runs `viewport 0,0,800,436`, the story area.
- **Picture crop.** `CurrentViewPort x1,y1,x2,y2` (layer `+0x38`, flag `+0x34`) crops the layer's frames and masks to that rectangle, in picture coordinates.
  - The crop is ordinary blit clipping (`0x42e730`): it hides what lies outside the rectangle and does not move the rest.
  - The scripts use it for wipes, for example `0,0,48,50`, then `0,0,48,100`, then `0,0,48,142`, a few ticks apart.
- Both clips stay until changed. Only `anime.init` or a later command replaces them; nothing in the tick clears them.

## Script Runner

Established, from the top loop at `0x4170f0` (Ghidra did not mark it), the line step `0x41aca0` and the main dispatcher `0x41a560`.

**The top loop**, forever:

1. If the wait state (`0x44750c`) is not 0, run frames (`0x405330`) until the wait ends.
2. Run **one** script line (`0x41aca0`).
3. Stop if the quit event is set.

So lines run back to back, with no frame between them, until a line asks for a wait. This holds for the top loop. No command read so far draws frames of its own: `0x416980`, which contains the draw-path choice five times, is part of the select box's draw (`0x414d80`), and the `bmp`, `face` and `event` handlers only set state. Everything a scene sets up before its first wait (`anime.load`, `locate`, `SetScroll02`, `SetShow`, …) takes effect on the same frame.

**The line step** (`0x41aca0`):

- A pending debug reload (`0x41a330`, see Saves) goes first. It loads a script and resets the scene (`0x417340`: stops sound channels 1–4 and restores their defaults, deletes all anime layers, clears the panels, and sets the wait state to 3). A load from a save doesn't come this way.
- Otherwise it runs the line. A line that jumped (state 3) does not advance; any other moves to the next line.
- `end` and `stop` (2 uses) set state 2, which ends the game.

**Tokens** (`0x4237e0`, character classes in `0x423320`). This is how a line splits into the command word and its arguments:

| Characters | Effect |
| --- | --- |
| `,` space tab | End a token |
| `;` | Starts a comment: the rest of the line is dropped |
| `"…"` or `'…'` | One string token without the quotes (type 2). Inside it, a Shift-JIS lead byte still takes the next byte with it, even a closing quote. After the closing quote the scan resumes two bytes on (`0x423943`), so the byte right after it is dropped, whatever it is; normally that is a comma or space. A string left open takes the rest of the line, after the opening quote, as a plain token (type 1) |
| `(…)`, `[…]` | Kept whole inside the token, nested. A `(` right after a letter or digit starts a new token (only one after `% * + - /` continues the old one); no script line has one before an operator |
| `! & < = > \|` | The token (if none has started, the previous one) and the **whole rest of the line** become one expression token (type 3) |
| Shift-JIS lead byte | Two bytes of the token |
| Anything else, `+ - * / %` included | Part of the token |

- So `c1=10` is a one-token line, run as an assignment.
- `if ( select.number==1 )||( select.number==2 )` is `if` plus one expression.
- Run over the English scripts, every one of the 3,797 `if` lines and 15 `loop` lines comes out as the command plus exactly one expression token.
- An expression token runs to the end of the line, past a `;`. The expression parser cuts it at the first `;` (`0x41bbe0`), so a trailing comment (`if savepoint.flag==1 ; …`) is ignored.
- **Strings in the scripts.** Emulated over the raw decrypted bytes of both copies:
  - The English scripts are valid Shift-JIS throughout, so no lead byte there can take a quote.
  - `t1203` line 1088 ends `…""`, in both copies. The second quote is the dropped byte after the first, so it does nothing. No other line has a byte other than a comma, space or line end right after a closing quote.
  - English `t2203` line 324, Kensuke's voiced line at `#MM002_b`, has no closing quote (plain ASCII to the end). So `print` gets the text as a bare name, reports it as an undefined variable (an error box, see Errors) and shows `0` (see Text Window, `print` arguments). Read from code, not seen running. The port fixes the line.
  - Russian `t2104` line 1852, `print"@cОйойой"`: `й` is a lead byte and takes the closing quote. It sits under `#oyoyo01`, which `t2104` never calls, so it never runs. The port's line map takes the text without the quote (see Languages).
- **Many Russian strings end in a space** (3,827 of 9,226), as in `select "Идти "`. A final Cyrillic letter in the lead-byte range then takes the space instead of the quote, and every such string but the dead one above has it. Likely the Russian team's workaround.

**Errors** (`0x401120`). A bad command, argument or file shows a Windows message box titled エラー ("Error"), with Abort, Retry and Ignore (`MessageBoxA`, flags `0x1032`). It holds the message, then the script's name and line ("…の n 行目", "line n of …") and the line's text (`0x401000`). Abort closes the game (`WM_USER_SYSTEM_END`, `DestroyWindow`); Retry and Ignore both go on. The port can log these instead.

## Control Flow

Established, from `0x41a560` and `0x417490`–`0x417650`.

| Command | Uses | Effect |
| --- | ---: | --- |
| `goto label` / `jump label` | 882 / 0 | Jump (`0x417490`). The block state is rebuilt for the target line (`0x420f40`) |
| `call label` | 2472 | Push the line, then jump (`0x417540`) |
| `return` | 2835 | Pop, and go on from the line after the `call` (`0x4175e0`). Returning with an empty stack is an error |
| A bare label name as the command | 0 | The same as `call label` (`0x417650`) |
| `if expr` | 3797 | True (not 0): go on to the next line. False: skip the block below (see Blocks). `if true` / `if false` are literal forms. Two unused forms: an argument that isn't an expression (`if c1`) is ignored and the block runs; a second expression after the condition (`if (c1==1) c2=5`) is run as an assignment when true, with no block |
| `loop expr` | 15 | Ends a do-while: the indented block **above** runs, then `loop` jumps back to its first line while `expr` is true (see Blocks). A bare `loop`, or one whose argument isn't an expression, always jumps back |
| `on.goto n,l1,l2,…` / `on.call` | 9 / 0 | Jump to (or call) the `n`th label, 1-based; out of range does nothing |
| `select.goto l1,…` / `select.call l1,…` | 546 / 1 | Jump to (or call) the label for the last choice (see Choices) |
| `load name` | 128 | Switch to script `name` (`0x417400`), with `tsystem` loaded alongside so its labels (`#TSYSTEM…`) can be called from any script. It also clears the `on.skip` target, the call stack (`0x4210f0` → `0x41d4c0`), the script's own variables (see Variables) and the variable `flagSYSPANSTART`. It does not reset sounds, layers or windows; neither does a load from a save (see Saves) |
| `random n` | 1 | Sets the variable `rand` to `rand() % n`, with `n` < 2 treated as 1 |
| `on.skip label` / `off.skip` | 3 / 5 | Sets / clears the Esc target (the interpreter's `+8` flag and `+0xc` label). Esc during any wait then jumps there, once: the flag clears as it jumps (`0x419a10` → `0x4174f0`, a plain goto that leaves the call stack as it is). Used to skip the opening (`t1100`, `t1101`: `#StartSkip` loads `t1102`) and the credits (`tstaff`: `#FinaleSkip` loads `start`). Both targets end in `load`, which clears the stack |
| `savepoint` | 594 | Marks where a load resumes (see Saves) |
| Any other line | 1378 | An assignment or expression (`0x41d490`). With a `"` in it (56), a string assignment (`0x41f880`). Lines starting with `.` (464) are declarations, skipped when run (see Variables) |

- **Blocks are indentation**, as in the first game's scripts. There is no `else`.
- **Labels match ignoring case** (`0x41e040` → `0x42ff80`, `_stricmp`): `start` runs `call tsystem` to reach `#TSYSTEM`.
- **For the port:** the first port's VM keeps its labels, indented blocks and call stack. What changes is the dispatch, the do-while form of `loop`, bare-label calls, `load`'s `tsystem` merge, and the expression rules below.

### Blocks

Established, from the indent table (`0x41d9a0`, built at each script load from `0x421250`), the skip (`0x41da80`), the loop-back (`0x41dc90`) and the block stack (`0x41dd70`, `0x41ddc0`).

- **A line's indent** is the number of leading spaces, tabs and other bytes below 0x20 (`0x430310`). A tab and a space each count 1, so the two mustn't be mixed. The scripts indent with tabs.
- A full-width space ends the indent. The code looks for it but compares the two bytes swapped (`cmp word ptr [edx], 0x8140` matches `@` followed by 0x81), so the check never fires. No line in either copy starts with a full-width space.
- **The indent table.** At load, the engine walks the raw lines and records each place where a non-empty line's indent differs from the previous non-empty line's: the new indent, the old one and the line. Comment lines and whitespace-only lines count, since the text isn't cleaned first. At most 1,200 changes per script (`0x4014f0`); the largest script has 456.
- **`if` false** jumps to the first later change down to the `if` line's indent or less, and runs that line. In practice this is the first line after the block at the `if`'s indent or less.
- **`loop` true** goes back through the table to the change where the indent rose from the `loop` line's indent or less, and runs that line: the first line of the block above.
- **Nothing else uses indentation.** An `if` that is true just goes on, and the end of a block is just the next line. So a load that resumes inside a block (`t3104`, see Saves) runs on normally.
- **A column-0 comment inside a block would end it** for both rules: the skip would stop at the comment and run the rest of the block. Checked against the scripts: no block has one. 71 `if` skips land on a column-0 comment just after the block, which does nothing.
- Simulated over all the scripts of both copies (103 English, 102 Russian), every `if` skip (3,797 in English, 3,796 in Russian; the English copy's `t8101` and `t8104` carry a fan's patch, see Languages) and all 15 `loop` jumps land where the indentation suggests. No `if` block runs to the end of a script, where the skip would find no target.
- **The block stack** (`0x44be58` `+0x14`, 32 frames) gets a frame for each `if` that is true. A `goto`, a `return` or an `on.skip` jump drops the frames from deeper calls and those at the target's indent or deeper (`0x41ddc0`). It never changes where the script goes. Its only effect is an error once more than 32 frames pile up (`0x401510`). Each script has at most 23 `if` lines between two unconditional jumps; a caller's frames stay while a callee adds its own, so this is not a strict bound, but the stack likely never fills. The port can leave it out.
- **Errors** show a message box (`0x42ba30`) with Abort, Retry and Ignore. Abort quits (`0x421ec0`); the other two carry on.

### Expressions

Established, from the parser (`0x41ca40`: tokens `0x41bbe0`, the `* / %` pass `0x41c550`, ordering `0x41c6f0`) and the evaluator (`0x41d2b0`, operands `0x41cf80`). `if`, `loop` and every number argument (`0x421000` → `0x41d450`) are read as expressions; a line that isn't a command is read as an assignment (`0x41d490`).

**Precedence is not C's.**
- `*`, `/` and `%` bind tighter: the parser wraps each of them and its two operands in brackets (`0x41c480`). How it finds the operands (`0x41c410`, `0x41c3a0`) wasn't read, so the exact wrapping is likely. It doesn't matter to the scripts: their three `%` and no `*` or `/` each stand alone.
- Everything else has one level and runs **left to right**, with one running value: `+ - < <= > >= == != && ||`. So `a==1||b==2` is `((a==1)||b)==2`.
- Brackets group as usual, up to 16 deep (`0x41ba10`).
- `&&` and `||` give 0 or 1 and skip their right side when the left decides it. Comparisons give 0 or 1.
- Values are 32-bit integers. `/` rounds toward zero, and by 0 leaves the value as it was. `%` by 0 would crash the game; the 3 uses divide by 2 or 3.
- A leading `-` subtracts from 0, so `-20` works as an argument.

**Characters.** An operand is a run of letters, digits, `[`, `]`, `.` and `_` (`0x41b9d0`). Any other byte that isn't an operator is skipped, spaces and tabs included, so `( select.number==1 )` works. So is a lone `!`, `&` or `|`.

**Operands** are a number (digits), a variable, or an array element `name[i]`, where `i` is a number or a variable, not an expression (`0x41caa0`; the scripts use `[c1]` 15 times). Unknown names are errors (see Variables). `true` and `false` aren't operands; only `if` knows them.

**Checked against the scripts:** apart from the three typos below, found separately, all 1,352 distinct expressions in the English scripts (1,353 in the Russian) give the same result under these rules as under C's. The scripts bracket every comparison joined by `&&` or `||`, as if the writers knew.

**Assignments.** `x=expr`, `x[i]=expr`. The part before `=` is the target. A line with no `=` is an error ("the assignment has no left side", `0x4014e0`).

**A lone `=` inside a condition** is not an assignment and not an error. The parser opens a group at the `=` and never closes it, and the value is what stands before the `=`. So `if x=1` is true whenever `x` isn't 0, and assigns nothing. Three typos in the scripts hit this, the same in both copies:
- `t1105` lines 984, 989, 994, in `#DLG_MG010`: `if countSchool[10]=1`, `=2`, `=3`. The count was just raised, so all three are true: on each of the first three visits the player sees all three remarks in a row, and from the fourth visit on, a fourth follows them. This is read from the code, not seen running; playing that scene in the original would confirm it. The port fixes these three (below).
- `t2104` line 113: `if countma005=>3` (`=>`, not `>=`). It reads as `countma005`, which is 3 or more whenever this line is reached, so it works as meant.
- `t3102` line 1102: `if flagAYANAMIiru=1`. The flag is 0 or 1, so it works as meant.

**For the port:** evaluate with these rules, not the first port's. Same results for every expression in the scripts. `t1105`'s three are fixed to `==` in both languages (`server/script-fixes.mjs`), so each rooftop visit has its own remark; the other two typos stay, as they work as meant.

## Waits

Established, from the frame loop `0x405330` (disassembled `0x405330`–`0x405b01`), `0x418d50` (`timer.*`), `0x430640` and the handlers that set the wait flags. The flags live in the frame-loop object at `0x447508`:

| Field | Address | Set by |
| --- | --- | --- |
| `+0x04` wait state / frame count | `0x44750c` | Every wait |
| `+0x10` text wait | `0x447518` | `text.wait` |
| `+0x14` click wait | `0x44751c` | `userwait`; also the second half of every text wait |
| `+0x1c` sound wait, with a list of channels at `+0x20` | `0x447524` | `voice.wait` |
| `+0x3c` timer wait | `0x447544` | `timer.wait`, `timer.delta`, `timer.abs` |

**Each frame**, after the screen is drawn and input is polled, the frame loop checks in this order:

1. **Skip input: right click or Esc.** If either was pressed this frame:
   - with Esc and an `on.skip` target set (`0x44bd30`, the interpreter's `+8`), the wait ends and the script jumps to the target (`0x419a10`);
   - while the select box is up (its state `0x44bcf4` is not 0): for a `select.ic` (`0x44bd0c` = 1) it cancels the choice (see Choices), closes the box and ends the wait. For a plain `select` it does nothing, and skips the rest of this step;
   - unless a panel is open (`0x406360`, `0x408ad0`, `0x409c80`, `0x40b0f0`), the first pending wait of these is cut short:
     - a timer wait ends at once, with elapsed time set to the target (`0x418f10`);
     - a sound wait ends: `0x4194f0` stops the voice channel, and a voice queued by `voice name` starts (`0x419500`);
     - a text wait completes the text at once (`0x4134f0`), then carries on below;
     - a click wait ends.
2. **Text wait** (`+0x10`): nothing else is checked until the text window reports it is done (`0x411a60`: no cell pending). Then the text wait turns into a click wait (`+0x14`), and `0x411a50(1)` shows the click marker.
3. **Sound wait** (`+0x1c`): ends when none of the listed channels is playing (`0x420e70`; a sound counts as playing until 250 ms after its end, see Sound). Only the voice channel is ever listed (`voice.wait` and `voice name`). When it ends, a voice queued by `voice name` starts (`0x419500`).
4. **Choices and panels.** While the select box is up (`0x44bcf4` is not 0, its 2 closing frames included), a left click or Enter / Space with an item highlighted (`0x44bcfc` is not −1) picks it (see Choices) and ends the wait (`0x405ace`), leaving the wait state at 1 (see After a choice). Otherwise the wait goes on, with no countdown. Then, if a panel holds the wait (the album, then the command bar, the start panel and the system panel; see Panels for when each does), it takes the input: a pick ends the wait, and otherwise the next frame comes, so no later step runs.
5. **Timer wait** (`+0x3c`): ends when the timer event is set.
6. **Click wait** (`+0x14`): ends on a left click or Enter / Space, and `0x411a50(0)` hides the click marker.
7. **Otherwise** the wait state counts down by 1, and the wait ends at 0.

**The waits themselves:**

| Command | Uses | Wait |
| --- | ---: | --- |
| `timer.wait n` | 3609 | `n` × 10 ms (see below), checked once a frame, so it ends on the first frame at or after that time |
| `text.wait` | 4872 | Until the text has finished appearing, then until a left click or Enter / Space. Right click or Esc completes the text at once |
| `wait n` | 825 | `n` frames of 37 ms. Mostly `wait 4` (730), right after `text.close` |
| `voice.wait` | 114 | Until 250 ms after the voice ends (see Sound) |
| `voice name` | 10 | Queues `name` (in the interpreter, `0x44bd44` and `0x44bd48`), waits like `voice.wait` for the voice playing now, then starts `name` on the voice channel and goes on. A skip stops the old voice and starts the new one at once |
| `userwait` | 2 | Until a left click or Enter / Space (or a skip) |
| `timer.delta n` | 11 | Until `n` × 10 ms after the previous timer target, so a run of them keeps time without drift |
| `timer.abs n` | 0 | Until `n` × 10 ms after `timer.start` |
| `timer.start` / `timer.end` | 12 / 1 | Start (reset to 0) / stop the 10 ms clock |

**The 10 ms clock.**

- The 10 ms multimedia timer signals a thread (`0x430680`), which runs `0x430640` each time.
- While the clock runs (`0x44bd14`), it adds 1 to the elapsed count (`0x44bd18`). When a timer wait is pending and the target (`0x44bd20`) ≤ elapsed, it records the target as reached (`0x44bd1c`) and sets the timer event.
- `timer.wait n` with the clock stopped starts it from 0 with target `n`. With it running, the target is elapsed + `n`.

**One quirk.** The timer and sound waits leave the wait state at 1 when they end. So the next line runs, then one more frame passes (the countdown path), before the line after it, unless that next line starts a wait of its own. Text, click and frame-count waits clear the state and have no such extra frame.

**Input** (window procedure `0x4222c0`; per-frame flags built by `0x4322b0` / `0x4321e0` on the input object `0x45d438`):

| Input | Per-frame flag | Used for |
| --- | --- | --- |
| Left click | `0x45d514` (`+0xdc`) | Going on: ends a click wait |
| Right click | `0x45d518` (`+0xe0`) | Skip |
| Middle click | `+0xe4` | Not seen in the frame loop |
| Enter, Space | `0x45d534` (`+0xfc`) | Going on, like a left click |
| Esc | `0x45d538` (`+0x100`) | Skip, and `on.skip` |
| Left, Right, Up / Page Up, Down / Page Down | Codes 1, 2, 3, 4 (`0x42237e`) | Moving the highlight in the bar and panels (see Panels) |

- So a left click never cuts a timer wait short; only right click or Esc does.
- A second input mode (`0x45d418` = 1, toggled by the debug key K, so off unless `DEBUG_KEY` is on) builds the Enter and Esc flags another way (`0x431aa0`, `0x431b70`); not read. In it, picking End on the command bar gives −1, and every system panel pick reports 5 (close).

**Not read in the frame loop:** the input loop `0x40feb0` has an out-flag that sends the frame loop straight to the next frame, before any wait check, and a non-zero return that leaves the frame loop.

## Text Window

Established, from the `text.*` handler `0x417790`, `print` (`0x417c30`) and the window object at `0x44a850`, except where marked. The object's constructor is `0x412bd0`, its loader `0x411bd0` and its per-frame draw `0x412400`.

**Pictures**, loaded once at start-up by `0x411bd0`, from `imgfrm`:

- **The window:** `frmmes5` with mask `frmmes5m`, 680 × 160.
  - A dark brown panel (`#442b00`) in a pale green frame, with a triangle at each end.
  - The mask makes all of it opaque except the corners.
- **The text layer:** a blank picture the size of the window, drawn over it through a mask of its own. It has two surfaces: `+0x1024` takes the coloured letters and `+0x10e0` the mask.
- **The click marker:** `frmmes5w` and `frmmes5v`, 28 × 27 each, a "NEXT ▼" sign, dim and bright.
  - It is drawn in light mode 1 (lighten), so its black background vanishes, at window + (620, 112).
  - Its time table (`0x4462cc`, five ints an entry): {frame 1, 4 ticks, mode 1}, {frame 0, 4 ticks, mode 1}, {frame 0, 0 ticks, mode 2 → entry 0}. Likely: it blinks between bright and dim about every 4 frames, with the one-tick lag from Picture Frames.
  - `0x411a50(1)` shows it when a text wait turns into a click wait; `0x411a50(0)` hides it when the click comes.

**Position.**

- `text.open` places the window's top-left at (80, 440). That fills the band under the 800 × 436 picture area, down to y = 600.
- `text.locate x,y` changes where the next `text.open` places it, and `text.close` resets that to (80, 440).

**Commands:**

| Command | Uses | Effect |
| --- | ---: | --- |
| `text.open` | 2893 | Shows the window at once and clears its text: line 0, column 0 (`0x413020`) |
| `text.close` | 2909 | Hides it at once (`0x411e40`): it stops drawing, and a 1-frame strip countdown wipes it from the screen (see Drawing). It then stays in a closing state for 4 frames (`+0x1300` = 3, count `+0x1304`), drawing nothing. The text stays in the buffer until the next `text.open` |
| `print a,b,…` | 3589 | Adds each argument to the buffer (below). Then, if `MOJIOKURI_MODE` is 0, shows all of it at once (`0x4134f0`) |
| `text.wait` | 4872 | See Waits |
| `text.flash` | 1269 | Shows all pending text at once |
| `text.clear` | 104 | Adds `@c` and shows it at once |
| `text.flash.on` / `text.flash.off` | 3 / 3 | While on, every frame shows all pending text at once (`0x447520`) |
| `text.move dx,dy,n` | 0 | Moves the window by (dx, dy) over `n` (`0x401900`) |
| `text.locate x,y` | 0 | See Position |
| `text.hidden.sw n` | 0 | Hides the window while `n` is not 0 |

**`print` arguments**, by token type:

- a string in quotes: its text;
- a bare name: the variable's value, a number with no space after it, or the text of a string variable (`0x41cd10`). A name with `[` is read as an array element (`0x41cca0`), as `t3104` line 691 needs (`countSchool[4]`). A name that is neither reports 未定義の変数名を使っています ("an undefined variable name is used", `0x4013f0`) and shows `0`;
- an expression: its value, then a space.

All 7,624 `print` arguments in the English scripts are strings (7,610) or bare names (14), so that space never shows. An example is `print "@cSave to slot 0",syspanel.number,"?"`.

**Text codes.**

- `@c` clears the window (5,561 uses) and `@n` starts a new line (2,935). They are the only codes.
- `@` followed by any other byte is not a code. Both bytes are skipped, but the loop still takes a ring cell without writing it, so likely an old cell shows there (not traced further). Neither copy's scripts have one.
- The two-byte character `♀` (Shift-JIS `818A`) is drawn from the picture `heart1`, with mask `heart1m`, instead of the font (`0x411f20`). The English scripts never use it.

**The buffer.**

- Each character, `@c` and `@n` becomes one cell in a ring of 250 (`0x412ae0`). A character is one byte, or two for a Shift-JIS character.
- When 250 cells are pending, the rest of a `print` is dropped (`0x412e50`). The longest English `print` is 177 cells.

**Reveal.**

- Every frame, the frame loop takes one cell off the ring (`0x4134d0` → `0x4133e0(1)`, at the top of `0x405330`). A `@c` or `@n` costs a frame, the same as a character.
- `text.flash`, and `print` with `MOJIOKURI_MODE` 0, take all pending cells in the same frame (`0x4133e0(−1)`).
- The window reports done (`0x411a60`) when no cell is pending.
- So with `MOJIOKURI_MODE` 1, text types out at about 27 characters a second, or 24 in the Russian copy.

**Layout** (`0x4132c0`, `0x4131f0`, `0x4133c0`):

- The window has 4 lines of 41 columns. A one-byte character takes 1 column and a two-byte character 2. The columns count bytes, not pixels.
- A character that would pass column 41 starts a new line, mid-word for English. There is one exception: a two-byte character in the `KINSOKU` list at column 40 hangs past the end instead.
- `@n` does not move at once. It marks a new line for the next character, so `@n` at the end of a `print` leaves no empty line, and two in a row make one empty line.
- After `@c` or `text.open`, the first character skips the overflow check.
- A new line from line 3 scrolls the text up a line: the top line is dropped and the rest are redrawn.
- **The English scripts** were replayed in file order, with `text.open` and `@c` resetting the window. Control flow is ignored, so the counts are rough:
  - 63 forced wraps, 18 of them between two letters of a word; the rest fall next to a space or inside a run of `…`;
  - 29 pages scroll.

  The translators put `@n` in by hand, but not everywhere.

**Russian text.**

- The Russian scripts are in Windows-1251. Most lowercase Cyrillic bytes (`E0`–`FC`), and some punctuation (`85` …, `96` –, `97` —), fall in the Shift-JIS lead-byte range.
- **The Russian copy runs its own exe**, `test03_ru.exe`. It is the English `test03.exe` (which the Russian copy also has, byte for byte) with seven patched runs:
  - **Drawing.** In the text window's layout (`0x413330`) and in the routine that letters the text window and the choice box (`0x42e4d0`, called from `0x411f20` and `0x422d50`), the lead-byte tests are replaced (`0x413356`, `0x413368`, `0x42e4fc`, `0x42e510`). Every byte is one letter and one column, and byte `0F` is drawn as `FF` (я). The decrypted Russian scripts have no `0F` and write я as `FF` (3,322 times), so the swap does nothing for them.
  - **The line** holds 38 columns instead of 41 (`0x413089`, the limit kept at `+0x12a0`).
  - **The font's character set** is Russian (`RUSSIAN_CHARSET`, `CC`, at `0x42e3e0`) instead of Shift-JIS (`80`).
  - **The window title** is "Стальная подружка 2" (`0x440f30`).
- **Not patched:** the tokenizer (see Script Runner, Tokens) and the split of a `print` into cells (`0x412e50`). Both still pair a lead byte with the byte after it:
  - A pair is one cell, so it shows in one frame when typing: mostly-lowercase text comes out about two letters a frame.
  - The layout then draws a pair's two bytes as two letters in two columns, so a line holds 38 letters, and a pair can be split across two lines.
  - No `@c` or `@n` in the Russian scripts follows a lead byte, which would have swallowed the code. Checked over all 7,549 Russian `print` lines.

**Pixels** (`0x411f20`; the metrics are set in `0x411850` and `0x413020`):

- The text starts at window + (32, 16), and the lines are 27 px apart.
- Each character is drawn with `TextOutA`, and the pen moves on by its measured width (`GetTextExtentPoint32A`). So the letters are proportional even though the line is counted in bytes.
- **The font** (`0x42e3a0`, `CreateFontIndirectA`):
  - face `FONTNAME`, 25 px high, 15 px average width (`lfWidth`). `lfHeight` is positive, so 25 px is the cell height with internal leading; the em is smaller;
  - Shift-JIS character set, antialiased (`ANTIALIASED_QUALITY`), TrueType only;
  - fixed pitch requested, default weight.
- **The colour** is RGB(255, 200, 0), amber. `text.open` sets it; before the first open it is RGB(128, 80, 0).
- Likely: the mask surface starts white and takes the same letters in black, so only the letters show, with no shadow. The fills (`0x427e40`, `0x427e80`) were not read.
- Likely: the window is drawn after the anime layers, so it covers them. `0x412400` is called at `0x40506a`, after the layer pass. Not read: the dirty-rectangle bookkeeping (`0x412190`, `0x412270`, `0x412340`).

**For the port:**

- The first port's lettering and font setting carry over. The English copy names a Japanese pop font (DynaFont POP1 W9) the port won't have, and the Russian copy names Verdana.
- **Wrap.** The original's byte-count wrap splits 18 English words. Wrapping at word boundaries by the same column count (41, or 38 for Russian) keeps the line lengths without broken words; whether it changes which pages scroll was not checked. The scroll at a fifth line is still needed.
- **Text speed.** Offer both typing (`MOJIOKURI_MODE` 1) and instant (0), as the original's panel does.

## Choices

Established, from `select.*` (`0x417a20`), the select box at `0x44bba0` and the frame loop, except where marked. The box's loader is `0x4151e0`, its layout `0x414fe0` and its input `0x414c70`.

**Commands:**

| Command | Uses | Effect |
| --- | ---: | --- |
| `select.ic "a","b",…` | 565 | Shows a choice the player can cancel |
| `select "a","b",…` | 39 | Shows a choice that can't be cancelled |
| `select.goto l1,l2,…` | 546 | Jumps to the label for the last choice: `l1` for item 1, and so on. After a cancel, or out of range, nothing happens |
| `select.call l1,l2,…` | 1 | The same, as a call |
| `select.locate x,y` | 0 | Moves the box |
| `select.SetUnderLocate x,y` | 0 | Anchors the box at a point, placed again whenever its size changes (`0x4162d0`, not read) |

- In every English use, the items are strings in quotes. There are at most 8 (the box holds 14, `0x406e60(14, 40)`), of at most 36 bytes (the limit is 40).
- The script goes on only when a choice is made; the frame loop holds the wait.
- **After a choice.** `select` and `select.ic` set the wait state to 1 (`0x404bc0`), and neither the pick (`0x405ace`) nor the cancel (`0x405548`–`0x40558d`) clears it: they only start the box closing (`0x414730`: state 3, 2 frames) and leave the frame loop. So the next line runs (usually `text.close`). Then the frame loop holds while the box closes (step 4 of the frame loop, no countdown), and one more frame passes (the countdown) before the line after it, unless that next line starts a wait of its own. It is the same as after a command bar pick.
- **The result.**
  - A pick sets the variable `select.number` to the item's number, counting from 1. It also sets the interpreter's `+4` (`0x44bd2c`) to the same number.
  - A cancel sets `select.number` to 0 and `+4` to −1.
  - `select.goto` and `select.call` read `+4`, not the variable. The scripts test `select.number`; for example, `if select.number==0` goes back to the command bar after a cancel.

**Input** (`0x414c70`; the frame loop at `0x405534` and `0x4056df`):

- The mouse highlights the item under it. Outside the box, nothing is highlighted.
- **Keyboard mode.**
  - Up and Down, or Page Up and Page Down, move the highlight, stopping at the ends, and switch to keyboard mode.
  - In keyboard mode, the mouse takes over again only when it is over an item.
  - The mode carries over to the next box (`0x414900`). In keyboard mode, the next box opens with the highlight on the same row, clamped to its length; otherwise it opens with nothing highlighted.
- Left click, Enter or Space picks the highlighted item. With nothing highlighted, it does nothing.
- Right click or Esc cancels a `select.ic`. During a plain `select`, right click does nothing at all, and Esc only takes an `on.skip` target if one is set.
- **The box's state** (`+0x154`, `0x44bcf4`):
  - it is 2 on opening and 1 from the next frame;
  - closing sets 3, and 2 frames later it is 0;
  - a pick or a cancel still works during those 2 closing frames.

  The box appears at once. While closing it draws nothing (`0x414d9a`) but still reports its area, so the scene is restored under it (see Drawing): it disappears at once.

**Look** (pictures from `imgfrm`):

- **The box:** `frmslct` with mask `frmslcm`, 272 × 96.
  - A dark brown panel headed "SELECT WINDOW the IRON MAIDEN 2nd", with stripes at the bottom right.
  - The mask makes the frame opaque and the inside see-through: mask grey 86, so about two-thirds box over the picture.
- **Sizing.** The box is cut into 3 × 3 pieces (`0x4166b0`, `0x415b00`): columns 222, 16 and 34 px wide, and rows 40, 16 and 40 px high. The middle column and row repeat to fit the items:
  - `ncols = ceil(max(widest − 185, 0) / 15)`, where `widest` is the widest item in pixels;
  - `nrows = (29 · items) / 16`, rounded down;
  - the drawn size is `256 + 16·ncols` by `80 + 16·nrows`. The size the box reports, which bounds the mouse, is 16 px shorter, because `0x415ed0` counts `nrows − 1`.
  - So, for short items: 1 item gives 256 × 96, 2 give 256 × 128, 3 give 256 × 160, 4 give 256 × 192, and 8 give 256 × 304.
- **The items.**
  - Item `i` (from 0) sits at box + (32, 28 + 29·i), and its letters start at (1, 0) inside that.
  - The item font is `FONTNAME`, 25 px high with a 16 px average width, and each item is 29 px tall.
  - **Lettering** (`0x422d50`, set up by `0x422bd0`): olive letters with a yellow edge.
    - Two white bitmaps, one of colours and one a mask (`0x4271e0`, fill 2). The colours get the item in RGB(255, 230, 0) at (2, 1), then in RGB(168, 168, 0) at (4, 3) on top. The mask gets it in black at (2, 1).
    - They are copied to the item's picture and mask from different corners (`0x427080`): the colours from (2, 1), the mask from (1, 1). So, from the letter's own shape, the yellow is at (−1, 0) and the olive at (1, 2).
    - The yellow shows only where the olive leaves it: along the left and top of each stroke, 2 px at most. The rest is olive. That takes thick strokes, which the English copy's face has (`ＤＦＰPOP1体W9`, its heaviest weight).
    - **The port** letters the choices as it letters the text window: the same face and size, the window's amber, no second colour (`drawSelect` in `render.js`). Its faces are thinner than the original's, where olive on yellow left specks at the curves and crossings, and a yellow of its own beside the text window's amber read as a mismatch.
- **The highlight:** magenta (`frmslcc1`, `#ff00c6`) through the masks `frmslcm1`–`frmslcm5`, 48 × 32 each, which show an arrow at the left and an outline.
  - It sits at box + (21, 25 + 29·i).
  - It is sliced like the box and is `32 + 16·max(ceil(widest / 17), 9)` px wide.
  - It is hidden when nothing is highlighted.
  - **Its animation:** the five masks are five frames (`frmslcm1` first, then `frmslcm2`–`5` over `frmslcc1`; `0x4151d0`). Each shows for 6 frames, so the loop takes 30 frames, about 1.1 s, and repeats (`0x416980`). As elsewhere, the frame drawn is the one chosen the tick before.
  - The highlight is built once at start-up and only steps while a box is showing, so the loop doesn't restart when the highlight moves or a new box opens; it carries on where it stopped.
  - **The port** draws the first game's marks in its place (`drawChoiceMarks` in `render.js`, `marksOf` in `core/select.js`): a solid triangle of RGB(255, 168, 0) at each end of the highlighted row, pointing at it, as the first game's `select1` has them, without that game's outline round the row. They are steady: the loop above still steps in the game's state and is not drawn.
  - **A pick blinks** (the port's, after the first game): the picked row's marks go and come 3 times, 3 frames each way (0.67 s), and only then is the pick taken, as if it were made then (`SelectBox.blink`, `choose`, `chosenDue`). The keys, the pointer and a cancel do nothing meanwhile. The page sets it for the game being played; a run without a player (the checks, a hint's run ahead) takes a pick the frame it is made, as the game does.
- **Position.** Likely the box's top-left, (400, 270) by default (`0x4154e7` → `0x414bb0`). No script moves it.
- **For the port:** the first port's `panel-select02.js` draws a different box (the first game's row of boxes), but its approach carries over: draw the frame from the original pictures, and letter the items in the port's font.

## Backgrounds

Established, from `bmp.*` (`0x419a90`) and the background object at `0x449778`, except where marked. The object's methods are load `0x40fb60`, overlap `0x40fd00` and `0x40fd70`, finish `0x40ffc0`, and the per-frame step `0x411280`.

| Command | Uses | Effect |
| --- | ---: | --- |
| `bmp.load name[,flip]` | 714 | Shows the picture at once, or pans it if it is larger than the picture area (below) |
| `bmp.overlap name[,speed]` | 505 | Fades from what is on screen to the picture (below) |
| `bmp.flash` | 3 | Ends a running fade at once, with the new picture whole. It also sets the frame-loop field `+0x08` (`0x447510`), as the reset at `0x4173e6` does: the frame loop's next step (`0x404be0`) then redraws the whole picture area from the scene picture for 2 frames (see Drawing) |

- Every `bmp` command first hides all anime layers (`SetHiddenAll`), if there are any. They stay loaded.
- The background fills the 800 × 436 picture area, under the anime layers and everything else (see Drawing).
- The background object also has a colour fade (`+0xb40`, finished in `0x40ffc0`), but nothing ever starts it: every write to `+0xb40` clears it. The port can leave it out.
- The commands don't wait, and draw no frame of their own. The scripts follow `bmp.overlap` with `timer.wait` 367 times out of 505.
- A picture that fails to load leaves the background as it was, but the layers are still hidden and its album entry still unlocks. One English line names a missing picture (`bmp.load s1`).

**`bmp.load`** first reads the picture's size.

- **Up to 800 × 436:** it replaces the background at once (`0x40fb60`), and stops a running fade without finishing it.
- **Larger:** it goes to the anime layers instead, and the background object is not touched. The handler runs `DeleteAll`, `init`, `SetShowAll`, `viewport 0,0,800,436`, `load name` and then `SetScroll dir,70,6,0`: a pan over 70 frames (2.6 s) with the ease-in-out curve.

  | Picture | `flip` 0 (default) | `flip` 1 |
  | --- | --- | --- |
  | Wider than 800 only | `dir` 1: from its right edge to its left | `dir` 0: from left to right |
  | Taller than 436 only | `dir` 3: from its bottom to its top | `dir` 2: from top to bottom |
  | Both | `dir` 6: from bottom left to top right | the same |

- 22 of the 338 pictures the English scripts pass to `bmp` are larger: most are 800 × 600, and the widest is `e007ba1` (1600 × 436). 13 of them are loaded with `bmp.load`.
  - Some scenes replace the pan straight away with `anime.init` (`c161` in `t6101` and `t7101`).
  - The album script (`talbum`) pans tall pictures such as `c088`.
  - `flip` 1 is used 6 times, for example `bmp.load "MAP01",1`, which pans the 800 × 600 map from top to bottom.

**`bmp.overlap`**, the fade (`0x411280`):

- The new picture is blended into the background in place, each frame: `screen = (screen · (100 − L) + new · L) / 100`, with `L = max(7, p / 4)`, `p / 4` rounded toward zero.
- `p` starts at 0 and rises by `speed` (default 6) after each blend. In the first frame that `p` is 100 or more, the new picture is copied whole and the fade ends.
- Because each blend starts from the last, the fade eases out. At speed 6 there are 17 blends and then the copy: 18 frames, 0.67 s. About 9 % of the old picture is left before the copy.
- In general there are `ceil(100 / speed)` blends, then the copy:

  | `speed` | 1 | 2 | 3 | 4 | 6 (default) | 10 | 20 |
  | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
  | English uses | 2 | 13 | 1 | 5 | 402 + 62 | 15 | 5 |
  | Frames | 101 | 51 | 35 | 26 | 18 | 11 | 6 |

- A new `bmp.overlap` during a fade sets `p` back to 0 and blends on from what is on screen.
- **The anime layers fade out with the old picture.** The layers are drawn into the same buffer the fade blends (`0x44a594`, the background object's `+0xe1c`: `0x40db10` and `0x40dad0` at `0x404feb` and `0x404ffa`). While the fade runs, the background step skips its own restore (`0x4114e9`). So likely, after `bmp.overlap` hides the layers, their last frame stays in the buffer and blends away with the old background. Only a small `bmp.load` removes them at once.
- **For the port:** every blend goes toward the same picture, so after `k` blends the screen is `old · w + new · (1 − w)`, with `w` the product of `(1 − L / 100)` over the blends so far. A snapshot of the screen and a table of `w` reproduce it.
- The blend (`0x424b10`) weights the same way in its 8-bit and 16-bit paths (`0x4250d0`).
- **A larger picture is not panned.** Likely only its top-left 800 × 436 shows. The English scripts overlap 10 such pictures (`MAP01`, `MM001A`–`C`, `c143b`, `c154`, `e007ba1`, `e012bg`, `mw005b` and `z1`).

**Album unlocks** (`0x407ec0`):

- `bmp.load`, `bmp.overlap`, `anime.load`, `anime.LoadAndMask` and `anime.lm` look the picture's name up, ignoring case, in a list of 81 names at `0x446180`, from `c002a1` to `e012bg`.
- A match at position `i` unlocks bit `i % 9` of album page `i / 9` (`0x405d60` → `0x405cc0`). It unlocks even when the picture is too large, or fails to load.
- Each page is kept as 16 bits with their complement in the top 16 bits, so −65536 (`0xFFFF0000`) is a page with nothing unlocked. The pages are kept in `girl02.ini` (likely as `ALBUM01`–`ALBUM09`, which read −65536 in both copies) and written back on every `load` and at the end of the game (see Config File). The album shows them (see Panels).

## Portraits

Established, from `face.*` (`0x419d00`) and the portrait manager at `0x447efc`, except where marked. The manager holds five portrait windows (`0x4098c0`; class constructor `0x408da0`, per-frame draw `0x4090a0`).

| Command | Uses | Effect |
| --- | ---: | --- |
| `face.open n,name[,style]` | 785 | Sets window `n`'s style, loads the portrait `name` (from `FACE`) and shows the window |
| `face.close n` | 760 | Hides window `n` |
| `face.close.all` | 53 | Hides all five |
| `face.load n,name` | 9 | Loads a portrait into window `n` without showing or hiding it |
| `face.locate n,x,y` / `face.locate.default` | 0 / 0 | Moves one window / puts all five back |

- Unused: `face.open2`, `face.style`, `face.open.jotai`, `face.load.jotai`, `face.overlap.load` and `face.color.load`.
- `n` is 1–5. A bad `n`, style or name reports an error (`0x401730`, `0x401740`, `0x401750`, through `0x401120`; see Script Runner, Errors).
- English uses of `face.open` by window: 1, 613; 2, 88; 3, 46; 4, 22; 5, 16.
- **Positions** (top-left, set at start-up by `0x409700`): 1 at (20, 200), 2 at (620, 200), 3 at (200, 200), 4 at (440, 200), 5 at (320, 200).
- **Portraits** are 120 × 130 and drawn plain, without a mask.
- **Styles** (`0x409650`; the frames are loaded at start-up by `0x420ab0`):
  - **0, the default:** frame `frmface0` with mask `frmfacem`, 160 × 184. A metal frame headed "the IRON MAIDEN 2nd". The portrait sits at frame + (18, 20).
  - **10:** frame `frmfcb00`, 152 × 168, an orange "ON LINE" outline, with no mask. It is drawn in light mode 3 with `a` = 10 and `b` = 100 (`0x408f00`), so it is added to what is under it, flickering between 91 % and 100 %. The portrait sits at frame + (10, 12). Used 7 times, in `t1503`, `t6101` and `t7102`. `frmfcbm` is in the archive but never loaded.
  - Other values up to 19 are accepted, but each style list holds one frame. Not used.
- **Open and close are instant.** `face.open` sets state 2, then 1 after 2 frames. `face.close` sets state 3, and 2 frames later 0. A closing window is not drawn. This is the same pattern as the text window and the select box.
- **Drawing** (`0x4090a0`): the frame at the window's position, then the portrait at the frame's inset.
- Likely the portraits are drawn over the text window, the select box and the event windows: `0x404f90` calls their draw (`0x4097d0`) after those.
- Not read: `face.overlap.load`'s crossfade (`p` rises by 3 a frame, as in event windows).

## Event Windows

Established in outline, from `event2.*` (`0x417da0`), `event3.*` (`0x417fe0`) and the window class at `0x4136e0`–`0x4146d0`. Each is used in 7 scenes, to show a photo or a still over the scene.

- **Draw order:** `event3` is drawn over `event2`, and the portraits over both (see Drawing). In `t1502` both are open with portraits beside them; the portraits don't overlap them there.
- **`event2`** (`0x448fe8`) is framed. Its frame is `frmeve10` with mask `frmeve10m`, 400 × 300, headed "ITEM WINDOW the IRON MAIDEN 2nd" (`0x4136e0`). The picture shows through a 320 × 240 view at frame + (40, 30).
- **`event3`** (`0x448860`) has no frame: the picture is the window (`0x413780`). Its default position is (7, 10).

| Command | Uses | Effect |
| --- | ---: | --- |
| `event2.locate x,y` / `event3.locate x,y` | 7 / 7 | Places the window's top-left |
| `event2.open [name]` / `event3.open [name]` | 7 / 7 | Loads the picture if one is named, and shows the window at once |
| `event2.close` / `event3.close` | 7 / 7 | Hides it at once (state 3, a 2-frame countdown) |
| `event2.whitein` | 5 | Turns the picture white at once, then clears it back to the picture over 10 frames (`0x413ad0`, step `0x414318`) |
| `event2.scroll dir,steps[,type]` | 2 | Pans the picture inside the view, edge to edge (`0x413ba0`) |
| `event2.load name` / `event3.load name[,name2]` | 1 / 1 | Loads without showing |
| `event3.loadOverLap name` | 15 | Fades to the picture (`0x4140d0`, step `0x4145d6`) |
| `event3.shindo dx,dy,steps` | 4 | Shakes the window |

- **The colour fades** (`0x428080` → `0x4276b0` mode 9 → `0x42ab40`) draw `picture · p / 100 + colour · (100 − p) / 100` each frame:
  - `whitein` and `fadein` (`0x413ad0`) take `p` from 0 up to 100, 10 a frame, so they start white or black and clear to the picture;
  - `whiteout` and `fadeout` (`0x413b00`) take it from 100 down to 0.
  - The scripts play a camera sound just before `event2.whitein`, so it works as a camera flash.
- **`scroll`** uses the same direction table as `anime.SetScroll`, with `W` and `H` the picture's size less 320 and 240. `type` defaults to curve 2. In `t1106`, `event2.scroll 3,200,3` runs over `c017h1` (320 × 436). Likely it pans from the bottom of the photo to its top over 200 frames, easing out; that the offsets crop the picture was not traced.
- **`loadOverLap`** blends like `bmp.overlap`, but `p` rises by 3 a frame: 34 blends and then the copy, 35 frames.
- **`shindo`** is the same shake as `anime.SetJoGeDo` (`0x4242e0`), applied to the window's position.
- **How `loadOverLap` works** (`0x4140d0`, state 4 at `0x4145d6`): the new picture goes into frame 1, and each frame blends it into frame 0, which is the one drawn. At the end frame 1 is copied into frame 0, and the state goes back to 1. A `loadOverLap` during a fade first finishes the old one (`0x413540`).
- **`event3.load a,b`** (`0x413a20`, `event3` only) loads `a` as frame 0 and `b` as frame 1, and sets state 2 (`0x414570`), which draws the current frame, frame 0, without a fade. It doesn't finish a running fade: it replaces the half-blended frame 0. Frame 1 is never shown: the state that shows it (state 3) is set nowhere, and only the unused `event3.AnimeLimitCount n` would return the window to state 1 after `n` frames.
  - Its one use, in `t2104` (both copies), comes 600 ms (`timer.wait 60`, about 16 frames) after `event3.loadOverLap c079tz04`, which takes 35 frames. So it likely cuts that fade about halfway and shows `c079tz05` at once. `c079tz05` is a near copy of `c079tz04` (the same photo, slightly shifted), so what shows is the fade from `c079tz07` ending early.
- Unused: `event2.offset`, `fadein`, `fadeout`, `whiteout` and `overlap`; `event3.loadFadeColor`, `loadFadeColor2`, `loadAtField`, `shindo.repart` and `AnimeLimitCount`.
- **An example** (`t1504`):
  - `event2.locate 10,120` and `event2.open c045` show a 320 × 240 photo in the frame. After some lines, a camera sound and `event2.whitein` flash it white, and `event2.close` closes it.
  - Then `bmp.load black`, `event3.locate 240,60` and `event3.open white2` (plain white, 320 × 240).
  - `event3.loadOverLap c047p1` fades in a photo, and `event3.shindo 10,20,20` shakes it.

## Sound

Established, from `se.*` (`0x419540`), `se2.*` (`0x419690`), `music.*` (`0x4197e0`), `voice.*` (`0x41a3d0`), `sound.*` (`0x4192c0`) and the sound manager at `0x45d680`, except where marked. The engine mixes the sound itself and streams each channel to DirectSound.

**Channels.** There are four, numbered as `sound.*` and the helpers `0x420d90`–`0x420e50` number them:

| Channel | Commands | Main use |
| ---: | --- | --- |
| 1 | `voice.*` | Voices, one file per line, from `mpi2/` |
| 2 | `se.*` | Sound effects |
| 3 | `se2.*` | A second effect channel |
| 4 | `music.*` | Music, and a few looping effects |

- Each channel plays one sound at a time. Playing a new one replaces the old.
- **Volume and pan belong to the channel** and carry over from sound to sound until changed. A savepoint records them, and a load restores them (see Saves). The music name kept for `music.continue` is the save object's `+0x38` (`0x44bdb0`); it is saved, and a load sets it from the file. The scripts set them before most plays (2,171 `se`/`se2` volume lines), so the port must keep them per channel, not reset them per play.
- A name is looked up in the `mpi` folders (`0x420860`), so any channel can play any file.
- All 2,913 files are 22,050 Hz 16-bit (`0x431640` accepts nothing else). 2,802 are mono and 111 stereo.

**Commands** (`X` is `se`, `se2`, `music` or `voice`):

| Command | Uses (se / se2 / music / voice) | Effect |
| --- | --- | --- |
| `X name[,loop]` | 1353 / 961 / 215 / — | Plays `name` on the channel. A `loop` that isn't 0 loops it (`0x430a10`); the scripts use 1, and `se` uses 2 five times, likely the same as 1. First clears any fade, unless a fade-in is set (mode 4 of `0x432dc0`) |
| `voice.play name` | 2415 | Plays a voice, never looped, the same way. It also ends a sound wait if one is set (`0x41a250`), though none can be while a line runs |
| `voice name` | 10 | Queues `name` and waits (see Waits) |
| `X.volume v` | 1213 / 958 / 210 / — | Volume, 0–1000, clamped |
| `X.pan p` | 715 / 611 / 4 / 1 | Pan, 0–2000, clamped; 1000 is the centre |
| `X.default` | 6 / 6 / 4 / 6 | Volume 1000 and pan 1000 |
| `X.fadein` | 119 / 123 / 27 / 0 | Starts a fade-in. The scripts put it just before the play, which it then fades in |
| `X.fadeout` | 211 / 158 / 157 / 3 | Fades the channel out and stops it |
| `X.stop` | 113 / 174 / 22 / 99 | Clears the fade and stops the channel at once |
| `music.continue name,loop` | 3 | Plays `name` only if it differs, ignoring case (`0x42ff80`), from the last name `music` played (kept in the save object `0x44bd78`, at `+0x38`). Otherwise nothing happens, even if that music was stopped or faded out since: only `music` and a load from a save change the kept name |

- **`sound.*`** reaches the same channels by number, 1–4:
  - `sound.play n,name[,loop]` (2) plays without clearing the fade;
  - `sound.stop n` (1) stops a channel, and `sound.stopall` (0) stops them all;
  - `sound.volume n,v` (10) and `sound.pan n,p` (105) set volume and pan;
  - `sound.effect n,mode` (3) sets the fade mode directly: 0 none, 1 in, 2 out, 3 a dip (below), 4 clear unless fading in;
  - `sound.default n` (6) resets one channel's volume and pan. With no `n`, it resets and stops all four.
- Most `sound.*` uses are `sound.pan 2,…` and `sound.volume 1,500`. The latter halves a voice, and `voice.default` restores it afterwards.

**Mixing** (`0x431150`, per channel):

- Every sample is scaled by `volume / 1000`, then by `MASTER_VOLUME / 1000` (`0x4336a0`; 1000 in both copies). Both scales are linear in amplitude, not in decibels.
- **Pan** (`0x4337b0`): a mono sound goes to both sides, the left at `min(2000 − pan, 1000) / 1000` and the right at `min(pan, 1000) / 1000`. So 1000 is full on both sides, 500 is the right side at half, and 1500 the left at half. This is balance, not constant-power panning.
- Likely: stereo files (`0x4336b0`) take the volume but ignore the pan. The mono path reads half as many bytes and spreads them over both sides; the stereo path copies.

**Fades** (`0x432dc0`, step `0x430c20`, applied in `0x430bd0`):

- A fade is a level from 0 to 1000 that scales the channel's samples. It steps once per streaming chunk, not per frame.
- A chunk is `0x3000` bytes of 16-bit stereo output (`0x431932`): 3,072 samples, 139 ms at 22,050 Hz. So the fades don't depend on the frame rate.
- **Fade-in:** from 0, up 50 a chunk: 20 chunks, about 2.8 s.
- **Fade-out:** from 1000, down 80 a chunk: 13 chunks, about 1.8 s. At 0 the stream stops (`0x431150`).
- **Dip** (mode 3, `0x432d60`): from the current level (1000 if no fade is running) toward 400, 30 a chunk, and it stays at 400 (40 %) until the fade is changed. From full that takes 20 chunks, about 2.8 s. Used once, `sound.effect 3,3` in `t4101`, where a developer comment says it lowers the applause on `se2`. No code sets it.
- **Changes are heard late.** Each channel buffers 8 chunks (`0x4332e0` → `0x431950` → `0x430cc0(8)`), and a new sound pre-mixes 7 of them (`0x431640`). Volume, pan and fade are applied when a chunk is mixed, so a change made while a sound plays likely reaches the ear about 7 × 139 ms ≈ 1 s later. A change made just before the play is heard from the start, which is how the scripts mostly use them.

**When a sound counts as playing** (`0x420e70` → `0x430820`):

- When a sound starts, its channel gets a countdown of its length in ms plus 250 (`0x433390` → `0x430800`). The length is likely the data size × 1000 / bytes per second (`0x432b85` divides by the reader's `+0x6c`; not read further).
- A 10 ms multimedia timer (`0x430790`, callback `0x430710`) takes 10 off each countdown. The channel counts as playing while its countdown is above 0.
- So a voice wait ends 250 ms after the voice's end. Only a play sets the countdown (`0x433405` is the one call), so stopping a sound doesn't clear it, and a looped sound counts as playing for one length only.

**For the port:**

- Web Audio covers all of this. Use a `GainNode` for volume × master × fade, and two gains after a splitter for the balance pan of mono files.
- Ramp the fades linearly over 2.8 s and 1.8 s, and the dip to 40 % over 2.8 s. The original's 139 ms steps and its 1 s lag aren't worth copying.
- `voice.wait` should end 250 ms after the voice ends.

## Command Bar

Established, from `command.*` (`0x4190c0`), the story buttons (object `0x447e90`: set-up `0x408400`, open `0x4081e0`, close `0x408280`, tick `0x4087d0`, pointer and keys `0x408140`, pick `0x408040`), the system buttons (object `0x448218`: set-up `0x40a9f0`, open `0x40a6d0`, close `0x40a900`, pick `0x40a7b0`) and the frame loop's bar step (`0x4057ef`), except where marked. The layout was checked by putting the pictures together at the offsets read (see Panels, Transparency).

| Command | Uses | Effect |
| --- | ---: | --- |
| `command.open` | 590 | Shows the bar (`0x408cb0`) |
| `command.select` | 590 | Sets the wait state to 1 and nothing else (`0x419162`); the open bar holds the wait until a pick |
| `command.close` | 590 | Hides the bar (`0x408cd0`). Then a result of 11 calls `TSYSTEM` (the system panel), and 12 calls `TSYSTEM_END` (quit) |

- `command.open` and `command.close` also set the variable `savepoint.flag` to 0, when it exists (`0x4171d0`).
- **Layout.** Five buttons along the bottom edge. Each is a switch on a plate; the plates sit on the bottom edge (y = 600 − height):

  | Button | Plate | Plate at | Switch on the plate at | Switch pictures | `command.number` |
  | --- | --- | --- | --- | --- | ---: |
  | Look | `cmlook`, 198 × 128 | (−2, 472) | (27, 9) | `cmlk…` | 1 |
  | Talk | `cmtalk`, 196 × 128 | (190, 472) | (33, 10) | `cmtk…` | 2 |
  | Move | `cmmove`, 195 × 128 | (382, 472) | (35, 9) | `cmmv…` | 3 |
  | System | `syspnl01`, 232 × 145, shared with End | (575, 455) | (19, 1) | `syspsys1`–`3`, frames `syspsy…` | 11 |
  | End | (the same plate) | | (125, 18) | `syspend1`–`3`, frames `syspen…` | 12 |

  - The story plates start at x = −2 and step 192 (constructor `0x4089c0`). The system plate's place is (575, bottom 600) (constructor `0x40aeb0`); its right edge is 7 px off screen.
  - The result (`0x408ab0`) is the story button's number from 1, or 11 plus the system button's number, or −1 for none. The pick writes it to `command.number` (`0x408a60`). Scripts test 1, 2 and 3; 11 and 12 are handled by `command.close`.
- **Switches** (class `0x40efb0`, used by every panel). A switch has three pictures and an animation (`0x40f080`, `0x40f530`, draw `0x40f6e0`):
  - **closed** (`…cl`, or the first picture: cover down) at rest;
  - **open** (`…op`: cover lifted) while the switch is highlighted. Highlighting plays the lift first: the frames one per frame, then `op`. The story switches and System use frames `01`, `05`, `09` and `13` of their 14 (4 frames); End uses all 14;
  - **lit** (`…dn`) while it is pressed.
  - When the highlight leaves, the lift plays backwards, then the closed picture comes back.
- **Opening and closing.** No slide. On open, the buttons appear at once and can be highlighted and pressed, but a press only counts its 3 frames once the bar has been open 3 frames (state 2 with a count of 3). On close, they vanish at once, their areas of the background are filled with black (`0x4102b0`), and the bar counts 3 frames before it is closed (state 3).
- **Pointing.** Each frame the mouse position goes to the bar (`0x408b80`, from `0x404d05`). The switch under the pointer is highlighted; with none under it, nothing is. The hit test (`0x4067e0`) is the switch's rectangle (see Panels).
- **Keys.** Left and Right move the highlight across all five, as one row: Right from Move goes to System, Left from System back to Move. Left stops at Look. Right at End likely stops too (`0x40a830` not read). After a key, the mouse only takes over again when it points at a switch.
- **Picking.** A left click, Enter or Space with a switch highlighted lights it for 3 frames, then picks it (`0x407f30(3)`, `0x40a720(3)`), and the wait ends. With nothing highlighted, nothing happens. Right click and Esc do nothing here.
- **After a pick** the wait state stays at 1, as after a timer wait (see Waits). So `command.close` runs, then the frame loop holds until the bar has closed (3 frames), then one more frame passes before the `if` lines. Read from code, not seen running.
- **A pick doesn't wait for `command.select`.** The plates' input (`0x408040`) and the system pair's (`0x40a7b0`) start a press whenever the bar is up and a switch is highlighted, and the frame loop asks the bar whenever it holds (`0x408ad0`: either group's state is not 0), whatever wait is running; a finished press ends that wait (`0x405a64`, the state left as it was). `command.select` only sets the wait state to 1. So:
  - usually the wait state is 0 when `command.open` runs, `command.select` runs straight after it, and one pick ends that wait;
  - but after a wait that leaves the state at 1 (a timer or voice wait, a choice, an earlier pick), the frame loop runs as soon as `command.open` has run, with the bar up. The player's first pick only ends that wait. Then `command.select` starts a new one, which needs a second pick, and `command.number` is the second. In play the first click lights the switch for 3 frames and nothing else happens. How often scenes reach a bar this way is counted by `npm run explore`.
- In the second input mode (`0x45d418` = 1; see Waits, Input), picking End gives −1, so nothing happens (`0x40a7b0`).
- The frame loop closes the bar itself when its field `+0x40` (`0x447548`) is set (`0x405877`). What sets it was not traced.

## Panels

Established, from the start panel (`0x447f20`), the system panel (`0x448510`), the album (`0x447808`), the frame loop's panel steps (`0x405754`–`0x4059e1`) and the pointer step (`0x404c30`), except where marked. The layouts were checked by putting the pictures together at the offsets read. The Russian copy has the same panel scripts, picture sizes and album list.

**Shared rules.**

- **Transparency.** Only some switches have a colour key. The blit (`0x426580`) passes the source picture's key flag (`+4`) to DirectDraw's `BltFast` (`0x42c580`). The flag starts off (`0x4249a0`), and only `0x427c50` turns it on, reached from `0x401f00`. All 33 places that call `0x401f00` set up switch pictures:
  - the start panel's three switches, keyed on magenta (FF00FF);
  - the system panel's switches (End, Save, Load, Void and the close box, not the lamps or knobs), keyed on black (0, 0, 0). Their black edges overlap the next row, so drawn opaque they would cut into it.

  Likely, everything else is drawn opaque: the bar, the plates and the base pictures. So `spanel` and `albm01` blank the whole screen, black outside their frames, and `starbase` draws its black corners. The bar's black parts lie over the black strip below the 800 × 436 picture, where they don't show.
- **States.** 0 closed, 2 opening, 1 open, 3 closing. A panel slides down from above the screen to its place (ease out, motion type 3, `0x401900`), counts a few frames, then takes input. Closing, it slides back up (ease in, type 4, `0x401950`), counts, and is closed. The counts start after the slide in the system panel's tick (`0x40caf0`); the other ticks were not read, so likely the same.

  | Panel | Base picture | Place | Slide | Count opening / closing |
  | --- | --- | --- | ---: | --- |
  | Command bar | (plates) | bottom edge | none | 3 / 3 |
  | Start | `starbase`, 444 × 600 | (178, 0) | 10 frames | 3 / 3 |
  | System | `spanel`, 800 × 600 | (0, 0) | 6 frames | 3 / 4 |
  | Album | `albm01`, 800 × 600 | (0, 0) | 8 frames | 3 / 3 |

- **Waits.** While a panel holds the wait, the frame loop gives it the input and stops there (Waits, step 4). It asks the album first, then the command bar, the start panel and the system panel. A pick ends the wait; otherwise the next frame comes. A skip doesn't cut a held wait short.
  - The bar and the start and system panels hold waits while they open, are open, or close (state not 0). So a `wait n` after their `….close` only starts counting once they have gone, and a timer wait is only checked then. The system panel also stops holding waits after a pick (see below).
  - The album holds waits only while a pick is awaited (`album.select`) or a press runs, and not while disabled (`0x406360`). So `talbum`'s `wait 60` likely counts during the slide-out. The album takes the pointer, keys and picks whenever it is shown (`0x405f00`: state not 0, not disabled) and a pick is awaited (`0x406a40` checks `+0x644`). `talbum` runs `album.select` right after `album.open`, so a click, Enter, right click or Esc during the slide-in (or during `album.recover`'s 3-frame count) starts a press at once. But only the open album's tick (state 1) updates the highlight, counts presses down and lights switches; the opening tick returns before that (`0x407acd`). So nothing shows during the slide, and the press is held until the album is open, then lights for its 2 frames and resolves. A press also stops the pointer and keys until the next pick is awaited. Thumbnails can't be picked until loaded (see the album, Thumbnails).
- **A pick** leaves the wait state at 1, as for the command bar.
- **Pointer and keys.** Each frame the mouse position and the key codes go to every open panel. The window procedure (`0x42237e`) queues Left as 1, Right 2, Up and Page Up 3, Down and Page Down 4, Enter and Space 5, Esc 6. Left/Right and Up/Down reach the panels as two separate fields (`0x45d530` and `0x45d52c`; read from which panel uses which, `0x432050` not read). The hit tests (`0x4067e0` → `0x40f100`, `0x40b210` → `0x40f890`, `0x406570`) take the rectangle of the picture a switch is showing at that moment (`0x402390`), left and top edges in, right and bottom edges out; a switch with `+0x81c` set is skipped.
- **Closing restores the screen.** The background object puts back the scene picture (`0x40fc50`) or fills the panel's area with black (`0x4102b0`). It also sets a screen countdown, `0x44a2d8` = 1 and `0x44a2dc` = 1 (story buttons), 2 (system buttons, album), 11 (start) or 6 (system panel).

**The start panel** (`startpanel.*`, `0x409180`; set-up `0x409f30`, pick `0x409c90`, keys `0x409d10`):

| Command | Uses | Effect |
| --- | ---: | --- |
| `startpanel.open` | 1 | Slides the panel in (`0x409bf0`) |
| `startpanel.select` | 1 | Sets the wait state to 1 (`0x4191d3`); as with the bar, the open panel takes a pick whenever it holds the wait (`0x409c90`) |
| `startpanel.close` | 1 | Slides it out (`0x409dd0`) |

- Three switches on `starbase`, at (62, 29), (62, 182) and (62, 333) on the panel: Start (`starst…`), Load (`starld…`) and Album (`starab…`). Each uses all 14 lift frames.
- Up and Down move the highlight, stopping at the ends. A left click, Enter or Space lights the switch for 16 frames, then picks it (`0x40a720(0x10)`). Right click and Esc do nothing.
- `startpanel.number` is 1, 2 or 3 (`0x409bc0`). `start.txt` loads `t1100` for 1, calls `tsystem` for 2 (with saving refused, since it set `flagSYSPANSTART` to 1), and loads `talbum` for 3.

**The system panel** (`systempanel.*`, `0x4191f0`; set-up `0x40bd40`, pick `0x40b480`, pointer and keys `0x40b5c0`, result `0x40b380`) is the save and load screen of `tsystem`.

| Command | Uses | Effect |
| --- | ---: | --- |
| `systempanel.open` | 1 | Rescans the save files (`0x41b7e0`), sets the panel up to slide in (`0x40b8c0`) and holds it at once (`0x40bb00(1)`). Sets `flagSYSTEMPANEL` to 1 |
| `systempanel.select` | 1 | Releases the hold, refreshes the slot lamps and waits for a pick |
| `systempanel.close` | 3 | Slides it out (`0x40ba00`), keeps the knobs' settings, writes `MOJIOKURI_MODE` back to the ini, and sets `flagSYSTEMPANEL` to 0 |
| `systempanel.show` | 1 | Lets a held panel draw, with its lamps refreshed (used after a delete) |
| `systempanel.hold` | 1 | Stops that drawing again |

- **Held** (`+0x314`). A held panel doesn't tick or draw, takes no input and doesn't hold waits (`0x40b0f0`). Holding copies the screen into the background (`0x40fe20`), so the panel stays visible while the Yes/No questions run over it. A pick holds the panel (the frame loop calls `0x40bb00(1)`) until the next `systempanel.select`.
- So the slide starts at the first `systempanel.select`, not at `open`. During `tsystem`'s `wait 6` the panel is held and not yet drawn. Read from code, not seen running.
- **Layout** on the full-screen `spanel`. "Number" is the item's place in the panel's list:

  | Item | Pictures | At | Number |
  | --- | --- | --- | ---: |
  | Slot lamps 00–07 | `span0of`–`span7of`, lit `span0on`–`span7on` when the slot has a save | (128 + 64·i, 120) | 0–7 |
  | End | `spandscl`, `spandsop`, `spandsdn`, all 14 frames `spands…` | (646, 88) | 8 |
  | Save 0–7 | `spansvcl`, `…op`, `…dn`, frames `01`, `03`, … `13` | (120 + 64·i, 144) | 9–16 |
  | Load 0–7 | `spanld…`, the same | (120 + 64·i, 257) | 17–24 |
  | Void 0–7 | `spanvd…`, the same | (120 + 64·i, 377) | 25–32 |
  | Close box | `spanrt1`–`3` | (28, 120) | 33 |
  | Sound knob (音声出力) | `spanvilt`, `spanvirt` | (672, 352) | knob 0 |
  | Text knob (文字送り遅延) | `spantxlt`, `spantxrt` | (672, 464) | knob 1 |

- **Picks.** A left click, Enter or Space on a switch lights it for 3 frames, then picks it. Load and Void don't press for a slot without a save. Right click or Esc picks the close box at once. The result (`0x40b380`):

  | Picked | `syspanel.command` | `syspanel.number` |
  | --- | ---: | ---: |
  | Save i | 1 | i |
  | Load i | 2 | i |
  | Void i | 3 | i |
  | End | 4 | 0 |
  | Close box, right click, Esc | 5 | 0 |

  It also writes `syspanel.sound` and `syspanel.text` from the knobs and writes `MOJIOKURI_MODE` back. In the second input mode (`0x45d418` = 1), every pick reports 5 and 0.
- **The knobs** turn at once on a left click, Enter or Space, without ending the wait. `lt` and `rt` are likely the knob turned to OFF (left) and ON (right).
  - **Sound** (audio output): off sets a mute flag on every channel of the sound manager (`0x432e90` → `0x433690`), and a muted channel mixes silence (`0x4336b0`). It starts on, is saved neither in the ini nor in the save files, and lasts until the game closes.
  - **Text** (text delay) is `MOJIOKURI_MODE` (see Config File): on, text types out; off, it appears at once. It is read when the panel opens and written back, with the ini saved (`0x42c1e0`), on every pick and on close.
  - Scripts never read `syspanel.sound` or `syspanel.text`; only a comment names them.
- **Keys** (`0x40b5c0`). The switches form three rows, Save, Load and Void, and a right-hand column of End, the sound knob and the text knob. A switch and a knob are never highlighted together.
  - **Left/Right** walk the list in order. Right from Save 7 goes to End, from Load 7 to the sound knob and from Void 7 to the text knob, and stops in the column. Left from End goes to Save 7, and from a knob to the end of its row. Left from Load 0 or Void 0 goes to the end of the row above (Save 7, Load 7), and stops at Save 0.
  - **Up/Down** keep the column: Down goes Save i → Load i → Void i and stops; Up goes back and stops at Save. In the right-hand column, Down goes End → sound knob → text knob, and Up goes back.
  - With nothing highlighted, the first key highlights Save 0. The close box is reached only with the pointer.
  - A knob that a key highlights likely **nudges**: `0x40f920` gives its picture a linear motion from (2, 0) to (0, 0) over 3 steps, so it would jump 2 px right and slide back over 3 frames (the knob's own tick wasn't read). Nothing else marks a highlighted knob, and pointing at one doesn't nudge it.
- `tsystem` loops on `systempanel.select`: 1 saves (refused while `flagSYSPANSTART` is not 0), 2 loads, 3 deletes, 4 asks to quit, 5 closes the panel and returns. See Saves.

**The album** (`album.*`, `0x418f30`; set-up `0x407040`, pick `0x4077f0`, pointer and keys `0x406a40`, thumbnails `0x407640`):

| Command | Uses | Effect |
| --- | ---: | --- |
| `album.prefile n,names…` | 9 | Stores page `n`'s nine picture names (`0x407600`) |
| `album.open` | 1 | Slides the album in at page 1, and sets `cancel` to 0 (`0x406390`) |
| `album.select` | 1 | Waits for a pick |
| `album.disable` | 1 | Hides the album and fills the screen with black (`0x405e10`, `0x40fe60`), for showing a picture |
| `album.recover` | 1 | Shows it again, without a slide: opening, with a 3-frame count (`0x405e30`). The page and its thumbnails are kept |
| `album.close` | 1 | Slides it out (`0x405d90`) |
| `album.set n,flag` | 0 | Locks or unlocks entry `n` (`0x405d60`) |
| `album.DebugAllShow` | 0 | Unlocks every entry (`0x405d30`). Commented out in `talbum` |

- **Layout** on the full-screen `albm01`:
  - Nine thumbnails of 220 × 118, at x = 49, 292 and 535 and y = 80, 222 and 364.
  - Previous page `alb1up1`–`3` (frames `l_01`, `l_03`, … `l_13`) at (456, 488); next page `alb1dn1`–`3` (frames `r_…`) at (656, 488); close box `alb1rt1`–`3` at (9, 75).
  - **The page number**: two cells of 24 × 32 from the digit strip `alb1sj1` (240 × 32, `0` to `9`), at (590, 522) and (614, 522), in the display between the arrows (`0x415520(alb1sj1, 2, 24)`, draw `0x415670`). A leading zero is filled with colour 0 instead (`0x401df0` → `0x426720`), likely black, so pages 1–9 show one digit, at (614, 522). It is drawn while the album is open, and while it opens once the slide is over.
  - **The highlight** on a thumbnail is `albcrs1` with its mask `albcrs1m`: an orange rounded ring, 220 × 119, drawn at the thumbnail's place (`0x4018a0`, `0x406130`; likely with no offset of its own, which set-up doesn't appear to give it). The tick (`0x4079c0`, which Ghidra didn't mark) would show the fainter `albcrs2` / `albcrs2m` while a press counts down and its count modulo 4 is 2 or more (`+0x668`, `0x4069a0`). Every press counts from 2, so `albcrs2` never shows.
  - Switch numbers, in set-up order (`0x407240`–`0x407350`): next page `alb1dn` 0, previous page `alb1up` 1, close box `alb1rt` 2. The `r_` frames go to switch 0 and the `l_` frames to switch 1.
- **Thumbnails** (`0x407640`). An unlocked entry's picture is loaded (`0x427350`, not read) and scaled down to 220 × 118 with Windows GDI (`0x427d50` → `0x426d10`, not read; likely `StretchBlt`), with `alb1msk` as its mask. A locked entry isn't loaded, so its frame shows `albm01`, which is black there.
  - **One per frame.** A page change (`0x4062e0`) hides all nine thumbnails and works out the page's unlocks (`0x406260`). The tick then loads the next one each frame (`0x407640`), in reading order, so a page fills in over 9 frames. This runs only while the album is open (state 1).
  - `album.open` asks for page 1 (`+0x660` = 1), so the first page fills in once the slide and its 3-frame count are over. During the slide the frames are empty.
- **Unlocks** come from the pictures shown in play (see Backgrounds, Album unlocks). The built-in list of 81 names matches the nine `album.prefile` lines in order, in both copies.
- **Picks:**
  - Every press clears the awaited pick and lasts 2 frames (`0x405e90(2)` at all three calls). The pressed switch is lit for those 2 frames, then shows as highlighted again, and the press is over on the third frame (`0x4079c0`). A thumbnail has no lit picture, so for a thumbnail nothing changes for 2 frames before the pick.
  - **an unlocked thumbnail** (left click, Enter or Space): after its press, `album.number` = (page − 1) · 9 + place, counting from 0 (`0x405c60`). `s1` gets the picture's name and `s2` gets `d` plus the name from its third letter, so `c002a1` gives `d02a1` (`0x405bb0`). `cancel` is set to 0. A locked thumbnail doesn't press.
  - **an arrow**: the page turns at the start of the press, not after it. The pick asks for the page (`+0x660`), and the next tick of the open album takes it and starts loading the thumbnails. Pages run from 1 to 9 (the number of `prefile` pages). At the last page the next arrow does nothing, without a press, and likewise the previous arrow at page 1. While a page is already asked for, as from `album.open` until the album is open, an arrow press doesn't turn the page. A frame after the press, a pick is awaited again, and the wait goes on.
  - **the close box, right click or Esc**: `cancel` is set to 1, after the close box's press.
- **Keys and pointer** (`0x406a40`), only while a pick is awaited (`+0x644`):
  - The pointer, when no key is pressed that frame: over a switch it highlights the switch, clears the thumbnail highlight and leaves key mode (`+0x624` = 0); over a thumbnail it highlights that; over neither it clears both, unless the keys moved the highlight last (key mode).
  - Keys keep a column (`+0x628`, 0–2) and a row (`+0x62c`, 0–3, where row 3 is the arrows) and set key mode. With nothing chosen yet, the first key chooses the top-left thumbnail.
  - Left/Right and Up/Down move over the 3 × 3 grid, stopping at its edges. Down from the bottom row goes to the arrows and chooses the arrow chosen last (`+0x640`), or the previous arrow while the page is still 0 (the slide-in).
  - On the arrows, Left chooses the previous arrow and Right the next, and Up goes back to the bottom row in the column the keys left (thumbnail column + 6).
- `talbum` loops: `album.select`; on `cancel` it closes and returns. Otherwise `album.disable`, the entry's scene (`visual01jump` sends `album.number + 1` through `on.goto` to the scene's label, with `bmp.load s1` as a fallback), then `album.recover`.

**For the port:**
- Draw the bar and panels from the original pictures at these places. Key out black on the system panel's switches and magenta on the start panel's; draw the rest opaque.
- Keep the lift animations, the press times (3 frames; 16 on the start panel; 2 in the album) and the slides with their curves and frame counts.
- The album: scale the thumbnails to 220 × 118 at build time, and fill a new page in one a frame, as the original does. The highlight is `albcrs1` only. Turn the page at the start of an arrow's press.
- The keys move the highlight as read, on the system panel too, where a highlighted knob shows the 2-pixel nudge.
- Hold a click or Esc made during the album's slide-in until the album is open, as the original does.
- Set the variables the scripts read: `command.number`, `startpanel.number`, `syspanel.command` and `syspanel.number`, `album.number`, `cancel` and `s1`.
- Hold the script while the bar or the start or system panel opens or closes, as the original does. The album holds it only while it waits for a pick.
- The sound knob mutes all sound for the session. The text knob is the type-out setting, kept between sessions like the album's unlocks (the browser's storage, or a file in the apps).

## Drawing

Established, from the frame's draw step (`0x404f90`), the background object's restore steps (`0x411730`, `0x411280`) and its helpers (`0x40fdf0`, `0x40fe20`, `0x40fe60`, `0x4102b0`), except where marked.

**One buffer.** Everything is drawn into one 800 × 600 buffer, the background object's `+0xe1c` (`0x44a594`), which is then shown (likely by `0x42c420` and `0x42c4a0`, called next; not read). Each frame:

1. The background object restores the buffer under what was drawn last frame (`0x411730`, `0x411280`; see below).
2. Then each object draws itself, if it is showing, in this order, back to front (`0x404f90`):

   | # | Object | Draws while |
   | ---: | --- | --- |
   | 1 | Anime layers (`0x448834`) | the manager's state is not 0 (`0x40cf50`) |
   | 2 | Start panel | its state is not 0: opening, open or closing (`0x40a770`) |
   | 3 | System panel | the same (`0x40b0b0`); while held, its tick and draw skip unless `systempanel.show` was given |
   | 4 | Text window (`0x44a850`) | its state is not 0 (`0x44bb50`); it draws nothing while closing |
   | 5 | Choice box (`0x44bba0`) | open or closing (`0x44bcf4`); it draws nothing while closing |
   | 6 | `event2` window | its state is not 0 (`0x449564`) |
   | 7 | `event3` window | its state is not 0 (`0x448ddc`) |
   | 8 | Portraits (`0x447efc`) | any window is open (`0x409440`) |
   | 9 | Album | its state is not 0 and it is not disabled (`0x405f00`) |
   | 10 | Command bar | either group's state is not 0 (`0x408cf0`) |

   Each object draws its pictures straight into the buffer (the text window, panels, album and event windows were checked for their blits), then reports the rectangles it drew to the background object (`0x4111e0`).
3. So: the choice box is over the text window, `event3` over `event2`, portraits over both event windows, and the command bar over everything. The start and system panels are under the text window. `tsystem` opens the text window only while the system panel is held (see Panels), when the panel is part of the scene picture, so the questions show over it.

**The scene picture** (`+0xb6c`, 800 × 600) is what the buffer is restored from. It holds the background (see Backgrounds). The strip below it, y 436–600, is in effect black: its restore fills black, and copies from the scene picture only once a panel has been put into it.

- **The picture area** (y < 436): each frame, the rectangles reported last frame are redrawn from the scene picture (`0x4114e9`). A running `bmp.overlap` skips this (see Backgrounds).
- **The strip** (y 436–600) is not restored, except while the **strip countdown** runs (`0x44a2d8` and `0x44a2dc`, the object's `+0xb60` and `+0xb64`). Each frame of it, the reported rectangles in the strip are filled black, then redrawn from the scene picture if a panel has been put into it (`+0xb68`). Closing sets the countdown, in frames: `text.close` 1 (`0x411e40`), story buttons 1, system buttons and album 2 (the album's thumbnail draw also sets 1 every frame it runs, `0x406d70`), system panel 6, start panel 11. So what a closed window leaves in the strip is wiped. The choice box doesn't set it: it lies in the picture area, which is restored every frame.
- **Opening a panel puts its picture into the scene picture** (`0x40fdf0`): the bar's plates, the start panel, the system panel and the album, once they have opened. So the per-frame restore puts the panel back under its switches. Closing fills the panel's area back with black or puts back the background (`0x4102b0`, `0x40fc50`; see Panels).
- **Holding the system panel** copies the whole buffer into the scene picture (`0x40fe20`).
- **`album.disable`** fills the scene picture with black (`0x40fe60`), runs the strip countdown for 2 frames, and restores the whole screen for 3 frames (`+0xb2c`, `+0xb30`, in `0x411730`).

**For the port:** redraw the whole frame every frame, in the order above, over the scene picture: the background, the black strip, and a panel's base picture while it is open. Likely nothing visible depends on the original's partial restores; the countdowns need not be copied. What is drawn in the strip is the text window, the bar and panels, which are opaque and stay in place while they show. The checks for anything else reaching the strip:
- The anime layers are clipped to the picture area (`anime.viewport 0,0,800,436`) except in `t2107` and `t2211`, which widen the clip to the whole screen for a scrolling picture and cover the strip with a layer of `black` at (0, 436).
- `event2` at (180, 140) in `t1502` reaches y 440, but the bottom 4 rows of its frame are masked out (`frmeve10m`), so it draws nothing in the strip.

**Debug keys.** With `DEBUG_KEY` on in `girl02.ini` (`0x44ca38`; 0 in both copies), the window procedure takes these letter keys (`0x4224b6`); the port needs none of them:

| Key | Effect |
| --- | --- |
| Q, X | Closes the game (`DestroyWindow`) |
| B | Toggles `DEBUG_BLACKBMP` (`0x44ca34`, `0x404a50`) |
| H | Toggles a slow mode: the anime layers skip their tick every third frame (`0x447504`, `0x447800`) |
| L | Reloads the script (see Saves, The debug reload) |
| K | Toggles the second input mode (`0x45d418`; see Waits, Input). Nothing else writes it |
| S, R, D | Not read (S calls `0x421a50`, then the reload's two calls) |

## Variables

Established, from the built-in table (`0x446318`, declared by `0x41e910`), the declaration pass (`0x41feb0`), the cut at `load` (`0x41f2c0`) and the lookup (`0x41cd10`).

**Built-ins.** 48 variables are declared at start-up (`0x41e910`, called from the start-up step `0x41a280`) and keep their values across every `load`. `tsystem` has a comment saying `flagSYSTEMPANEL` and `flagSYSPANSTART` were moved into the "reserved words".

| Names | Kind | Start value |
| --- | --- | ---: |
| `param` | 40 numbers | 0 |
| `flags` | 100 numbers | 0 |
| `syspanel.flagsave` | 8 numbers | 0 |
| `str1`–`str8`, `s1`–`s4` | text, 256 bytes | empty, likely |
| `c1`–`c8`, `d1`–`d8` | number | 0 |
| `month`, `day` | number | 4, 1 |
| `week`, `gold`, `cancel` | number | 0 |
| `select.number`, `command.number`, `startpanel.number`, `album.number`, `rand` | number, set by the engine | 0 |
| `syspanel.number`, `syspanel.command`, `syspanel.sound`, `syspanel.text` | number, set by the system panel | 0 |
| `savepoint.flag`, `flagSYSTEMPANEL`, `flagSYSPANSTART` | number | 0 |

- The bar and panels write `command.number`, `startpanel.number`, `album.number`, `cancel`, `s1`, `s2` and the `syspanel` numbers (see Command Bar and Panels). The scripts never read `syspanel.sound`, `syspanel.text` or `s2`.
- `syspanel.flagsave` is only declared: nothing else in the exe or the scripts uses it. The system panel keeps its own list of used slots.

**Script variables** are the lines that start with `.`, such as `.flagASUKA=0` or `.countSchool[15]=0,0,…`.
- They are declared when the script loads (`0x41feb0`, from `0x421250`). When run, a line starting with `.` does nothing.
- `load` first cuts the table back to the 48 built-ins (`0x41f2c0`), then declares the new script's variables at their start values.
- So **script variables last one script only**. What must carry over goes in `param[]` or `flags[]`, for example `param[7]=select.number` in `t2208` (who rides the elevator).
- The table holds at most 200 variables (the error at `0x4015d0`).

**Unknown names.** Reading a name that isn't declared is an error ("undefined variable used", `0x4013f0`), not 0 (`0x41cd10`). Assigning to one is the same error (`0x41d140`). The engine's own writes (`0x404950`, `0x4171d0`) check that the name exists first.

Checked against the scripts: no `if`, `loop` or assignment line uses a name that is neither built-in nor declared in its own script. So the error never fires, and "one script only" fits how the scripts are written.

## Saves

Established, from `savepoint` (`0x4199d0` → `0x41b210`), `saveload.*` (`0x41a110`), the file writer and reader (`0x41b300`, `0x41b550`), the runner step (`0x41aca0`) and the `tsystem` script.

**A save doesn't record the screen.** It records where the scene started and replays the scene from there.

**`savepoint`** (594 uses) comes at the start of each location scene, mostly just before the `call` or `bmp.load` that draws it. It notes:
- the script name (the interpreter's `+0x34`) and the line of the `savepoint`;
- the call-stack depth;
- each channel's pan and volume.

**Saving.**
- The player saves from the command bar's System button: `command.close` calls `TSYSTEM`, the system panel, and its `TSYSTEM_SAVE01` runs `saveload.save syspanel.number`.
- The panel refuses to save while `flagSYSPANSTART` isn't 0 (`if (syspanel.command==1)&&(flagSYSPANSTART==0)`). `start`, the title script, sets it to 1 before showing the start panel, whose Load button calls the same panel (`call tsystem`). Every `load` clears it (`0x419a70` → `0x417200(0)`), and so does a load from a save. So the panel can load but not save from the title.
- Every one of the 590 command bars is in a script that has savepoints.

**The file** is `zzzkg2NN.txt` in the working folder (a relative path, so likely the exe's), with `NN` the slot in two digits. Line by line:
1. the script name from the last `savepoint`;
2. its line, in 5 digits;
3. the last name `music` played (the one `music.continue` compares with), as it is at save time;
4. the call-stack depth at the savepoint, then that many return lines from the stack as it is at save time, likely from the bottom. At save time the stack is two calls deeper (`TSYSTEM`, `TSYSTEM_SAVE01`), and the cut drops those;
5. each channel's pan and volume from the savepoint, in 5 digits (likely the four channels; the list's length was not read);
6. the number of variables, then every variable, built-in and script, as `.name = 5`, `.name = "text"` or `.name[n] = 1, 2, 3`. These are the values **at save time**.

- Each byte above 0x0F is stored as 0x0E − byte (mod 256), so line ends stay as they are. The same flip decodes it.
- If the first line doesn't decode to a name starting with `T` or `t`, it is read as a save from a beta, flipped back, and a warning says so (`0x401780`). The port doesn't need this.
- After `saveload.save` and `saveload.delete n` (which deletes the slot's file, `0x41b070`), the engine rescans the folder for `zzzkg2*.txt` and marks each slot number it finds as used (`0x41b7e0`). The system panel's slot lamps show this list, and its Load and Void switches refuse slots not in it (`0x40b8c0`; see Panels).

**Loading** (`TSYSTEM_LOAD01`, then `saveload.load n`):
1. The panel script closes the panel, fades out `music`, `se` and `se2`, waits 100, overlaps black and waits 150.
2. If the file opens (`0x41af30`), the saved script is loaded as `load` does it (`0x419a70`). This clears the `on.skip` target, the call stack, `flagSYSPANSTART` and the old script's variables.
3. The rest of the file is read (`0x41b550`). Variables are matched by name, and names that don't exist now are skipped (`0x41fae0`).
4. Each channel's pan and volume are set (`0x41b290`). The music plays at once, looped, with its fade cleared (`0x420df0(4,4)`, `0x420d90(4,name,1)`). `savepoint.flag` is set to 1, and `flagSYSPANSTART` and `flagSYSTEMPANEL` to 0.
5. The script goes on from the line after the `savepoint`. The handler sets the line to the `savepoint`'s, and the runner then steps past it (`0x41aca0`).

**After a load.**
- **`savepoint.flag`** tells the scene it was just loaded. 134 lines test `if savepoint.flag==1`, which a comment calls the flag "showing it's just after a load". They jump to the scene's command loop, past the arrival text. `command.open` and `command.close` set it back to 0.
- Variables come from the moment of saving, but the script resumes at the savepoint. The player can only save from the command bar, and where a scene has arrival text the `savepoint.flag` tests usually skip it after a load, so its variable changes aren't made twice.
  - Not everywhere. `npm run explore` saves and loads at each bar's first visit and runs on to the next decision: at 51 of 587 bars the lines between the savepoint and the bar run again and leave a counter one higher (with no `savepoint.flag` test, as at `t1202`'s bar at line 85, or with the test after them, as at its bar at line 247, where the test at line 240 comes after `call DLG_MD016`). The other 536 come back as they were.
  - At `t2106`'s bar at line 1017 (place `MD012`), the arrival lines that run again are a talk counted by `countmd012`, so a load runs its second talk, which sets the story flag `param[3]` to 1. Moving away and back to the place does the same.
  - These follow from the engine as read, and the port keeps them; none was seen in the original running.
- A load clears nothing on screen and doesn't stop the voice. Portraits and event windows stay as they were. The black overlap hides the anime layers, and the scene redraws its background.
- The music restarts even if it had stopped before the save.
- In `t3104`, two savepoints sit inside `if` blocks (lines 106 and 111), so a load resumes inside a block. That works, since blocks don't need to be entered (see Blocks). A load from the first one likely draws the scene's background twice (both `if` blocks call `BG_MG002`), which doesn't show.

**The debug reload** (`0x41a330`). With `DEBUG_KEY` on (`0x44ca38`, 0 in both copies), the `L` key sets a reload. It loads a script and resets every sound channel, the anime layers, portraits, text window, event windows and background (`0x417340`). It is the only caller of `0x417340`.

**For the port:**
- Save the same things: the script, the savepoint's line, the call stack cut to its depth at the savepoint, the music name, the channel pans and volumes, and all variables. Use the browser's storage, or a file in the apps. The original's file format needn't be kept.
- Keep the 48 built-ins, `savepoint.flag` and `flagSYSPANSTART` as they are, since the scripts test them.
- Resume on the line after the savepoint, with the variables from the moment of saving.
- Also keep the language shown at save time and each text variable's text in both languages (see Languages), so a save loads in either.

## Languages

The port's own: the original shows one language, the one its scripts were written in. The English copy's scripts drive the game in every language, with the Russian copy's lines, the PS2 edition's Japanese, the Spanish translation's lines and the Brazilian Portuguese lines laid over them, and the PSP edition's English translation in place of the copy's own text.

**[The Kaworu-kun Ending Patch](https://www.tumblr.com/17th-angel/126473070916/neon-genesis-evangelion-girlfriend-of-steel-2nd).** The English copy carries a fan's patch, made over the English translation: the climax in `t8101` offers a third answer, "Find Kaworu-kun", which goes to a section headed "Kaworu Ending" (`#start09`), built from `t4201`'s `c136`–`c138` and lines from elsewhere in the game, and on to the staff roll; `t8104`, which nothing loads, is its earlier draft. The game has no Kaworu ending, and the Russian copy has the original: two answers, the answer kept in `param[7]`, then `t8103` for the first and `t8102` for the second. The port leaves the patch out (`server/script-fixes.mjs`): seven lines of `t8101` are put back as the original has them, the section after `c220` is cut, and `t8104` isn't served. The English `t8101` is then the Russian copy's instruction for instruction.

**The line map** (`server/line-map.mjs`, served with each script from `/api/script/en/`):
- Each English instruction is paired with its Russian twin: by index where the two scripts are the same instruction for instruction, otherwise by the longest common run of lines, with text, text assignments and `timer.wait` compared without their arguments.
- A paired `print`, `select`, `select.ic` or `timer.wait` gets the Russian arguments, whole (the Russian `tsystem` builds its messages from other arguments). A text assignment (`str1="…"`, in `t1502`) gets the Russian expression. A `timer.wait` the Russian script lacks (four in `t2103`) is skipped in Russian.
- Every English text line has its Russian twin, and every Russian line is some English line's twin but those of `tinit`.

**`tinit`**, the original's first script, shows the copyright card (`z1`) and loads `start`, 8 s later; the Russian copy's shows the Russian team's credit screens before it (`ene` and `list`, through `anime.load`). It sets nothing, and **the port's page leaves it out**: it begins at `start`, so pressing Start on the page leads straight to the start panel. The headless checks still begin at `tinit`.

**A switch** (the `L` key; the original's own `L`, a debug reload, is off in both copies, see Saves):
- **The text window** lays out its text again in the other language, in that language's columns, by printing again each language's text of every print since it opened (a long record is cut at an older print that clears the window in every language). A print may clear the window in one language and not another (62 do, either way, between English and Russian, among them every `tsystem` message, which the Russian copy doesn't clear with), so each language's own clears are kept. Typing stands as far through the same print as it was, by its share of the print's characters, and goes on. Switched back to a language shown since anything was typed (`L` goes English, Russian, Japanese and round), it stands exactly where it was in it.
- **An open choice** gives its items in the other language, sized again, with the highlight kept.
- **Text variables** set from a line take the other language's text if they still hold the line's.
- **Lines** go on from where they are: the next text, choice and wait are the other language's.
- **Pictures**: the 97 story pictures and 152 menu pictures the Russian copy relettered (`data/picture-differences.json`), and its two credit screens, come from the Russian copy while Russian is shown; until each is in, the other copy's is drawn. Japanese's own are the 14 originals of the pictures the English patch translated, and the 36 menu pictures the page letters in English, shown as they are (Japanese, below). The 166 portraits are the same in both copies.

**English lettering.** The English copy kept the original's Japanese menu art. Three of its labels have no English beside them: 終了 under the End switch, on the command bar (`syspnl01`, the top of its plate in the switch's frames `syspen01`–`14` and `syspend1`–`3`) and on the system panel (`spanel`, and `spands01`–`14`, `spandsop`, `spandscl`, `spandsdn`), and the panel's knob labels 音声出力 (sound out) and 文字送り遅延 (text delay). The page letters them END, SOUND and TEXT DELAY in the English pictures as they arrive (`public/js/lettering.js`). The switch's shadow falls across the top of the End plate differently in each frame, so the strokes are taken out row by row from the plate on either side, and the English is shaded as the plate under it.

**English** (`server/psp.mjs`, `server/english.mjs`). The English the game shows is the PSP edition's translation (BlackLabel, 2016), read from the disc's `PSP_GAME/USRDIR/SCRIPT.THFS` (`GOS2_PSP_FILE`, or `game-data/psp/SCRIPT.THFS`, or the disc image). Without it, or without the PS2 files its lines are paired through, the server shows the Windows copy's own text (Pearce Hillock, 2015), and `npm run build:pages` builds nothing. The figures elsewhere in these notes that count English lines were taken with the Windows copy's text.
- **The PSP file.** `THFS`, the file's size and the number of entries, then 64 bytes an entry: 8 bytes, the name (40 bytes), the offset, the packed size, a flag and the real size, little-endian. An entry is a zlib stream of a script in the Windows scripts' language, Shift-JIS, with `''` for a quotation mark. There are 187: the 89 story scripts, 84 the replay menu's, and the menus' own. They are the PS2 edition's scripts with the text translated: `t1101` and `t1102` are named `t0101` and `t0102`, and `t1502`, NERV's corridors, is two scripts, `t1511` for the first visit and `t1512` for the search for Father.
- **The lines.** A Windows line's PSP line is the one paired with its PS2 line (Japanese, below), the PSP and PS2 scripts being paired by the longest common run, a print that starts a box told from one that goes on in it. `t1502` is paired label by label: a room's four remarks are the two `t1511` has and the two `t1512` has. Of 8,209 text lines, 7,867 show other text than the Windows copy's and 342 read the same in both. One pair is made by hand (`EN_PAIRED`). The port writes 41 lines itself (`EN_WRITTEN`), so that none is left in the Windows copy's translation: thirteen are its arrangement of the PSP's words where the PSP script is made another way (the names still to tell in `t2103`, the counted line in `t3104`), twelve are lines the PSP has not got, from the Japanese (eight about a book in `t1202`, the second and third spelling of a name in `t1401`, `t2204` 914, `t3201` 1492), and sixteen are those of `tsystem`, `talbum` and `t9999`, whose menus the PSP does otherwise. Nothing else is taken from the PSP scripts.
- **Boxes.** A Windows box often has more prints than the PSP has, one sentence cut in three for its voice where the PSP has it in two: the 165 prints left without a PSP line print nothing, so a box never holds a piece of one translation beside the other. The PSP's clears are kept: the Japanese clears at the same prints. Eighteen PSP prints have no print in the Windows script to go to (a note and a roll call the Windows edition shows no text for, the digits of a count the Windows script prints as a number).
- **Rows.** The PSP window is wider than the Windows one's 41 columns. A row break the PSP made only because its row was full becomes a space, one it made short of that is kept, and new breaks are put before each word that would pass column 41, along one path through the script. A box that would need a fifth row that way is left unbroken: the window fills its rows to the last column, the page joins a word cut by that (`public/js/reflow.js`), and nothing scrolls away unread. One box needs five rows either way, as it did before (`t1201` 1618).
- **Choices** take the PSP options where there are as many, in the Windows script's order: one menu is turned (`EN_ORDER`, the last choice in `t8101`, where the Windows copy's ending patch asks Ayanami first).
- **Rewording** (`readEdits`). `game-data/psp/edits.json`, or the file `GOS2_PSP_EDITS` names, holds the lines worded otherwise here than in the PSP translation, after a review of it against the Japanese: `{ "t1101": { "102": "@cText", "215": ["Yes", "No"] } }`, by script and by line of the Windows script. A print's text is given whole, with its codes: `@c` if it clears the window, `@n` for a row that is to end there (the rows are broken for it otherwise). A menu's options are a list, as many as it has. The text goes in once it is settled which prints show what, so the clears, the voices and the pauses between prints stay as they are. The file is made from the translation's text, so it is kept out of the repository with it. Without it the translation is shown as it is. One that can't be read stops `npm run build:pages`, and the server goes on without it; a line in it that is not a line of the translation's stops both. The lines the port writes itself are changed in the code.
- **Russian and Japanese** are as they were: a line either of them took from the Windows English, having none of its own that differs, still gets that.

**Japanese** (`server/ps2.mjs`, `server/japanese.mjs`). Neither copy has the Japanese text; the PS2 edition (SLPM-65867, 2004) has it, in scripts of the same language as the Windows ones:
- **The PS2 files.** `RES/002.AFS` holds the 182 scripts and `RES/001.AFS` the 1,515 pictures, named by `002.IDX` and `001.IDX`. An AFS archive is `AFS\0`, a count and an offset and size for each entry, little-endian; an IDX is a 16-byte header, then 32 bytes an entry: the name (16 bytes), 8 zeros, the size and the offset, big-endian. A script entry is a 16-byte header (its size, big-endian), then the text with every byte XOR `0x80`: lines end in two zero bytes, the last with `0xFF`, and the rest is Shift-JIS. A picture entry is its size, width, height and row length (big-endian), then RGBA, alpha `0x80` meaning opaque.
- **The scripts.** The PS2 edition has every story script the Windows one has (`t1100`–`t9906`) and the album's own (`t10000`–`t10081`), but no `start`, `tinit`, `tstaff`, `tsystem` or `talbum`, whose menus it does differently. Its staff marked their changes `;//add` and `;//del`. Its text marks a speaker `@[アスカ@]@n`, and otherwise uses only `@c` and `@n`.
- **The lines.** Each English text line (`print`, `select`, `select.ic`, a text assignment) gets the paired PS2 line's text, paired by the longest common run of lines, as for Russian: 8,188 of the 8,194 outside `tsystem` and `talbum`. Three more are paired by hand (`t1107` 1416, and two the PS2 staff commented out: `t2201` 448 and `t2204` 914), three print a text variable, and the 15 lines of `tsystem` and `talbum` are the port's own (`JA_WRITTEN`), as is `t9999`'s last menu, where the PS2 edition asks whether to save and the Windows copy whether to start again or leave. One menu is turned (`JA_ORDER`): the last choice in `t8101`, where the Windows copy's ending patch asks Ayanami first and the PS2 edition Asuka. Nothing else is taken from the PS2 scripts: the timing, staging and routes are the Windows scripts'. Where the PS2 and English lines follow a voice, it is the same voice in all 4,929.
- **Speakers.** The Windows engine draws no name box. The port writes `@[アスカ@]@n見ないでよ` as the Windows Japanese does (the English copy keeps a few of its lines, as `「(Gah!)………………」`): アスカ「見ないでよ」, the bracket opened on a speech's first line and closed on its last. A speech ends at a line that clears the window or names a speaker, at anything but a wait, a sound, a voice, a face coming up or a picture moving between two lines, and where the Russian closes its «» and its next line is outside any (the PS2 runs a speech on into the sound after it, パシッ！), and before narration on a new row that both translations set apart (わっ、腕にアスカが噛みついた！). 2,335 speeches; 2,299 end where the Russian closes one. Every one of the 2,304 lines the English starts with a name opens a speech by that name in Japanese, one Japanese name to each English one. The one that didn't, `t5101` line 158, where the English patch names Shinji for Asuka's line (her voice, and the Russian copy's Аска), the port fixes (`server/script-fixes.mjs`).
- **Layout.** Japanese lays out as the original's own: Shift-JIS columns, 41 to a line, 、 。 」 hanging past the end. The PS2 edition's text runs longer between its own breaks than a Windows line holds in 509 prints, which wrap: 1,077 wraps in all, and no print scrolls; the longest print is 66 cells, well inside the 250-cell ring (`npm run check`). The original's font is 25 px with a 15 px average width, so a two-column character was 30 px wide: the page widens its Japanese letters to that, so a full line fills the window as it did. The text is drawn in a Japanese face (Hiragino, Yu Gothic, Meiryo or Noto Sans CJK), with the canvas's language set to Japanese.
- **Pictures.** The English patch translated 14 pictures (`englishPatch.changed`); Japanese shows their originals. The Russian copy kept the original `z1`, which Japanese shows as it is; the other 13 come from the PS2 edition, scaled to the Windows sizes with a Catmull-Rom filter (`c082`, `dai0e` and `daieva` are 640 × 348 there, a 1 % squeeze; `c233` and `dai0`–`dai8` are 640 × 480, fitted on black). The 36 menu pictures the page letters in English are shown as they are, with their Japanese.
- **Saves** keep each text variable in all four languages. A save from before Japanese holds English and Russian only, and one from before Spanish has no Spanish: loaded in a language it lacks, its text variables show the English.

**Spanish** (`server/spanish.mjs`). Read from `game-data/es/` (or `GOS2_ES_DIR`, looking in `script/en/` if present, else the directory itself): pre-parsed JSON scripts matching the English copy's instructions, with every print, choice and text assignment in Spanish, wrapped at 41 columns: 25 wraps and 1 scroll in file order, the longest print 142 cells (`npm run check`). The scripts are used only if each has the English one's instructions, line for line; with any other, the server goes on without Spanish and the site build stops. Pictures, menu art and sound are shared with English; the port's own text-drawn menus (start page, main menu switches and headings, Pause Panel and Album Panel plates) appear in Spanish.

**Portuguese** (`server/portuguese.mjs`). Read from `data/pt/` (or `GOS2_PT_DIR`): one JSON line map a script, keyed by instruction index, with every print, choice and text assignment in Brazilian Portuguese. The maps are used only if each English text line has its Portuguese; with any other, the server goes on without Portuguese and the site build stops. Pictures, menu art and sound are shared with English; the port's own text-drawn menus appear in Portuguese. Accented letters count two columns as Spanish's do; the page wraps Portuguese again by the width of the letters (`public/js/reflow.js`). The faces the page already uses (Helvetica, Arial, Noto Sans, Times) hold `á à â ã é ê í ó ô õ ú ç` and their capitals.

**Checked** by `npm run check-languages`: the native Russian scripts and the English ones showing Russian give the same text, choices and waits over random routes from every script; switches after prints and at choices lay out what a run in the other language holds; a switch that stays gives what a run in Russian all along gives; and a save loads in the other language with its text variables in that language. For Japanese (section 6) and Spanish (section 7): every English text line has its translation, only text lines do, with the English's variables and number of items; played in each language, every route is the English's, at the same lines and with the same waits; and the switches, the switches that stay and the saves, through all languages.

## Still To Read

**`anime.*`:** nothing major. `DeleteAll`, `CurrentBmpDelete` and `init`'s full reset were not read line by line.

**Other command families:**

- the panels' finer points: Right at End on the bar (`0x40a830`); the album's picture loading and scaling (`0x427350`, `0x426d10`); the ticks of the start panel and the bar's system buttons; how the key codes split into two fields (`0x432050`); that no picture other than the keyed switches gets a colour key; and what sets the frame loop's bar-close field `+0x40`;
- the debug keys R and D, and where the debug reload takes its script name (the interpreter's `+0x38`, written near `0x421c44`). The port needs none of them.

**Expressions:** the bounds check on array indexes (likely the error at `0x4015b5`), and how `print` reads string variables (`+0x20`/`+0x24` from `0x41cf80`).
