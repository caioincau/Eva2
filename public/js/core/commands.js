// What test03.exe knows of the script commands (docs/engine-spec.md, Script Commands).

// The 174 command names the exe's handlers compare (0x420f60), grouped by handler. A command word outside this
// list is an error in the original.
export const EXE_COMMANDS = new Set([
  // 0x417790
  'text.clear', 'text.close', 'text.flash', 'text.flash.off', 'text.flash.on', 'text.hidden.sw', 'text.locate',
  'text.move', 'text.open', 'text.wait',
  // 0x417a20
  'select', 'select.SetUnderLocate', 'select.call', 'select.goto', 'select.ic', 'select.locate',
  // 0x417da0
  'event2.close', 'event2.fadein', 'event2.fadeout', 'event2.load', 'event2.locate', 'event2.offset', 'event2.open',
  'event2.overlap', 'event2.scroll', 'event2.whitein', 'event2.whiteout',
  // 0x417fe0
  'event3.AnimeLimitCount', 'event3.close', 'event3.load', 'event3.loadAtField', 'event3.loadFadeColor',
  'event3.loadFadeColor2', 'event3.loadOverLap', 'event3.locate', 'event3.open', 'event3.shindo',
  'event3.shindo.repart',
  // 0x4182e0
  'anime.CopyJoGeDo', 'anime.CopyScroll', 'anime.CurrentBmpDelete', 'anime.CurrentScreenViewPort',
  'anime.CurrentViewPort', 'anime.DeleteAll', 'anime.DrawDisable', 'anime.DrawEnable', 'anime.LoadAndMask',
  'anime.SetHidden', 'anime.SetHiddenAll', 'anime.SetHikariMonoMode', 'anime.SetJoGeDo', 'anime.SetPictureScroll',
  'anime.SetPictureScroll02', 'anime.SetPictureScroll03', 'anime.SetScroll', 'anime.SetScroll02',
  'anime.SetScroll02Loc01Dir01Rad40960', 'anime.SetScroll03', 'anime.SetScroll03Loc01Dir01Rad40960',
  'anime.SetScrollEnd', 'anime.SetShow', 'anime.SetShowAll', 'anime.SetTimeCount', 'anime.SetTimeTable', 'anime.c',
  'anime.current', 'anime.init', 'anime.lm', 'anime.load', 'anime.locate', 'anime.mirror', 'anime.viewport',
  // 0x418d50
  'timer.abs', 'timer.delta', 'timer.end', 'timer.start', 'timer.wait',
  // 0x418f30
  'album.DebugAllShow', 'album.close', 'album.disable', 'album.open', 'album.prefile', 'album.recover',
  'album.select', 'album.set',
  // 0x4190c0
  'command.close', 'command.open', 'command.select',
  // 0x419180
  'startpanel.close', 'startpanel.open', 'startpanel.select',
  // 0x4191f0
  'systempanel.close', 'systempanel.hold', 'systempanel.open', 'systempanel.select', 'systempanel.show',
  // 0x4192c0
  'sound.default', 'sound.effect', 'sound.pan', 'sound.play', 'sound.stop', 'sound.stopall', 'sound.volume',
  // 0x419540
  'se', 'se.default', 'se.fadein', 'se.fadeout', 'se.pan', 'se.stop', 'se.volume',
  // 0x419690
  'se2', 'se2.default', 'se2.fadein', 'se2.fadeout', 'se2.pan', 'se2.stop', 'se2.volume',
  // 0x4197e0
  'music', 'music.continue', 'music.default', 'music.fadein', 'music.fadeout', 'music.pan', 'music.stop',
  'music.volume',
  // 0x4199d0
  'savepoint',
  // 0x419a90
  'bmp.flash', 'bmp.load', 'bmp.overlap',
  // 0x419d00
  'face.close', 'face.close.all', 'face.color.load', 'face.load', 'face.load.jotai', 'face.locate',
  'face.locate.default', 'face.open', 'face.open.jotai', 'face.open2', 'face.overlap.load', 'face.style',
  // 0x41a110
  'saveload.delete', 'saveload.load', 'saveload.save',
  // 0x41a3d0
  'voice', 'voice.default', 'voice.fadein', 'voice.fadeout', 'voice.pan', 'voice.play', 'voice.stop', 'voice.wait',
  // 0x41a560
  'bgfunction', 'call', 'end', 'goto', 'if', 'jump', 'load', 'loadMerge', 'loop', 'memory_check_dump',
  'memory_check_point', 'off.skip', 'on.call', 'on.goto', 'on.skip', 'print', 'random', 'return', 'sleep', 'stop',
  'userwait', 'wait',
]);

