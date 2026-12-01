#!/usr/bin/env python3
"""Makes the 2.6 s "my score vs the AI" card for the combined video.

  python scripts/video/card.py --score 54 --label "Humanity Questionable" [--out video/out/score-card.mp4]

Use ONLY your real score from your real interview. The AI numbers come from data.json.
"""
import argparse, subprocess, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import render as R
from PIL import ImageDraw

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--score", type=int, required=True)
    ap.add_argument("--label", required=True)
    ap.add_argument("--out", default=str(R.ROOT / "video/out/score-card.mp4"))
    a = ap.parse_args()
    passed = a.score >= 65
    ai = [r["verdict"]["score"] for r in R.R]
    seq = R.ROOT / "video/frames/card"; seq.mkdir(parents=True, exist_ok=True)
    for f in seq.glob("*.png"): f.unlink()
    total = 2.6
    for i in range(int(total * R.FPS)):
        t = i / R.FPS
        img = R.PAPER_IMG.copy(); d = ImageDraw.Draw(img)
        R.masthead(d, "SCORE COMPARISON")
        R.box(d, 30, 230, 1050, 1000); R.label(d, 44, 238, "My humanity index")
        n = round(R.lerp(0, a.score, R.ease((t - 0.1) / 0.5)))
        R.text(d, (60, 280), f"{n}", R.TYPEB(330), R.INK); R.text(d, (60 + R.TYPEB(330).getlength(f"{n}") + 10, 500), "%", R.TYPEB(110), R.INK3)
        k = R.ease((t - 0.55) / 0.2)
        if k > 0:
            R.stamp(img, "VERIFIED HUMAN" if passed else "BOT SUSPECTED", R.GREEN if passed else R.RED, (540, 830), -6, 120,
                    scale=R.lerp(2.2, 1.0, k), alpha=0.92 * k, seed=51)
        d = ImageDraw.Draw(img)
        R.text(d, (540, 940), "CLASSIFICATION: " + a.label.upper(), R.CONDSB(44), R.INK2, "ma")
        R.box(d, 30, 1000, 1050, 1420); R.label(d, 44, 1008, "The AI voices, same test")
        R.text(d, (60, 1060), f"BEST: {max(ai)}%", R.TYPEB(110), R.INK)
        R.text(d, (60, 1200), f"AVERAGE: {round(sum(ai) / len(ai))}%", R.TYPEB(90), R.INK2)
        R.text(d, (60, 1320), f"{sum(1 for x in ai if x >= 65)} OF {len(ai)} PASSED", R.CONDSB(64), R.RED)
        R.text(d, (40, 1800), "MY SCORE: REAL INTERVIEW · AI SCORES: REAL TEST RUN, SAME FORMULA", R.CONDSB(30), R.INK3)
        img.save(seq / f"{i:05d}.png")
    sound = ["-f", "lavfi", "-i", "sine=f=58:d=0.5"]
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-framerate", str(R.FPS), "-i", str(seq / "%05d.png"), *sound,
                    "-filter_complex", "[1:a]afade=t=out:st=0.02:d=0.48,volume=1.6,adelay=600|600,apad=whole_dur=2.6[a]", "-map", "0:v", "-map", "[a]",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "17", "-c:a", "aac", "-ar", "48000", "-shortest", a.out], check=True)
    print("wrote", a.out)

if __name__ == "__main__":
    main()
