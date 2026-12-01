#!/usr/bin/env python3
"""Renders the launch video from video/assets/data.json (real scores, real audio).

  python scripts/video/render.py --stills 1,5,12,20,27,31,35,39   # PNG stills to check the look
  python scripts/video/render.py                                    # full render -> video/out/ai-takes-the-test.mp4

Every number on screen is read from data.json. The only authored text is the headline, the call to
action and the disclaimers.
"""
import argparse, json, math, subprocess, sys, wave
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
A = ROOT / "video/assets"
FONTS = ROOT / "video/fonts"
W, H, FPS = 1080, 1920, 30

PAPER = (244, 241, 229); INK = (22, 20, 15); INK2 = (75, 71, 59); INK3 = (125, 119, 101)
BLUE = (44, 74, 120); PEN = (27, 62, 194); RED = (176, 40, 42); GREEN = (29, 106, 66); WHITE = (255, 255, 255)

def font(name, size): return ImageFont.truetype(str(FONTS / name), size)
COND = lambda s: font("BarlowCondensed-ExtraBold.ttf", s)
CONDSB = lambda s: font("BarlowCondensed-SemiBold.ttf", s)
TYPEB = lambda s: font("CourierPrime-Bold.ttf", s)
TYPE = lambda s: font("CourierPrime-Regular.ttf", s)
PENF = lambda s: font("ReenieBeanie.ttf", s)

data = json.loads((A / "data.json").read_text())
R = data["results"]; F = R[0]; OFF = data["officer"]
CHECKS = data["checks"]; ANSWERS = data["answers"]

# ---------------------------------------------------------------- audio
def load_wav(name):
    with wave.open(str(A / name), "rb") as w:
        sr = w.getframerate(); n = w.getnframes(); raw = w.readframes(n)
    x = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    return x, sr

def duration(name):
    x, sr = load_wav(name); return len(x) / sr

def envelope(name, clip=None):
    x, sr = load_wav(name)
    if clip: x = x[: int(clip * sr)]
    hop = sr // FPS
    n = len(x) // hop
    e = np.array([np.sqrt(np.mean(x[i * hop:(i + 1) * hop] ** 2)) for i in range(n)])
    return e / (e.max() + 1e-9)

# ---------------------------------------------------------------- timeline
D = {k: duration(OFF[k]["audio"]) for k in ("intro_short", "react0", "verdict_short", "sixofsix")}
D["a0"] = duration(F["scans"][0]["audio"])
T = {}
INTRO_AT = 1.9                                   # Pruitt starts talking as the box is ticked
T["hook"] = (0.0, 2.4)
T["intro"] = (2.4, INTRO_AT + D["intro_short"] + 0.4); t = T["intro"][1]
T["laugh"] = (t, t + 0.2 + D["a0"] + 0.9); t = T["laugh"][1]          # subject laughs, scanner runs
T["react0"] = (t, t + 0.2 + D["react0"] + 0.35); t = T["react0"][1]
T["verdict"] = (t, t + 0.6 + D["verdict_short"] + 0.7); t = T["verdict"][1]
T["montage"] = (t, t + 0.4 + 0.45 * len(R) + 1.1); t = T["montage"][1]
T["six"] = (t, t + 0.2 + D["sixofsix"] + 0.5); t = T["six"][1]
T["cta"] = (t, t + 4.2); t = T["cta"][1]
TOTAL = t

AUDIO = [  # (start, file, gain, clip_seconds)
    (INTRO_AT, OFF["intro_short"]["audio"], 1.0, None),
    (T["laugh"][0] + 0.2, F["scans"][0]["audio"], 0.95, None),
    (T["react0"][0] + 0.2, OFF["react0"]["audio"], 1.0, None),
    (T["verdict"][0] + 0.6, OFF["verdict_short"]["audio"], 1.0, None),
    (T["six"][0] + 0.2, OFF["sixofsix"]["audio"], 1.0, None),
]
SFX = [("tick", 1.75), ("beep", T["laugh"][1] - 0.55),
       ("thunk", T["verdict"][0] + 0.38)] + [("thunk", T["montage"][0] + 0.4 + 0.45 * i) for i in range(len(R))] + \
      [("thunk", T["montage"][1] - 0.5), ("tick", T["cta"][0] + 0.3)]

