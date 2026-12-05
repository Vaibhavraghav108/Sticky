#!/usr/bin/env bash
# Encodes the frames + voice from tools/capture-heart-video.js into the landing-page video files.
# Usage: tools/encode-heart-video.sh [frame folder, default shots/heart-video]
set -euo pipefail
cd "$(dirname "$0")/.."
src="${1:-shots/heart-video}"
dst="site/public/video"
mkdir -p "$dst"
[ -f "$src/frames.txt" ] && [ -f "$src/audio.wav" ] || { echo "run tools/capture-heart-video.js first" >&2; exit 1; }
# Variable frame timing -> constant 30 fps, 1280x720 (and 1920x1080), loudness-normalised voice.
for h in 720 1080; do
  ffmpeg -y -loglevel error -f concat -safe 0 -i "$src/frames.txt" -i "$src/audio.wav" \
    -vf "fps=30,scale=-2:$h:flags=lanczos,format=yuv420p" -c:v libx264 -preset slow -crf 23 -profile:v high -movflags +faststart \
    -af "loudnorm=I=-16:TP=-1.5:LRA=11" -c:a aac -b:a 128k -ar 48000 -shortest "$dst/sticky-heart-$h.mp4"
done
ffmpeg -y -loglevel error -i "$dst/sticky-heart-720.mp4" -c:v libvpx-vp9 -b:v 0 -crf 36 -row-mt 1 -c:a libopus -b:a 96k "$dst/sticky-heart-720.webm"
# Poster: a frame mid-lesson (flows and marks visible).
ffmpeg -y -loglevel error -ss 30 -i "$dst/sticky-heart-1080.mp4" -frames:v 1 -q:v 3 "$dst/sticky-heart-poster.jpg"
ls -la "$dst"
