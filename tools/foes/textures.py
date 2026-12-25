# Ετοιμάζει τις υφές για animal.py, soldier.py και tank.py: μάτια λύκου, στολή και κουκούλα, σκάφος.
import os

SRC = os.environ['FOES_SRC']
from PIL import Image, ImageDraw, ImageFilter
import math

Z = 8
import numpy as np


def flat(i):
    a = np.asarray(i).astype('f4')
    k = (a.max(2) > 14).astype('f4')
    b = lambda x, r=14, m=255: np.asarray(Image.fromarray(np.clip(x * 255 / m, 0, 255).astype('u1')).filter(ImageFilter.GaussianBlur(r))).astype('f4') * m / 255
    l = a.mean(2)
    low = b(l * k) / np.maximum(b(k, 14, 1), 0.05)
    g = (118 / np.maximum(low, 30)) ** 0.5
    g[138:, :60] = 1
    red = a[..., 0] > 1.7 * a[..., 1]
    g[red] = 1
    return Image.fromarray(np.clip(a * b(g, 2, 2.5)[..., None], 0, 255).astype('u1'))


for n in ('animal_wolf_grey', 'animal_wolf'):
    i = Image.open(SRC + f'/{n}.png').convert('RGB')
    i = flat(i).resize((256 * Z,) * 2, 3)
    # πιο ανοιχτό το μαύρο γύρω από το μάτι
    lift = i.point(lambda v: int(255 * (v / 255) ** 0.75 * 0.9 + 6))
    m = Image.new('L', i.size, 0)
    d = ImageDraw.Draw(m)
    d.ellipse([14 * Z, 170 * Z, 42 * Z, 206 * Z], fill=235)
    m = m.filter(ImageFilter.GaussianBlur(5 * Z))
    i.paste(lift, (0, 0), m)
    # μάτι: περίγραμμα, ίριδα, κόρη
    E = Image.new('RGBA', (40 * Z, 40 * Z), (0, 0, 0, 0))
    d = ImageDraw.Draw(E)
    c = 20 * Z

    def alm(L, H):
        p = [(c + L * Z * math.cos(t) * 1.0, c + H * Z * math.sin(t) * abs(math.sin(t)) ** 0.35) for t in [k * math.pi / 40 for k in range(80)]]
        return p

    d.polygon(alm(5.6, 3.3), fill=(16, 12, 10, 255))
    iris = (150, 100, 34, 255) if 'grey' in n else (112, 62, 24, 255)
    d.polygon(alm(4.2, 2.4), fill=iris)
    d.ellipse([c - 1.9 * Z, c - 1.7 * Z, c + 1.9 * Z, c + 1.7 * Z], fill=(8, 6, 5, 255))
    d.ellipse([c + 0.3 * Z, c - 1.4 * Z, c + 1.1 * Z, c - 0.6 * Z], fill=(190, 190, 185, 255))
    E = E.rotate(47, resample=3).filter(ImageFilter.GaussianBlur(Z * 0.25))
    i.paste(E, (int(24.6 * Z) - c, int(189.6 * Z) - c), E)
    i.save(SRC + f'/{n}_eye.png')

# Τρομοκράτης: μαύρη μπλούζα, σκούρο παντελόνι, γιλέκο στο χρώμα της άμμου, κουκούλα με άνοιγμα στα μάτια. Χωρίς σημαίες και σήματα.
D = SRC + '/soldier/Textures/sm002_'
rng = np.random.default_rng(4)


def light(im):
    return np.asarray(im.convert('L')).astype('f4') / 255


def cloth(im, tint, camo):  # σβήνει την παραλλαγή, αφήνει ραφές και ζάρες
    l = light(im)
    soft = np.asarray(im.convert('L').filter(ImageFilter.GaussianBlur(im.width / 90))).astype('f4') / 255
    l = 0.42 + (l - soft) * camo + (soft - 0.42) * 0.55
    grain = 0.94 + 0.12 * rng.random(l.shape)
    return np.clip((l * grain)[..., None] * np.array(tint, 'f4') * 255, 0, 255)


