# Contributing to CuePad

Thank you for your interest in improving **CuePad**! CuePad is designed to stay fast, minimalist, 100% offline-first, and easy to maintain.

## Development Setup

```bash
# Install dependencies
npm install

# Run web dev server (http://localhost:3000)
npm run dev

# Type-check & production build
npm run lint
npm run build
```

## Project Layout

- `src/types/soundpad.ts` — Core TypeScript domain models (strict typing, no `any`).
- `src/utils/audioMath.ts` — Pure, framework-free audio math, WAV PCM encoding, waveform peak extraction, hotkey parsing, and filtering logic.
- `src/services/audioEngine.ts` — Web Audio API engine (polyphonic voices, fade-in/out gain ramps, trimming, peak normalization, `setSinkId` output routing, and secondary monitor output).
- `src/services/idbStorage.ts` — Local IndexedDB binary blob persistence + `localStorage` metadata store.
- `src/services/globalHotkeyService.ts` — Dual-runtime Global Hotkey Bridge (Tauri v2 OS hotkeys, localhost WebSocket companion, and browser shortcuts).
- `src/services/soundPackService.ts` — `.cuepack` ZIP archive exporter and importer.
- `src/components/` — Modular React UI components using semantic CSS theme tokens (`src/index.css`).
- `src-tauri/` — Native Rust desktop shell for Windows, macOS, and Linux OS-level global hotkeys.

## Guidelines

1. **Offline-First & Zero Telemetry:** All audio decoding, waveform generation, trimming, and pack archiving must stay local.
2. **Theme Tokens Only:** Use the semantic CSS variables in `src/index.css` so changes render cleanly in Dark, OLED Black, and Light themes.
3. **Keep Pure Logic Separate:** Put new math, parsers, or encoders into `src/utils/` so they remain easy to unit test.
4. **Pull Requests:** Keep PRs focused on a single feature or bug fix, and run `npm run lint && npm run build` before opening a PR.
