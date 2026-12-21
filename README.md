<p align="center">
  <img src="./public/cuepad-logo.svg" alt="CuePad Logo" width="112" height="112" />
</p>

<h1 align="center">CuePad</h1>

**CuePad** *(from broadcast/DJ audio **"Cues"** + tactile hardware **"Pads"**)* is a minimalist, 100% offline-first open-source PC soundboard built with **React 19, TypeScript, Tailwind CSS v4, Web Audio API, WebMIDI, WebHID**, and an optional **Tauri v2 (Rust)** desktop wrapper for system-wide in-game global hotkeys and Auto-PTT injection.

No cloud accounts, no telemetry, no bloated UI — just fast local audio playback, waveform trimming, perceptual LUFS loudness leveling, hardware controller triggers, smooth fades, and portable sound packs.

---

## Screenshots

<p align="center">
  <img src="./docs/screenshots/cuepad-dark-grid.png" alt="CuePad — Studio Dark Pad Grid View" width="100%" />
  <br />
  <em>Studio Dark — Tactile Pad Grid with waveforms, categories, multi-tag filters, hotkeys, and Master Deck</em>
</p>

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/screenshots/cuepad-trimmer.png" alt="CuePad — Waveform Trimmer, Fades & LUFS Loudness" width="100%" />
      <br />
      <sub><strong>Waveform Trimmer, Fades &amp; LUFS</strong> — Drag Start/End handles, shape Fade-In/Out, level LUFS, and assign MIDI/Stream Deck</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/screenshots/cuepad-light-list.png" alt="CuePad — Paper Light Compact List View" width="100%" />
      <br />
      <sub><strong>Paper Light — Compact List View</strong> — Fast keyboard scanning, inline volume controls, and 3 built-in themes</sub>
    </td>
  </tr>
  <tr>
    <td align="center" colspan="2">
      <img src="./docs/screenshots/cuepad-hotkeys-ptt.png" alt="CuePad — In-Game Global Hotkeys & Auto-PTT Setup" width="72%" />
      <br />
      <sub><strong>In-Game Global Hotkeys &amp; Auto-PTT</strong> — Configure automatic Push-to-Talk injection, release tail delay, and hardware bridges</sub>
    </td>
  </tr>
</table>

---

## Features

- **Custom Audio Library (Offline & Local):** Drag and drop `MP3`, `WAV`, `OGG`, `FLAC`, `M4A`, or `WebM` files anywhere in the window. Audio files stay locally in IndexedDB with zero cloud uploads.
- **Instant Hotkey Assignments & Trigger Modes:**
  - Bind single keys, Function keys (`F1`–`F12`), Numpad keys, or modifier combos (`Ctrl+Shift+1`, `Alt+Q`, etc.) with automatic conflict detection.
  - Per-sound **Trigger Behavior**: **One-Shot**, **Hold-to-Play** (plays while held and smoothly fades out on release), and **Toggle** (press to start, press again to fade out).
- **MIDI & Elgato Stream Deck Support (WebMIDI / WebHID):**
  - Connect any physical MIDI pad controller (Novation Launchpad, Akai MPD, MIDI keyboards) with one-click **MIDI Learn**, Hold-to-Play support, and live **MIDI LED pad feedback** (lights green while playing, soft idle when bound).
  - Direct **WebHID Elgato Stream Deck** integration (Mini, Original, MK.2, XL, Plus, Pedal) with button press/release detection and Learn Mode — no extra plugins required.
- **In-Game Global Hotkeys & Auto-PTT Injection:**
  - **Native Desktop (Tauri v2):** Ready-to-build `src-tauri/` Rust backend using `tauri-plugin-global-shortcut` (forwarding both key press and release for in-game Hold-to-Play) and `enigo` for **Auto Push-to-Talk (Auto-PTT)** injection.
  - **Auto-PTT:** Automatically holds your in-game or Discord Push-to-Talk key (e.g. `V`, `CapsLock`, `T`) whenever any sound plays and releases it cleanly after a configurable release tail (`0–600 ms`).
  - **Browser Companion Bridge:** Optional `ws://127.0.0.1:41905` local WebSocket companion protocol for global hotkeys and Auto-PTT from the browser.
