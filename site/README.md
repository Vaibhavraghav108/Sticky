# Sticky landing page

Source for [sticky.chinmaysingh.me](https://sticky.chinmaysingh.me): Vite, React, TypeScript, Tailwind CSS v4, shadcn/ui (Radix), Motion and lucide icons. Light theme only. Mobile-first; checked at 390 px and 1280 px.

This folder has its own `package.json` and `node_modules`; the app's "plain ES modules, no framework" rule covers the Electron renderer, not this site.

```bash
cd site
npm install
npm run dev       # local preview
npm run build     # type-check and build to dist/
npm run deploy    # build and publish to Cloudflare Pages project "sticky" (needs `wrangler login`)
```

## Layout

| Path | What |
| --- | --- |
| `src/content.ts` | All page copy, FAQ, transcript and credits. Keep claims in sync with the app README and docs. |
| `src/components/sections.tsx` | Page sections (hero, how it works, explore, pace, privacy, FAQ, early access, footer). |
| `src/components/preview-player.tsx` | Hero video: muted autoplay while visible, sound toggle, expand dialog with Video and Transcript tabs. |
| `src/components/brand.tsx`, `section.tsx`, `site-header.tsx` | Reusable mark, marker underline, section wrapper, header with mobile Sheet. |
| `src/components/ui/` | shadcn/ui components (generated; edit sparingly). |
| `design/` | Design spec, mockup and storyboard (written by Codex before the build). |
| `video/heart.svg` | Heart diagram used in the video: ZooFari, CC BY-SA 3.0, Wikimedia Commons. Credit stays in the footer. |
| `public/video/` | Encoded preview video, poster and captions. |

## Remake the preview video

The video is the real renderer, recorded on macOS, playing a scripted Circle lesson over a search-results page, with Sticky's local Kokoro voice (turn on Settings → Voice in the app once so the model is downloaded).

```bash
env -u ELECTRON_RUN_AS_NODE npx electron tools/capture-heart-video.js   # from the repo root; frames + audio.wav in shots/heart-video/
tools/encode-heart-video.sh                                            # mp4 (720p, 1080p), webm, poster
```

After re-recording, update speech timings in `public/video/sticky-heart.vtt` and `transcript` in `src/content.ts`.

## Remake the feature-card media

Each feature card shows a real capture (`public/features/`): five stills from the renderer with canned content, one PDF-reader frame, and two clips cut from the preview video (encode the video first).

```bash
env -u ELECTRON_RUN_AS_NODE npx electron tools/capture-feature-shots.js   # select, file, code, followup, language → shots/features/
SHOT_DIR=shots/reader SHOT_READER=shots/sample.pdf SHOT_READER_SCRIPT=reader/demo-lines.txt npm run shot   # stop it once the board is drawn; uses reader-017.png
tools/encode-feature-shots.sh                                              # 720x480 card images (+ 1440x960 -lg.jpg for the enlarge dialog), circle.mp4, voice.mp4
```

Crops are set per shot in `tools/encode-feature-shots.sh`. If a capture moves, adjust its crop there.
