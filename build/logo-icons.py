# The app icons out of the logo "Mondregal" (assets/logo.svg): a shelf of books under the full moon and the stars, drawn
# here from the same shapes (120 units, four times larger and scaled down for smooth edges). Writes
#   assets/icon.png (256 px), assets/icon-512.png, assets/icon.ico (16 to 256 px): window, Windows exe, Linux, web
#   assets/icon-foreground.png (512 px, the shelf and the moon without the tile, inside the safe zone of an Android
#   adaptive icon; build/android-icons.py makes the launcher icons of it, the tile colour is icon_background)
# Needs Pillow.   python build/logo-icons.py
import os
import sys

try:
    from PIL import Image, ImageDraw
except ImportError:
    sys.exit('Pillow is needed: pip install pillow')

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
assets = os.path.join(root, 'assets')

TILE = '#1f2b3d'
CREAM = '#f3e7cf'
BOOKS = [  # x, y, w, h, radius, colour (the last one leans, see LEAN)
    (27, 64, 9, 28, 2, '#e39a32'), (37.5, 60, 8, 32, 2, '#7a9cc0'), (47, 66, 10, 26, 2, '#b4533a'),
    (58.5, 62, 8, 30, 2, '#e7d6b5'), (68, 67, 9, 25, 2, '#6f9b7c'),
]
LEAN = (80, 70, 7, 22, 1.5, '#c58c5b', 14, (83, 92))   # x, y, w, h, radius, colour, degrees, pivot
SHELF = (22, 92, 76, 5, 2.5, '#8a6a4f')
MOON = (74, 38, 16)   # the full moon; everything on it is cut off at its edge
MOON_PAINT = [  # x, y, radius, colour: the shaded disc, its lit part, four spots
    (74, 38, 16, '#dccbaa'), (71.5, 35.5, 16.2, CREAM), (67.5, 32.5, 4.6, '#d3c09a'), (71.8, 29.8, 2.6, '#d3c09a'),
    (78.5, 39.5, 3.4, '#d3c09a'), (68, 44.5, 2.2, '#d3c09a'),
]
STARS = [(36, 30, 2), (48, 44, 1.4), (94, 56, 1.6)]


def draw(size, tile=True, scale=1.0):
    """The logo at `size` px; without the tile, `scale` shrinks the shapes about the middle (Android's safe zone)."""
    ss = 4
    S = size * ss
    k = S / 120 * scale
    off = S / 2 - 60 * k
    P = lambda x, y: (off + x * k, off + y * k)
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if tile:
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=28 * S / 120, fill=TILE)
    def disc(on, x, y, r, fill):
        cx, cy = P(x, y); r *= k
        on.ellipse([cx - r, cy - r, cx + r, cy + r], fill=fill)
    # the moon is painted on a layer of its own and pasted through its disc
    face = Image.new('RGBA', (S, S), CREAM)
    for x, y, r, col in MOON_PAINT:
        disc(ImageDraw.Draw(face), x, y, r, col)
    moon = Image.new('L', (S, S), 0)
    disc(ImageDraw.Draw(moon), *MOON, 255)
    img.paste(face, (0, 0), moon)
    for x, y, r in STARS:
        disc(d, x, y, r, CREAM)
    for x, y, w, h, rad, col in BOOKS:
        x0, y0 = P(x, y); x1, y1 = P(x + w, y + h)
        d.rounded_rectangle([x0, y0, x1, y1], radius=rad * k, fill=col)
    # (on a layer of its own, turned about the pivot; PIL turns against the clock)
    x, y, w, h, rad, col, deg, pivot = LEAN
    lean = Image.new('L', (S, S), 0)
    ImageDraw.Draw(lean).rounded_rectangle([*P(x, y), *P(x + w, y + h)], radius=rad * k, fill=255)
    img.paste(Image.new('RGBA', (S, S), col), (0, 0), lean.rotate(-deg, Image.BICUBIC, center=P(*pivot)))
    x, y, w, h, rad, col = SHELF
    x0, y0 = P(x, y); x1, y1 = P(x + w, y + h)
    d.rounded_rectangle([x0, y0, x1, y1], radius=rad * k, fill=col)
    return img.resize((size, size), Image.LANCZOS)


draw(256).save(os.path.join(assets, 'icon.png'), optimize=True)
draw(512).save(os.path.join(assets, 'icon-512.png'), optimize=True)
big = draw(256)
big.save(os.path.join(assets, 'icon.ico'), sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
# Android: a round launcher mask shows a circle of 72 of the 108 dp. At 0.75 the ends of the shelf, the outermost
# points, stand 35 dp from the middle, just inside it
draw(512, tile=False, scale=0.75).save(os.path.join(assets, 'icon-foreground.png'), optimize=True)
print('icons written to', assets)
