# 🎛️ StepUp SU-1

A retro-inspired step sequencer for samples, MIDI, and musical experimentation.

Development preview 0.8.0. Open `index.html` directly. Edit 12 tracks and 16-step pages (up to 64 steps), change tempo/swing, and save or open validated JSON patterns. Press EXAMPLE and PLAY for generic triangle-wave MIDI notes, not General MIDI instruments.

To use local audio, select a track and press the always-visible OPEN AUDIO button. Successful loading automatically sets a MIDI or SoundBorb track to Local sample. Populated tracks require explicit confirmation before source conversion: timing and velocity remain, but MIDI pitch and gate information is discarded when converting to samples. Cancelling or failed attachment leaves the pattern intact. Stop playback before editing or loading. Audio files remain on the device. Pattern JSON stores the ID and SHA-256, not the sound; reattach matching audio after reopening in a new session. Files are limited to 16 MiB encoded, 30 seconds decoded, mono/stereo, and a shared 64 MiB decoded-memory budget. Unresolved samples are reported, never silently substituted. OPEN BANK loads an exported SoundBorb bank using approved catalogue IDs and fixed McRetro.net URLs. Choose Original or Balanced first; unavailable Balanced fails explicitly. Bank import creates fresh tracks in slot order (null slots remain empty), with confirmation before replacing an edited pattern. Tempo, length and swing remain. LOAD BORB AUDIO resolves SoundBorb references in reopened patterns. Network access required; local-file CORS restrictions can prevent fetching. Bank audio is session-only. EXPORT MIDI saves one cycle of audible MIDI tracks as SMF format 0, 480 PPQN, preserving tempo, swing, pitch, velocity, gate, program, channel volume and pan. Samples are omitted with confirmation; keep the JSON pattern. Conflicting channels and overlapping notes of the same pitch are rejected explicitly. Channel 10 may be interpreted as drums. Live sync is future work. The audio preview is intentionally conservative in level and limited to 32 scheduled/active voices and 512 audible events per pattern. Pause does not retrigger interrupted notes. No published release yet.

Run `npm test` on Node.js 22 or later. No runtime dependencies. Browser tests use Playwright (`npm install`, `npx playwright install --with-deps chromium firefox webkit`, `npm run test:browser`). `npm run build` regenerates the classic-script exchange API.

Planned home: https://mcretro.net/homepages/su-1/ (not deployed).

See [exchange contract](docs/EXCHANGE.md) and [interface decisions](docs/INTERFACE.md). GNU GPL v3.0 (GPL-3.0-only); see LICENSE.

The transport reports skipped events when the 32-voice cap is reached. Reduce overlapping notes or long sample tails if this appears. See [practical validation and offline packaging](docs/VALIDATION.md).

Output level is now calculated from the repeating pattern's estimated overlapping peak bounds, with a maximum +12 dB sample boost and conservative 0.60 sample-peak budget. Original audio files and pattern data remain unchanged. The output meter reports measured analyser sample peak, not device volume or true peak.

SOLO now isolates one track per click; imported patterns with multiple solo flags retain them until SOLO is used. Muted/solo-excluded rows are marked and dimmed. SoundBorb imports reject partial HTTP responses and decoded durations substantially inconsistent with catalogue metadata; track status shows the decoded duration. Playback uses the full decoded recording, not step length.

EXPORT SOUNDFONT builds a standard 16-bit PCM SF2.01 bank with one melodic preset (bank 0, program 0). Track slots 1–12 map to MIDI keys 60–71; empty/MIDI slots remain silent. All sample tracks must have attached audio; mute/solo, levels and pan do not alter the kit. Stereo uses linked left/right samples. Source audio is not modified; decoded PCM is quantised to 16-bit, with uniform attenuation only if necessary to avoid clipping. Hold the key to hear the entire unlooped recording; note-off may cut it short. This is not yet a matching MIDI performance export or an EK-1 compatibility guarantee.
