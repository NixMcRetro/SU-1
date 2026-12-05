# 🎛️ StepUp SU-1

A retro-inspired step sequencer for samples, MIDI, and musical experimentation.

Development preview 0.4.0. Open `index.html` directly. Edit 12 tracks and 16-step pages (up to 64 steps), change tempo/swing, and save or open validated JSON patterns. Press EXAMPLE and PLAY for generic triangle-wave MIDI notes, not General MIDI instruments.

To use local audio, select an empty track, set SOURCE to Local sample, choose a portable sample ID, press OPEN AUDIO, and add steps. Stop playback before editing or loading. Audio files remain on the device. Pattern JSON stores the ID and SHA-256, not the sound; reattach matching audio after reopening in a new session. Files are limited to 16 MiB encoded, 30 seconds decoded, mono/stereo, and a shared 64 MiB decoded-memory budget. Unresolved samples are reported, never silently substituted. SoundBorb bank import, MIDI export and live sync are future work. The audio preview is intentionally conservative in level and limited to 32 scheduled/active voices and 512 audible events per pattern. Pause does not retrigger interrupted notes. No published release yet.

Run `npm test` on Node.js 22 or later. No runtime dependencies. Browser tests use Playwright (`npm install`, `npx playwright install --with-deps chromium firefox webkit`, `npm run test:browser`). `npm run build` regenerates the classic-script exchange API.

Planned home: https://mcretro.net/homepages/su-1/ (not deployed).

See [exchange contract](docs/EXCHANGE.md) and [interface decisions](docs/INTERFACE.md). GNU GPL v3.0 (GPL-3.0-only); see LICENSE.
