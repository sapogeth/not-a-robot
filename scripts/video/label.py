#!/usr/bin/env python3
"""Writes video/out/label.png: the small honest tag shown over your real take."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import render as R
from PIL import Image, ImageDraw
img = Image.new("RGBA", (1080, 96), (0, 0, 0, 0)); d = ImageDraw.Draw(img)
d.rectangle([24, 16, 24 + 700, 80], fill=R.PAPER + (235,))
R.text(d, (44, 26), "REAL INTERVIEW · A HUMAN, ALLEGEDLY", R.CONDSB(40), R.BLUE)
img.save(R.ROOT / "video/out/label.png")
