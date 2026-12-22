interface TauriInternals {
  invoke?: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

function getTauriInvoke(): TauriInternals['invoke'] | null {
  if (typeof window === 'undefined') return null;
  const internals = (window as unknown as { __TAURI_INTERNALS__?: TauriInternals })
    .__TAURI_INTERNALS__;
  return typeof internals?.invoke === 'function' ? internals.invoke : null;
}

export function isDesktopWindow(): boolean {
  return getTauriInvoke() !== null;
}

export async function minimizeWindow(): Promise<void> {
  const invoke = getTauriInvoke();
  if (!invoke) return;
  try {
    await invoke('window_minimize');
  } catch {
    // Ignore outside desktop runtime
  }
}

export async function toggleMaximizeWindow(): Promise<boolean> {
  const invoke = getTauriInvoke();
  if (!invoke) return false;
  try {
    const maximized = await invoke<boolean>('window_toggle_maximize');
    return Boolean(maximized);
  } catch {
    return false;
  }
}

export async function isWindowMaximized(): Promise<boolean> {
  const invoke = getTauriInvoke();
  if (!invoke) return false;
  try {
    const maximized = await invoke<boolean>('window_is_maximized');
    return Boolean(maximized);
  } catch {
    return false;
  }
}

export async function closeWindow(): Promise<void> {
  const invoke = getTauriInvoke();
  if (!invoke) return;
  try {
    await invoke('window_close');
  } catch {
    // Ignore outside desktop runtime
  }
}
