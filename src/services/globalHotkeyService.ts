import type { GlobalHotkeyBridgeStatus } from '../types/soundpad';

interface TauriInternals {
  invoke: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

interface TauriEventApi {
  listen: <T = unknown>(event: string, handler: (event: { payload: T }) => void) => Promise<() => void>;
}

declare global {
  interface Window {
    __TAURI_INTERNALS__?: TauriInternals;
    __TAURI__?: {
      event?: TauriEventApi;
    };
  }
}

export interface HotkeyActionEntry {
  accelerator: string;
  soundId: string; // or '__STOP_ALL__'
}

type TriggerHandler = (soundId: string, pressed: boolean) => void;
type StatusHandler = (status: GlobalHotkeyBridgeStatus) => void;

/**
 * Dual-runtime Global Hotkey & Auto-PTT Bridge:
 * 1. Inside Tauri v2 Desktop app: registers OS-level global hotkeys (press + release for Hold-to-Play)
 *    and injects Push-to-Talk key hold/release natively while clips play.
 * 2. In Browser mode: optionally connects to a local CuePad WebSocket Companion daemon
 *    (ws://127.0.0.1:41905) for OS-level in-game shortcuts & Auto-PTT injection.
 */
class GlobalHotkeyBridge {
  private ws: WebSocket | null = null;
  private triggerHandler: TriggerHandler | null = null;
  private statusListeners = new Set<StatusHandler>();
  private unlistenPressed: (() => void) | null = null;
  private unlistenReleased: (() => void) | null = null;
  private currentEntries: HotkeyActionEntry[] = [];
  private status: GlobalHotkeyBridgeStatus = {
    mode: this.isTauriDesktop() ? 'tauri' : 'browser',
    connected: this.isTauriDesktop(),
    registeredCount: 0,
    error: null,
  };

  public isTauriDesktop(): boolean {
    return typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__?.invoke);
  }

  public getStatus(): GlobalHotkeyBridgeStatus {
    return this.status;
  }

  public subscribeStatus(listener: StatusHandler): () => void {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  private updateStatus(partial: Partial<GlobalHotkeyBridgeStatus>): void {
    this.status = { ...this.status, ...partial };
    for (const l of this.statusListeners) {
      l(this.status);
    }
  }

  public setTriggerHandler(handler: TriggerHandler): void {
    this.triggerHandler = handler;
  }

  public async initTauriListener(): Promise<void> {
    if (!this.isTauriDesktop()) return;
    try {
      const listen = window.__TAURI__?.event?.listen;
      if (listen && !this.unlistenPressed) {
        this.unlistenPressed = await listen<{ soundId: string }>('cuepad://hotkey-triggered', (evt) => {
          if (evt.payload?.soundId && this.triggerHandler) {
            this.triggerHandler(evt.payload.soundId, true);
          }
        });
      }
      if (listen && !this.unlistenReleased) {
        this.unlistenReleased = await listen<{ soundId: string }>('cuepad://hotkey-released', (evt) => {
          if (evt.payload?.soundId && this.triggerHandler) {
            this.triggerHandler(evt.payload.soundId, false);
          }
        });
      }
      this.updateStatus({ mode: 'tauri', connected: true, error: null });
    } catch (err) {
      this.updateStatus({
        mode: 'tauri',
        connected: false,
        error: err instanceof Error ? err.message : 'Failed to initialize Tauri global hotkeys',
      });
    }
  }

  /**
   * Sends native Push-To-Talk key hold/release state to Tauri v2 Rust backend or local Companion daemon.
   */
  public async sendPttState(pressed: boolean, key: string): Promise<void> {
    const cleanKey = key.trim();
    if (!cleanKey) return;

    if (this.isTauriDesktop() && window.__TAURI_INTERNALS__) {
      try {
        await window.__TAURI_INTERNALS__.invoke('set_ptt_state', {
          key: cleanKey,
          pressed,
        });
      } catch {
        // Ignore OS key injection error gracefully
      }
      return;
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'ptt_state',
          key: cleanKey,
          pressed,
        })
      );
    }
  }

  public async syncBindings(entries: HotkeyActionEntry[]): Promise<void> {
    this.currentEntries = entries.filter((e) => Boolean(e.accelerator));

    if (this.isTauriDesktop() && window.__TAURI_INTERNALS__) {
      try {
        await window.__TAURI_INTERNALS__.invoke('sync_global_hotkeys', {
          bindings: this.currentEntries,
        });
        this.updateStatus({
          mode: 'tauri',
          connected: true,
          registeredCount: this.currentEntries.length,
          error: null,
        });
      } catch (err) {
        this.updateStatus({
          mode: 'tauri',
          connected: false,
          error: err instanceof Error ? err.message : 'Failed to register OS hotkeys',
        });
      }
      return;
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'sync_hotkeys',
          bindings: this.currentEntries,
        })
      );
      this.updateStatus({
        mode: 'companion',
        connected: true,
        registeredCount: this.currentEntries.length,
        error: null,
      });
      return;
    }

    this.updateStatus({
      mode: 'browser',
      connected: true,
      registeredCount: this.currentEntries.length,
      error: null,
    });
  }

  public connectCompanion(wsUrl: string): void {
    this.disconnectCompanion();
    if (!wsUrl.startsWith('ws://127.0.0.1') && !wsUrl.startsWith('ws://localhost')) {
      this.updateStatus({
        mode: 'browser',
        connected: false,
        error: 'Companion bridge only accepts local 127.0.0.1 / localhost WebSocket URLs.',
      });
      return;
    }

    try {
      const socket = new WebSocket(wsUrl);
      this.ws = socket;

      socket.onopen = () => {
        this.updateStatus({
          mode: 'companion',
          connected: true,
          registeredCount: this.currentEntries.length,
          error: null,
        });
        socket.send(
          JSON.stringify({
            type: 'sync_hotkeys',
            bindings: this.currentEntries,
          })
        );
      };

      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(String(event.data)) as {
            type?: string;
            soundId?: string;
            pressed?: boolean;
          };
          if (payload.type === 'trigger' && payload.soundId && this.triggerHandler) {
            this.triggerHandler(payload.soundId, payload.pressed !== false);
          } else if (payload.type === 'release' && payload.soundId && this.triggerHandler) {
            this.triggerHandler(payload.soundId, false);
          }
        } catch {
          // Ignore malformed message
        }
      };

      socket.onerror = () => {
        this.updateStatus({
          mode: 'browser',
          connected: true,
          registeredCount: this.currentEntries.length,
          error: 'Could not reach local Hotkey Companion daemon. Using in-window hotkeys.',
        });
      };

      socket.onclose = () => {
        if (this.ws === socket) {
          this.ws = null;
          this.updateStatus({
            mode: 'browser',
            connected: true,
            registeredCount: this.currentEntries.length,
          });
        }
      };
    } catch {
      this.updateStatus({
        mode: 'browser',
        connected: true,
        error: 'Failed to open Companion WebSocket connection.',
      });
    }
  }

  public disconnectCompanion(): void {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    this.updateStatus({
      mode: this.isTauriDesktop() ? 'tauri' : 'browser',
      connected: true,
      registeredCount: this.currentEntries.length,
      error: null,
    });
  }
}

export const globalHotkeyBridge = new GlobalHotkeyBridge();