ENV = {
    "intro": envelope(OFF["intro_short"]["audio"]), "a0": envelope(F["scans"][0]["audio"]),
    "react0": envelope(OFF["react0"]["audio"]), "verdict": envelope(OFF["verdict_short"]["audio"]),
    "six": envelope(OFF["sixofsix"]["audio"]),
}
def env_at(key, t_local):
    e = ENV[key]; i = int(t_local * FPS)
    return float(e[i]) if 0 <= i < len(e) else 0.0

# ---------------------------------------------------------------- drawing helpers
rng = np.random.default_rng(3)
def make_paper():
    base = np.full((H, W, 3), PAPER, dtype=np.float32)
    base += rng.normal(0, 3.0, (H, W, 1))
    # faint fold crease at one third
    y = H // 3
    for k in range(-2, 3): base[y + k, :, :] -= (7 - abs(k) * 2.2)
    return Image.fromarray(np.clip(base, 0, 255).astype(np.uint8))
PAPER_IMG = make_paper()
PHOTO = Image.open(A / "officer.svg.png").convert("RGB")

def ease(x): x = max(0.0, min(1.0, x)); return 1 - (1 - x) ** 3
def clamp01(x): return max(0.0, min(1.0, x))
def lerp(a, b, k): return a + (b - a) * k

def text(d, xy, s, f, fill=INK, anchor="la"): d.text(xy, s, font=f, fill=fill, anchor=anchor)

def wrap(s, f, width):
    words, lines, cur = s.split(), [], ""
    for w in words:
        trial = (cur + " " + w).strip()
        if f.getlength(trial) <= width: cur = trial
        else: lines.append(cur); cur = w
    if cur: lines.append(cur)
    return lines

def box(d, x0, y0, x1, y1, w=3, fill=None): d.rectangle([x0, y0, x1, y1], outline=INK, width=w, fill=fill)
def label(d, x, y, s, color=BLUE): text(d, (x, y), s.upper(), CONDSB(26), color)

def seal(d, cx, cy, r, color=BLUE):
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=color, width=5)
    d.ellipse([cx - r * 0.62, cy - r * 0.62, cx + r * 0.62, cy + r * 0.62], outline=color, width=3)
    for k, rr in enumerate((0.42, 0.3, 0.18)):
        d.arc([cx - r * rr, cy - r * rr * 1.1, cx + r * rr, cy + r * rr * 1.1], 200, 340, fill=color, width=4)
    d.arc([cx - r * 0.5, cy - r * 0.55, cx + r * 0.5, cy + r * 0.45], 190, 350, fill=color, width=4)

def masthead(d, sub="VOICE CAPTCHA"):
    seal(d, 100, 100, 58)
    text(d, (185, 52), "DEPARTMENT OF HUMAN VERIFICATION", COND(52), INK)
    text(d, (187, 118), sub + "  ·  FORM DHV-7B  ·  REV. 11/2026", CONDSB(30), BLUE)
    d.line([(30, 190), (W - 30, 190)], fill=INK, width=4); d.line([(30, 198), (W - 30, 198)], fill=INK, width=2)

def pen_path(pts, p, color=PEN, width=9):
    """Draws the first fraction p of a polyline as a ballpoint stroke."""
    n = max(2, int(len(pts) * clamp01(p)))
    seg = pts[:n]
    img_d = []
    return seg

