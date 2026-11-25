#!/usr/bin/env python3
"""Generuje client/src/dark.css (motyw ciemny) z kolorów w client/src/index.css.

Każda reguła z jasnymi kolorami dostaje odpowiednik `html.dark ...` z kolorem dobranym
według właściwości (tło / tekst / obramowanie). Uruchamiaj po każdej zmianie index.css.
"""
import re, sys, pathlib, colorsys

ROOT = pathlib.Path(__file__).resolve().parents[1]
SRC = ROOT / "client/src/index.css"
OUT = ROOT / "client/src/dark.css"

PAGE, SURFACE, SURFACE2 = "#0c1712", "#12221a", "#172b21"
GREEN_T, BLUE_T, AMBER_T, RED_T = "rgba(123,207,33,.16)", "rgba(110,160,235,.16)", "rgba(235,165,50,.16)", "rgba(235,95,95,.17)"
BORDER = "#26392d"

BG = {
  "#f6f5f0": PAGE, "#fff": SURFACE, "#ffffff": SURFACE, "#fdfefb": SURFACE, "#fbfef9": SURFACE2, "#fbfdf9": SURFACE2, "#fafcf8": SURFACE2,
  "#f4faf1": GREEN_T, "#eef7eb": GREEN_T, "#edf8e9": GREEN_T, "#e8f5e5": GREEN_T, "#c6fcbc": GREEN_T, "#f6fbf3": GREEN_T, "#edf1eb": SURFACE2, "#e4ebe1": SURFACE2,
  "#e6effa": BLUE_T, "#eaf2fd": BLUE_T,
  "#fff1d6": AMBER_T, "#fffaf1": "#1b2118", "#fff3cf": AMBER_T, "#fff0c7": AMBER_T, "#fff0c2": AMBER_T, "#ffe0ce": AMBER_T,
  "#f8e1df": RED_T, "#fbe4df": RED_T, "#fff0ed": RED_T, "#ffe1ea": RED_T,
}
TEXT = {
  "#7bcf21": "#7bcf21", "#c6fcbc": "#c6fcbc", "#fff": "#fff", "#ffffff": "#ffffff",
  "#003420": "#e4f3e0", "#102120": "#e3ebe5", "#173b22": "#d7e9d4", "#204d31": "#cfe5cb",
  "#66806d": "#9cb3a2", "#6f8675": "#9cb3a2", "#5d7564": "#a4baa9", "#638068": "#9cb3a2", "#52675b": "#a4baa9", "#78907d": "#8fa695", "#8a9e8f": "#879d8c", "#9db8a3": "#6f8b77",
  "#155c25": "#a6e48a", "#125c24": "#a6e48a", "#0c6521": "#a6e48a", "#1a791f": "#8fd94a",
  "#2a5d9f": "#93bdf3", "#9a5a00": "#f1b452", "#a0590b": "#f1b452", "#a42f33": "#f39193",
}
BORDERS = {c: BORDER for c in ["#dce7d9", "#dbe5d8", "#e4ebe1", "#edf1eb", "#edf2eb", "#cbdcc8", "#b9d8b2", "#cfe0cb", "#d8e7d5", "#cdd8d0", "#dbe7d8", "#e2eadf", "#f1d3a6"]}
BORDERS["#fff"] = SURFACE; BORDERS["#ffffff"] = SURFACE

HEX = re.compile(r"#[0-9a-fA-F]{3,6}\b")
WHITE_RGBA = re.compile(r"rgba\(\s*255\s*,\s*255\s*,\s*255\s*,\s*([0-9.]+)\s*\)")

def _rgb(h):
    h = h.lstrip("#")
    if len(h) == 3: h = "".join(c * 2 for c in h)
    if len(h) != 6: return None
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))

def _hex(r, g, b):
    return "#" + "".join(f"{max(0, min(255, round(v * 255))):02x}" for v in (r, g, b))

