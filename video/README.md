# Record the Meltline demo

Run these commands from the project root with Node 24 and Google Chrome. The recorder has its own locked dependencies under `video/tools`. It leaves any old `video/node_modules` symlink alone.

The recorder pins patched versions of Sharp and tar for its current Transformers and ONNX Runtime dependencies. Recheck these overrides when upgrading Kokoro. Run `npm audit --prefix video/tools` and verify a fresh narration as well as the cached recording path.

```sh
ONNXRUNTIME_NODE_INSTALL_CUDA=skip npm ci --prefix video/tools
npm test --prefix video/tools
npm run build
npm run preview -- --port 4173 --strictPort
```

Kokoro uses the CPU runtime included in the package. The install flag skips the optional GPU download on Linux.

Keep that server running. In a second terminal, rehearse all nine chapters against the production build. The rehearsal checks the July 13 school loss, the largest gap to hindsight and the July 14 timer win. It uses browser screenshots in memory and writes no takes. The installed app must report that its replay is available offline.

```sh
node video/record.mjs --dry-run http://127.0.0.1:4173/meltline/
```

For a new recording, run the same command without `--dry-run`. Use `--gallery` for nine gallery screenshots only. The last two include the simulated school evaluation and the separate cooling-meter comparison.

```sh
node video/record.mjs http://127.0.0.1:4173/meltline/
```

The first recording downloads the Kokoro ONNX model if it is missing. To prepare audio in advance, run `node video/voice.mjs`. Kokoro generates a synthetic narration locally and caches the WAV files by voice and script. Each take uses its own copy. The district scene uses OpenStreetMap footprints and OpenFreeMap tiles, with a local map fallback.

## Take safety

1. A fresh browser verifies the controls, replay, school numbers, map, district settings and chapter sequence. Changing a key result deliberately fails the rehearsal so the narration can be checked.
2. Only a passing rehearsal creates a unique `video/out/takes/pending-…` directory. An exception preserves this directory for diagnosis. No prior take, frame folder or upload is cleared.
3. A second browser records the same build. FFmpeg encodes and decodes the video and audio before the directory becomes `take-…`. The terminal prints the final folder. A gallery-only take contains just `shots/`.

Each completed video take contains `meltline-demo.mp4` (1080p, English narration and visible captions), matching `meltline-demo.srt`, `sheet.jpg`, `shots/`, the timing manifest, voice files and frame sources. Review the assembled video and check the event’s duration limit before submitting. Nothing uploads automatically.

Run `npm test --prefix video/tools` for the isolated preservation, failed promotion, timing and mix tests. The older standalone mixer now runs as part of the recorder so its output always belongs to the new take.
