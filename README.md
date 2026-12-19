# PR #536 — browser verification

**All eight PR scenarios passed in Chrome for Testing 151 on Linux (headless).**
Two checks against unpatched main reproduced the original wrong-chat bug.

Coverage includes auto-send on/off, normal transcription, switching chats or
history during recording and transcription, starting a newer recording, and a
microphone stream arriving after a chat switch. Late transcripts leave the new
chat untouched, and cancelled recordings release the microphone stream.

The tests use the PR's console assets and native browser recording APIs, with a
virtual microphone playing `speech.wav`. Uploads are checked for non-silent
16 kHz mono WAV audio. Session and transcription responses are controlled test
fixtures; a physical microphone, live Rust server and live speech-recognition
model were not tested.

[Full results](results.json) · [Fixed flow recording](video/switch-during-transcription-true.webm)
· [Original bug recording](video/unpatched-negative-control-true.webm)

## Screenshots

Recording in progress:

![Browser recording](screenshots/recording-preview.png)

After switching chats, the new draft stays unchanged:

![New draft preserved](screenshots/switch-during-transcription-true.png)

Without the fix, the transcript lands in the new chat:

![Original wrong-chat bug](screenshots/unpatched-negative-control-true.png)

## Run it yourself

Check out the tested PR revision in a full clone of orangu. From this evidence
folder, run:

```sh
npm install --no-save --no-package-lock playwright
npx playwright install chromium
ORANGU_REPO=/absolute/path/to/orangu node browser-test.cjs
```

Results go to `run-output/`. This evidence branch stays separate from the PR's
application changes.

- Tested PR: `1dc675dc1d8d3b6a48179cd28250c6777e0f5ef7`
- Unpatched control: `4a2f72c46934a660353b4b0ec28253d2a28f3375`
