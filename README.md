# 🎛️ StepUp SU-1

A retro-inspired step sequencer for samples, MIDI, and musical experimentation.

Phase 15 playback preview (0.3.0). Open `index.html` directly to edit a 12-track pattern with up to 64 steps. Timing, step pages, track settings, examples, validated JSON save/load, and a basic audible MIDI-note preview are implemented. No real sample loading, MIDI export, or live synchronisation yet. Sample references are not audio assets.

Run `npm test` using Node.js 22 or later. No runtime dependencies. Browser tests use Playwright (`npm install`, `npx playwright install --with-deps chromium firefox webkit`, `npm run test:browser`). `npm run build` regenerates the checked-in classic script from the exchange module, so the prototype opens without a server.

Planned hosted location: https://mcretro.net/homepages/su-1/ (not yet deployed).

See [the proposed exchange contract](docs/EXCHANGE.md) and [interface decisions](docs/INTERFACE.md). Licence: GNU GPL v3.0 (GPL-3.0-only). See LICENSE in the repository.

## Phase 15 - Playback Preview

Press EXAMPLE and PLAY for a generic triangle-wave MIDI-note preview. It is not a General MIDI sound bank. Play/Pause/Resume/Stop and master volume work; stop before editing the pattern, timing or track mixer. Audible sample tracks must be muted until sample playback is implemented. Pause/resume retains score position but does not retrigger interrupted notes. The lookahead uses absolute cycle positions and skips late events rather than playing a burst. Audio pauses when the page is hidden or the context is interrupted. The preview has a 32-voice cap and a 512-audible-event limit; this is not the final sample/MIDI engine. Browser timing and actual audible output remain subject to validation.
