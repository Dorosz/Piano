import { button, el } from '../ui/dom';
import { desktop } from '../desktop';

export const NETWORK_HINT = desktop ? 'Gdy Windows zapyta o zaporę, zaznacz sieci prywatne i kliknij „Zezwalaj na dostęp”. Bez tego telefony nie zobaczą komputera.'
  : 'iPhone zapyta o dostęp do sieci lokalnej: zezwól. Zgodę można zmienić w Ustawieniach, Prywatność i ochrona, Sieć lokalna.';

/** Pole na adres, gdy telefony same się nie widzą. */
export function addressInput(connect: (address: string) => void, say: (text: string) => void): HTMLElement {
  const input = el('input');
  input.inputMode = 'decimal';
  input.placeholder = '192.168.1.23';
  input.setAttribute('aria-label', 'Adres drugiego telefonu');
  return el('div', 'row', input, button('Połącz z adresem', () => {
    const value = input.value.trim().replace(/,/g, '.');
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(value)) connect(value);
    else say('Wpisz adres widoczny na drugim telefonie, np. 192.168.1.23.');
  }));
}

/** Szukanie telefonu, który zaprasza do grania. */
export function phoneFinder(connect: (address: string) => void, back: () => void): {
  root: HTMLElement; show(found: { name: string; address: string }[]): void;
} {
  const list = el('div', 'row'), text = el('p', 'command', 'Szukam telefonu…');
  const go = (address: string, name = ''): void => {
    text.textContent = `Łączę${name ? `: ${name}` : ''}…`;
    connect(address);
  };
  return {
    root: el('div', 'column center waiting', text, list, el('p', 'muted', NETWORK_HINT),
      addressInput(go, (t) => { text.textContent = t; }), button('Wróć', back)),
    show(found) {
      text.textContent = found.length ? 'Do kogo dołączasz?' : 'Szukam telefonu…';
      list.replaceChildren(...found.map((p) => button(p.name, () => go(p.address, p.name), 'primary')));
    },
  };
}