def auto(color, kind):
    """Automatyczne odwrócenie jasności dla kolorów spoza ręcznych tabel."""
    rgb = _rgb(color)
    if not rgb: return color
    h, l, s = colorsys.rgb_to_hls(*rgb)
    chroma = max(rgb) - min(rgb)
    if chroma < 0.06: s = 0.1  # prawie biały/szary = neutralny
    if kind == "bg":
        if l < 0.6: return color                      # ciemne tła (np. przyciski) zostają
        if s < 0.25: return _hex(*colorsys.hls_to_rgb(h, 0.12, 0.25))
        return _hex(*colorsys.hls_to_rgb(h, 0.19, min(s, 0.55)))
    if kind == "text":
        if l > 0.6: return color                      # jasny tekst zostaje
        if s < 0.25: return _hex(*colorsys.hls_to_rgb(h, 0.86 - l * 0.35, s))
        return _hex(*colorsys.hls_to_rgb(h, 0.74, min(1, s * 0.85)))
    if kind == "border":
        if l < 0.6: return color
        return _hex(*colorsys.hls_to_rgb(h, 0.2, min(s, 0.25)))
    return color

KIND = {}

def mapping_for(prop):
    p = prop.strip().lower()
    if p.startswith("background"): return {**BORDERS, **BG} if p == "background" else BG
    if p.startswith("border") or p.startswith("outline") or p == "box-shadow": return {**BG, **BORDERS} if p == "box-shadow" else BORDERS
    if p in ("color", "fill", "stroke", "caret-color", "-webkit-text-fill-color", "text-decoration-color"): return TEXT
    return None

def transform_decls(body):
    out = []
    for decl in body.split(";"):
        if ":" not in decl: continue
        prop, val = decl.split(":", 1)
        m = mapping_for(prop)
        if not m: continue
        p = prop.strip().lower()
        kind = "bg" if p.startswith("background") else "text" if m is TEXT else "border"
        new = HEX.sub(lambda h: m.get(h.group(0).lower()) or auto(h.group(0), kind), val)
        if prop.strip().lower().startswith("background"):
            # półprzezroczyste białe tła kart -> ciemna powierzchnia
            new = WHITE_RGBA.sub(lambda r: f"rgba(18,34,26,{r.group(1)})" if float(r.group(1)) >= .5 else r.group(0), new)
            new = re.sub(r"\bwhite\b", SURFACE, new)
        if new != val: out.append(f"{prop.strip()}: {new.strip()}")
    return out

def prefix(selectors):
    parts = []
    for s in selectors.split(","):
        s = s.strip()
        if not s: continue
        if s in (":root", "html"): parts.append("html.dark")
        else: parts.append(f"html.dark {s}")
    return ", ".join(parts)

def walk(css):
    """Zwraca listę wygenerowanych reguł (zachowuje @media)."""
    out, i, n = [], 0, len(css)
    while i < n:
        j = css.find("{", i)
        if j < 0: break
        head = css[i:j].strip()
        # znajdź pasującą klamrę
        depth, k = 1, j + 1
        while k < n and depth:
            if css[k] == "{": depth += 1
            elif css[k] == "}": depth -= 1
            k += 1
        inner = css[j + 1:k - 1]
        head = re.sub(r"/\*.*?\*/", "", head, flags=re.S).strip()
        if head.startswith("@media") or head.startswith("@supports"):
            sub = walk(inner)
            if sub: out.append(f"{head} {{\n  " + "\n  ".join(sub) + "\n}")
        elif head.startswith("@"):
            pass  # @keyframes, @import itd.
        else:
            decls = transform_decls(inner)
            if decls: out.append(f"{prefix(head)} {{ {'; '.join(decls)}; }}")
        i = k
    return out

css = re.sub(r"/\*.*?\*/", "", SRC.read_text(encoding="utf-8"), flags=re.S)
css = re.sub(r"^@import.*$", "", css, flags=re.M)
rules = walk(css)
header = "/* WYGENEROWANE przez scripts/gen-dark-css.py – nie edytuj ręcznie. Poprawki w dark-extra.css */\nhtml.dark { color-scheme: dark; }\n"
OUT.write_text(header + "\n".join(rules) + "\n", encoding="utf-8")
print(f"dark.css: {len(rules)} reguł")
