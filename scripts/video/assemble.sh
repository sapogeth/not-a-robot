#!/usr/bin/env bash
# Builds the combined video: YOUR real take, then your score vs the AI voices, then the AI results + call to action.
#
#   scripts/video/assemble.sh my-take.mp4 54 "Humanity Questionable" [start_seconds] [max_seconds]
#
# my-take.mp4   a screen recording of YOUR real interview on the live site (any size, with sound)
# 54            your real humanity score from your real run
# "..."         your real classification label from your real run
#
# Needs video/out/ai-takes-the-test.mp4 (run render.py first). Output: video/out/final.mp4
set -euo pipefail
cd "$(dirname "$0")/../.."
PY="${PY:-python3}"
TAKE="${1:?usage: assemble.sh my-take.mp4 SCORE \"LABEL\" [start] [max_seconds]}"
SCORE="${2:?your score}"; LABEL="${3:?your label}"; START="${4:-0}"; MAXS="${5:-22}"
AI=video/out/ai-takes-the-test.mp4
[ -f "$AI" ] || { echo "Missing $AI. Run: $PY scripts/video/render.py"; exit 1; }

# where the AI results begin (the montage scene) in the rendered video
TAIL_FROM=$($PY scripts/video/render.py --timeline | $PY -c "import json,sys; print(json.load(sys.stdin)['montage'][0])")

$PY scripts/video/card.py --score "$SCORE" --label "$LABEL" --out video/out/score-card.mp4

# 1. your take -> 1080x1920, 30 fps, loud and clear, with a small honest label (rendered as an image)
$PY scripts/video/label.py
ffmpeg -hide_banner -loglevel error -y -ss "$START" -t "$MAXS" -i "$TAKE" -i video/out/label.png \
  -filter_complex "[0:v]scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=0xf4f1e5,fps=30[v];[v][1:v]overlay=0:0[o]" \
  -map "[o]" -map 0:a -af "loudnorm=I=-14:TP=-1.5:LRA=9,aresample=48000" -c:v libx264 -pix_fmt yuv420p -crf 17 -c:a aac -ar 48000 -ac 2 video/out/part1.mp4

# 2. the AI results and call to action from the rendered video
ffmpeg -hide_banner -loglevel error -y -ss "$TAIL_FROM" -i "$AI" -c:v libx264 -pix_fmt yuv420p -crf 17 -c:a aac -ar 48000 -ac 2 video/out/part3.mp4
ffmpeg -hide_banner -loglevel error -y -i video/out/score-card.mp4 -c:v libx264 -pix_fmt yuv420p -crf 17 -c:a aac -ar 48000 -ac 2 video/out/part2.mp4

# 3. stitch
printf "file 'part1.mp4'\nfile 'part2.mp4'\nfile 'part3.mp4'\n" > video/out/list.txt
ffmpeg -hide_banner -loglevel error -y -f concat -safe 0 -i video/out/list.txt -c copy -movflags +faststart video/out/final.mp4
echo "wrote video/out/final.mp4 ($(ffprobe -v error -show_entries format=duration -of csv=p=0 video/out/final.mp4 | cut -d. -f1) s)"
