# 🎛️ StepUp SU-1

A retro-inspired step sequencer for samples, MIDI, and musical experimentation.

Phase 14 interface prototype (0.2.0). Open `index.html` directly to edit a 12-track, 16-step pattern. Timing, step pages, track settings, example patterns, and validated JSON save/load are implemented. No audio playback, real sample loading, MIDI export, or live synchronisation yet. Sample references are not audio assets.

Run `npm test` using Node.js 22 or later. No runtime dependencies. Browser tests use Playwright (`npm install`, `npx playwright install --with-deps chromium firefox webkit`, `npm run test:browser`). `npm run build` regenerates the checked-in classic script from the exchange module, so the prototype opens without a server.

Planned hosted location: https://mcretro.net/homepages/su-1/ (not yet deployed).

See [the proposed exchange contract](docs/EXCHANGE.md) and [interface decisions](docs/INTERFACE.md). Licence: GNU GPL v3.0 (GPL-3.0-only). See LICENSE in the repository.
