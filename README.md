<div align="center">

<img src="./public/cuepad-logo.svg" alt="CuePad Logo" width="96" height="96" />

# CuePad

**A fast, 100% offline-first PC soundboard for gaming, Discord & streaming.**  
*Built-in Mic Passthrough Mixer · Real-Time LUFS Loudness Leveling · Custom Cover Art · In-Game Global Hotkeys*

<p align="center">
  <a href="https://github.com/LeonidCharikov/CuePad/releases/latest">
    <img src="https://img.shields.io/github/v/release/LeonidCharikov/CuePad?style=for-the-badge&color=3b82f6&label=Release" alt="Latest Release" />
  </a>
  <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-1e293b?style=for-the-badge" alt="Platforms" />
  <img src="https://img.shields.io/badge/Tauri%20v2-React%2019-10b981?style=for-the-badge" alt="Tauri v2 + React 19" />
  <img src="https://img.shields.io/badge/100%25%20Offline-Zero%20Telemetry-0f172a?style=for-the-badge" alt="100% Offline" />
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-6366f1?style=for-the-badge" alt="MIT License" />
  </a>
</p>

<p align="center">
  <a href="#-download">Download</a> •
  <a href="#-screenshots">Screenshots</a> •
  <a href="#-key-features">Features</a> •
  <a href="#-discord--in-game-voice-setup">Discord &amp; Game Setup</a> •
  <a href="#-development--building">Build &amp; Release</a>
</p>

<br />

<img src="./docs/screenshots/cuepad-main-grid.png" alt="CuePad — Cover Picture Soundboard Grid" width="100%" />
<sub><strong>Square Cover Art Grid</strong> — Custom per-sound pictures &amp; GIFs, hover playback controls, categories, multi-tag filters, EN/RU switcher, and live Mic Mix bar.</sub>

</div>

---

## ✨ Screenshots

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/screenshots/cuepad-list-view.png" alt="CuePad — Compact Picture List View" width="100%" />
      <br />
      <sub><strong>Compact List View</strong> — Square thumbnails, live LUFS readouts, inline volume sliders, and one-click hotkey binding</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/screenshots/cuepad-sound-editor.png" alt="CuePad — Sound Editor & Waveform Trimmer" width="100%" />
      <br />
      <sub><strong>Sound Editor &amp; Trimmer</strong> — Interactive waveform handles, cover picture picker, LUFS loudness readout, fades, pitch, and MIDI/Stream Deck Learn</sub>
    </td>
  </tr>
  <tr>
    <td align="center" colspan="2">
      <img src="./docs/screenshots/cuepad-discord-mixer.png" alt="CuePad — Built-in Discord & Game Voice Chat Mixer" width="84%" />
      <br />
      <sub><strong>Built-in Discord &amp; Game Voice Chat Mixer</strong> — Automatic VB-Cable detection, <strong>1-Click Discord / Game Setup</strong>, live mic passthrough with zero headphone echo, and real-time EBU R128 / LUFS normalization</sub>
    </td>
  </tr>
</table>

---

