# Ενώνει τα καρέ σε ένα φύλλο για κάθε εχθρό: python pack.py <φάκελος με τα καρέ> <img> [είδη]
# Κόβει το άδειο γύρω γύρω και γράφει τα size και foot που θέλει το js/foes.js. Το κέντρο μένει στη μέση του καρέ.
import glob, sys
from PIL import Image

SRC, OUT = sys.argv[1:3]
ONLY = sys.argv[3].split(',') if len(sys.argv) > 3 else None
# στήλες, γραμμές, μέτρα στο ύψος του αρχικού καρέ, πόσο κάτω είναι τα πόδια σε αυτό, κλίμακα, γάμμα
KIND = {'monster': (8, 5, 2.7, 0.791, 0.66, 1.1), 'wolf': (8, 5, 1.75, 0.784, 0.7, 1.35), 'gunman': (7, 3, 2.15, 0.923, 0.9, 1), 'tank': (4, 2, 3.68, 0.837, 1, 1.1)}


def grade(im, g):
    r, gg, b, a = im.split()
    f = lambda c: c.point(lambda v: int(255 * (v / 255) ** g + 0.5))
    return Image.merge('RGBA', (f(r), f(gg), f(b), a))


for k, (cols, rows, high, foot, scale, gamma) in KIND.items():
    if ONLY and k not in ONLY:
        continue
    F = [grade(Image.open(f).convert('RGBA'), gamma) for f in sorted(glob.glob(f'{SRC}/{k}-*.png'))]
    W, H = F[0].size
    B = [f.getchannel('A').point(lambda v: 255 * (v > 6)).getbbox() for f in F]
    half = max(max(W / 2 - b[0], b[2] - W / 2) for b in B) + 3
    top, low = min(b[1] for b in B) - 3, max(b[3] for b in B) + 3
    half, top, low = int(min(half, W / 2)), max(0, top), min(H, low)
    w, h = round(2 * half * scale), round((low - top) * scale)
    s = Image.new('RGBA', (w * cols, h * rows))
    for i, f in enumerate(F):
        m = f.crop((W // 2 - half, top, W // 2 + half, low)).convert('RGBa').resize((w, h), Image.LANCZOS).convert('RGBA')
        s.paste(m, (i % cols * w, i // cols * h))
    s.save(f'{OUT}/foe-{k}.webp', quality=82, alpha_quality=88, method=5)
    m = high / H
    print(f"{k}: size: [{2 * half * m:.4f}, {(low - top) * m:.4f}], cols: {cols}, rows: {rows}, foot: {(foot * H - top) / (low - top):.4f}   ({len(F)} καρέ, {s.width}x{s.height})")
