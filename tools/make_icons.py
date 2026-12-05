"""Draw the app icons (a pawn on a dark tile). Needs Pillow. Run: py -3 tools/make_icons.py  (from the repo root)"""
from PIL import Image, ImageDraw

BG = (14, 20, 24)        # --bg in dark mode
RING = (76, 194, 174)    # --accent in dark mode
INK = (230, 237, 242)    # --fg in dark mode


def draw(size, safe=1.0):
    """safe < 1 shrinks the artwork toward the middle (for maskable icons the OS may crop the edges)."""
    s = size * 4  # draw large, then shrink for smooth edges
    img = Image.new('RGB', (s, s), BG)
    d = ImageDraw.Draw(img)
    u = s / 100.0 * safe
    cx = s / 2

    def X(v): return cx + (v - 50) * u
    def Y(v): return cx + (v - 50) * u

    d.ellipse([X(8), Y(8), X(92), Y(92)], outline=RING, width=int(3.2 * u))
    d.ellipse([X(39), Y(22), X(61), Y(44)], fill=INK)                       # head
    d.rounded_rectangle([X(41), Y(40), X(59), Y(48)], radius=2 * u, fill=INK)  # collar
    d.polygon([(X(43), Y(47)), (X(57), Y(47)), (X(65), Y(72)), (X(35), Y(72))], fill=INK)  # body
    d.rounded_rectangle([X(29), Y(71), X(71), Y(79)], radius=3 * u, fill=INK)  # base
    return img.resize((size, size), Image.LANCZOS)


if __name__ == '__main__':
    draw(192).save('icon-192.png')
    draw(512).save('icon-512.png')
    draw(512, safe=0.8).save('icon-maskable-512.png')
    draw(180, safe=0.9).save('apple-touch-icon.png')
    print('icons written')
