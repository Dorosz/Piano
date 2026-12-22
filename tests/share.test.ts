import { expect, test, vi } from 'vitest';
import { songId } from '../src/library/library';
import { Receiver, Sender, Sync } from '../src/library/share';

const song = (title: string, size: number) => { const xml = `<score>${title} żółć 𝄞`.padEnd(size, title); return { id: songId(xml), title, xml }; };
const songs = [song('Walc', 200_000), song('Marsz', 100), song('Zły', 50), song('Polka', 48_000)];

/** Rozmowa wysyłającego z kilkoma odbiorcami; `spoil` psuje wiadomości po drodze. */
function meeting(spoil = (text: string): string => text) {
  const phones: Receiver[] = [];
  const sender: Sender = new Sender(() => songs, async (id) => songs.find((s) => s.id === id)!.xml, (text, peer) => { void phones[peer].receive(spoil(text)); }, () => {});
  const join = (have: string[]) => new Promise<{ store: Map<string, string>; saved?: string[]; failed?: number; problem?: string }>((ok) => {
    const store = new Map<string, string>(), peer = phones.length;
    // Odbiorca odzywa się już w konstruktorze.
    const outbox: string[] = [];
    let send = (text: string): void => { outbox.push(text); };
    phones.push(new Receiver('Zosia', have, (text) => send(text), async (title, xml) => {
      if (title === 'Zły') throw new Error('To nie są nuty.');
      store.set(title, xml);
    }, { onProgress() {}, onDone: (saved, failed) => ok({ store, saved: [...saved], failed }), onProblem: (problem) => ok({ store, problem }) }));
    send = (text) => { queueMicrotask(() => sender.receive(text, peer)); };
    outbox.forEach(send);
  });
  return { sender, join };
}

test('odbiorcy dostają tylko brakujące utwory, także duże; zły plik nie zatrzymuje reszty', async () => {
  const { sender, join } = meeting();
  const [a, b, c] = await Promise.all([join([]), join([songs[0].id, songs[2].id]), join(songs.map((s) => s.id))]);
  expect([a.saved, a.failed]).toEqual([['Walc', 'Marsz', 'Polka'], 1]);
  expect(a.store.get('Walc')).toBe(songs[0].xml);
  expect([b.saved, b.failed]).toEqual([['Marsz', 'Polka'], 0]);
  expect([c.saved, c.failed]).toEqual([[], 0]);
  expect([...sender.people.values()].every((p) => p.done)).toBe(true);
});

test('uszkodzony plik nie trafia na listę, a „wspólne granie” dostaje odmowę', async () => {
  const { sender, join } = meeting((text) => text.replace('>Marsz', '>Marzz'));
  expect((await join([songs[0].id, songs[2].id, songs[3].id])).failed).toBe(1);
  const answers: string[] = [];
  new Sender(() => [], async () => '', (text) => { answers.push(text); }, () => {}).receive('{"t":"hello","v":2}', 1);
  expect(answers[0]).toContain('"t":"no"');
  expect(sender.people.size).toBe(1);
});

/** Telefony połączone jak w sieci: `links` to pary, a każdy widzi drugiego pod własnym numerem. */
function phones(...stores: string[][]) {
  const all = stores.map((titles, me) => {
    const known = new Map(titles.map((t) => [song(t, 100).id, song(t, 100)]));
    const wires = new Map<number, (text: string) => void>();
    const sync = new Sync({
      name: `T${me}`, offers: () => [...known.values()], known: () => [...known.keys()], load: async (id) => known.get(id)!.xml,
      save: async (title, xml) => { known.set(songId(xml), { id: songId(xml), title, xml }); },
      send: (text, peer) => { setTimeout(() => wires.get(peer)?.(text)); }, onChange() {}, onProblem: (t) => { throw new Error(t); },
    });
    return { sync, wires, titles: () => [...known.values()].map((s) => s.title).sort() };
  });
  const join = (a: number, b: number): void => {
    all[a].wires.set(b, (text) => all[b].sync.receive(text, a));
    all[b].wires.set(a, (text) => all[a].sync.receive(text, b));
    all[a].sync.opened(b);
    all[b].sync.opened(a);
  };
  return { all, join };
}
/** Czeka, aż telefony skończą wymianę; komputery w CI bywają wolne. */
const settle = (all: { sync: Sync; titles(): string[] }[], songs: number) => vi.waitFor(() => {
  for (const p of all) {
    expect(p.titles()).toHaveLength(songs);
    for (const other of p.sync.partners.values()) expect(other.state).toBe('done');
  }
}, { timeout: 30_000 });

test('synchronizacja działa w obie strony, a utwory trzeciego telefonu docierają do wszystkich', async () => {
  const { all, join } = phones(['Walc', 'Marsz'], ['Marsz', 'Polka'], ['Gama']);
  join(0, 1);
  await settle(all.slice(0, 2), 3);
  expect(all.slice(0, 2).map((p) => p.titles())).toEqual([['Marsz', 'Polka', 'Walc'], ['Marsz', 'Polka', 'Walc']]);
  expect(all[0].sync.partners.get(1)).toMatchObject({ name: 'T1', state: 'done', sent: 1, got: ['Polka'] });
  join(2, 0);
  await settle(all, 4);
  for (const p of all) expect(p.titles()).toEqual(['Gama', 'Marsz', 'Polka', 'Walc']);
  expect([...all[0].sync.partners.values()].map((p) => p.state)).toEqual(['done', 'done']);
  all[0].sync.left(1);
  expect(all[0].sync.partners.get(1)!.state).toBe('done');
  all.forEach((p) => p.sync.close());
});
