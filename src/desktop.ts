import type { PeerPlugin } from './duet/link';

/** To, co dokłada okno Windows (`windows/preload.cjs`). W telefonie i zwykłej przeglądarce tego nie ma. */
interface Desktop {
  peer: PeerPlugin;
  bluetooth: {
    onDevices(cb: (list: { id: string; name: string }[]) => void): void;
    /** Pusty numer przerywa szukanie. */
    pick(id: string): void;
    /** Prosi o zdarzenie `bluetooth-again`, które przeglądarka uzna za dotknięcie. */
    again(): void;
  };
  firewall: {
    /** Czy telefony mogą się połączyć z komputerem. */
    allowed(): Promise<boolean>;
    /** Windows pyta o zgodę administratora. @returns czy się udało */
    unblock(): Promise<boolean>;
  };
  confirm(text?: string): boolean;
  prompt(text?: string, value?: string): string | null;
}

export const desktop = (window as { desktop?: Desktop }).desktop;
/** „z tego telefonu” albo „z tego komputera”. */
export const DEVICE = desktop || !/Android|iP(hone|ad|od)|Mobile/.test(navigator.userAgent) ? 'komputera' : 'telefonu';
if (desktop) {
  window.confirm = desktop.confirm;
  window.prompt = desktop.prompt;
}
