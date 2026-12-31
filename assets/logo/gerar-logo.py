#!/usr/bin/env python3
"""Akusma - A Cortina. Gera o pacote do logo em PNG (supersampling 4x)."""
from PIL import Image, ImageDraw, ImageFont
import os

OUT = os.path.dirname(os.path.abspath(__file__))
SS = 4
AMBER = (245, 181, 68, 255)
WHITE = (255, 255, 255, 255)
BLACK = (10, 10, 12, 255)
INK = (28, 20, 4, 255)

def quad(p0, p1, p2, n=60):
    pts = []
    for i in range(n + 1):
        t = i / n
        x = (1-t)**2*p0[0] + 2*(1-t)*t*p1[0] + t*t*p2[0]
        y = (1-t)**2*p0[1] + 2*(1-t)*t*p1[1] + t*t*p2[1]
        pts.append((x, y))
    return pts

def mark(size, fg=WHITE, accent=AMBER, bg=None, pad=0.0):
    """Desenha A Cortina num quadrado size x size."""
    S = size * SS
    img = Image.new("RGBA", (S, S), bg if bg else (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    lo, hi = pad * S, S - pad * S
    w = hi - lo
    def X(v): return lo + v / 100 * w
    def Y(v): return lo + v / 100 * w
    lw = max(2, int(0.065 * w))
    folds = [((16, 8), (24, 50), (16, 92)), ((32, 8), (40, 50), (32, 92)),
             ((84, 8), (76, 50), (84, 92)), ((68, 8), (60, 50), (68, 92))]
    import math
    for a, b, c in folds:
        pts = [(X(x), Y(y)) for x, y in quad(a, b, c, n=120)]
        left, right = [], []
        for i, (x, y) in enumerate(pts):
            x0, y0 = pts[max(0, i-1)]; x1, y1 = pts[min(len(pts)-1, i+1)]
            dx, dy = x1-x0, y1-y0; L = math.hypot(dx, dy) or 1
            nx, ny = -dy/L*lw/2, dx/L*lw/2
            left.append((x+nx, y+ny)); right.append((x-nx, y-ny))
        d.polygon(left + right[::-1], fill=fg)
        for p in (pts[0], pts[-1]):
            d.ellipse([p[0]-lw/2, p[1]-lw/2, p[0]+lw/2, p[1]+lw/2], fill=fg)
    d.polygon([(X(44), Y(34)), (X(63), Y(50)), (X(44), Y(66))], fill=accent)
    return img.resize((size, size), Image.LANCZOS)

def tile(size, bg=BLACK, fg=WHITE, accent=AMBER):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    mask = Image.new("L", (size*SS, size*SS), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size*SS, size*SS], radius=int(size*SS*0.225), fill=255)
    base = Image.new("RGBA", (size*SS, size*SS), bg)
    base.putalpha(mask.resize((size*SS, size*SS)))
    base = base.resize((size, size), Image.LANCZOS)
    base.alpha_composite(mark(size, fg, accent, pad=0.14))
    return base

def font(px):
    for p in ("/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf",
              "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf"):
        if os.path.exists(p):
            return ImageFont.truetype(p, px)
    return ImageFont.load_default()

# Modo CI: gera só os ícones que a compilação precisa, a partir deste
# script (texto), sem depender de PNG versionados. Uso:
#   python3 assets/logo/gerar-logo.py --ci
import sys
if "--ci" in sys.argv:
    ROOT = os.path.dirname(os.path.dirname(OUT))
    os.makedirs(f"{ROOT}/src-tauri/icons", exist_ok=True)
    tile(1024).save(f"{ROOT}/src-tauri/icons/icon.png")
    tile(192).save(f"{ROOT}/src/icon-192.png")
    tile(512).save(f"{ROOT}/src/icon-512.png")
    print("icones gerados: src-tauri/icons/icon.png, src/icon-192.png, src/icon-512.png")
    sys.exit(0)

# Mestres e variantes
mark(1024).save(f"{OUT}/akusma-cortina-transparente-1024.png")
mark(1024, bg=BLACK).save(f"{OUT}/akusma-cortina-preto-1024.png")
mark(1024, fg=BLACK, accent=BLACK).save(f"{OUT}/akusma-cortina-mono-preto-1024.png")
mark(1024, fg=WHITE, accent=WHITE).save(f"{OUT}/akusma-cortina-mono-branco-1024.png")
mark(1024, fg=AMBER, accent=WHITE, bg=BLACK).save(f"{OUT}/akusma-cortina-ambar-1024.png")

# Icone de app, tamanhos Android / desktop / favicon
for s in (512, 432, 192, 180, 152, 120, 96, 72, 48, 32, 16):
    tile(s).save(f"{OUT}/akusma-icone-{s}.png")

# Nome ao lado (lockup horizontal)
W, H = 1600, 520
img = Image.new("RGBA", (W, H), BLACK)
img.alpha_composite(mark(400), (70, 60))
d = ImageDraw.Draw(img)
f = font(210)
d.text((520, 130), "Akusma", font=f, fill=WHITE)
tw = d.textlength("Akusma", font=f)
d.text((520 + tw + 6, 130), ".", font=f, fill=AMBER)
d.text((528, 372), "O  S O M  S E M  R O S T O", font=font(44), fill=(255, 255, 255, 150))
img.save(f"{OUT}/akusma-lockup-horizontal.png")

# Folha de apresentacao
W, H = 1500, 1080
sheet = Image.new("RGBA", (W, H), (18, 18, 22, 255))
d = ImageDraw.Draw(sheet)
sheet.alpha_composite(tile(420), (70, 70))
sheet.alpha_composite(mark(420, bg=BLACK), (560, 70))
sheet.alpha_composite(tile(420, bg=AMBER, fg=INK, accent=INK), (1050, 70))
y = 580
for s in (192, 120, 72, 48, 32, 16):
    sheet.alpha_composite(tile(s), (70 + (192 - s) // 2, y + (192 - s)))
    y += 0
    # avanca em grelha simples
    globals()['x'] = globals().get('x', 70) + 210
    if s != 16:
        pass
x = 70
for s in (192, 120, 72, 48, 32, 16):
    sheet.alpha_composite(tile(s), (x, 580 + (192 - s)))
    x += 215
lock = Image.open(f"{OUT}/akusma-lockup-horizontal.png").resize((920, 299), Image.LANCZOS)
sheet.alpha_composite(lock, (70, 800))
mono = mark(260, fg=WHITE, accent=WHITE, bg=(18, 18, 22, 255))
sheet.alpha_composite(mono, (1130, 800))
d.text((70, 520), "Icone de app · marca em preto · versao ambar", font=font(34), fill=(255,255,255,170))
sheet.convert("RGB").save(f"{OUT}/akusma-cortina-apresentacao.png")
print("ok", sorted(os.listdir(OUT)))