## 🎯 Key Features

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🎙️ Built-in Discord &amp; Game Mic Mixer</h3>
      <p>
        No extra mixer software required. CuePad mixes your <strong>real microphone + soundboard clips</strong> straight into VB-Cable while sending only soundboard clips to your <strong>Local Monitor headphones</strong>—so teammates hear both with <strong>zero self-echo</strong>. Includes automatic VB-Cable detection, <strong>1-Click Setup</strong>, and a quick <code>Mic Mix Live</code> toggle in the bottom bar.
      </p>
    </td>
    <td width="50%" valign="top">
      <h3>📊 Real-Time LUFS Auto-Leveling &amp; Limiter</h3>
      <p>
        Uses ITU-R BS.1770-4 / EBU R128 loudness analysis with up to <strong>+22 dB automatic quiet-clip boost</strong> behind a transparent true-peak safety limiter so quiet voice clips and loud meme effects play at one consistent level. Automatically fixes <strong>stereo phase-inversion</strong> (so sounds never vanish in Discord mono chat) and properly downmixes <strong>5.1 audio</strong>.
      </p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🖼️ Cover Art, 3 Pad Styles &amp; 3 Themes</h3>
      <p>
        Attach any <strong>PNG, JPG, WebP, or animated GIF</strong> to each sound and switch instantly in <strong>Settings → Appearance</strong> between:
      </p>
      <ul>
        <li><strong>Square Picture + Hover Controls</strong> (clean Discord-style tiles)</li>
        <li><strong>Square Picture + Pinned Bottom Bar</strong></li>
        <li><strong>Classic Studio Waveform Pads</strong></li>
      </ul>
      <p>Includes <strong>Studio Dark</strong>, <strong>OLED Black</strong>, and <strong>Paper Light</strong> themes plus instant <strong>English / Russian</strong> flag toggle.</p>
    </td>
    <td width="50%" valign="top">
      <h3>⌨️ In-Game Global Hotkeys &amp; Auto-PTT</h3>
      <p>
        Native <strong>Tauri v2 (Rust)</strong> global keyboard hooks trigger sounds while fullscreen games are focused—supporting <strong>One-Shot</strong>, <strong>Hold-to-Play</strong> (fades out smoothly on key release), and <strong>Toggle</strong> modes. Optional <strong>Auto-PTT</strong> automatically holds your in-game Push-to-Talk key while sounds play and releases after a tunable tail delay.
      </p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🎛️ Waveform Trimmer, Fades &amp; Mic Recorder</h3>
      <p>
        High-DPI interactive waveform canvas with draggable <code>In</code>/<code>Out</code> trim handles, live scrub preview, visual <strong>Fade-In / Fade-Out</strong> envelopes, playback speed/pitch (<code>0.5x–2.0x</code>), loop toggle, destructive WAV baking, and a built-in microphone clip recorder.
      </p>
    </td>
    <td width="50%" valign="top">
      <h3>🎹 MIDI, Stream Deck &amp; Portable <code>.cuepack</code></h3>
      <p>
        Direct <strong>WebMIDI</strong> (with live LED pad feedback) and <strong>WebHID Elgato Stream Deck</strong> support with one-click Learn mode. Export or share your library, categories, audio clips, cover images, hotkeys, and trims as a single <code>.cuepack</code> ZIP archive—100% offline in local IndexedDB.
      </p>
    </td>
  </tr>
</table>

---

## ⬇️ Download

