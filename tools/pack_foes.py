# Ενώνει τα καρέ του render_foes.py σε ένα φύλλο για κάθε εχθρό: python tools/pack_foes.py <καρέ> <img>
import glob, sys
from PIL import Image
SRC, OUT = sys.argv[1:3]
for kind, cols, rows in (("dog", 8, 3), ("wolf", 8, 3), ("gunman", 8, 2), ("tank", 4, 2)):  # όπως στο js/foes.js
    files = sorted(glob.glob(f"{SRC}/{kind}-*.png")); w, h = Image.open(files[0]).size; sheet = Image.new("RGBA", (w * cols, h * rows))
    for i, f in enumerate(files): sheet.paste(Image.open(f).convert("RGBA"), (i % cols * w, i // cols * h))
    sheet.save(f"{OUT}/foe-{kind}.webp", quality=80, alpha_quality=85, method=6)
