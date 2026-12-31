"""Paints the warehouse materials from noise. No photos, so nothing to license.

    pip install numpy pillow scipy && python -m scripts.bake_textures
"""

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy.ndimage import gaussian_filter

OUT = Path(__file__).parent.parent / "web" / "public" / "tex"
rng = np.random.default_rng(7)
N = 1024


def noise(sx, sy=None, n=N):
    """Tileable blurred noise, scaled to -1..1."""
    a = gaussian_filter(rng.standard_normal((n, n)), (sy or sx, sx), mode="wrap")
    return a / np.abs(a).max()


def normal_map(height, strength):
    dy, dx = np.gradient(height)
    v = np.dstack([-dx * strength, dy * strength, np.ones_like(height)])
    v /= np.linalg.norm(v, axis=2, keepdims=True)
    return Image.fromarray(((v * 0.5 + 0.5) * 255).astype("uint8"))


def image(rgb):
    return Image.fromarray(np.clip(rgb, 0, 255).astype("uint8"))


def font(size, bold=True):
    for name in ("DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf", "Arial Bold.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default(size)


def board():
    """Plain corrugated card: colour and height."""
    rows = np.arange(N)[:, None]
    flutes = np.sin(rows / N * 2 * np.pi * 74) * np.ones((1, N))
    fibre, specks, blotch = noise(9, 0.8), noise(0.9), noise(90)
    shade = 1 + 0.018 * flutes + 0.07 * fibre + 0.05 * specks + 0.08 * blotch
    colour = np.array([190, 146, 98])[None, None] * shade[..., None]
    edge = np.minimum.reduce([rows * np.ones((1, N)), (N - 1 - rows) * np.ones((1, N)),
                              np.arange(N)[None] * np.ones((N, 1)), (N - 1 - np.arange(N))[None] * np.ones((N, 1))])
    wear = np.exp(-edge / 16) * (0.55 + 0.6 * noise(14))
    colour += wear[..., None] * np.array([30, 27, 22])
    return colour, flutes * 0.5 + fibre * 0.7 + specks * 0.25


def ink(base, layer, amount=0.82):
    """Print a black-on-white drawing into the card so fibres still show through."""
    mask = 1 - np.asarray(layer.filter(ImageFilter.GaussianBlur(0.8)), float) / 255
    mask *= amount * (0.86 + 0.25 * noise(1.4))
    return base * (1 - mask[..., None]) + np.array([38, 32, 30]) * mask[..., None]


def tape(colour, height, rough, box):
    x0, y0, x1, y1 = box
    sheen = 1 + 0.05 * noise(60, 3)[y0:y1, x0:x1, None]
    patch = colour[y0:y1, x0:x1]
    colour[y0:y1, x0:x1] = (patch * 0.42 + np.array([206, 176, 128]) * 0.58) * sheen
    height[y0:y1, x0:x1] = height[y0:y1, x0:x1] * 0.25 + 1.4
    rough[y0:y1, x0:x1] = 0.3 + 0.06 * noise(30)[y0:y1, x0:x1]


def arrows(draw, x, y, s):
    for k in (0, 1):
        cx = x + k * s * 0.62
        draw.polygon([(cx, y), (cx + s * 0.25, y + s * 0.34), (cx - s * 0.25, y + s * 0.34)], fill=0)
        draw.rectangle([cx - s * 0.09, y + s * 0.3, cx + s * 0.09, y + s * 0.8], fill=0)
    draw.rectangle([x - s * 0.32, y + s * 0.88, x + s * 0.94, y + s * 0.95], fill=0)


def glass(draw, x, y, s):
    draw.polygon([(x, y), (x + s * 0.6, y), (x + s * 0.5, y + s * 0.42), (x + s * 0.34, y + s * 0.52),
                  (x + s * 0.34, y + s * 0.84), (x + s * 0.52, y + s * 0.95), (x + s * 0.08, y + s * 0.95),
                  (x + s * 0.26, y + s * 0.84), (x + s * 0.26, y + s * 0.52), (x + s * 0.1, y + s * 0.42)], fill=0)


def bars(draw, x, y, w, h):
    at = x
    while at < x + w:
        step = int(rng.integers(3, 10))
        draw.rectangle([at, y, at + step - 1, y + h], fill=(16, 16, 18))
        at += step + int(rng.integers(3, 9))


def carton_atlas():
    tiles = []
    for kind in ("label", "print", "top", "plain"):
        colour, height = board()
        rough = 0.86 + 0.08 * noise(20)
        sheet = Image.new("L", (N, N), 255)
        d = ImageDraw.Draw(sheet)
        if kind == "print":
            arrows(d, 640, 560, 260)
            glass(d, 150, 560, 260)
            d.text((130, 150), "KEEP COLD", font=font(118), fill=0)
            d.text((134, 290), "2 °C to 5 °C", font=font(72, False), fill=0)
        if kind == "label":
            arrows(d, 730, 640, 200)
        colour = ink(colour, sheet)
        if kind == "top":
            colour[508:516] *= 0.55
            height[506:518] -= 4
            tape(colour, height, rough, (0, 432, N, 592))
        elif kind != "plain":
            tape(colour, height, rough, (432, 0, 592, 120))
        picture = image(colour)
        if kind == "label":
            tag = Image.new("RGB", (520, 400), (240, 241, 238))
            t = ImageDraw.Draw(tag)
            t.text((30, 22), "DAIRY", font=font(70), fill=(16, 16, 18))
            t.text((30, 108), "KEEP REFRIGERATED", font=font(30), fill=(16, 16, 18))
            t.line([(30, 160), (490, 160)], fill=(16, 16, 18), width=5)
            bars(t, 30, 184, 460, 150)
            t.text((30, 346), "SYNTHETIC STOCK", font=font(28, False), fill=(16, 16, 18))
            tag = tag.rotate(-1.3, expand=True, fillcolor=(190, 146, 98), resample=Image.BICUBIC)
            picture.paste(tag, (88, 236))
            rough[240:640, 92:612] = 0.42
            height[240:640, 92:612] = 1.2
        tiles.append((picture, normal_map(gaussian_filter(height, 0.7), 1.1), rough))
    colour, normal, orm = (Image.new("RGB", (2 * N, 2 * N)) for _ in range(3))
    for i, (c, n, r) in enumerate(tiles):
        at = (i % 2 * N, i // 2 * N)
        colour.paste(c, at)
        normal.paste(n, at)
        g = (np.clip(r, 0, 1) * 255).astype("uint8")
        orm.paste(Image.fromarray(np.dstack([np.full_like(g, 255), g, np.zeros_like(g)])), at)
    return colour, normal, orm


def floor():
    stain, fine = noise(120) * 0.5 + noise(40) * 0.35, noise(1.1)
    grey = 158 + 13 * stain + 6 * fine
    marks = Image.new("L", (N, N), 0)
    d = ImageDraw.Draw(marks)
    for _ in range(70):  # tyre and pallet scuffs, kept inside so the tile repeats
        x, y = rng.integers(60, N - 60, 2)
        dx, dy = rng.integers(-90, 90, 2)
        end = (int(np.clip(x + dx, 4, N - 4)), int(np.clip(y + dy, 4, N - 4)))
        d.line([(int(x), int(y)), end], fill=int(rng.integers(30, 120)), width=int(rng.integers(1, 5)))
    scuff = gaussian_filter(np.asarray(marks, float), 1.6) / 255
    grey -= scuff * 40
    colour = np.dstack([grey * 0.97, grey * 0.995, grey * 1.01])
    rough = np.clip(0.36 + 0.16 * stain + 0.3 * scuff + 0.05 * fine, 0.12, 0.9)
    g = (rough * 255).astype("uint8")
    return image(colour), Image.fromarray(np.dstack([np.full_like(g, 255), g, np.zeros_like(g)]))


def wood():
    y = np.arange(N)[:, None] / N
    rings = np.sin((y * 26 + noise(200, 40) * 2.4 + noise(120, 8) * 0.5) * 2 * np.pi)
    grain = noise(60, 0.8)
    shade = 1 + 0.09 * rings + 0.13 * grain + 0.1 * noise(150)
    return image(np.array([183, 150, 108])[None, None] * shade[..., None]), normal_map(rings * 0.5 + grain * 2, 0.7)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    c, n, o = carton_atlas()
    for name, img, size, q in (("carton", c, 1536, 84), ("carton-n", n, 1024, 82), ("carton-orm", o, 768, 78)):
        img.resize((size, size), Image.LANCZOS).save(OUT / f"{name}.webp", quality=q)
    c, o = floor()
    c.save(OUT / "floor.webp", quality=80)
    o.save(OUT / "floor-orm.webp", quality=78)
    c, n = wood()
    c.resize((512, 512), Image.LANCZOS).save(OUT / "wood.webp", quality=80)
    n.resize((512, 512), Image.LANCZOS).save(OUT / "wood-n.webp", quality=80)
    print({p.name: p.stat().st_size // 1024 for p in OUT.iterdir()})