im = Image.open(D + 'body_color_acu.tga').convert('RGB')
W, H = im.size
k = W / 600


def area(*boxes):
    m = Image.new('L', (W, H), 0)
    for r in boxes:
        ImageDraw.Draw(m).rectangle([v * k for v in r], fill=255)
    return np.asarray(m.filter(ImageFilter.GaussianBlur(k)))[..., None] / 255


def clone(box, dx, dy):  # τα σήματα και η σημαία σκεπάζονται με σκέτο ύφασμα
    b = [int(v * k) for v in box]
    s = im.crop((b[0] + int(dx * k), b[1] + int(dy * k), b[2] + int(dx * k), b[3] + int(dy * k)))
    m = Image.new('L', s.size, 0)
    p = int(3 * k)
    ImageDraw.Draw(m).rectangle([p, p, s.width - p, s.height - p], fill=255)
    im.paste(s, (b[0], b[1]), m.filter(ImageFilter.GaussianBlur(k)))


clone((76, 312, 132, 382), -8, 76)
clone((474, 312, 526, 384), 4, 78)
o = cloth(im, (0.105, 0.105, 0.115), 0.35)
for tint, camo, boxes in (
    ((0.30, 0.29, 0.27), 0.3, ((0, 0, 188, 246), (418, 0, 600, 246), (205, 0, 395, 66))),  # παντελόνι
    ((0.55, 0.46, 0.33), 1, ((166, 66, 424, 432),)),  # γιλέκο
    ((0.34, 0.24, 0.16), 1.1, ((30, 246, 150, 292), (462, 246, 585, 292), (145, 425, 205, 600), (395, 425, 455, 600))),  # μπότες
    ((0.10, 0.10, 0.10), 1, ((0, 515, 115, 600), (465, 515, 600, 600))),  # γάντια
):
    m = area(*boxes)
    o = o * (1 - m) + cloth(im, tint, camo) * m
Image.fromarray(o.astype('u1')).save(SRC + '/m_body.png')
Image.fromarray(cloth(Image.open(D + 'equipment_color_acu.tga').convert('RGB'), (0.50, 0.42, 0.30), 0.6).astype('u1')).save(SRC + '/m_equipment.png')
im = Image.open(D + 'head_color.tga').convert('RGB')
W, H = im.size
k = W / 600
a = np.asarray(im).astype('f4')
yy, xx = np.mgrid[0:H, 0:W]
knit = (0.82 + 0.18 * np.sin(xx * 2 * np.pi / 5) * np.sin(yy * 2 * np.pi / 7 + np.floor(xx / 5) * np.pi)) * (0.9 + 0.2 * rng.random((H, W)))
l = np.asarray(im.convert('L')).astype('f4') / 255
wool = (26 * knit * (0.7 + 0.9 * l))[..., None] * np.array([1, 1, 1.02])
skin = np.clip(a * np.array([1.35, 1.75, 2.1]) * 0.95, 0, 255)
s = Image.new('L', (W, H), 0)
ImageDraw.Draw(s).rounded_rectangle([v * k for v in (232, 155, 366, 190)], 12 * k, fill=255)
s = np.asarray(s.filter(ImageFilter.GaussianBlur(0.6 * k)))[..., None] / 255
g = (yy > 400 * k)[..., None]
Image.fromarray(np.where(g, a * 0.7, wool * (1 - s) + skin * s).astype('u1')).save(SRC + '/m_head.png')

# Τανκ: φεύγει το σκαλισμένο SECURITY
i = Image.open(SRC + '/m113/M113_Texturing_M113_Hull_Normal.png').convert('RGB')
k = 1.024
ImageDraw.Draw(i).rectangle([88 * k, 600 * k, 258 * k, 800 * k], fill=(128, 128, 255))
i.save(SRC + '/m113/clean_Normal.png')
