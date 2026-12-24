# Ενώνει τα καρέ σε ένα φύλλο για κάθε εχθρό: python pack.py <φάκελος με τα καρέ> <img>. Στήλες και γραμμές όπως στο js/foes.js.
import glob, sys
from PIL import Image

SRC, OUT = sys.argv[1:3]


def grade(im, g):
    r, gg, b, a = im.split()
    f = lambda c: c.point(lambda v: int(255 * (v / 255) ** g + 0.5))
    return Image.merge('RGBA', (f(r), f(gg), f(b), a))


for k, src, g, cols, rows in (('dog', 'dog', 1.1, 8, 3), ('wolf', 'wolf', 1.3, 8, 3), ('gunman', 'gunman', 1, 8, 2), ('tank', 'tank', 1.1, 4, 2)):
    F = sorted(glob.glob(SRC + '/' + src + '-*.png'))
    w, h = Image.open(F[0]).size
    s = Image.new('RGBA', (w * cols, h * rows))
    for i, f in enumerate(F):
        im = grade(Image.open(f).convert('RGBA'), g)
        s.paste(im, (i % cols * w, i // cols * h))
    s.save(f'{OUT}/foe-{k}.webp', quality=82, alpha_quality=88, method=5)
