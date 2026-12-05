#!/bin/sh
# Crops the feature-card media for the landing page into site/public/features/ (3:2, 720x480;
# stills also get a 1440x960 -lg.jpg for the enlarge dialog).
# Inputs: shots/features/*.png (tools/capture-feature-shots.js, 2400x1600 at 2x),
# the reader frame from SHOT_READER (see site/README.md), and the heart preview video.
set -e
cd "$(dirname "$0")/.."
in=shots/features
out=site/public/features
reader=${READER_FRAME:-shots/reader/reader-017.png}
video=site/public/video/sticky-heart-720.mp4
mkdir -p "$out"
# name x y w h in CSS px (the PNGs are 2x)
crop() {
  ffmpeg -loglevel error -y -i "$in/$1.png" -vf "crop=$(($4*2)):$(($5*2)):$(($2*2)):$(($3*2)),scale=720:480:flags=lanczos" -q:v 3 "$out/$1.jpg"
  ffmpeg -loglevel error -y -i "$in/$1.png" -vf "crop=$(($4*2)):$(($5*2)):$(($2*2)):$(($3*2)),scale=1440:960:flags=lanczos" -q:v 4 "$out/$1-lg.jpg"
}
crop select 190 60 1005 670
crop file 200 40 990 660
crop code 450 330 600 400
crop followup 180 125 1005 670
crop language 440 320 690 460
ffmpeg -loglevel error -y -i "$reader" -vf "crop=2120:1413:300:120,scale=720:480:flags=lanczos" -q:v 3 "$out/pdf.jpg"
ffmpeg -loglevel error -y -i "$reader" -vf "crop=2120:1413:300:120,scale=1440:960:flags=lanczos" -q:v 4 "$out/pdf-lg.jpg"
# Circle: the cursor draws round the heart diagram (muted loop).
ffmpeg -loglevel error -y -ss 3.9 -t 5.6 -i "$video" -an -vf "crop=720:480:560:170" -c:v libx264 -crf 26 -preset slow -pix_fmt yuv420p -movflags +faststart "$out/circle.mp4"
ffmpeg -loglevel error -y -ss 9 -i "$video" -frames:v 1 -vf "crop=720:480:560:170" -q:v 3 "$out/circle.jpg"
# Voice: a spoken stretch, with its audio (the card has a sound toggle).
ffmpeg -loglevel error -y -ss 25.6 -t 7.4 -i "$video" -vf "crop=840:560:440:160,scale=720:480" -c:v libx264 -crf 26 -preset slow -pix_fmt yuv420p -c:a aac -b:a 96k -af "afade=t=in:d=0.2,afade=t=out:st=7:d=0.4" -movflags +faststart "$out/voice.mp4"
ffmpeg -loglevel error -y -ss 27 -i "$video" -frames:v 1 -vf "crop=840:560:440:160,scale=720:480" -q:v 3 "$out/voice.jpg"
ls -la "$out"
