# Λάμψη κάννης: python flash.py <φάκελος>. Τέσσερα διαφορετικά σχήματα, φλόγες που πετάγονται γύρω από την κάννη. Θέλει numpy, scipy, Pillow.
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates, zoom, gaussian_filter

N = 640
out = sys.argv[1]
yy, xx = np.mgrid[0:N, 0:N].astype('f4') / N * 2 - 1


def fbm(rng, base, octs=5):
    o = np.zeros((N, N), 'f4')
    a = 1.0
    for i in range(octs):
        s = base * 2**i
        o += a * zoom(rng.standard_normal((s + 3, s + 3)).astype('f4'), N / s, order=3)[:N, :N]
        a *= 0.55
    return o / o.std()


def polar(rng, angles, radial, octs=4):  # θόρυβος τραβηγμένος προς τα έξω, όπως οι φλόγες
    o = np.zeros((N, N), 'f4')
    r, t = np.hypot(xx, yy), (np.arctan2(yy, xx) / (2 * np.pi)) % 1
    a = 1.0
    for i in range(octs):
        A, R = angles * 2**i, radial * 2**i
        g = rng.standard_normal((R + 4, A)).astype('f4')
        g = np.concatenate([g, g[:, :4]], 1)
        o += a * map_coordinates(g, [r * R / 1.5, t * A], order=3, mode='nearest')
        a *= 0.55
    return o / o.std()


for n in range(4):
    rng = np.random.default_rng(20 + n)
    warp = 0.055
    X, Y = xx + warp * fbm(rng, 5), yy + warp * fbm(rng, 5)
    r, th = np.hypot(X, Y), np.arctan2(Y, X)
    f = np.zeros((N, N), 'f4')
    k = [5, 4, 6, 5][n]
    turn = rng.uniform(0, 6.3)
    for i in range(k):  # γλώσσες φωτιάς
        a = turn + i * 2 * np.pi / k + rng.uniform(-0.3, 0.3)
        L, W = rng.uniform(0.42, 0.8), rng.uniform(0.09, 0.17)
        d = np.angle(np.exp(1j * (th - a)))
        along, side = r * np.cos(d), r * np.sin(d)
        q = np.clip(along / L, 0, 1)
        width = W * (0.35 + 1.5 * q) * np.sqrt(np.clip(1 - q, 0, 1)) + 0.004
        f = np.maximum(f, np.where(along > 0, np.exp(-((side / width) ** 2)) * (1 - q) ** 0.7 * 1.25, 0))
    f = np.maximum(f, np.exp(-((r / 0.2) ** 2)) * 1.7) + 0.35 * np.exp(-((r / 0.34) ** 2))
    wisps = np.clip(0.75 + 0.36 * polar(rng, 14, 3) + 0.2 * fbm(rng, 9), 0.05, 2)
    f = f * (wisps * np.clip(r / 0.2, 0, 1) + (1 - np.clip(r / 0.2, 0, 1)))
    f = np.clip(f - 0.13, 0, None)
    # καυτά κόκκαλα μπαρουτιού
    sp = np.zeros((N, N), 'f4')
    for _ in range(46):
        a, R, l = rng.uniform(0, 6.3), rng.uniform(0.2, 0.92), rng.uniform(0.01, 0.06)
        for s in np.linspace(0, l, 26):
            i, j = int((np.sin(a) * (R + s) + 1) / 2 * N), int((np.cos(a) * (R + s) + 1) / 2 * N)
            if 1 < i < N - 2 and 1 < j < N - 2:
                sp[i:i + 2, j:j + 2] += 0.12 * (1 - R * 0.6)
    f += gaussian_filter(sp, 0.8) * 1.6
    halo = gaussian_filter(f, 26) * 0.55 + gaussian_filter(f, 9) * 0.3
    h = f * 0.95
    c = np.stack([h * 1.5 + halo * 0.95, h**1.45 * 0.88 + halo * 0.42, h**2.3 * 0.42 + halo * 0.1], 2)
    edge = np.clip((1 - np.maximum(abs(xx), abs(yy))) * 7, 0, 1)[..., None]
    c = (1 - np.exp(-1.6 * c * edge)) ** (1 / 1.5)
    a = c.max(2, keepdims=True)  # μπαίνει με «lighter», άρα το φως είναι και η αδιαφάνεια
    q = np.concatenate([c / np.maximum(a, 1e-3), a], 2)
    Image.fromarray((np.clip(q, 0, 1) * 255 + 0.5).astype('u1'), 'RGBA').resize((320, 320), Image.LANCZOS).save(f'{out}/flash-{n}.png')
