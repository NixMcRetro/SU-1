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

## CI Coverage

Pull requests run the core browser profile: all three engines, desktop and mobile editor checks, automatic density at laptop sizes, one complete audio and export scenario per engine (desktop Chromium and Firefox, mobile WebKit), and matched EK-1 playback. All unit tests, fixture checks, and package verification remain enabled. The full profile also runs the tablet editor scenario, large desktop density checks, and both audio and export widths in every engine. Main pushes and manual workflow dispatches use the full profile; the local `npm run test:browser` command defaults to full. Use `SU1_BROWSER_PROFILE=core npm run test:browser` to reproduce the shorter pull request suite. Both profiles retain the same assertions for every executed scenario; a core run is not full release evidence.

## Release And Website Deployment

The Foundations workflow runs the exchange and browser jobs in parallel. Both must succeed for the exact candidate commit before any release or website update. Full browser profile success is required for the final main commit; a core pull request result alone is insufficient. The browser job creates the verified offline ZIP and checksum; a ZIP alone is not proof that both jobs passed. Owner approval is required before integrating or publishing. The owner approved initial website deployment of v0.9.0 with practical acceptance on the hosted instrument rather than a separate offline Mac session. Physical-device listening is not established by CI.

To publish an approved version, manually run Foundations on main with publish_version set to the exact package.json version (for example 0.9.0). Blank input runs verification only. Both full jobs must pass before the separate publication job can verify the downloaded archive and create the prerelease. Existing releases are never overwritten. McRetro.net should consume a pinned release, not a moving branch or a separate implementation. Verify the checksum before extracting, retain the previous pin for rollback, and validate the hosted instrument after deployment. Normal CI never publishes a release or deploys the website.
