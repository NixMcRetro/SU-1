# 🎛️ StepUp SU-1

A retro-inspired step sequencer for samples, MIDI, and musical experimentation.

## McRetro Music Studio (MMS-1)

**Pick your birds. Build your beat. Play your tune.**

On the hosted instruments, open **Projects** and choose **Try a Bird Jam** for a fresh beat with 12 randomly selected sounds. Each jam is saved as a separate project. Switch instruments with the keys in the nameplate.

1. **SB-1 Sounds**. Tap a pad to hear it. Pick a library recording and press **Set** to swap it. Choose **Send 12 Pads to SU-1** (the count follows your kit). For listening and queues, visit [SoundBorb](https://mcretro.net/chirp/soundborb/).
2. **SU-1 Beats**. Each pad is now a track. Press **Example** to add a beat to your pads, or tap squares yourself. Press **Play**. Press **Example** again to shuffle the generated hits. Your sounds and hand-placed hits stay in place. You can shuffle generated hits again after reopening the project. Older projects keep unmarked hits in place. Without samples, it loads a MIDI demo. Choose **Send Beat to EK-1** when the pattern is ready. On phones, scroll below the matrix for track and timing controls.
3. **EK-1 Keyboard**. Press **Play Beat** and play a lead voice. **Bird Keys** puts occupied pads on C4 to B4. Use **Stop Beat** to stop the backing.

Drag the **Tempo** slider from 30 to 300 BPM. With the slider selected, use the arrow keys to change the tempo by 1 BPM. On a phone, the slider sits above **Play**. The project keeps the same tempo when you swap sounds in SB-1 or play the beat in EK-1.

**Projects** shows saved sessions in this browser. Choose **Delete** to remove a session, or set it to expire 7, 30 or 90 days after its last edit. Expired sessions disappear the next time you open a studio instrument. The default is **Keep Indefinitely**. Export a project to move it to another browser or keep a backup. Opening a file creates a copy. Links alone cannot transfer your work. Clearing site storage deletes local sessions.

The studio needs all three project paths on the same origin. Standalone downloads retain their own controls and file formats. The automatic backing uses SoundBorb samples and the SU-1 performance format, including final sample tails. Keep external audio, MIDI and SoundFonts separately. Local samples require reattachment. See [the project format and test guide](MMS-1.md).

## Play and Make a Pattern

Download [v0.17.0](https://github.com/NixMcRetro/SU-1/releases/tag/v0.17.0). [Play on McRetro.net](https://mcretro.net/projects/su-1/), or extract the offline ZIP and open index.html.

Press **EXAMPLE** and **PLAY** to get started. Edit 12 tracks in 16-step pages, with patterns up to 64 steps. Shorten **Pattern Length** to silence the grey columns. Lengthen it again to bring those hits back, even after saving and reopening the pattern. **Clear Steps** clears the whole pattern, including grey columns.

SU-1 uses triangle-wave MIDI tones rather than General MIDI instruments.

## Samples and SoundBorb

Select a track and choose **OPEN AUDIO** to attach a recording. This sets its source to Local sample when necessary. Converting a populated track requires confirmation; timing and velocity stay, but MIDI pitch and note length are discarded. Cancelling or a failed attachment leaves the pattern intact.

Pattern JSON stores sample IDs and SHA-256 references, not the recordings. Reattach matching audio after reopening in a new session. Local audio stays on your device. Files are limited to 16 MiB encoded, 30 seconds decoded, mono or stereo, with a shared 64 MiB decoded-memory budget.

For manual file transfer, export a bank from [SoundBorb SB-1](https://mcretro.net/projects/sb-1/), expand **Bank Files** beside **Quick Start** below the hosted sequencer (on the main panel offline), choose Original or Balanced and select **OPEN BANK**. Import preserves slot order and empty slots, replacing tracks after confirmation when needed. Tempo, length, and swing stay the same. **RELOAD BORB AUDIO** resolves SoundBorb references from a saved pattern; network access is required, and local-file CORS restrictions may block requests. Balanced audio is never silently replaced with Original.

## Export MIDI

**EXPORT MIDI** saves one cycle of audible MIDI tracks as SMF format 0 at 480 PPQN, preserving tempo, swing, pitch, velocity, gate, program, channel volume, and pan. Samples are omitted with confirmation. Keep the JSON pattern and recordings separately. Conflicting channels and overlapping same-pitch notes are rejected; channel 10 may be interpreted as drums. Live MIDI synchronisation is not supported.

## Technical Information

SU-1 supports up to 32 scheduled or active voices and 512 audible events per pattern. Pausing does not retrigger interrupted notes on resume. The following sections describe exports, mixer behaviour, and live editing in more detail.

Run `npm test` on Node.js 22 or later. No runtime dependencies. Browser tests use Playwright (`npm ci --ignore-scripts`, `npx playwright install --with-deps chromium firefox webkit`, `npm run test:browser`).

In the [v0.17.0 source tree](https://github.com/NixMcRetro/SU-1/tree/v0.17.0), edit [exchange.mjs](https://github.com/NixMcRetro/SU-1/blob/v0.17.0/src/exchange.mjs) and run `npm run build` from the project root. The [build script](https://github.com/NixMcRetro/SU-1/blob/v0.17.0/scripts/build-exchange.mjs) generates `src/exchange.browser.js`.

See the [exchange contract](docs/EXCHANGE.md) and [interface decisions](docs/INTERFACE.md).

The transport reports skipped events when the 32-voice cap is reached. Reduce overlapping notes or long sample tails if this appears. See [practical validation and offline packaging](docs/VALIDATION.md).

Output level is now calculated from the repeating pattern's estimated overlapping peak bounds, with a maximum +12 dB sample boost and conservative 0.60 sample-peak budget. Original audio files and pattern data remain unchanged. The output meter reports measured analyser sample peak, not device volume or true peak.

SOLO now isolates one track per click; imported patterns with multiple solo flags retain them until SOLO is used. Muted/solo-excluded rows are marked and dimmed. SoundBorb imports reject partial HTTP responses and decoded durations substantially inconsistent with catalogue metadata; track status shows the decoded duration. Playback uses the full decoded recording, not step length.

## Licence and Sample Rights

The SU-1 application is licensed under [GPL-3.0-only](LICENSE). Recordings you import, including SoundBorb samples, keep their own terms. SoundFont and performance exports include audio, so check that you have permission to share each recording before distributing a bank or ZIP.

## SoundFont Export

EXPORT SOUNDFONT builds a standard 16-bit PCM SF2.01 bank with one melodic preset (bank 0, program 0). Track slots 1-12 map to MIDI keys 60-71; empty/MIDI slots remain silent. All sample tracks must have attached audio; mute/solo, levels and pan do not alter the kit. Stereo uses linked left/right samples. Source audio is not modified; decoded PCM is quantised to 16-bit, with uniform attenuation only if necessary to avoid clipping. 

Hold the key to hear the entire unlooped recording; note-off may cut it short. This standalone kit does not include a matching MIDI performance.

## Performance Export

EXPORT PERFORMANCE creates a standard ZIP with a matched SMF format 0, SF2.01 bank, and human-readable mapping. Load both in EK-1 with Original instruments and original tempo. One sample-only cycle plus full natural tails; overlapping hits on the same slot use separate melodic channels to avoid EK-1's same-channel/key replacement. Muted, solo-excluded, zero-gain, and empty tracks are omitted. Audible generic MIDI tracks are explicitly rejected (export separately). Slot keys remain 60-71, bank/program 0.

 Playback gain, master, conservative overlap scale, stereo pan and edge fades are baked into stereo PCM; MIDI velocities remain editable. Synth velocity curves, output trim, effects, envelopes, timing jitter and voice limits may differ; this is not a bit-identical audio render. MIDI loop includes the exported tail, not the original grid boundary.

Extreme overlap, missing audio, unsupported rates, and excessive memory are rejected. Standalone MIDI, SoundFont, and JSON exports are unchanged. No source recording is modified. See the ZIP read-me for slot provenance and channels.


## Interface

The interface automatically adapts to available browser width and height. On desktop, the selected-track controls sit above the matrix, with compact spacing on short laptop viewports. Mobile retains larger step targets and horizontal matrix scrolling. No separate display mode or zoom override.

## Live Pattern Editing

While playing or paused, edit individual steps, select tracks, adjust tempo, swing, track level, pan, mute, and solo. Edits take effect at the next unscheduled step. Extending the pattern waits for the next loop boundary. Already scheduled hits and natural tails continue with their original settings. Mixer changes affect subsequent hits, not sounding tails. Stop before replacing patterns, changing sample references, loading audio, or exporting SoundFont/performance files. Hidden tabs still pause playback. No external MIDI synchronisation is provided.