// The arguments that name a file or a label, by command, numbered from 1. `from` says where the name is looked
// up: a picture archive ('event', 'FACE'), 'sound' (mpi1, then mpi2), 'script' (exec) or 'label' (the script's
// own labels and tsystem's). `read` says how the engine reads it:
//   'string': 0x421330. A quoted argument is its text; a bare word that names a string variable is the
//             variable's value; any other bare word is itself.
//   'token':  0x420fd0, the argument as written.
// `rest: true` means every argument from `arg` on. `mask: 'm'` also names the picture plus "m" (anime.lm).
// Read from the handlers: anime 0x4182e0, bmp 0x419a90, event2 0x417da0, event3 0x417fe0, se 0x419540, se2
// 0x419690, music 0x4197e0, voice 0x41a3d0, the main dispatcher 0x41a560. Marked `likely` where the read itself
// was not traced; the scripts never pass a string variable there, so it makes no difference to them.
export const NAME_ARGS = {
  'anime.load': [{ arg: 1, from: 'event', read: 'string' }],
  'anime.LoadAndMask': [{ arg: 1, from: 'event', read: 'string' }, { arg: 2, from: 'event', read: 'string' }],
  'anime.lm': [{ arg: 1, from: 'event', read: 'string', mask: 'm' }],
  'bmp.load': [{ arg: 1, from: 'event', read: 'string' }],
  'bmp.overlap': [{ arg: 1, from: 'event', read: 'string' }],
  'event2.load': [{ arg: 1, from: 'event', read: 'string' }],
  'event2.open': [{ arg: 1, from: 'event', read: 'string', optional: true }],
  'event3.load': [{ arg: 1, from: 'event', read: 'string' }, { arg: 2, from: 'event', read: 'string', optional: true }],
  'event3.open': [{ arg: 1, from: 'event', read: 'string', optional: true }, { arg: 2, from: 'event', read: 'string', optional: true }],
  'event3.loadOverLap': [{ arg: 1, from: 'event', read: 'string' }],
  // read from the handlers, but no script uses them
  'event2.overlap': [{ arg: 1, from: 'event', read: 'string' }],
  'event3.loadAtField': [{ arg: 1, from: 'event', read: 'string' }, { arg: 2, from: 'event', read: 'string' }],
  'event3.loadFadeColor': [{ arg: 1, from: 'event', read: 'string', likely: true }],
  'event3.loadFadeColor2': [{ arg: 1, from: 'event', read: 'string', likely: true }],
  // `later`: the line only names them. The album reads each when it shows it (0x407640), so the line does not wait
  // for them and they are not fetched ahead: 81 pictures, of which a page shows nine and only those seen.
  'album.prefile': [{ arg: 2, from: 'event', read: 'token', rest: true, later: true }],
  'face.open': [{ arg: 2, from: 'FACE', read: 'token', likely: true }],
  'face.load': [{ arg: 2, from: 'FACE', read: 'token' }],
  se: [{ arg: 1, from: 'sound', read: 'token' }],
  se2: [{ arg: 1, from: 'sound', read: 'token' }],
  music: [{ arg: 1, from: 'sound', read: 'token' }],
  'music.continue': [{ arg: 1, from: 'sound', read: 'token' }],
  voice: [{ arg: 1, from: 'sound', read: 'token' }],
  'voice.play': [{ arg: 1, from: 'sound', read: 'token' }],
  'sound.play': [{ arg: 2, from: 'sound', read: 'token', likely: true }],
  load: [{ arg: 1, from: 'script', read: 'string' }],
  goto: [{ arg: 1, from: 'label', read: 'token', likely: true }],
  jump: [{ arg: 1, from: 'label', read: 'token', likely: true }],
  call: [{ arg: 1, from: 'label', read: 'token', likely: true }],
  'on.goto': [{ arg: 2, from: 'label', read: 'token', rest: true, likely: true }],
  'on.call': [{ arg: 2, from: 'label', read: 'token', rest: true }],
  'select.goto': [{ arg: 1, from: 'label', read: 'token', rest: true, likely: true }],
  'select.call': [{ arg: 1, from: 'label', read: 'token', rest: true, likely: true }],
  'on.skip': [{ arg: 1, from: 'label', read: 'string' }],
};

// The script every `load` merges in (0x419a30): its labels can be reached from any script.
export const MERGED_SCRIPT = 'tsystem';
