# PR #536 — browser verification

Tested revision: `1dc675dc1d8d3b6a48179cd28250c6777e0f5ef7`. Unpatched control: `4a2f72c46934a660353b4b0ec28253d2a28f3375`.

**Result: eight PR scenarios passed; two unpatched controls reproduced #535.**

## Environment and scope

- Chrome for Testing 151.0.7922.34 on Linux, new headless mode; Node 24.22.3.
- Real browser `getUserMedia`, `AudioContext`, `AudioWorklet`, capture, resampling,
  WAV upload and `AbortController` behavior. The recorder/worklet and console
  assets are served from the tested checkout.
- Chromium's file-backed virtual microphone plays `speech.wav` (synthesized
  speech, 48 kHz mono). The HTTP fixture verifies non-silent, 16-bit mono WAV
  uploads at 16 kHz.
- Session and transcription HTTP responses are controlled fixtures. This checks
  browser recording and the chat-switch race; a physical microphone, live Rust
  server and speech-recognition model were not used. It is not an ASR accuracy test.
- The delayed-permission case delays return of a **native** microphone stream;
  the stream's tracks must be ended after switching. Other cases use the native
  media functions without JavaScript microphone mocks.

## Cases

| Scenario | Result |
| --- | --- |
| New chat during pending transcription, auto-send on/off | No late submission or composer pollution; HTTP request cancelled |
| Same-chat transcription, auto-send on/off | Expected message submission or draft |
| New chat during recording | Previous capture cancelled; a new capture starts |
| History switch during transcription | Destination draft unchanged |
| Return to origin while starting a newer recording | Old capture cannot overwrite/reset the new one |
| Native microphone stream resolves after switch | Stream stopped; destination stays clean |
| Unpatched control, auto-send on | Original bug reproduced: transcript posted to `new-1` |
| Unpatched control, auto-send off | Original bug reproduced: transcript enters the new composer |

[Machine-readable results](results.json) include WAV sizes, peaks, cancellation
observations, submitted session IDs and raw WebAudio context-creation events.

## Browser captures

[Recording and fixed chat-switch flow](video/switch-during-transcription-true.webm)
· [Unpatched wrong-chat submission](video/unpatched-negative-control-true.webm)

Actual browser recording:

![Native browser recording](screenshots/recording-preview.png)

Fixed result — the destination draft is preserved:

![Destination draft remains unchanged](screenshots/switch-during-transcription-true.png)

Unpatched control — the delayed transcript is sent in the new chat:

![Unpatched wrong-chat result](screenshots/unpatched-negative-control-true.png)

## Reproduce

Check out the tested PR revision in a full clone of orangu, then in this evidence
folder install Playwright and its full Chromium browser:

```sh
npm install --no-save --no-package-lock playwright
npx playwright install chromium
ORANGU_REPO=/absolute/path/to/orangu node browser-test.cjs
```

The script binds its fixtures to loopback, uses fresh browser profiles and writes
`run-output/`. The fixed baseline revision above keeps the negative controls
reproducible even after the application changes. Dependencies and evidence belong
in this separate branch, outside the application's PR code diff.
