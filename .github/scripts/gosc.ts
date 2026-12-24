import { Room } from '../../src/duet/room';
import { RtcLink } from '../../src/duet/rtc';
import { DUET_SONGS } from '../../src/duet/songs';

/** Gość wspólnego grania bez ekranu: ten sam kod łączenia i ustaleń co w aplikacji, tylko nic nie rysuje. */
const guest = { members: 0, started: false, stoppedBy: '', problem: '', beats: 0, room: undefined as Room | undefined };
const link: RtcLink = new RtcLink({
  onOpen: () => {
    const room = guest.room = new Room(false, { name: 'Gość', instrument: 'piano' }, DUET_SONGS[0], (text, peer) => link.send(text, peer), {
      onSetup: () => { guest.members = room.setup!.members.length; guest.started ||= room.setup!.startAt !== undefined; },
      onProgress: () => {},
      onBeat: () => { guest.beats++; },
      onStop: (name) => { guest.stoppedBy = name; },
      onProblem: (text) => { guest.problem = text; },
    });
  },
  onText: (text, peer) => guest.room?.receive(text, peer),
  onProblem: () => {},
  onClose: (reason) => { guest.problem ||= reason ?? 'rozłączono'; },
});
Object.assign(window, { guest, dolacz: (code: string) => link.connect(code) });
