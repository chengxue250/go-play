# Kids Go Adventure

A zero-backend, child-friendly Go (Weiqi / Baduk) learning and playing web app — runs 100% in the browser:

1. **Go Quest Adventure (5 Chapters · 24 Progressive Levels)**: Learn liberties and first captures, master the 5 classic capture tactics (Double Atari, Ladder, Door, Net, Snapback), tell True vs. False Eyes, and solve interactive Life & Death judgment + board puzzles (Straight 3, Bent 3, Pyramid 4, Square 4, Straight 4, Bulky 5, Crossed 5, Wedge, Connect-and-Die).
2. **2-Player Local Match & Browser-Local KataGo AI**: Supports 9×9, 13×13, and 19×19 boards, Standard Area Scoring and Capture Go modes, powered by the open-source KataGo `b10c128` ONNX neural network running locally via WebGPU / WASM with live winrate and board analysis.

## Local Development & Build

```bash
npm install
npm test          # Run all Go rules, puzzle & KataGo unit tests
npm run dev       # Start local dev server (http://127.0.0.1:4173)
npm run build     # Build self-contained static dist/ (GitHub Pages)
npm run build:cf  # Build Cloudflare Pages dist/ (all files < 25 MiB)
```

## Open-Source Attribution

- Neural network weights based on [KataGo](https://github.com/lightvector/KataGo) (MIT License) official network `kata1-b10c128-s1141046784-d204142634` and its dynamic-shape ONNX conversion (MIT License).
