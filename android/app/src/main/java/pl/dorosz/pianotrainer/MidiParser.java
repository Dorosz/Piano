package pl.dorosz.pianotrainer;

/** Składa komunikaty MIDI z bajtów. Android może je dzielić, łączyć i pomijać powtórzony bajt statusu. */
class MidiParser {

    interface Listener {
        void onMessage(int status, int data1, int data2);
    }

    private final Listener listener;
    private int status;
    private int data1 = -1;

    MidiParser(Listener listener) {
        this.listener = listener;
    }

    void parse(byte[] bytes, int offset, int count) {
        for (int i = offset; i < offset + count; i++) {
            int b = bytes[i] & 0xff;
            if (b >= 0xf8) continue; // zegar i active sensing mogą wypaść w środku innego komunikatu
            if (b >= 0x80) {
                status = b < 0xf0 ? b : 0; // sysex i inne systemowe pomijamy razem z danymi
                data1 = -1;
            } else if (status != 0) {
                int kind = status & 0xf0;
                if (kind == 0xc0 || kind == 0xd0) {
                    listener.onMessage(status, b, 0);
                } else if (data1 < 0) {
                    data1 = b;
                } else {
                    listener.onMessage(status, data1, b);
                    data1 = -1;
                }
            }
        }
    }
}