- **Perceptual LUFS Loudness Normalization (ITU-R BS.1770-4 / EBU R128):**
  - Real K-weighted, gated integrated loudness measurement (`LUFS`) + Peak `dBFS` readout directly inside the Sound Editor.
  - One-click **Auto-Level to Target LUFS** (`-12`, `-14`, `-16`, `-18 LUFS`) per sound or across your entire library, plus destructive **LUFS + Soft True-Peak Limiter (-1.0 dBTP)** WAV baking.
- **Built-In Waveform Audio Trimmer & Fades:** Interactive high-DPI canvas trimmer with draggable Start/End handles, live playhead scrubbing, visual **Fade-In** and **Fade-Out** envelope overlays, playback speed (`0.5x–2.0x`), loop toggle, and destructive WAV cropping.
- **Categories, Drag-and-Drop & Tag Filtering:** Create, rename, and delete custom categories, drag pads directly onto sidebar categories, favorite clips, and filter with multi-tag filtering + instant search.
- **Portable Sound Packs (`.cuepack`):** Export your entire library, favorites, or a single category into a compressed `.cuepack` ZIP archive (audio + metadata + trims + fades + LUFS + trigger modes + bindings) and import with conflict-safe merging.
- **Virtual Audio Cable Routing & Local Monitor:** Select a virtual microphone device (e.g. **VB-Cable Input**) as primary output while optionally enabling **Local Monitor Output** to hear clips in your own headset simultaneously.
- **Quick Microphone Recorder:** Record voice lines or sound effects straight into a pad and jump directly into the trimmer.
- **Minimalist Dual Views & 3 Themes:** Switch between tactile **Pad Grid** and compact **List View**, plus **Studio Dark**, **OLED Black**, and **Paper Light** themes.

---

## Quick Start (Web / Dev)

### Prerequisites
- **Node.js 20+**

### Run Locally
```bash
git clone https://github.com/<your-username>/cuepad.git
cd cuepad
npm install
npm run dev
```

Open `http://localhost:3000`. CuePad synthesizes a lightweight starter pack offline on first launch so you can test hotkeys, fades, Hold-to-Play, LUFS leveling, and trimming immediately.

---

## Building the Native PC Desktop App (In-Game Global Hotkeys & Auto-PTT)

Browsers intentionally sandbox keyboard input and keystroke injection when another window or fullscreen game is focused. To get true **OS-level global hotkeys (including Hold-to-Play)** and **Auto-PTT injection while in-game**, build the included **Tauri v2** desktop binary.

