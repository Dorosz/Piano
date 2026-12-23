import { button, el } from '../ui/dom';
import { Capacitor } from '@capacitor/core';
import { desktop } from '../desktop';

export const NO_CONNECTION = 'Nie udało się połączyć. Sprawdź adres, czy wszystkie urządzenia są w tej samej sieci Wi‑Fi (nie w sieci dla gości) i czy VPN jest wyłączony. Komputer z Windows musi mieć odblokowane połączenia: przycisk jest na jego ekranie „Zaproś”.';
const NO_WIFI = desktop ? 'Połącz się z siecią Wi‑Fi, tą samą co telefony. Potem wróć i spróbuj jeszcze raz.'
  : 'Połącz się z siecią Wi‑Fi. Internet z sieci operatora nie wystarczy, bo inne urządzenia nie zobaczą tego telefonu. Potem wróć i spróbuj jeszcze raz.';

/** Podpowiedź o zgodach. Na Windows jest też przycisk, który odblokowuje zaporę. */
export function networkHint(): { root: HTMLElement; problem(text: string): void; /** Urządzenie nie jest w Wi‑Fi. */ noWifi(): void } {
  const usual = desktop ? 'Gdy Windows zapyta o sieć, wybierz „Zezwalaj na dostęp”.'
    : Capacitor.getPlatform() === 'android' ? ''
    : 'iPhone zapyta o dostęp do sieci lokalnej: zezwól. Zgodę można zmienić w Ustawieniach, Prywatność i ochrona, Sieć lokalna.';
  const text = el('p', 'muted', usual), root = el('div', 'column center', text);
  const { firewall } = desktop ?? {};
  void firewall?.allowed().then((ok) => {
    if (ok) return;
    text.textContent = 'Zapora Windows może nie wpuszczać telefonów. Odblokuj je raz, a Windows zapyta o zgodę.';
    const open = button('Odblokuj połączenia', () => {
      open.disabled = true;
      void firewall.unblock().then((done) => {
        text.textContent = done ? 'Połączenia są odblokowane. Telefony mogą teraz dołączyć.' : 'Nie udało się odblokować. Spróbuj ponownie i w okienku Windows wybierz „Tak”.';
        open.disabled = false;
        if (done) open.remove();
      });
    }, 'primary');
    root.append(open);
  });
  return { root, noWifi() { root.prepend(el('p', 'hint', NO_WIFI)); }, problem(problem) { text.textContent = problem || usual; text.className = problem ? 'hint' : 'muted'; } };
}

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
  root: HTMLElement; show(found: { name: string; address: string }[]): void; problem(text: string): void; noWifi(): void;
} {
  const hint = networkHint(), list = el('div', 'row'), text = el('p', 'command', 'Szukam telefonu…');
  const go = (address: string, name = ''): void => {
    text.textContent = `Łączę${name ? `: ${name}` : ''}…`;
    connect(address);
  };
  return {
    root: el('div', 'column center waiting', text, list, hint.root,
      addressInput(go, (t) => { text.textContent = t; }), button('Wróć', back)),
    problem: hint.problem, noWifi: hint.noWifi,
    show(found) {
      text.textContent = found.length ? 'Do kogo dołączasz?' : 'Szukam telefonu…';
      list.replaceChildren(...found.map((p) => button(p.name, () => go(p.address, p.name), 'primary')));
    },
  };
}
