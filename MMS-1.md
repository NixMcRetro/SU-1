# McRetro Music Studio v1

Each app ships a local copy of sounds.js, studio.js and studio.css. Serve them under /projects/sb-1/, /projects/su-1/ and /projects/ek-1/ on one HTTPS origin or localhost. Standalone installs outside those routes skip the studio. Web Audio must be enabled for playback. Recording lookup uses the existing approved McRetro catalogue and requires network access.

## Storage and handoffs

The mms query parameter identifies a project in the browser's McRetro Music Studio IndexedDB database (version 1, projects store). The ID is local to this origin and browser profile. No project data is sent to a server. A navigation waits for the transaction to commit. Each commit compares the saved revision inside a read/write transaction. On conflict export a copy before reloading.

**Projects** lets you delete a saved project after confirming. Each project defaults to **Keep Indefinitely**. To expire one, choose 7, 30 or 90 days after its last edit. Opening a studio instrument clears expired copies from this browser. Clearing site data or browser storage eviction can also remove projects. Export a backup for anything you want to keep. Expiry stays local and never affects exported files.

**Try a Bird Jam** starts a new project each time. It picks 12 short recordings outside your current kit and builds a fresh beat with 24 hits over 32 steps at 96 to 120 BPM. **Keep New Jams** applies only to future jams. It defaults to keeping them indefinitely. Reopen a saved jam to hear the same sounds and beat.

The portable format is JSON. Supported fields are format "mms-1", version 1, name, master (0 to 100), optional pattern (SU-1 stepup-pattern v1) and optional keyboard (voice menu value, FM settings, main volume and backing level, each 0 to 1, loop and take). ID, updated timestamp and revision are local bookkeeping. Imports assign a new ID. Project files are limited to 2 MiB and takes to 4096 notes. Recordings and external banks are excluded. Custom external bank voices may fall back to classic tones. Load the bird keyboard to replay a bird take.

The pattern is the source of pad order, recording IDs and original/balanced profiles. SB-1 preserves row events and mixer settings on swaps. Randomising a partial bank retains programmed pads with no replacement. Populated MIDI rows and local samples are protected. SU-1's manual Open Bank still replaces tracks after confirmation.

EK-1 bundles the validation, sample loading and rendering modules from SU-1 in stepup/. The original performance export defaults remain unchanged. Live pad mode includes additional bird keys without adding MIDI events. The backing is a sample performance. Audible MIDI rows and local files need the manual export workflow. The loop includes natural tails and can run longer than the grid.

## Sound Labels

The shared sounds.js maps the permanent clip ID and number to the same name on each instrument. The labels describe sound shape and rhythm, with no speaker identification. The approved recording list still controls playback. Regenerate the table with .github/tools/sound-names.py in mcretro.net and copy it to all three apps together.

## Cross-Repository Test

Check out matching versions of SU-1, EK-1 and mcretro.net as siblings. With Python Playwright and Chromium installed, run `python SU-1/tests/studio.py`. Set CHROMIUM to use a system executable. The test serves the standalone SB-1 sampler, intercepts catalogue requests using the repository's approved MP3s and exercises both narrow and wide viewports. It checks for drift between the studio files.

When releasing, include sounds.js, studio.js and studio.css in both runtime manifests. EK-1 also requires all stepup/*.js scripts referenced by its index. Keep source archives and corresponding licence notices. Update the approved site pins and bundles from the tested releases together before deploying the SB-1 integration.


## SoundBorb Review

The [SoundBorb review handover](https://github.com/NixMcRetro/mcretro.net/blob/main/.github/tools/sound-review/README.md) in the site repository covers offline reviews, catalogue versions and how to apply SoundBorb-review.json across all three instruments. The review file is separate from saved music projects. Keep recording IDs and numbers unchanged.

## Releases

Every SB-1, SU-1 and EK-1 release is final. Use numeric versions such as 1.2.3. Publish the verified package as the latest release and use the same version on McRetro.net.
