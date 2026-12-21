export interface UpdateInfo {
  version: string;
  currentVersion: string;
  notes: string;
  date: string | null;
}

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'downloading'
  | 'error'
  | 'web-only';

export interface UpdaterState {
  isDesktop: boolean;
  status: UpdateStatus;
  currentVersion: string;
  availableUpdate: UpdateInfo | null;
  progressPercent: number | null;
  lastCheckedAt: number | null;
  error: string | null;
}

type StateListener = (state: UpdaterState) => void;

const FALLBACK_VERSION = '0.1.0';

/**
 * Runtime-guarded Tauri v2 Auto-Updater service.
 * Never imports @tauri-apps/* packages directly so Web/PWA builds stay 100% clean.
 */
class CuePadUpdaterService {
  private listeners = new Set<StateListener>();
  private unlistenProgress: (() => void) | null = null;
  private initialized = false;

  private state: UpdaterState = {
    isDesktop: this.detectDesktop(),
    status: this.detectDesktop() ? 'idle' : 'web-only',
    currentVersion: FALLBACK_VERSION,
    availableUpdate: null,
    progressPercent: null,
    lastCheckedAt: null,
    error: null,
  };

  private detectDesktop(): boolean {
    return typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__?.invoke);
  }

  public getState(): UpdaterState {
    return this.state;
  }

  public subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(patch: Partial<UpdaterState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  public async init(autoCheck = true): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;

    const isDesktop = this.detectDesktop();
    if (!isDesktop || !window.__TAURI_INTERNALS__) {
      this.emit({ isDesktop: false, status: 'web-only' });
      return;
    }

    try {
      const version = await window.__TAURI_INTERNALS__.invoke<string>('get_app_version');
      if (typeof version === 'string' && version.trim()) {
        this.emit({ isDesktop: true, currentVersion: version.trim() });
      }
    } catch {
      // Keep fallback version
    }

    try {
      const listen = window.__TAURI__?.event?.listen;
      if (listen && !this.unlistenProgress) {
        this.unlistenProgress = await listen<{ percent: number | null }>(
          'cuepad://update-progress',
          (evt) => {
            this.emit({
              status: 'downloading',
              progressPercent: evt.payload?.percent ?? null,
            });
          }
        );
      }
    } catch {
      // Progress events optional
    }

    if (autoCheck) {
      void this.checkForUpdate(true);
    }
  }

  public async checkForUpdate(silent = false): Promise<UpdateInfo | null> {
    if (!this.detectDesktop() || !window.__TAURI_INTERNALS__) {
      this.emit({ isDesktop: false, status: 'web-only', error: null });
      return null;
    }

    this.emit({ status: 'checking', error: null });
    try {
      const info = await window.__TAURI_INTERNALS__.invoke<UpdateInfo | null>('check_for_update');
      if (info && info.version) {
        this.emit({
          status: 'available',
          currentVersion: info.currentVersion || this.state.currentVersion,
          availableUpdate: info,
          lastCheckedAt: Date.now(),
          error: null,
        });
        return info;
      }

      this.emit({
        status: 'up-to-date',
        availableUpdate: null,
        lastCheckedAt: Date.now(),
        error: null,
      });
      return null;
    } catch (err) {
      this.emit({
        status: silent ? 'idle' : 'error',
        lastCheckedAt: Date.now(),
        error: silent
          ? null
          : err instanceof Error
          ? err.message
          : 'Could not check GitHub Releases for updates.',
      });
      return null;
    }
  }

  public async installUpdate(): Promise<void> {
    if (!this.detectDesktop() || !window.__TAURI_INTERNALS__) return;
    this.emit({ status: 'downloading', progressPercent: 0, error: null });
    try {
      await window.__TAURI_INTERNALS__.invoke('download_and_install_update');
    } catch (err) {
      this.emit({
        status: 'error',
        progressPercent: null,
        error: err instanceof Error ? err.message : 'Failed to install update.',
      });
    }
  }
}

export const updaterService = new CuePadUpdaterService();
