# Ενώνει τα καρέ σε φύλλα για το js/sprites.js: python pack.py <φάκελος με τα καρέ> <img>
import glob, sys
from PIL import Image

SRC, OUT = sys.argv[1:3]
for k, src, cols, rows, size, q in (('boom', 'boom', 5, 5, 352, 80), ('puff', 'puff', 4, 4, 176, 72), ('flash', 'flash', 2, 2, 320, 84), ('shells', 'shell', 12, 3, 80, 88)):
    F = sorted(glob.glob(f'{SRC}/{src}-*.png'))
    assert len(F) == cols * rows, (k, len(F))
    s = Image.new('RGBA', (size * cols, size * rows))
    for i, f in enumerate(F):
        m = Image.open(f).convert('RGBa').resize((size, size), Image.LANCZOS).convert('RGBA')
        s.paste(m, (i % cols * size, i // cols * size))
    s.save(f'{OUT}/fx-{k}.webp', quality=q, alpha_quality=90, method=5)
for n in ('crate', 'chute'):
    Image.open(f'{SRC}/{n}.png').save(f'{OUT}/{n}.webp', quality=86, alpha_quality=92, method=5)
