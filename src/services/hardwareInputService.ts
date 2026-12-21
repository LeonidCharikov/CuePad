import type { HardwareBinding, HardwareDeviceSummary } from '../types/soundpad';

interface HidInputReportEventLike {
  data: DataView;
  reportId: number;
}

interface HidDeviceLike {
  vendorId: number;
  productId: number;
  productName: string;
  opened: boolean;
  open: () => Promise<void>;
  close: () => Promise<void>;
  addEventListener: (type: 'inputreport', listener: (e: HidInputReportEventLike) => void) => void;
  removeEventListener: (type: 'inputreport', listener: (e: HidInputReportEventLike) => void) => void;
}

interface NavigatorWithHid extends Navigator {
  hid?: {
    requestDevice: (options: { filters: Array<{ vendorId: number }> }) => Promise<HidDeviceLike[]>;
    getDevices: () => Promise<HidDeviceLike[]>;
  };
}

export interface HardwareTriggerEvent {
  binding: HardwareBinding;
  pressed: boolean;
}

type HardwareEventListener = (event: HardwareTriggerEvent) => void;
type StatusListener = (summary: HardwareDeviceSummary) => void;

const ELGATO_VENDOR_ID = 0x0fd9;

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function midiNoteToName(note: number): string {
  const octave = Math.floor(note / 12) - 1;
  const pitch = NOTE_NAMES[note % 12] ?? 'C';
  return `${pitch}${octave}`;
}

export function hardwareBindingsEqual(
  a: HardwareBinding | null | undefined,
  b: HardwareBinding | null | undefined
): boolean {
  if (!a || !b || a.type !== b.type) return false;
  if (a.type === 'midi' && b.type === 'midi') {
    return a.channel === b.channel && a.note === b.note;
  }
  if (a.type === 'streamdeck' && b.type === 'streamdeck') {
    return a.buttonIndex === b.buttonIndex;
  }
  return false;
}

/**
 * Parses Elgato Stream Deck HID button report bytes across Original, MK.2, Mini, XL, Plus, and Pedal.
 */
function parseStreamDeckButtons(productId: number, data: DataView): boolean[] {
  const len = data.byteLength;
  if (len === 0) return [];

  // Stream Deck Original v1 (0x0060) & Mini (0x0063, 0x0090): 1 byte per key starting at offset 0
  if (productId === 0x0060 || productId === 0x0063 || productId === 0x0090) {
    const keyCount = productId === 0x0060 ? Math.min(15, len) : Math.min(6, len);
    const states: boolean[] = [];
    for (let i = 0; i < keyCount; i++) {
      states.push(data.getUint8(i) === 1);
    }
    return states;
  }

  // Stream Deck MK.2 (0x0080), Original v2 (0x006d), XL (0x006c, 0x008f), Pedal (0x0086), Plus (0x0084):
  // Header is 3 bytes after reportId (cmd, lenLo, lenHi), followed by 1 byte per key
  const offset = len >= 4 ? 3 : 0;
  const count = Math.min(32, Math.max(0, len - offset));
  const states: boolean[] = [];
  for (let i = 0; i < count; i++) {
    states.push(data.getUint8(offset + i) === 1);
  }
  return states;
}

class HardwareInputService {
  private midiAccess: MIDIAccess | null = null;
  private streamDeck: HidDeviceLike | null = null;
  private prevDeckButtons: boolean[] = [];
  private boundDeckHandler: ((e: HidInputReportEventLike) => void) | null = null;

  private eventListeners = new Set<HardwareEventListener>();
  private statusListeners = new Set<StatusListener>();
  private learnCallback: ((binding: HardwareBinding) => void) | null = null;
  private ledFeedbackEnabled = true;

  private summary: HardwareDeviceSummary = {
    midiSupported: typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function',
    midiEnabled: false,
    midiInputs: [],
    midiOutputs: [],
    hidSupported: typeof navigator !== 'undefined' && Boolean((navigator as NavigatorWithHid).hid),
    streamDeckConnected: false,
    streamDeckName: null,
    lastEventLabel: null,
  };

  public getStatus(): HardwareDeviceSummary {
    return this.summary;
  }

  public setLedFeedbackEnabled(enabled: boolean): void {
    this.ledFeedbackEnabled = enabled;
  }

