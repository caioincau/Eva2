// The title screen, guide and language switches. The page's HTML holds
// the English, so it reads before any script runs; the other languages are set over it from FRONT_WORDS.
//
// The tabs are the ARIA pattern worked by hand: one tab in the Tab order, Left / Right / Home / End move between
// them and select as they go, and each tab's panel is the element its aria-controls names. The panel not shown is
// hidden="until-found", so the browser's find-in-page still reaches its text; `beforematch` then selects its tab.
import { FRONT_WORDS } from './front-words.js';

const ENGLISH = new Map(); // element → its English, as the HTML has it

function translate(root, lang) {
  const words = FRONT_WORDS[lang] || {};
  for (const el of root.querySelectorAll('[data-t]')) {
    if (!ENGLISH.has(el)) ENGLISH.set(el, el.textContent);
    el.textContent = words[el.dataset.t] ?? ENGLISH.get(el);
  }
  for (const el of document.querySelectorAll('[data-t-label]')) {
    const key = `label:${el.dataset.tLabel}`;
    if (!ENGLISH.has(key)) ENGLISH.set(key, new Map());
    const kept = ENGLISH.get(key);
    if (!kept.has(el)) kept.set(el, el.getAttribute('aria-label'));
    el.setAttribute('aria-label', words[el.dataset.tLabel] ?? kept.get(el));
  }
  document.title = words.title ?? 'Girlfriend of Steel 2nd';
}

function initTabs(list) {
  const tabs = [...list.querySelectorAll('[role="tab"]')];
  const panelOf = (tab) => document.getElementById(tab.getAttribute('aria-controls'));
  const select = (tab, focus = false) => {
    for (const t of tabs) {
      const on = t === tab;
      const panel = panelOf(t);
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      if (on) {
        panel.removeAttribute('hidden');
        panel.tabIndex = 0;
        panel.scrollTop = 0;
      } else {
        panel.setAttribute('hidden', 'until-found'); // plain `hidden` where until-found is not known
        panel.removeAttribute('tabindex');
      }
    }
    if (focus) tab.focus();
  };
  for (const tab of tabs) {
    tab.addEventListener('click', () => select(tab));
    panelOf(tab).addEventListener('beforematch', () => select(tab)); // find-in-page found text in this tab's panel
  }
  list.addEventListener('keydown', (e) => {
    const at = tabs.indexOf(document.activeElement);
    if (at < 0) return;
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    select(tabs[(to + tabs.length) % tabs.length], true);
  });
  return select;
}

function initMenu(front) {
  const guide = front.querySelector('#guide');
  const select = initTabs(guide.querySelector('[role="tablist"]'));
  for (const button of front.querySelectorAll('[data-guide]')) {
    button.addEventListener('click', () => {
      const tab = document.getElementById(button.dataset.guide);
      select(tab);
      guide.showModal();
      tab.focus({ preventScroll: true });
    });
  }
  const more = front.querySelector('#more');
  front.querySelector('#play-more').addEventListener('click', () => {
    more.showModal();
    more.querySelector('a').focus({ preventScroll: true });
  });
  for (const close of front.querySelectorAll('.close-guide')) close.addEventListener('click', () => close.closest('dialog').close());
  const menu = front.querySelector('.console');
  menu.addEventListener('keydown', event => {
    const button = event.target;
    const selectable = ':is(button:enabled, a[href]):not([hidden])';
    if (!button.matches(selectable) || event.altKey || event.ctrlKey || event.metaKey) return;
    const keys = [...button.parentElement.querySelectorAll(selectable)];
    const i = keys.indexOf(button);
    const direction = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    let next;
    if (direction) next = keys[(i + direction + keys.length) % keys.length];
    else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      if (button.dataset.lang && getComputedStyle(button.parentElement).flexDirection === 'row') {
        next = keys[(i + (event.key === 'ArrowRight' ? 1 : -1) + keys.length) % keys.length];
      } else {
        next = button.dataset.lang ? menu.querySelector('.choices button:enabled') : menu.querySelector('[aria-pressed="true"]:not([hidden])');
      }
    }
    if (!next) return;
    event.preventDefault();
    next.focus();
  });
}

/**
 * `lang` is the language chosen so far; `available` resolves to the languages the server has; `onLang(lang, chosen)`
 * is told of a change, and whether the player made it.
 */
export function initFront({ lang, available, onLang }) {
  const front = document.getElementById('front');
  initMenu(front);
  const buttons = [...front.querySelectorAll('[data-lang]')];
  let shown = lang;
  const show = (to) => {
    shown = to;
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.lang === to));
    translate(front, to);
  };
  for (const b of buttons) {
    b.addEventListener('click', () => {
      show(b.dataset.lang);
      onLang(b.dataset.lang);
    });
  }
  show(lang);
  available.then((langs) => {
    for (const b of buttons) b.hidden = !langs.includes(b.dataset.lang);
    // a language kept from an earlier visit that the server hasn't now (Japanese, without the PS2 edition's files):
    // English, which the game would start in; it is not kept in its place (`false`)
    if (!langs.includes(shown)) {
      show('en');
      onLang('en', false);
    }
  }).catch(() => {
    front.querySelector('#start').disabled = true;
    front.querySelector('.launch-error').hidden = false;
  });
}
