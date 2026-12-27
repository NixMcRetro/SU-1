# Phase 13 - Proposed Exchange Contract

5 December 2026 AEDT. Draft, pending design review. Based on the existing Instrument Family and Interoperability Plan. No change to SoundBorb or Electronic Keyboard. Goodies organisation deferred.

## SoundBorb SB-1

Read `soundborb-sample-bank` version 1, with exact catalogue and manifest URLs and 12 ordered recording IDs or nulls. The caller must supply a verified set of approved IDs; the validator performs no fetching. Unknown and excluded IDs fail explicitly. Duplicate slots and empty slots are preserved. Do not reinterpret supplied URLs, copy the full collection, or modify original files. Profile choice belongs to SU-1 sample references, not the existing bank format.

## Pattern v1

`stepup-pattern`, version 1, 480 PPQN, tempo, time signature, lengthTicks, stepTicks, swing and tracks. Track types are sample and MIDI; all have ID, name, gain, pan, mute, solo and events. Sample tracks have either SoundBorb IDs and explicit original/balanced profiles, or portable local asset IDs with optional lowercase SHA-256. MIDI tracks use channel 1–16, program 0–127, event note 0–127 and positive gateTicks. All events use integer ticks and velocities 1–127. Stable sorting preserves ties. Import never modifies the original text. Pattern validation and trusted sample resolution are separate; do not schedule unresolved assets.

`lengthTicks` sets the active loop. A shortened pattern can include `storedTicks`, a longer step-aligned length up to 64 steps. Validate all events and swung gates against this stored end. Playback, MIDI and performance export omit events starting outside the active loop and clip MIDI gates at the loop end. Pattern and project files preserve the original events and gates.

A sample event may include the boolean `generated`. Example replaces only active generated hits. Missing or false flags protect hand edits and older recordings. Older readers that reject unknown fields need updating before opening files with either extension.

Initial settings: 30–300 BPM, 4/4 and sixteenth-note steps (120 ticks), maximum 64 steps, 12 tracks, 4096 events, 1 MiB UTF-8 JSON. Initial interface would default to 16 steps. ID syntax is portable ASCII, max 128 characters; track names max 80 characters. Strictly reject unknown fields/versions. These are proposed limits, not previously approved requirements. Swing delays odd grid steps by a rounded integer tick amount (0–50% of a step), preserves gates and rejects notes crossing the pattern boundary after swing. Off-grid events do not swing. MIDI note overlaps/channel-program collisions, portable asset bundling, and file export are intentionally deferred; must be resolved before MIDI export or playback claims.

## Next

Design a 12-track, 16-step responsive instrument, then implement single Web Audio clock scheduling and local sample playback, explicit audio recovery, mixer and peak protection. Add MIDI export as a distinct stage; sample sounds are not embedded in MIDI. Live synchronisation is deferred and requires measured cross-context timing. No backend, new dependencies or scheduled workflows proposed.

Offline delivery must also work from a local file without a web server: ES modules are currently testable source modules, not a claim that direct-file browser import works. Choose a verified classic-script build or equivalent offline packaging before the browser implementation.