  public subscribeStatus(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    listener(this.summary);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  public subscribeEvents(listener: HardwareEventListener): () => void {
    this.eventListeners.add(listener);
    return () => {
      this.eventListeners.delete(listener);
    };
  }

  /**
   * Captures the very next MIDI pad/note or Stream Deck button press for binding.
   */
  public startLearn(onLearned: (binding: HardwareBinding) => void): void {
    this.learnCallback = onLearned;
  }

  public cancelLearn(): void {
    this.learnCallback = null;
  }

  private emitStatus(patch: Partial<HardwareDeviceSummary>): void {
    this.summary = { ...this.summary, ...patch };
    for (const l of this.statusListeners) {
      l(this.summary);
    }
  }

  private dispatchHardwareEvent(binding: HardwareBinding, pressed: boolean): void {
    if (pressed) {
      this.emitStatus({ lastEventLabel: binding.label });

      if (this.learnCallback) {
        const cb = this.learnCallback;
        this.learnCallback = null;
        cb(binding);
        return;
      }
    }

    for (const listener of this.eventListeners) {
      listener({ binding, pressed });
    }
  }

  public async connectMidi(): Promise<{ ok: boolean; error?: string }> {
    if (typeof navigator.requestMIDIAccess !== 'function') {
      return { ok: false, error: 'WebMIDI is not supported in this browser.' };
    }

    try {
      const access = await navigator.requestMIDIAccess({ sysex: false });
      this.midiAccess = access;
      this.attachMidiInputs();

      access.onstatechange = () => {
        this.attachMidiInputs();
      };

      return { ok: true };
    } catch {
      return { ok: false, error: 'MIDI permission was denied or no MIDI subsystem is available.' };
    }
  }

  private attachMidiInputs(): void {
    if (!this.midiAccess) return;
    const inputNames: string[] = [];
    const outputNames: string[] = [];

    this.midiAccess.inputs.forEach((input) => {
      inputNames.push(input.name || `MIDI In (${input.id})`);
      input.onmidimessage = (event) => {
        const data = event.data;
        if (!data || data.length < 3) return;
        const status = data[0] & 0xf0;
        const channel = (data[0] & 0x0f) + 1;
        const note = data[1];
        const velocity = data[2];

        if (status === 0x90 && velocity > 0) {
          this.dispatchHardwareEvent(
            {
              type: 'midi',
              channel,
              note,
              label: `MIDI ${midiNoteToName(note)}`,
            },
            true
          );
        } else if (status === 0x80 || (status === 0x90 && velocity === 0)) {
          this.dispatchHardwareEvent(
            {
              type: 'midi',
              channel,
              note,
              label: `MIDI ${midiNoteToName(note)}`,
            },
            false
          );
        }
      };
    });

    this.midiAccess.outputs.forEach((output) => {
      outputNames.push(output.name || `MIDI Out (${output.id})`);
    });

    this.emitStatus({
      midiEnabled: true,
      midiInputs: inputNames,
      midiOutputs: outputNames,
    });
  }

  /**
   * Sends MIDI LED feedback back to connected pad controllers (e.g., Launchpad / Akai MPD).
   * state: 'playing' (bright green), 'idle' (soft white/dim), 'off' (LED off).
   */
  public syncMidiLeds(
    bindings: Array<{ binding: HardwareBinding; isPlaying: boolean }>
  ): void {
    if (!this.ledFeedbackEnabled || !this.midiAccess) return;
    const outputs = Array.from(this.midiAccess.outputs.values());
    if (outputs.length === 0) return;

    for (const item of bindings) {
      if (item.binding.type !== 'midi') continue;
      const ch = Math.max(0, Math.min(15, item.binding.channel - 1));
      // Velocity 21 = bright green on Launchpad/standard RGB grids; velocity 3 = dim idle
      const velocity = item.isPlaying ? 21 : 3;
      const statusByte = 0x90 | ch;
      for (const out of outputs) {
        try {
          out.send([statusByte, item.binding.note, velocity]);
        } catch {
          // Ignore disconnected port errors
        }
      }
    }
  }

  public async connectStreamDeck(): Promise<{ ok: boolean; error?: string }> {
    const nav = navigator as NavigatorWithHid;
    if (!nav.hid) {
      return {
        ok: false,
        error: 'WebHID requires Chromium, Edge, or the native CuePad desktop build.',
      };
    }

    try {
      const devices = await nav.hid.requestDevice({
        filters: [{ vendorId: ELGATO_VENDOR_ID }],
      });
      if (!devices || devices.length === 0) {
        return { ok: false, error: 'No Stream Deck device was selected.' };
      }

      await this.attachStreamDeckDevice(devices[0]);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Could not open Elgato Stream Deck via WebHID.' };
    }
  }

  public async reconnectKnownStreamDeck(): Promise<void> {
    const nav = navigator as NavigatorWithHid;
    if (!nav.hid) return;
    try {
      const existing = await nav.hid.getDevices();
      const deck = existing.find((d) => d.vendorId === ELGATO_VENDOR_ID);
      if (deck) {
        await this.attachStreamDeckDevice(deck);
      }
    } catch {
      // Ignore silent auto-reconnect failures
    }
  }

  private async attachStreamDeckDevice(device: HidDeviceLike): Promise<void> {
    this.disconnectStreamDeck();

    if (!device.opened) {
      await device.open();
    }

    this.streamDeck = device;
    this.prevDeckButtons = [];

    const handler = (event: HidInputReportEventLike) => {
      const states = parseStreamDeckButtons(device.productId, event.data);
      for (let idx = 0; idx < states.length; idx++) {
        const wasPressed = this.prevDeckButtons[idx] ?? false;
        const isPressed = states[idx];
        if (isPressed !== wasPressed) {
          this.dispatchHardwareEvent(
            {
              type: 'streamdeck',
              buttonIndex: idx,
              label: `Deck #${idx + 1}`,
            },
            isPressed
          );
        }
      }
      this.prevDeckButtons = states;
    };

    this.boundDeckHandler = handler;
    device.addEventListener('inputreport', handler);

    this.emitStatus({
      streamDeckConnected: true,
      streamDeckName: device.productName || 'Elgato Stream Deck',
    });
  }

  public disconnectStreamDeck(): void {
    if (this.streamDeck) {
      if (this.boundDeckHandler) {
        this.streamDeck.removeEventListener('inputreport', this.boundDeckHandler);
        this.boundDeckHandler = null;
      }
      void this.streamDeck.close().catch(() => {});
      this.streamDeck = null;
    }
    this.prevDeckButtons = [];
    this.emitStatus({
      streamDeckConnected: false,
      streamDeckName: null,
    });
  }
}

export const hardwareInputService = new HardwareInputService();