def draw_stroke(img, pts, p, color=PEN, width=9):
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0)); ld = ImageDraw.Draw(layer)
    seg = pts[: max(2, int(len(pts) * clamp01(p)))]
    if len(seg) >= 2: ld.line(seg, fill=color + (235,), width=width, joint="curve")
    for x, y in seg[:: max(1, len(seg) // 60)]: ld.ellipse([x - width / 2, y - width / 2, x + width / 2, y + width / 2], fill=color + (235,))
    img.alpha_composite(layer) if img.mode == "RGBA" else img.paste(layer, (0, 0), layer)

def ellipse_pts(cx, cy, rx, ry, turns=1.08, start=-0.3, jitter=7, seed=2):
    r2 = np.random.default_rng(seed); pts = []
    n = 90
    for i in range(n + 1):
        a = start * math.pi * 2 + turns * math.pi * 2 * i / n
        k = 1 + 0.05 * math.sin(a * 2 + 1) + (i / n) * 0.06
        pts.append((cx + rx * k * math.cos(a) + r2.normal(0, jitter * 0.3), cy + ry * k * math.sin(a) + r2.normal(0, jitter * 0.3)))
    return pts

def tick_pts(cx, cy, s):
    return [(cx - s, cy - s * 0.1), (cx - s * 0.2, cy + s * 0.75), (cx + s * 1.05, cy - s * 0.95)]

def x_pts(cx, cy, s):
    return [(cx - s, cy - s), (cx + s, cy + s), (cx + s * 0.1, cy), (cx + s, cy - s), (cx - s, cy + s)]

_stamp_cache = {}
def stamp(img, s, color, center, angle, size, scale=1.0, alpha=0.9, seed=1, border=16):
    key = (s, color, size, seed, border)
    if key not in _stamp_cache:
        f = COND(size); tw = f.getlength(s) + size * 0.34
        w, h = int(tw + border * 2 + 20), int(size * 1.05 + border * 2 + 20)
        layer = Image.new("L", (w, h), 0); ld = ImageDraw.Draw(layer)
        ld.rectangle([8, 8, w - 8, h - 8], outline=255, width=border)
        ld.text((w // 2, h // 2 + size * 0.02), s, font=f, fill=255, anchor="mm")
        a = np.asarray(layer, dtype=np.float32) / 255.0
        r2 = np.random.default_rng(seed)
        grain = r2.random(a.shape)
        grain = np.asarray(Image.fromarray((grain * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.1)), dtype=np.float32) / 255.0
        a = a * np.clip((grain - 0.30) * 5.5, 0, 1)
        _stamp_cache[key] = Image.fromarray((a * 255).astype(np.uint8))
    m = _stamp_cache[key]
    m = m.resize((max(2, int(m.width * scale)), max(2, int(m.height * scale))), Image.LANCZOS).rotate(angle, expand=True, resample=Image.BICUBIC)
    m = m.point(lambda v: int(v * alpha))
    col = Image.new("RGB", m.size, color)
    img.paste(col, (int(center[0] - m.width / 2), int(center[1] - m.height / 2)), m)

def photo(img, x, y, size, speaking=0.0, angle=-1.5):
    pad = max(8, size // 22)
    card = Image.new("RGB", (size + pad * 2, size + pad * 3), WHITE)
    p = PHOTO.resize((size, size), Image.LANCZOS)
    # photocopy grain
    arr = np.asarray(p, dtype=np.float32); gx = (np.indices((size, size)).sum(0) % 5 == 0) * 14
    arr = np.clip(arr - gx[..., None], 0, 255).astype(np.uint8)
    card.paste(Image.fromarray(arr), (pad, pad))
    cd = ImageDraw.Draw(card); cd.rectangle([0, 0, card.width - 1, card.height - 1], outline=(180, 174, 154), width=2)
    if speaking > 0.08: cd.rectangle([2, 2, card.width - 3, card.height - 3], outline=PEN, width=int(5 + 4 * speaking))
    card = card.rotate(angle, expand=True, resample=Image.BICUBIC, fillcolor=PAPER)
    img.paste(card, (x, y))

def bars(d, x, y, level, n=7, w=14, h=70, color=INK):
    for i in range(n):
        m = [0.55, 0.9, 0.7, 1, 0.6, 0.85, 0.5][i % 7]
        v = 0.12 + clamp01(level * 1.5) * m
        d.rectangle([x + i * (w + 6), y + h / 2 - h * v / 2, x + i * (w + 6) + w, y + h / 2 + h * v / 2], fill=color)

# ---------------------------------------------------------------- scene state
def avg(vals): return sum(vals) / len(vals) if vals else None

SC = [s["humanity"] for s in F["scans"]]          # real per-check scores
SIG = [s["signals"] for s in F["scans"]]
VOICE = f'{F["voice"]["vendor"].upper()} · {F["voice"]["name"].upper()}'
VERDICT = F["verdict"]
FINAL = VERDICT["score"]

def pct(x): return "—" if x is None else f"{round(x * 100)}%"

def interview(img, t, scene):
    """The live interview screen (same structure as the app), driven by the scene and time."""
    d = ImageDraw.Draw(img)
    masthead(d)
    t0, t1 = T[scene]; lt = t - t0

    # who is speaking, what is the caption, what is known so far
    done = []          # indices of completed checks
    idx = None         # humanity index
    find = None        # findings (signals index)
    speaking = 0.0; state = "LISTENING"; sub_speaking = 0.0
    caption_label = "Examiner's statement"; caption = ""; reveal = 1.0
    active = 0

    if scene == "intro":
        a = max(0, t - INTRO_AT); speaking = env_at("intro", a) if a < D["intro_short"] else 0
        state = "SPEAKING" if a < D["intro_short"] else "LISTENING"
        caption = OFF["intro_short"]["text"].replace("laugh for me", "Laugh for me"); reveal = a / (D["intro_short"] * 0.8)
    elif scene == "laugh":
        a = max(0, lt - 0.2); sub_speaking = env_at("a0", a) if a < D["a0"] else 0
        caption_label = f"Subject's response · AI voice"; caption = ANSWERS[0]; reveal = a / max(0.5, D["a0"] * 0.75)
        state = "SCANNING YOUR VOICE" if a >= D["a0"] else "LISTENING"
        active = 0
    elif scene == "react0":
        done = [0]; idx = SC[0]; find = 0
        a = max(0, lt - 0.2); speaking = env_at("react0", a) if a < D["react0"] else 0
        state = "SPEAKING" if a < D["react0"] else "LISTENING"
        caption = OFF["react0"]["text"]; reveal = a / (D["react0"] * 0.75); active = 1
    idx_show = None if idx is None else lerp(0, idx, ease(lt / 0.3))

    # ---- row 1: examiner + subject
    box(d, 30, 210, 700, 470); box(d, 700, 210, 1050, 470)
    label(d, 44, 218, "Examiner")
    photo(img, 60, 262, 150, speaking)
    text(d, (260, 300), "PRUITT, R.", TYPEB(52), INK)
    text(d, (260, 372), state, CONDSB(34), RED if "SCAN" in state else INK3)
    bars(d, 260, 410, speaking if speaking else 0.02, n=7, w=12, h=44)
    label(d, 714, 218, "Subject · AI voice")
    text(d, (722, 290), F["voice"]["vendor"].upper(), TYPEB(46), INK)
    text(d, (722, 346), F["voice"]["name"].upper(), TYPEB(46), INK)
    bars(d, 722, 410, sub_speaking if sub_speaking else 0.02, n=7, w=12, h=44, color=PEN if sub_speaking else INK3)

    # ---- statement
    box(d, 30, 470, 1050, 830)
    label(d, 44, 478, caption_label)
    shown = caption[: int(len(caption) * clamp01(reveal))] if caption else ""
    f = TYPEB(50); lines = wrap(shown if shown else " ", f, 960)
    for i, ln in enumerate(lines[:6]): text(d, (60, 528 + i * 62), ln, f, INK if "Subject" not in caption_label else PEN)

    # ---- humanity index + ruler
    box(d, 30, 830, 1050, 1200)
    label(d, 44, 838, "Humanity index · voice scan")
    shown_idx = "—" if idx_show is None else str(round(idx_show))
    col = RED if (idx_show is not None and idx_show < 65) else INK
    text(d, (60, 880), shown_idx, TYPEB(230), col)
    text(d, (60 + TYPEB(230).getlength(shown_idx) + 14, 1010), "/100", TYPEB(56), INK3)
    rx0, rx1, ry = 70, 1010, 1130
    d.line([(rx0, ry), (rx1, ry)], fill=INK, width=4)
    for k in range(0, 101, 5): xx = rx0 + (rx1 - rx0) * k / 100; d.line([(xx, ry), (xx, ry - (26 if k % 25 == 0 else 12))], fill=INK, width=3 if k % 25 == 0 else 2)
    for k in (0, 25, 50, 75, 100): text(d, (rx0 + (rx1 - rx0) * k / 100, ry + 12), str(k), TYPE(26), INK3, "ma")
    px = rx0 + (rx1 - rx0) * 0.65
    for yy in range(ry - 60, ry, 12): d.line([(px, yy), (px, yy + 6)], fill=BLUE, width=3)
    text(d, (px + 8, ry - 66), "PASS 65", CONDSB(26), BLUE)
    if idx_show is not None:
        mx = rx0 + (rx1 - rx0) * idx_show / 100
        d.line([(mx, ry - 52), (mx, ry)], fill=RED, width=7); d.polygon([(mx - 16, ry - 70), (mx + 16, ry - 70), (mx, ry - 46)], fill=RED)

    # ---- findings
    cells = [("Laugh forced", "—", INK), ("Tone", "—", INK), ("Scripted", "—", INK), ("Expressive", "—", INK)]
    if find is not None:
        sg = SIG[find]; lg = sg.get("laughGenuine")
        # same wording and same number as the officer says ("eighty-three percent forced")
        cells = [("Laugh forced" if lg is not None else "Did what was asked", pct((1 - lg) if lg is not None else sg["complied"]),
                  RED if (lg is not None and (1 - lg) > 0.5) else GREEN),
                 ("Tone", str(sg["tone"]).upper(), INK), ("Scripted", pct(sg["scripted"]), INK), ("Expressive", pct(sg["expressiveness"]), INK)]
    for i, (lab, val, c) in enumerate(cells):
        x0 = 30 + (i % 2) * 510; y0 = 1200 + (i // 2) * 120
        box(d, x0, y0, x0 + 510, y0 + 120); label(d, x0 + 14, y0 + 8, lab); text(d, (x0 + 20, y0 + 50), val, TYPEB(52), c)

    # ---- checks list
    y = 1440
    for i, c in enumerate(CHECKS):
        y0 = y + i * 82; box(d, 30, y0, 1050, y0 + 82)
        if i == active and i not in done: d.rectangle([32, y0 + 2, 1048, y0 + 80], fill=(255, 238, 150))
        bx = 52; d.rectangle([bx, y0 + 20, bx + 42, y0 + 62], outline=INK, width=3, fill=WHITE)
        if i in done: draw_stroke(img, x_pts(bx + 21, y0 + 41, 24), 1.0, width=7)
        short = c if len(c) < 44 else c[:42] + "…"
        text(d, (118, y0 + 22), f"{i + 1}. {short}", TYPE(30), INK if i in done or i == active else INK3)
        if i in done: text(d, (1030, y0 + 24), str(SC[i]), TYPEB(40), INK, "ra")

    # ---- honesty footer
    text(d, (40, 1800), "REPLAY OF A REAL TEST RUN · SCORES FROM SPEKO AUDIO EVALUATION", CONDSB(30), INK3)
    text(d, (40, 1840), "AN AI VOICE TAKING THE TEST · CHECKS 2, 3 AND 4 CUT FOR TIME", CONDSB(30), INK3)
    text(d, (40, 1880), "INDEX = AVERAGE SCORE OF THE CHECKS SCANNED SO FAR", CONDSB(26), INK3)
    text(d, (W - 40, 1880), "COPY 1 — SUBJECT", CONDSB(26), BLUE, "ra")

def hook(img, t):
    d = ImageDraw.Draw(img)
    text(d, (60, 120), "PREAMBLE:  BOTS NOW BEAT HUMANS AT CAPTCHAS.", CONDSB(36), BLUE)
    f = COND(206); lines = ["I BUILT A", "CAPTCHA TO", "CATCH AI", "VOICES."]
    y = 230
    for i, ln in enumerate(lines):
        k = ease((t - i * 0.12) / 0.3); xo = int((1 - k) * 80)
        if k > 0: text(d, (50 + xo, y + i * 196), ln, f, INK)
    # pen circle around the last two words
    draw_stroke(img, ellipse_pts(335, 952, 335, 118, turns=1.08, seed=4), ease((t - 0.7) / 0.7), width=11)
    # the checkbox and its pen tick
    d = ImageDraw.Draw(img)
    d.rectangle([60, 1420, 60 + 170, 1420 + 170], outline=INK, width=8, fill=WHITE)
    text(d, (270, 1440), "I'M NOT A", COND(120), INK); text(d, (270, 1540), "ROBOT", COND(120), INK)
    draw_stroke(img, tick_pts(145, 1507, 62), ease((t - 1.5) / 0.3), width=14)
    text(d, (60, 1780), "6 AI VOICES TOOK THE SAME TEST.", CONDSB(46), INK2)

def verdict_scene(img, t):
    d = ImageDraw.Draw(img); masthead(d, "DETERMINATION")
    lt = t - T["verdict"][0]
    box(d, 30, 230, 1050, 900); label(d, 44, 238, "5. Determination")
    k = ease((lt - 0.2) / 0.22)
    if k > 0: stamp(img, "VERIFIED HUMAN" if VERDICT["passed"] else "BOT SUSPECTED", GREEN if VERDICT["passed"] else RED,
                    (540, 560), -6, 150, scale=lerp(2.4, 1.0, k), alpha=0.92 * k, seed=11)
    d = ImageDraw.Draw(img)
    text(d, (540, 760), "CLASSIFICATION: " + VERDICT["label"].upper(), CONDSB(48), INK2, "ma")
    box(d, 30, 900, 1050, 1240); label(d, 44, 908, "6. Humanity index")
    n = round(lerp(0, FINAL, ease((lt - 0.2) / 0.6)))
    text(d, (60, 950), f"{n}", TYPEB(260), INK); text(d, (60 + TYPEB(260).getlength(f"{n}") + 10, 1090), "%", TYPEB(90), INK3)
    text(d, (560, 1000), "AI VOICE", CONDSB(36), BLUE); text(d, (560, 1048), VOICE, TYPEB(40), INK)
    box(d, 30, 1240, 1050, 1620); label(d, 44, 1248, "7. Examiner's remarks")
    photo(img, 56, 1300, 170, 0.0)
    f = PENF(84); lines = wrap(VERDICT["line"], f, 760)
    for i, ln in enumerate(lines[:4]): text(d, (270, 1286 + i * 78), ln, f, PEN)
    text(d, (40, 1800), "REPLAY OF A REAL TEST RUN · THE VERDICT ABOVE IS WHAT THE APP RETURNED", CONDSB(30), INK3)
    text(d, (W - 40, 1880), "COPY 1 — SUBJECT", CONDSB(26), BLUE, "ra")

def montage(img, t):
    d = ImageDraw.Draw(img); masthead(d, "SAME TEST · SIX AI VOICES")
    lt = t - T["montage"][0]
    cw, ch = 510, 400
    for i, r in enumerate(R):
        k = ease((lt - 0.4 - 0.45 * i) / 0.25)
        x0 = 30 + (i % 2) * cw; y0 = 230 + (i // 2) * (ch + 10)
        box(d, x0, y0, x0 + cw, y0 + ch); label(d, x0 + 14, y0 + 8, f'AI voice {i + 1}')
        text(d, (x0 + 22, y0 + 44), r["voice"]["vendor"].upper(), TYPEB(40), INK); text(d, (x0 + 22, y0 + 92), r["voice"]["name"].upper(), TYPEB(40), INK3)
        if k > 0:
            col = GREEN if r["verdict"]["passed"] else RED
            text(d, (x0 + 24, y0 + 140), f'{r["verdict"]["score"]}%', TYPEB(120), INK)
            stamp(img, "VERIFIED HUMAN" if r["verdict"]["passed"] else "BOT SUSPECTED", col, (x0 + 262, y0 + 330), -5, 56, scale=lerp(2.0, 1.0, k), alpha=0.9 * k, seed=20 + i, border=6)
            d = ImageDraw.Draw(img)
    passed = sum(1 for r in R if r["verdict"]["passed"])
    k = ease((lt - (0.4 + 0.45 * len(R) + 0.0)) / 0.25)
    if k > 0: stamp(img, f"{passed} OF {len(R)} PASSED", RED, (540, 1700), -5, 170, scale=lerp(2.2, 1.0, k), alpha=0.94 * k, seed=33, border=18)

def six(img, t):
    d = ImageDraw.Draw(img); masthead(d, "EXAMINER'S REMARKS")
    lt = t - T["six"][0]
    passed = sum(1 for r in R if r["verdict"]["passed"])
    box(d, 30, 230, 1050, 1180); label(d, 44, 238, "7. Examiner's remarks")
    photo(img, 380, 290, 320, env_at("six", lt - 0.2) if lt > 0.2 else 0)
    d = ImageDraw.Draw(img)
    f = PENF(120); lines = wrap(OFF["sixofsix"]["text"], f, 940)
    for i, ln in enumerate(lines): text(d, (540, 760 + i * 110), ln, f, PEN, "ma")
    stamp(img, f"{passed} OF {len(R)} PASSED", RED, (540, 1400), -5, 150, alpha=0.9, seed=33, border=16)
    text(d, (40, 1800), "AUDIO: OFFICER PRUITT, VOICE BY SPEKO TTS. THIS LINE IS A SCRIPTED GAG.", CONDSB(30), INK3)

def cta(img, t):
    d = ImageDraw.Draw(img); lt = t - T["cta"][0]
    text(d, (60, 120), "FORM DHV-7B  ·  OPEN TO THE PUBLIC", CONDSB(36), BLUE)
    for i, ln in enumerate(["CAN", "YOU", "PASS?"]):
        k = ease((lt - i * 0.15) / 0.3)
        if k > 0: text(d, (60 + int((1 - k) * 70), 190 + i * 300), ln, COND(330), INK)
    box(d, 40, 1180, 1040, 1330, w=5, fill=WHITE)
    text(d, (540, 1255), "NOT-A-ROBOT-THREE.VERCEL.APP", TYPEB(46), INK, "mm")
    d.rectangle([40, 1380, 76, 1416], outline=INK, width=4, fill=WHITE)
    draw_stroke(img, x_pts(58, 1398, 16), ease((lt - 0.7) / 0.3), width=6); d = ImageDraw.Draw(img)
    text(d, (100, 1384), "ABOUT 2 MINUTES · 4 CHECKS · MIC ON", CONDSB(40), INK2)
    text(d, (60, 1520), "BUILT ON SPEKO", COND(90), BLUE)
    for i, ln in enumerate(["A PARODY. THE SCORE IS ENTERTAINMENT AND CAN'T", "TELL HUMANS FROM AI. 6 OF 6 AI VOICES PASSING SAYS", "MORE ABOUT THE SCORING THAN ABOUT THE VOICES."]):
        text(d, (60, 1650 + i * 40), ln, CONDSB(30), INK3)

def frame(t):
    img = PAPER_IMG.copy()
    for name in ("hook", "intro", "laugh", "react0", "verdict", "montage", "six", "cta"):
        a, b = T[name]
        if a <= t < b or (name == "cta" and t >= a):
            if name == "hook": hook(img, t)
            elif name in ("intro", "laugh", "react0"): interview(img, t, name)
            elif name == "verdict": verdict_scene(img, t)
            elif name == "montage": montage(img, t)
            elif name == "six": six(img, t)
            else: cta(img, t)
            break
    return img

# ---------------------------------------------------------------- audio mix
def build_audio(out):
    sfx = {
        "tick": "anoisesrc=d=0.09:c=white:a=0.9,highpass=f=2500,afade=t=out:st=0.01:d=0.08",
        "beep": "sine=f=880:d=0.14,afade=t=out:st=0.04:d=0.1,volume=0.35",
        "thunk": "sine=f=58:d=0.5,afade=t=out:st=0.02:d=0.48,volume=1.4[a];anoisesrc=d=0.5:c=brown:a=0.8,lowpass=f=420,afade=t=out:st=0.01:d=0.2[b];[a][b]amix=inputs=2:normalize=0",
    }
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y"]
    labels, filters = [], []
    n = 0
    for (st, f, g, clip) in AUDIO:
        cmd += ["-i", str(A / f)]
        flt = f"[{n}:a]"; flt += f"atrim=0:{clip}," if clip else ""
        flt += f"afade=t=out:st={(clip or 0) - 0.15}:d=0.15," if clip else ""
        flt += f"adelay={int(st * 1000)}|{int(st * 1000)},volume={g}[s{n}]"
        filters.append(flt); labels.append(f"[s{n}]"); n += 1
    for kind, st in SFX:
        if kind == "thunk":
            fl = f"sine=f=58:d=0.5,afade=t=out:st=0.02:d=0.48,volume=1.3,adelay={int(st * 1000)}|{int(st * 1000)}[s{n}]"
        else:
            src = sfx[kind].split("[")[0]
            fl = f"{src},adelay={int(st * 1000)}|{int(st * 1000)}[s{n}]"
        # sfx are generated by lavfi sources
        filters.append(fl.replace(f"[s{n}]", f"[s{n}]"))
        labels.append(f"[s{n}]"); n += 1
    # lavfi sources need -f lavfi inputs; build them inline instead
    parts = []
    inp = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y"]
    for (st, f, g, clip) in AUDIO: inp += ["-i", str(A / f)]
    base = len(AUDIO)
    flt, mix = [], []
    for i, (st, f, g, clip) in enumerate(AUDIO):
        s = f"[{i}:a]"
        if clip: s += f"atrim=0:{clip},afade=t=out:st={clip - 0.15}:d=0.15,"
        s += f"adelay={int(st * 1000)}|{int(st * 1000)},volume={g}[v{i}]"
        flt.append(s); mix.append(f"[v{i}]")
    for j, (kind, st) in enumerate(SFX):
        k = base + j
        if kind == "tick": inp += ["-f", "lavfi", "-i", "anoisesrc=d=0.09:c=white:a=0.5"]; chain = "highpass=f=2500,afade=t=out:st=0.01:d=0.08"
        elif kind == "beep": inp += ["-f", "lavfi", "-i", "sine=f=880:d=0.14"]; chain = "afade=t=out:st=0.04:d=0.1,volume=0.3"
        else: inp += ["-f", "lavfi", "-i", "sine=f=58:d=0.5"]; chain = "afade=t=out:st=0.02:d=0.48,volume=1.6"
        flt.append(f"[{k}:a]{chain},adelay={int(st * 1000)}|{int(st * 1000)}[v{k}]"); mix.append(f"[v{k}]")
    flt.append("".join(mix) + f"amix=inputs={len(mix)}:normalize=0,apad=whole_dur={TOTAL},atrim=0:{TOTAL},loudnorm=I=-14:TP=-1.5:LRA=9[out]")
    subprocess.run(inp + ["-filter_complex", ";".join(flt), "-map", "[out]", "-ar", "48000", str(out)], check=True)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--stills", help="comma separated seconds to render as PNG")
    ap.add_argument("--timeline", action="store_true", help="print scene start times as JSON and exit")
    ap.add_argument("--out", default=str(ROOT / "video/out/ai-takes-the-test.mp4"))
    a = ap.parse_args()
    if a.timeline:
        print(json.dumps({k: [round(v[0], 2), round(v[1], 2)] for k, v in T.items()})); return
    print(f"total {TOTAL:.1f}s", {k: (round(v[0], 1), round(v[1], 1)) for k, v in T.items()})
    if a.stills:
        for s in a.stills.split(","):
            frame(float(s)).save(ROOT / f"video/frames/still_{float(s):05.1f}.png"); print("still", s)
        return
    frames = ROOT / "video/frames/seq"; frames.mkdir(parents=True, exist_ok=True)
    for old in frames.glob("*.png"): old.unlink()
    n = int(TOTAL * FPS)
    for i in range(n):
        frame(i / FPS).save(frames / f"{i:05d}.png")
        if i % 60 == 0: print(f"frame {i}/{n}", flush=True)
    audio = ROOT / "video/out/mix.wav"; build_audio(audio)
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-framerate", str(FPS), "-i", str(frames / "%05d.png"), "-i", str(audio),
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "17", "-preset", "medium", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", a.out], check=True)
    print("wrote", a.out)

if __name__ == "__main__":
    main()
