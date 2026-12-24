// The port's own words, in the languages the game shows: the Pause Panel, the strip at the top edge, and the
// notices. The game's own words (its scripts and menu art) are not here.

export const LANG_NAMES = { en: 'English', ru: 'Русский', ja: '日本語', es: 'Español', pt: 'Português (BR)' };

const WORDS = {
  en: {
    plate: 'PAUSE PANEL',
    albumPlate: 'ALBUM PANEL',
    strip: { pause: 'Pause', full: 'Fullscreen', window: 'Window' },
    pages: {
      main: 'PAUSE', log: 'MESSAGE LOG', chapters: 'CHAPTERS', flow: 'FLOWCHART', settings: 'SETTINGS', data: 'SAVE DATA', hint: 'HINT', confirm: 'CONFIRM', begin: 'START',
    },
    main: {
      resume: 'Resume', skip: 'Skip', save: 'Quick save', load: 'Quick load', hint: 'Hint', log: 'Message log',
      chapters: 'Chapters', flow: 'Flowchart', settings: 'Settings', data: 'Save data', title: 'Title screen',
    },
    help: {
      resume: 'Return to the game.', skip: 'Skip to the next choice.', save: 'Save to the quick slot.', load: 'Load the last quick save.',
      hint: 'See how to advance the story.', log: 'Read earlier dialogue.', chapters: 'Return to a chapter you’ve reached.',
      flow: 'View the routes you’ve taken.', settings: 'Adjust language, text, display and sound.',
      data: 'Export or import your saves.', title: 'Leave the game for the start panel.',
    },
    settings: {
      lang: 'Language', typing: 'Text', auto: 'Auto-advance', font: 'Font', layout: 'Layout', full: 'Full screen',
      voice: 'Voice', music: 'Music', se: 'Sound effects', seShort: 'SFX',
    },
    values: {
      on: 'On', off: 'Off', typing: ['At once', 'Typed out'], font: { sans: 'Sans-serif', serif: 'Serif', rounded: 'Rounded' },
      layout: { original: 'Original', wide: 'Wide' },
    },
    data: {
      export: 'Export', import: 'Import', slots: 'Save slots', album: 'Album', empty: 'Empty', saved: 'Saved',
      exportHelp: 'Download all saves and settings as a JSON file.', importHelp: 'Replace matching saves and settings from a file.',
    },
    confirm: {
      load: 'Load the quick save?', title: 'Return to the title screen?', jump: 'Return to this point?',
      warning: 'Unsaved progress will be lost.', yes: 'Yes', no: 'No',
    },
    notes: {
      saved: 'Quick save made.', noSave: 'Nothing to save here yet.', noQuick: 'There is no quick save.', loaded: 'Quick save loaded.',
      badSave: 'The quick save doesn\'t fit this version of the scripts.', exported: 'Saves written to a file.', imported: 'Saves loaded from the file.',
      writeFailed: 'Quick save failed. Check browser storage.', startFailed: 'Could not load the game. Reload the page and try again.',
      badFile: 'Import failed. Check the file and browser storage.', noLog: 'No lines yet.', unread: 'Not yet played', skipping: 'Skipping. A click stops it.',
      auto: ['Auto-advance off', 'Auto-advance on'], noJump: 'This point has not been played yet.', loading: 'Loading…',
      title: 'Not during the start panel.', noFull: 'This browser does not allow full screen here.',
      swipe: 'Swipe down to open the Pause Panel.',
    },
    hint: {
      now: 'NOW', story: 'Nothing to pick here: the scene goes on by itself.', choice: 'This choice is yours. The flowchart shows where the story branches.',
      searching: 'Looking for the way on…', none: 'No short way on was found from here. Try each place and person once more.',
      steps: 'The fewest picks that take the story on:', stepsRough: 'A way on (there may be a shorter one):', verbs: ['Look', 'Talk', 'Move'], goes: 'the story goes on',
    },
    route: { story: 'Story', explore: 'Explore', choice: 'Choice', scene: 'Scene', card: 'Chapter', current: 'Current scene' },
    flow: { chapter: ['Preface', 'Chapter 1', 'Chapter 2', 'Chapter 3', 'Chapter 4', 'Chapter 5', 'Chapter 6', 'Chapter 7', 'Chapter 8'], over: 'Game over', here: 'The game is here', end: 'Ending' },
    phone: { back: 'Back' },
    begin: { fresh: 'New game', continue: 'Continue', ask: 'Start a new game or continue?', from: 'Last save', none: 'There is no save to continue yet.' },
    log: { first: 'Oldest', earlier: 'Page up', later: 'Page down', last: 'Latest', help: 'Scroll to review messages.' },
    foot: { back: 'Right click or Esc goes back', backTouch: 'Touch and hold goes back', pages: 'Left and Right turn the page', change: 'Left and Right change a setting', volume: 'Turn the dial along the arc or use − and +.' },
  },
  ru: {
    plate: 'ПАНЕЛЬ ПАУЗЫ',
    albumPlate: 'АЛЬБОМ',
    strip: { pause: 'Пауза', full: 'Во весь экран', window: 'В окне' },
    pages: {
      main: 'ПАУЗА', log: 'ЖУРНАЛ ТЕКСТА', chapters: 'ГЛАВЫ', flow: 'СХЕМА СЮЖЕТА', settings: 'НАСТРОЙКИ', data: 'СОХРАНЕНИЯ', hint: 'ПОДСКАЗКА', confirm: 'ПОДТВЕРЖДЕНИЕ', begin: 'СТАРТ',
    },
    main: {
      resume: 'Продолжить', skip: 'Пропуск', save: 'Быстр. запись', load: 'Быстр. загрузка', hint: 'Подсказка', log: 'Журнал текста',
      chapters: 'Главы', flow: 'Схема сюжета', settings: 'Настройки', data: 'Сохранения', title: 'Главное меню',
    },
    help: {
      resume: 'Вернуться в игру.', skip: 'Пропустить до следующего выбора.', save: 'Сделать быстрое сохранение.', load: 'Загрузить быстрое сохранение.',
      hint: 'Узнать, как продвинуться по сюжету.', log: 'Прочитать предыдущие реплики.', chapters: 'Вернуться к открытой главе.',
      flow: 'Посмотреть пройденные пути.', settings: 'Настроить язык, текст, экран и звук.',
      data: 'Экспорт или импорт сохранений.', title: 'Выйти из игры в главное меню.',
    },
    settings: {
      lang: 'Язык', typing: 'Текст', auto: 'Автопереход', font: 'Шрифт', layout: 'Раскладка', full: 'Во весь экран',
      voice: 'Голоса', music: 'Музыка', se: 'Звуки', seShort: 'Звуки',
    },
    values: {
      on: 'Вкл.', off: 'Выкл.', typing: ['Сразу', 'По буквам'], font: { sans: 'Без засечек', serif: 'С засечками', rounded: 'Округлый' },
      layout: { original: 'Как в оригинале', wide: 'Широкая' },
    },
    data: {
      export: 'Экспорт', import: 'Импорт', slots: 'Ячейки сохранений', album: 'Альбом', empty: 'Пусто', saved: 'Сохранено',
      exportHelp: 'Скачать все сохранения и настройки в файле JSON.', importHelp: 'Заменить совпадающие сохранения и настройки.',
    },
    confirm: {
      load: 'Загрузить быстрое сохранение?', title: 'Выйти в главное меню?', jump: 'Вернуться к этому месту?',
      warning: 'Несохранённый прогресс будет потерян.', yes: 'Да', no: 'Нет',
    },
    notes: {
      saved: 'Быстрое сохранение сделано.', noSave: 'Здесь пока нечего сохранять.', noQuick: 'Быстрого сохранения нет.', loaded: 'Быстрое сохранение загружено.',
      badSave: 'Быстрое сохранение не подходит к этой версии сценариев.', exported: 'Сохранения записаны в файл.', imported: 'Сохранения загружены из файла.',
      writeFailed: 'Ошибка записи. Проверьте хранилище браузера.', startFailed: 'Не удалось загрузить игру. Обновите страницу и повторите попытку.',
      badFile: 'Ошибка импорта. Проверьте файл и хранилище браузера.', noLog: 'Строк пока нет.', unread: 'Ещё не пройдено', skipping: 'Пропуск. Щелчок останавливает.',
      auto: ['Автопереход выключен', 'Автопереход включён'], noJump: 'Это место ещё не пройдено.', loading: 'Загрузка…',
      noFull: 'Этот браузер не разрешает здесь полный экран.',
      swipe: 'Смахните вниз, чтобы открыть панель паузы.',
      title: 'На стартовой панели недоступно.',
    },
    hint: {
      now: 'СЕЙЧАС', story: 'Выбирать здесь нечего: сцена идёт сама.', choice: 'Этот выбор за вами. Где сюжет расходится, показывает схема сюжета.',
      searching: 'Ищу путь дальше…', none: 'Короткого пути дальше отсюда не нашлось. Обойдите места и людей ещё раз.',
      steps: 'Самый короткий путь дальше:', stepsRough: 'Путь дальше (возможно, есть короче):', verbs: ['Смотреть', 'Говорить', 'Идти'], goes: 'сюжет идёт дальше',
    },
    route: { story: 'Сюжет', explore: 'Поиск', choice: 'Выбор', scene: 'Сцена', card: 'Глава', current: 'Текущая сцена' },
    flow: { chapter: ['Предисловие', 'Глава 1', 'Глава 2', 'Глава 3', 'Глава 4', 'Глава 5', 'Глава 6', 'Глава 7', 'Глава 8'], over: 'Конец игры', here: 'Игра сейчас здесь', end: 'Финал' },
    phone: { back: 'Назад' },
    begin: { fresh: 'Новая игра', continue: 'Продолжить', ask: 'Начать новую игру или продолжить?', from: 'Последнее сохранение', none: 'Сохранений для продолжения пока нет.' },
    log: { first: 'В начало', earlier: 'Стр. вверх', later: 'Стр. вниз', last: 'В конец', help: 'Прокручивайте текст колёсиком или пальцем.' },
    foot: { back: 'Правый щелчок или Esc: назад', backTouch: 'Долгое касание: назад', pages: 'Влево и вправо: листать', change: 'Влево и вправо: изменить', volume: 'Ведите по дуге или нажимайте − и +.' },
  },
  ja: {
    plate: 'PAUSE PANEL',
    albumPlate: 'アルバム',
    strip: { pause: 'ポーズ', full: 'フルスクリーン', window: 'ウィンドウ' },
    pages: {
      main: 'ポーズ', log: 'メッセージログ', chapters: 'チャプター', flow: 'フローチャート', settings: '設定', data: 'セーブデータ', hint: 'ヒント', confirm: '確認', begin: 'スタート',
    },
    main: {
      resume: 'ゲームに戻る', skip: 'スキップ', save: 'クイックセーブ', load: 'クイックロード', hint: 'ヒント', log: 'メッセージログ',
      chapters: 'チャプター', flow: 'フローチャート', settings: '設定', data: 'セーブデータ', title: 'タイトルへ',
    },
    help: {
      resume: 'ゲームに戻ります。', skip: '次の選択肢まで進みます。', save: 'クイックセーブします。', load: 'クイックセーブを読み込みます。',
      hint: '物語を進めるヒントを見ます。', log: 'これまでの会話を読み返します。', chapters: 'プレイ済みの章に戻ります。',
      flow: 'これまでのルートを確認します。', settings: '言語・文字・画面・音量を設定します。',
      data: 'セーブデータの書き出し・読み込みをします。', title: 'ゲームを終了してタイトルに戻ります。',
    },
    settings: {
      lang: '言語', typing: '文字送り', auto: 'オート', font: 'フォント', layout: 'レイアウト', full: 'フルスクリーン',
      voice: '音声', music: '音楽', se: '効果音', seShort: '効果音',
    },
    values: {
      on: 'ON', off: 'OFF', typing: ['一括表示', '一文字ずつ'], font: { sans: 'ゴシック', serif: '明朝', rounded: '丸ゴシック' },
      layout: { original: 'オリジナル', wide: 'ワイド' },
    },
    data: {
      export: '書き出し', import: '読み込み', slots: 'セーブ枠', album: 'アルバム', empty: 'なし', saved: '保存済み',
      exportHelp: 'セーブデータと設定をJSONファイルに書き出します。', importHelp: 'JSONファイル内の同じセーブ枠と設定で上書きします。',
    },
    confirm: {
      load: 'クイックセーブを読み込みますか？', title: 'タイトルに戻りますか？', jump: 'この場面に戻りますか？',
      warning: 'セーブしていない進行状況は失われます。', yes: 'はい', no: 'いいえ',
    },
    notes: {
      saved: 'クイックセーブしました。', noSave: 'ここではまだセーブできません。', noQuick: 'クイックセーブがありません。', loaded: 'クイックセーブを読み込みました。',
      badSave: 'クイックセーブがこの版のスクリプトに合いません。', exported: 'セーブをファイルに書き出しました。', imported: 'ファイルからセーブを読み込みました。',
      writeFailed: 'セーブできません。ブラウザの空き容量を確認してください。', startFailed: 'ゲームを読み込めませんでした。ページを再読み込みしてください。',
      badFile: '読み込めませんでした。ファイルとブラウザの空き容量を確認してください。', noLog: 'まだ文章がありません。', unread: '未プレイ', skipping: 'スキップ中。クリックで止まります。',
      auto: ['オート：OFF', 'オート：ON'], noJump: 'この場面はまだプレイしていません。', loading: '読み込み中…',
      noFull: 'このブラウザではここで全画面にできません。',
      swipe: '下にスワイプするとポーズパネルが開きます。',
      title: 'スタートパネルでは使えません。',
    },
    hint: {
      now: '現在', story: 'ここで選ぶものはありません。場面はそのまま進みます。', choice: 'この選択はあなた次第です。分岐はフローチャートで確認できます。',
      searching: '先へ進む道を探しています…', none: 'ここから先へ進む短い道は見つかりませんでした。場所と人をもう一度回ってみてください。',
      steps: '先へ進む最短の手順：', stepsRough: '先へ進む手順（もっと短い道があるかもしれません）：', verbs: ['見る', '話す', '移動'], goes: '物語が進みます',
    },
    route: { story: '物語', explore: '探索', choice: '選択', scene: 'シーン', card: '章', current: '現在地' },
    flow: { chapter: ['序章', '第１章', '第２章', '第３章', '第４章', '第５章', '第６章', '第７章', '第８章'], over: 'ゲームオーバー', here: 'いまここ', end: 'エンディング' },
    phone: { back: '戻る' },
    begin: { fresh: 'はじめから', continue: 'つづきから', ask: 'はじめから始めますか？　つづきから再開しますか？', from: '最後のセーブ', none: 'つづきから再開できるセーブがありません。' },
    log: { first: '最初へ', earlier: '前のページ', later: '次のページ', last: '最新へ', help: 'スクロールでログを読み返せます。' },
    foot: { back: '右クリックか Esc で戻る', backTouch: '長押しで戻る', pages: '左右でページ送り', change: '左右で設定を変更', volume: 'つまみを回すか、− と ＋ で音量を調整' },
  },
  es: {
    plate: 'PANEL DE PAUSA',
    albumPlate: 'ÁLBUM',
    strip: { pause: 'Pausa', full: 'Pantalla comp.', window: 'Ventana' },
    pages: {
      main: 'PAUSA', log: 'REGISTRO DE TEXTO', chapters: 'CAPÍTULOS', flow: 'ESQUEMA', settings: 'AJUSTES', data: 'DATOS GUARDADOS', hint: 'PISTA', confirm: 'CONFIRMAR', begin: 'EMPEZAR',
    },
    main: {
      resume: 'Continuar', skip: 'Saltar', save: 'Guardado rápido', load: 'Carga rápida', hint: 'Pista', log: 'Registro',
      chapters: 'Capítulos', flow: 'Esquema', settings: 'Ajustes', data: 'Guardados', title: 'Menú principal',
    },
    help: {
      resume: 'Volver a la partida.', skip: 'Saltar hasta la siguiente elección.', save: 'Guardar en la ranura rápida.', load: 'Cargar el último guardado rápido.',
      hint: 'Ver cómo avanzar en la historia.', log: 'Leer los diálogos anteriores.', chapters: 'Volver a un capítulo ya alcanzado.',
      flow: 'Ver las rutas que has recorrido.', settings: 'Ajustar idioma, texto, pantalla y sonido.',
      data: 'Exportar o importar tus partidas.', title: 'Salir de la partida al menú principal.',
    },
    settings: {
      lang: 'Idioma', typing: 'Texto', auto: 'Autoavance', font: 'Fuente', layout: 'Diseño', full: 'Pantalla completa',
      voice: 'Voces', music: 'Música', se: 'Efectos de sonido', seShort: 'Efectos',
    },
    values: {
      on: 'Sí', off: 'No', typing: ['De golpe', 'Letra a letra'], font: { sans: 'Sin serifa', serif: 'Con serifa', rounded: 'Redondeada' },
      layout: { original: 'Original', wide: 'Panorámico' },
    },
    data: {
      export: 'Exportar', import: 'Importar', slots: 'Ranuras', album: 'Álbum', empty: 'Vacía', saved: 'Guardada',
      exportHelp: 'Descargar todas las partidas y ajustes en un archivo JSON.', importHelp: 'Sustituir las partidas y ajustes coincidentes desde un archivo.',
    },
    confirm: {
      load: '¿Cargar el guardado rápido?', title: '¿Volver al menú principal?', jump: '¿Volver a este punto?',
      warning: 'Se perderá el progreso sin guardar.', yes: 'Sí', no: 'No',
    },
    notes: {
      saved: 'Guardado rápido hecho.', noSave: 'Aquí todavía no hay nada que guardar.', noQuick: 'No hay ningún guardado rápido.', loaded: 'Guardado rápido cargado.',
      badSave: 'El guardado rápido no corresponde a esta versión de los guiones.', exported: 'Partidas guardadas en un archivo.', imported: 'Partidas cargadas desde el archivo.',
      writeFailed: 'Error al guardar. Comprueba el almacenamiento del navegador.', startFailed: 'No se pudo cargar el juego. Recarga la página e inténtalo de nuevo.',
      badFile: 'Error al importar. Comprueba el archivo y el almacenamiento del navegador.', noLog: 'Todavía no hay líneas.', unread: 'Aún no jugado', skipping: 'Saltando. Un clic lo detiene.',
      auto: ['Autoavance desactivado', 'Autoavance activado'], noJump: 'Todavía no has llegado a este punto.', loading: 'Cargando…',
      title: 'No disponible en el menú principal.', noFull: 'Este navegador no permite la pantalla completa aquí.',
      swipe: 'Desliza hacia abajo para abrir el Panel de pausa.',
    },
    hint: {
      now: 'AHORA', story: 'Aquí no hay nada que elegir: la escena continúa sola.', choice: 'Esta elección es tuya. El esquema muestra dónde se ramifica la historia.',
      searching: 'Buscando cómo avanzar…', none: 'No se ha encontrado un camino corto desde aquí. Prueba otra vez cada lugar y cada persona.',
      steps: 'Las elecciones mínimas para que avance la historia:', stepsRough: 'Un camino para avanzar (puede haber otro más corto):', verbs: ['Mirar', 'Hablar', 'Ir'], goes: 'la historia avanza',
    },
    route: { story: 'Historia', explore: 'Explorar', choice: 'Elección', scene: 'Escena', card: 'Capítulo', current: 'Escena actual' },
    flow: { chapter: ['Prólogo', 'Capítulo 1', 'Capítulo 2', 'Capítulo 3', 'Capítulo 4', 'Capítulo 5', 'Capítulo 6', 'Capítulo 7', 'Capítulo 8'], over: 'Fin de la partida', here: 'Estás aquí', end: 'Final' },
    phone: { back: 'Volver' },
    begin: { fresh: 'Nueva partida', continue: 'Continuar', ask: '¿Empezar una nueva partida o continuar?', from: 'Último guardado', none: 'Todavía no hay ninguna partida para continuar.' },
    log: { first: 'Inicio', earlier: 'Pág. ant.', later: 'Pág. sig.', last: 'Final', help: 'Desplázate para revisar los diálogos.' },
    foot: { back: 'Clic derecho o Esc para volver', backTouch: 'Mantén pulsado para volver', pages: 'Izquierda y derecha pasan de página', change: 'Izquierda y derecha cambian el ajuste', volume: 'Gira el dial por el arco o usa − y +.' },
  },
  pt: {
    plate: 'PAINEL DE PAUSA',
    albumPlate: 'ÁLBUM',
    strip: { pause: 'Pausa', full: 'Tela cheia', window: 'Janela' },
    pages: {
      main: 'PAUSA', log: 'REGISTRO DE TEXTO', chapters: 'CAPÍTULOS', flow: 'FLUXOGRAMA', settings: 'AJUSTES', data: 'DADOS SALVOS', hint: 'DICA', confirm: 'CONFIRMAR', begin: 'COMEÇAR',
    },
    main: {
      resume: 'Continuar', skip: 'Pular', save: 'Salvar rápido', load: 'Carregar rápido', hint: 'Dica', log: 'Registro',
      chapters: 'Capítulos', flow: 'Fluxograma', settings: 'Ajustes', data: 'Dados salvos', title: 'Tela de título',
    },
    help: {
      resume: 'Voltar ao jogo.', skip: 'Pular até a próxima escolha.', save: 'Salvar no espaço rápido.', load: 'Carregar o último salvamento rápido.',
      hint: 'Ver como avançar a história.', log: 'Ler os diálogos anteriores.', chapters: 'Voltar a um capítulo já alcançado.',
      flow: 'Ver as rotas que você percorreu.', settings: 'Ajustar idioma, texto, tela e som.',
      data: 'Exportar ou importar seus salvamentos.', title: 'Sair do jogo para o painel inicial.',
    },
    settings: {
      lang: 'Idioma', typing: 'Texto', auto: 'Avanço automático', font: 'Fonte', layout: 'Layout', full: 'Tela cheia',
      voice: 'Vozes', music: 'Música', se: 'Efeitos sonoros', seShort: 'Efeitos',
    },
    values: {
      on: 'Ligado', off: 'Desligado', typing: ['De uma vez', 'Letra a letra'], font: { sans: 'Sem serifa', serif: 'Com serifa', rounded: 'Arredondada' },
      layout: { original: 'Original', wide: 'Amplo' },
    },
    data: {
      export: 'Exportar', import: 'Importar', slots: 'Espaços', album: 'Álbum', empty: 'Vazio', saved: 'Salvo',
      exportHelp: 'Baixar todos os salvamentos e ajustes em um arquivo JSON.', importHelp: 'Substituir salvamentos e ajustes correspondentes a partir de um arquivo.',
    },
    confirm: {
      load: 'Carregar o salvamento rápido?', title: 'Voltar à tela de título?', jump: 'Voltar a este ponto?',
      warning: 'O progresso não salvo será perdido.', yes: 'Sim', no: 'Não',
    },
    notes: {
      saved: 'Salvamento rápido feito.', noSave: 'Ainda não há nada para salvar aqui.', noQuick: 'Não há salvamento rápido.', loaded: 'Salvamento rápido carregado.',
      badSave: 'O salvamento rápido não corresponde a esta versão dos roteiros.', exported: 'Salvamentos gravados em um arquivo.', imported: 'Salvamentos carregados do arquivo.',
      writeFailed: 'Falha ao salvar. Verifique o armazenamento do navegador.', startFailed: 'Não foi possível carregar o jogo. Recarregue a página e tente de novo.',
      badFile: 'Falha ao importar. Verifique o arquivo e o armazenamento do navegador.', noLog: 'Ainda não há falas.', unread: 'Ainda não jogado', skipping: 'Pulando. Um clique interrompe.',
      auto: ['Avanço automático desligado', 'Avanço automático ligado'], noJump: 'Este ponto ainda não foi jogado.', loading: 'Carregando…',
      title: 'Indisponível no painel inicial.', noFull: 'Este navegador não permite tela cheia aqui.',
      swipe: 'Deslize para baixo para abrir o Painel de pausa.',
    },
    hint: {
      now: 'AGORA', story: 'Não há nada para escolher aqui: a cena segue sozinha.', choice: 'Esta escolha é sua. O fluxograma mostra onde a história se ramifica.',
      searching: 'Procurando o caminho…', none: 'Não achei um caminho curto daqui. Tente de novo cada lugar e cada pessoa.',
      steps: 'As poucas escolhas que fazem a história avançar:', stepsRough: 'Um caminho para avançar (pode haver um mais curto):', verbs: ['Olhar', 'Falar', 'Ir'], goes: 'a história avança',
    },
    route: { story: 'História', explore: 'Explorar', choice: 'Escolha', scene: 'Cena', card: 'Capítulo', current: 'Cena atual' },
    flow: { chapter: ['Prefácio', 'Capítulo 1', 'Capítulo 2', 'Capítulo 3', 'Capítulo 4', 'Capítulo 5', 'Capítulo 6', 'Capítulo 7', 'Capítulo 8'], over: 'Fim de jogo', here: 'O jogo está aqui', end: 'Final' },
    phone: { back: 'Voltar' },
    begin: { fresh: 'Novo jogo', continue: 'Continuar', ask: 'Começar um novo jogo ou continuar?', from: 'Último salvamento', none: 'Ainda não há salvamento para continuar.' },
    log: { first: 'Mais antigo', earlier: 'Pág. anterior', later: 'Pág. seguinte', last: 'Mais recente', help: 'Role para rever as falas.' },
    foot: { back: 'Clique direito ou Esc volta', backTouch: 'Toque e segure para voltar', pages: 'Esquerda e direita viram a página', change: 'Esquerda e direita mudam o ajuste', volume: 'Gire o dial pelo arco ou use − e +.' },
  },
};

/** The port's words in `lang`. */
export const wordsOf = (lang) => WORDS[lang] || WORDS.en;
