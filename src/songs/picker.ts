import { button, el } from '../ui/dom';

/** Bez polskich znaków i wielkości liter, żeby „zlobie” znalazło „żłobie”. */
export const plain = (s: string): string => s.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function searchField(onInput: (text: string) => void, value = ''): HTMLInputElement {
  const input = el('input', 'search');
  input.type = 'search';
  input.placeholder = 'Szukaj tytułu';
  input.setAttribute('aria-label', 'Szukaj tytułu');
  input.autocomplete = 'off';
  input.value = value;
  input.addEventListener('input', () => onInput(input.value));
  // „Szukaj” na klawiaturze telefonu tylko ją chowa.
  input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') input.blur(); });
  return input;
}

/** Prosta lista tytułów z wyszukiwaniem. */
export function songPicker(songs: { id: string; title: string }[], pick: (id: string) => void, back: () => void): HTMLElement {
  const list = el('div', 'songs titles');
  const show = (text: string): void => {
    const found = songs.filter((s) => plain(s.title).includes(plain(text)));
    list.replaceChildren(...found.map((s) => button(s.title, () => pick(s.id))), ...(found.length ? [] : [el('p', 'muted', 'Nie ma takiego tytułu.')]));
  };
  show('');
  return el('div', 'column picker', el('div', 'row library-bar', searchField(show), button('Wróć', back)), list);
}