### Additional Prerequisites
- **Rust toolchain** (`rustup.rs`)
- Platform prerequisites for [Tauri v2](https://v2.tauri.app/start/prerequisites/)
- Tauri CLI:
  ```bash
  npm install -D @tauri-apps/cli
  ```

### Run or Build Desktop Binary
```bash
# Generate Windows (.ico), macOS (.icns), and Linux (.png) app icons from the logo
npx tauri icon public/cuepad-logo.svg

# Launch native desktop app in development mode
npx tauri dev

# Build standalone Windows (.msi / .exe), macOS (.dmg), or Linux (.AppImage / .deb) installer
npx tauri build
```

When running inside Tauri, CuePad automatically detects `window.__TAURI_INTERNALS__`, syncs hotkeys via `sync_global_hotkeys`, listens for both press and release events, calls `set_ptt_state` whenever Auto-PTT is active, and checks GitHub Releases for signed desktop updates via `tauri-plugin-updater`.

---

## Automated GitHub Builds & Signed Auto-Updates

CuePad includes two ready-to-use GitHub Actions workflows:

- **`.github/workflows/ci.yml`** — Runs TypeScript linting (`tsc --noEmit`), production Vite build, and Rust `cargo check` on every push and pull request.
- **`.github/workflows/release.yml`** — Automatically builds signed desktop installers for **Windows (`.msi`, `.exe`)**, **macOS (Apple Silicon & Intel `.dmg`, `.app.tar.gz`)**, and **Linux (`.AppImage`, `.deb`)**, generates app icons from `public/cuepad-logo.svg`, and publishes a signed `latest.json` updater manifest to GitHub Releases.

### One-Time Signing Setup (for Auto-Updates)

1. Generate a Tauri signing keypair locally:
   ```bash
   npx --yes @tauri-apps/cli@2 signer generate -w ~/.tauri/cuepad.key
   ```
2. Copy the generated **public key** (`~/.tauri/cuepad.key.pub`) into `src-tauri/tauri.conf.json` → `plugins.updater.pubkey` (and verify `plugins.updater.endpoints` matches your GitHub repository URL).
3. In your GitHub repository (**Settings → Secrets and variables → Actions**), add:
   - `TAURI_SIGNING_PRIVATE_KEY` — full contents of `~/.tauri/cuepad.key`
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` — your key password (if you set one)

### Publish a New Auto-Updating Release

Bump the version in `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`, then push a Git tag:

```bash
git tag v0.2.0
git push origin v0.2.0
```

GitHub Actions builds all platforms automatically and publishes `latest.json`. Existing desktop installations detect the new version on launch (or via **Global Hotkeys & Audio → Updates → Check for Updates**), verify the cryptographic signature, download, install, and restart cleanly.

---

## Routing Audio Into Games & Discord (VB-Cable Guide)

1. Install a virtual audio device such as **[VB-Cable](https://vb-audio.com/Cable/)** (Windows/macOS), **VoiceMeeter**, **BlackHole** (macOS), or a **PipeWire** virtual sink (Linux).
2. In CuePad, open **Global Hotkeys & Audio** → **Audio & LUFS**.
3. Set **Primary Output** to `CABLE Input (VB-Audio Virtual Cable)`.
4. Enable **Local Monitor Output** and select your headphones so you also hear playback locally.
5. Mix your microphone + `CABLE Output` (e.g., in VoiceMeeter or PipeWire) into a virtual mic and select it in Discord or your game. Optionally enable **Auto-PTT** under **Hotkeys & Auto-PTT** to hold your Push-to-Talk key automatically during playback.

---

## `.cuepack` Archive Format Specification

A `.cuepack` file is a standard ZIP archive containing:

```text
my-pack.cuepack
├── manifest.json
└── audio/
    ├── snd_abc123.wav
    └── snd_def456.mp3
```

`manifest.json` (`version: 1`) preserves `categoryName`, `tags`, `hotkey`, `hardwareBinding`, `triggerMode`, `volume`, `fadeIn`, `fadeOut`, `trimStart`, `trimEnd`, `playbackRate`, `loop`, `favorite`, and `measuredLufs`.

---

## Future Open-Source Roadmap

- **Randomizer / Multi-Clip Pads:** Assign multiple audio variations to one pad so each trigger picks a random clip (ideal for RPG/TTRPG SFX or reaction sets).
- **Realtime DSP FX Rack:** Per-pad Web Audio filter chain (radio/walkie-talkie bandpass, bass boost, reverb tail).
- **System Tray Mini-Launcher:** Minimize CuePad to the OS system tray with a `Ctrl+Space` fuzzy search launcher.
- **Phone / Tablet LAN Remote:** Optional local Wi-Fi web controller served from the desktop app.

---

## Contributing & License

Contributions are welcome! See [CONTRIBUTING.md](./CONTRIBUTING.md) for architecture details and local setup.

Released under the [MIT License](./LICENSE).