Grab the latest signed desktop installer from [**GitHub Releases**](https://github.com/LeonidCharikov/CuePad/releases/latest):

| Platform | Installer | Auto-Updates |
| :--- | :--- | :---: |
| **Windows (x64)** | `CuePad_*_x64-setup.exe` | ✅ Built-in |
| **macOS (Apple Silicon / Universal)** | `CuePad_*_universal.dmg` | ✅ Built-in |
| **Linux (x64)** | `CuePad_*_amd64.AppImage` | ✅ Built-in |

> [!NOTE]
> CuePad Desktop checks for signed updates automatically on launch (or manually via **Settings & Setup → Updates**). No cloud accounts, no telemetry, and no external audio uploads—ever.

---

## 🎧 Discord & In-Game Voice Setup

Works with **Discord, CS2, Valorant, Call of Duty, Rust, Steam Voice**, and any PC game without kernel drivers or anti-cheat conflicts.

1. **Install a free virtual audio cable** once: [**VB-Cable**](https://vb-audio.com/Cable/) (Windows/macOS), **BlackHole** (macOS), or a **PipeWire** virtual sink (Linux), then restart your PC.
2. Open **CuePad → Settings & Setup → Audio & LUFS** and click **`1-Click Discord / Game Setup`** (click *Show Device Names* first if labels are hidden).  
   CuePad automatically routes **Primary Output** to `CABLE Input`, enables **Local Monitor** on your headphones, and turns on **Mic Passthrough** with your physical microphone.
3. In **Discord** (*Voice & Video*) or **Windows / Steam / Game Voice Settings**, set your **Input Device (Microphone)** to **`CABLE Output (VB-Audio Virtual Cable)`**.

> [!TIP]
> **For crisp sound effects in Discord:** In Discord *Settings → Voice & Video*, set **Noise Suppression** to **None** (so Krisp does not mistake music or sound effects for background noise) and adjust **Input Sensitivity** manually if needed.

---

## 🛠️ Development & Building

<details>
<summary><strong>Quick Start (Web / Dev Mode)</strong></summary>

### Prerequisites
- **Node.js 20+**

```bash
git clone https://github.com/LeonidCharikov/CuePad.git
cd CuePad
npm install
npm run dev
```

Open `http://localhost:3000`. CuePad synthesizes a lightweight offline starter pack on first launch so you can test hotkeys, cover styles, fades, Hold-to-Play, LUFS auto-leveling, and trimming immediately.

</details>

<details>
<summary><strong>Build Native PC Desktop App (Tauri v2 + Rust)</strong></summary>

Browsers sandbox global keyboard hooks when a game is focused. Build the included **Tauri v2** desktop binary for OS-level in-game hotkeys and Auto-PTT:

### Additional Prerequisites
- **Rust toolchain** ([rustup.rs](https://rustup.rs))
- [Tauri v2 platform prerequisites](https://v2.tauri.app/start/prerequisites/)

```bash
# Generate Windows (.ico), macOS (.icns), and Linux (.png) icons
npx tauri icon public/cuepad-icon.png

# Run native desktop app in dev mode
npx tauri dev

# Build signed desktop installers (.exe, .dmg, .AppImage)
npx tauri build
```

</details>

<details>
<summary><strong>1-Click GitHub Actions Releases &amp; Signed Auto-Updates</strong></summary>

CuePad ships with a 3-stage release pipeline (`.github/workflows/release.yml`): **`prepare` → `build` → `publish`**.

1. Go to **GitHub → Actions → Release CuePad Desktop → Run workflow**.
2. Choose a bump type (**`patch`**, **`minor`**, **`major`**) or enter an exact version and optional release notes.
3. The workflow automatically:
   - Syncs the version across `package.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml`
   - Commits & tags `vX.Y.Z`
   - Builds signed installers for **Windows**, **macOS**, and **Linux**
   - Publishes a clean GitHub Release with `latest.json` (signatures embedded cleanly inside `latest.json`)

**Required Repository Secrets** (*Settings → Secrets and variables → Actions*):
- `TAURI_SIGNING_PRIVATE_KEY` — contents of your generated Tauri private key (`npx @tauri-apps/cli@2 signer generate -w ~/.tauri/cuepad.key`)
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` — password set when generating the key

</details>

<details>
<summary><strong><code>.cuepack</code> Archive Format Specification</strong></summary>

A `.cuepack` file is a standard ZIP archive containing audio clips, optional cover artwork, and full metadata:

```text
my-pack.cuepack
├── manifest.json
├── audio/
│   ├── snd_abc123.wav
│   └── snd_def456.mp3
└── images/
    └── snd_abc123.webp
```

`manifest.json` (`version: 1`) preserves `categoryName`, `tags`, `hotkey`, `hardwareBinding`, `triggerMode`, `volume`, `fadeIn`, `fadeOut`, `trimStart`, `trimEnd`, `playbackRate`, `loop`, `favorite`, `measuredLufs`, `audioFile`, and `imageFile`.

</details>

---

## 🗺️ Roadmap

- **Multi-Clip Randomizer Pads** — Assign multiple audio variations to a single pad so each trigger picks a random clip.
- **Realtime DSP FX Rack** — Per-pad Web Audio filter chain (radio/walkie-talkie bandpass, bass boost, reverb).
- **System Tray Mini-Launcher** — Minimize to system tray with a quick fuzzy-search sound launcher.
- **LAN Phone / Tablet Remote** — Optional local Wi-Fi web controller served directly from the desktop app.

---

## 🤝 Contributing & License

Contributions, bug reports, and feature ideas are welcome! See [CONTRIBUTING.md](./CONTRIBUTING.md) for architecture notes and local setup.

Released under the [MIT License](./LICENSE).
