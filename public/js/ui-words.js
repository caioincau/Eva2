// The port's own words, in the three languages the game shows: the Pause Panel, the strip at the top edge, and the
// notices. The game's own words (its scripts and menu art) are not here.

export const LANG_NAMES = { en: 'English', ru: 'Русский', ja: '日本語' };

const WORDS = {
  en: {
    plate: 'PAUSE PANEL',
    strip: { pause: 'Pause', full: 'Fullscreen', window: 'Window' },
    pages: {
      main: 'PAUSE', log: 'MESSAGE LOG', chapters: 'CHAPTERS', flow: 'FLOWCHART', settings: 'SETTINGS', data: 'SAVE DATA', hint: 'HINT', confirm: 'CONFIRM',
    },
    main: {
      resume: 'Return to the game', skip: 'Skip to the next choice', save: 'Quick save', load: 'Quick load', hint: 'Hint', log: 'Message log',
      chapters: 'Chapters', flow: 'Flowchart', settings: 'Settings', data: 'Save data', title: 'Return to the start panel',
    },
    settings: {
      lang: 'Language', typing: 'Text', auto: 'Auto-advance', font: 'Font', layout: 'Layout', full: 'Full screen',
      voice: 'Voice', music: 'Music', se: 'Sound effects',
    },
    values: {
      on: 'On', off: 'Off', typing: ['At once', 'Typed out'], font: { sans: 'Sans-serif', serif: 'Serif', rounded: 'Rounded' },
      layout: { original: 'Original', wide: 'Wide' },
    },
    data: { export: 'Save everything to a file', import: 'Load saves from a file' },
    confirm: {
      load: 'Load the quick save? The game goes back to where it was made.', title: 'Leave this game for the start panel? What isn\'t saved is lost.',
      jump: 'Go back to this point? The game being played is left as it is now only in its saves.', yes: 'Yes', no: 'No',
    },
    notes: {
      saved: 'Quick save made.', noSave: 'Nothing to save here yet.', noQuick: 'There is no quick save.', loaded: 'Quick save loaded.',
      badSave: 'The quick save doesn\'t fit this version of the scripts.', exported: 'Saves written to a file.', imported: 'Saves loaded from the file.',
      badFile: 'That file holds no saves of this game.', noLog: 'No lines yet.', unread: 'Not yet played', skipping: 'Skipping. A click stops it.',
      auto: ['Auto-advance off', 'Auto-advance on'], noJump: 'This point has not been played yet.', loading: 'Loading…',
      title: 'Not during the start panel.', noFull: 'This browser does not allow full screen here.',
    },
    hint: {
      story: 'Nothing to pick here: the scene goes on by itself.', choice: 'This choice is yours. The flowchart shows where the story branches.',
      searching: 'Looking for the way on…', none: 'No short way on was found from here. Try each place and person once more.',
      steps: 'The fewest picks that take the story on:', stepsRough: 'A way on (there may be a shorter one):', verbs: ['Look', 'Talk', 'Move'], goes: 'the story goes on',
    },
    flow: { chapter: ['Preface', 'Chapter 1', 'Chapter 2', 'Chapter 3', 'Chapter 4', 'Chapter 5', 'Chapter 6', 'Chapter 7', 'Chapter 8'], over: 'Game over', here: 'The game is here', end: 'Ending' },
    phone: { back: 'Back' },
    foot: { back: 'Right click or Esc goes back', backTouch: 'Touch and hold goes back', pages: 'Left and Right turn the page', change: 'Left and Right change a setting' },
  },
  ru: {
    plate: 'ПАНЕЛЬ ПАУЗЫ',
    strip: { pause: 'Пауза', full: 'Во весь экран', window: 'В окне' },
    pages: {
      main: 'ПАУЗА', log: 'ЖУРНАЛ ТЕКСТА', chapters: 'ГЛАВЫ', flow: 'СХЕМА СЮЖЕТА', settings: 'НАСТРОЙКИ', data: 'СОХРАНЕНИЯ', hint: 'ПОДСКАЗКА', confirm: 'ПОДТВЕРЖДЕНИЕ',
    },
    main: {
      resume: 'Вернуться в игру', skip: 'Пропустить до выбора', save: 'Быстрое сохранение', load: 'Быстрая загрузка', hint: 'Подсказка', log: 'Журнал текста',
      chapters: 'Главы', flow: 'Схема сюжета', settings: 'Настройки', data: 'Сохранения', title: 'Выйти на стартовую панель',
    },
    settings: {
      lang: 'Язык', typing: 'Текст', auto: 'Автопереход', font: 'Шрифт', layout: 'Раскладка', full: 'Во весь экран',
      voice: 'Голоса', music: 'Музыка', se: 'Звуки',
    },
    values: {
      on: 'Вкл.', off: 'Выкл.', typing: ['Сразу', 'По буквам'], font: { sans: 'Без засечек', serif: 'С засечками', rounded: 'Округлый' },
      layout: { original: 'Как в оригинале', wide: 'Широкая' },
    },
    data: { export: 'Записать всё в файл', import: 'Загрузить сохранения из файла' },
    confirm: {
      load: 'Загрузить быстрое сохранение? Игра вернётся туда, где оно сделано.', title: 'Выйти на стартовую панель? Несохранённое пропадёт.',
      jump: 'Вернуться к этому месту? Текущая игра останется только в сохранениях.', yes: 'Да', no: 'Нет',
    },
    notes: {
      saved: 'Быстрое сохранение сделано.', noSave: 'Здесь пока нечего сохранять.', noQuick: 'Быстрого сохранения нет.', loaded: 'Быстрое сохранение загружено.',
      badSave: 'Быстрое сохранение не подходит к этой версии сценариев.', exported: 'Сохранения записаны в файл.', imported: 'Сохранения загружены из файла.',
      badFile: 'В этом файле нет сохранений этой игры.', noLog: 'Строк пока нет.', unread: 'Ещё не пройдено', skipping: 'Пропуск. Щелчок останавливает.',
      auto: ['Автопереход выключен', 'Автопереход включён'], noJump: 'Это место ещё не пройдено.', loading: 'Загрузка…',
      noFull: 'Этот браузер не разрешает здесь полный экран.',
      title: 'На стартовой панели недоступно.',
    },
    hint: {
      story: 'Выбирать здесь нечего: сцена идёт сама.', choice: 'Этот выбор за вами. Где сюжет расходится, показывает схема сюжета.',
      searching: 'Ищу путь дальше…', none: 'Короткого пути дальше отсюда не нашлось. Обойдите места и людей ещё раз.',
      steps: 'Самый короткий путь дальше:', stepsRough: 'Путь дальше (возможно, есть короче):', verbs: ['Смотреть', 'Говорить', 'Идти'], goes: 'сюжет идёт дальше',
    },
    flow: { chapter: ['Предисловие', 'Глава 1', 'Глава 2', 'Глава 3', 'Глава 4', 'Глава 5', 'Глава 6', 'Глава 7', 'Глава 8'], over: 'Конец игры', here: 'Игра сейчас здесь', end: 'Финал' },
    phone: { back: 'Назад' },
    foot: { back: 'Правый щелчок или Esc: назад', backTouch: 'Долгое касание: назад', pages: 'Влево и вправо: листать', change: 'Влево и вправо: изменить' },
  },
  ja: {
    plate: 'PAUSE PANEL',
    strip: { pause: 'ポーズ', full: 'フルスクリーン', window: 'ウィンドウ' },
    pages: {
      main: 'ポーズ', log: 'メッセージログ', chapters: 'チャプター', flow: 'フローチャート', settings: '設定', data: 'セーブデータ', hint: 'ヒント', confirm: '確認',
    },
    main: {
      resume: 'ゲームに戻る', skip: '次の選択肢までスキップ', save: 'クイックセーブ', load: 'クイックロード', hint: 'ヒント', log: 'メッセージログ',
      chapters: 'チャプター', flow: 'フローチャート', settings: '設定', data: 'セーブデータ', title: 'スタートパネルに戻る',
    },
    settings: {
      lang: '言語', typing: '文字送り', auto: 'オート', font: 'フォント', layout: 'レイアウト', full: 'フルスクリーン',
      voice: '音声', music: '音楽', se: '効果音',
    },
    values: {
      on: 'ON', off: 'OFF', typing: ['一括表示', '一文字ずつ'], font: { sans: 'ゴシック', serif: '明朝', rounded: '丸ゴシック' },
      layout: { original: 'オリジナル', wide: 'ワイド' },
    },
    data: { export: 'すべてをファイルに書き出す', import: 'ファイルからセーブを読み込む' },
    confirm: {
      load: 'クイックセーブを読み込みますか？　セーブした場面に戻ります。', title: 'スタートパネルに戻りますか？　記録していない内容は失われます。',
      jump: 'この場面に戻りますか？　いまのゲームは記録にだけ残ります。', yes: 'はい', no: 'いいえ',
    },
    notes: {
      saved: 'クイックセーブしました。', noSave: 'ここではまだセーブできません。', noQuick: 'クイックセーブがありません。', loaded: 'クイックセーブを読み込みました。',
      badSave: 'クイックセーブがこの版のスクリプトに合いません。', exported: 'セーブをファイルに書き出しました。', imported: 'ファイルからセーブを読み込みました。',
      badFile: 'このゲームのセーブが入っていないファイルです。', noLog: 'まだ文章がありません。', unread: '未プレイ', skipping: 'スキップ中。クリックで止まります。',
      auto: ['オート：OFF', 'オート：ON'], noJump: 'この場面はまだプレイしていません。', loading: '読み込み中…',
      noFull: 'このブラウザではここで全画面にできません。',
      title: 'スタートパネルでは使えません。',
    },
    hint: {
      story: 'ここで選ぶものはありません。場面はそのまま進みます。', choice: 'この選択はあなた次第です。分岐はフローチャートで確認できます。',
      searching: '先へ進む道を探しています…', none: 'ここから先へ進む短い道は見つかりませんでした。場所と人をもう一度回ってみてください。',
      steps: '先へ進む最短の手順：', stepsRough: '先へ進む手順（もっと短い道があるかもしれません）：', verbs: ['見る', '話す', '移動'], goes: '物語が進みます',
    },
    flow: { chapter: ['序章', '第１章', '第２章', '第３章', '第４章', '第５章', '第６章', '第７章', '第８章'], over: 'ゲームオーバー', here: 'いまここ', end: 'エンディング' },
    phone: { back: '戻る' },
    foot: { back: '右クリックか Esc で戻る', backTouch: '長押しで戻る', pages: '左右でページ送り', change: '左右で設定を変更' },
  },
};

/** The port's words in `lang`. */
export const wordsOf = (lang) => WORDS[lang] || WORDS.en;
