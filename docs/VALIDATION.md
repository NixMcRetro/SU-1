# StepUp SU-1 - Validation and Offline Use

The development package is an exact Git archive of the tested source tree, including its GPLv3 licence, runtime, documentation and tests. Extract it and open index.html. No npm installation is needed for the instrument itself. The adjacent SHA-256 file verifies the downloaded archive (macOS: shasum -a 256 -c SU-1-offline.zip.sha256).

## Practical Checks

1. Open the example and Play, Pause, Resume and Stop. Confirm the playhead moves and notes stop promptly.
2. Add a local audio file via OPEN AUDIO; verify populated-track confirmation, audio playback and save/reopen with the matching audio. The JSON does not contain audio bytes.
3. Export a SoundBorb bank and load it using OPEN BANK. Check slot order, permanent numbers and audible sample steps. Network required; direct-file CORS may block remote files. Balanced requires available matching metadata. Never substitute an excluded or unavailable recording.
4. Export a MIDI pattern and open it in a MIDI player. Samples are not embedded; MIDI preview tones are not General MIDI. Shared active channels and overlapping same-pitch notes require correction.
5. On a narrow screen, scroll the matrix horizontally and check that track labels and controls remain usable.
6. If the voice limit warning appears, reduce overlapping notes or long sample tails. Steps and mixer/timing controls remain editable during playback or pause; check that the audio clock continues, changes reach subsequent hits, and tails are not cut. Stop before replacing patterns or loading audio.

Automated tests cover browser engines on Linux, not physical Safari/iOS hardware. The dense-loop peak test measures analyser sample peak, not true peak or calibrated loudness. Live SoundBorb network delivery is a separate validation gate; mocked bank fixtures prove logic and audio rendering, not the production server.
