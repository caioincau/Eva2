// The translators' screens. A game started in Russian opens with Evangelion Not End's name and then the names of
// those who made the Russian translation, as the Russian copy's own first script opens with the team's two credit
// screens (`ene` and `list`; docs/engine-spec.md, tinit), which the port does not run. The first is the team's
// card as it is now, the port's own file; the second is the copy's own `list`.

import { at } from './site.js';

const FADE = 450; // ms a picture takes to come and to go
const SCREENS = [
  { src: '/img/evanotend-card.webp', alt: 'Evangelion Not End, evanotend.com', shown: 2400 },
  { src: at('/api/img/ru/list'), alt: 'Авторы русского перевода', shown: 4500 },
]; // `shown`: ms each stays between its fades

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A screen's picture, loaded, or null if it cannot be had. */
const picture = ({ src, alt }) => {
  const img = new Image();
  img.alt = alt;
  img.src = src;
  return img.decode().then(() => img, () => null);
};

/**
 * Shows the screens over `stage`, one after another, and resolves when the last has gone. The stage is black from
 * the first moment, so the game loads behind it. A click, a tap or a key sends the screen that is up away early,
 * and no key reaches the game meanwhile. A picture that cannot be had is left out.
 */
export async function showTeamCard(stage) {
  const card = document.createElement('div');
  card.className = 'team-card';
  card.style.setProperty('--fade', `${FADE}ms`);
  stage.append(card);
  let skip = () => {};
  const key = (e) => {
    e.stopImmediatePropagation();
    if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) skip();
  };
  window.addEventListener('keydown', key, true);
  card.addEventListener('pointerdown', () => skip());
  const pictures = SCREENS.map(picture); // both asked for at once, so the second is there when the first goes
  for (const [i, screen] of SCREENS.entries()) {
    const img = await pictures[i];
    if (!img) continue;
    card.append(img);
    img.getBoundingClientRect(); // laid out clear first, so that it fades in
    img.classList.add('shown');
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, FADE + screen.shown);
      skip = () => {
        clearTimeout(timer);
        resolve();
      };
    });
    skip = () => {};
    img.classList.remove('shown');
    await wait(FADE);
    img.remove();
  }
  card.classList.add('leaving');
  await wait(FADE);
  window.removeEventListener('keydown', key, true);
  card.remove();
}
