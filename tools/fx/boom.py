# Έκρηξη και καπνός από προσομοίωση ρευστών: python boom.py <boom|puff> <φάκελος>
# boom: φωτιά που γίνεται μαύρος καπνός. puff: ανοιχτόχρωμος καπνός για κάννη, σκόνη και κάψιμο.
# Θέλει numpy, scipy, numba, Pillow. Μεγέθη: GRID κελιά στο ύψος, RES pixel το καρέ.
import math, os, sys
import numpy as np, scipy.fft as sf
from numba import njit, prange
from scipy.ndimage import gaussian_filter, zoom
from PIL import Image

kind, out = sys.argv[1:3]
G = int(os.environ.get('GRID', '128'))
RES = int(os.environ.get('RES', '320'))
BOOM = kind == 'boom'
rng = np.random.default_rng(int(os.environ.get('SEED', '5')))
f4 = np.float32
# άξονες: 0 = z πάνω, 1 = y βάθος, 2 = x δεξιά. Μονάδα: ένα κελί = 1/G του κάδρου.


@njit(parallel=True, fastmath=True, cache=False)
def advect(q, w, v, u, dt, keep):
    n0, n1, n2 = q.shape
    o = np.empty_like(q)
    for i in prange(n0):
        for j in range(n1):
            for k in range(n2):
                a = min(max(i - dt * w[i, j, k], 0.0), n0 - 1.001)
                b = min(max(j - dt * v[i, j, k], 0.0), n1 - 1.001)
                c = min(max(k - dt * u[i, j, k], 0.0), n2 - 1.001)
                x, y, z = int(a), int(b), int(c)
                p, r, s = a - x, b - y, c - z
                o[i, j, k] = keep * (
                    (1 - p) * ((1 - r) * ((1 - s) * q[x, y, z] + s * q[x, y, z + 1]) + r * ((1 - s) * q[x, y + 1, z] + s * q[x, y + 1, z + 1]))
                    + p * ((1 - r) * ((1 - s) * q[x + 1, y, z] + s * q[x + 1, y, z + 1]) + r * ((1 - s) * q[x + 1, y + 1, z] + s * q[x + 1, y + 1, z + 1])))
    return o


def sharp(q, w, v, u, dt):  # MacCormack: κρατά τις λεπτομέρειες που θα έσβηνε το απλό advect
    a = advect(q, w, v, u, dt, 1.0)
    b = advect(a, w, v, u, -dt, 1.0)
    c = a + 0.5 * (q - b)
    lo = np.minimum(a, 0) if q.min() < 0 else 0
    return np.where(np.abs(c - a) > 0.35 * (np.abs(a) + 0.02), a, np.maximum(c, lo) if q.min() >= 0 else c).astype(f4)


K = [sf.fftfreq(G).astype(f4) * 2 * np.pi, sf.fftfreq(G).astype(f4) * 2 * np.pi, sf.rfftfreq(G).astype(f4) * 2 * np.pi]
kz, ky, kx = K[0][:, None, None], K[1][None, :, None], K[2][None, None, :]
k2 = kz * kz + ky * ky + kx * kx
k2[0, 0, 0] = 1


def project(w, v, u, grow=None):  # χωρίς απόκλιση, εκτός από εκεί που η φωτιά διαστέλλεται
    a, b, c = (sf.rfftn(q, workers=4) for q in (w, v, u))
    d = kz * a + ky * b + kx * c
    if grow is not None:
        d = d + 1j * sf.rfftn(grow, workers=4)
    d /= k2
    return [sf.irfftn(q - k * d, s=(G, G, G), workers=4).astype(f4) for q, k in ((a, kz), (b, ky), (c, kx))]


def curl(w, v, u, eps):
    g = lambda q, a: (np.roll(q, -1, a) - np.roll(q, 1, a)) * 0.5
    cx, cy, cz = g(w, 1) - g(v, 0), g(u, 0) - g(w, 2), g(v, 2) - g(u, 1)
    m = np.sqrt(cx * cx + cy * cy + cz * cz) + 1e-5
    nz, ny, nx = g(m, 0), g(m, 1), g(m, 2)
    l = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-5
    nx, ny, nz = nx / l, ny / l, nz / l
    return eps * (nx * cy - ny * cx), eps * (nz * cx - nx * cz), eps * (ny * cz - nz * cy)


def noise(oct, seed):
    r = np.random.default_rng(seed)
    o = np.zeros((G, G, G), f4)
    a = 1.0
    for s in oct:
        q = r.standard_normal((s + 3,) * 3).astype(f4)
        o += a * zoom(q, G / s, order=1)[:G, :G, :G]
        a *= 0.55
    return o / o.std()


z, y, x = np.mgrid[0:G, 0:G, 0:G].astype(f4) / G
z0 = 0.36 if BOOM else 0.44
dz, dy, dx = z - z0, y - 0.5, x - 0.5
R = np.sqrt(dz * dz + dy * dy + dx * dx) + 1e-4
lump = noise((5, 10, 20, 40), 1)
ball = np.clip((0.062 * (1 + 0.42 * lump) - R) * 40, 0, 1).astype(f4)
heat, soot = ball * 1.0, ball * (0.5 if BOOM else 1)
spikes = noise((6, 11, 20), 2)
# αρχική αναταραχή μέσα και γύρω από τη φωτιά
mess = np.clip(1 - R * 3, 0, 1)
w, v, u = (gaussian_filter(rng.standard_normal((G, G, G)).astype(f4), G / 26) * mess * G ** 1.5 * (0.05 if BOOM else 0.05) for _ in range(3))
B = dict(shots=[0, 2, 4, 6, 8, 10, 12, 14, 17, 20, 23, 26, 30, 34, 38, 43, 48, 54, 60, 67, 74, 82, 90, 99, 108], grow=0.8, up=0.1, eps=0.3, cool=0.966) if BOOM else dict(shots=[2, 5, 8, 11, 15, 19, 24, 30, 37, 45, 54, 64, 75, 87, 100, 114], grow=0.62, up=0.03, eps=0.3, cool=0.97)
frames = []


@njit(parallel=True, fastmath=True)
def march(dens, fire, light, amb, glow, sig):
    # Από μπροστά προς τα πίσω. Επιστρέφει χρώμα και αδιαφάνεια για κάθε στήλη.
    n0, n1, n2 = dens.shape
    im = np.zeros((n0, n2, 4), np.float32)
    for i in prange(n0):
        for k in range(n2):
            t = 1.0
            for j in range(n1):
                d = dens[i, j, k] * sig
                e = fire[i, j, k]
                if d < 1e-5 and e < 1e-4:
                    continue
                a = 1 - math.exp(-d)
                L = light[i, j, k]
                A = amb[i, j, k]
                Q = glow[i, j, k]  # η φωτιά φωτίζει τον καπνό γύρω της
                im[i, k, 0] += t * a * (1.0 * L + 0.62 * A + Q)
                im[i, k, 1] += t * a * (0.95 * L + 0.68 * A + 0.36 * Q)
                im[i, k, 2] += t * a * (0.87 * L + 0.78 * A + 0.07 * Q)
                if e > 0.02:  # θερμοκρασία σε χρώμα: βαθύ κόκκινο, πορτοκαλί, σχεδόν λευκό
                    h = e
                    s = 1 - math.exp(-h * 0.16)
                    im[i, k, 0] += t * s * 2.1 * h ** 1.4
                    im[i, k, 1] += t * s * 2.1 * h ** 1.4 * min(0.86, 0.13 + 0.44 * h)
                    im[i, k, 2] += t * s * 2.1 * h ** 1.4 * min(0.6, 0.01 + 0.17 * h * h)
                    a = 1 - (1 - a) * (1 - 0.5 * s)
                t *= 1 - a
                if t < 0.004:
                    break
            im[i, k, 3] = 1 - t
    return im


detail = noise((14, 28, 56, 112), 9) * (1 if BOOM else 0.45)
S = 3.0 if BOOM else 1.0


def shoot():
    d = np.clip(soot * (1 + 0.45 * detail), 0, None)
    h = np.clip(heat * (1 + 0.38 * detail) - 0.1, 0, None) if BOOM else np.zeros_like(heat)
    sig = (0.42 if BOOM else 0.032) * 128 / G
    # φως από πάνω αριστερά και λίγο μπροστά, με σκιά μέσα στον ίδιο τον καπνό
    sh = np.zeros_like(d)
    acc = np.zeros((G, G), f4)
    for i in range(G - 1, -1, -1):
        sh[i] = acc
        acc = acc + d[i] * sig * 0.55
        acc = acc + 0.45 * (np.roll(acc, 1, 1) - acc) + 0.3 * (np.roll(acc, 1, 0) - acc)
    L = np.exp(-sh) * (0.16 if BOOM else 0.95)
    blur = gaussian_filter(d, G / 22) * sig * G / 16
    A = np.exp(-blur) * (0.09 if BOOM else 0.62)
    Q = 0.7 * gaussian_filter(h, G / 24) if BOOM else h
    im = march(d.astype(f4), h.astype(f4), L.astype(f4), A.astype(f4), Q.astype(f4), sig)[::-1]
    a = np.clip(im[..., 3:], 0, 1)
    c = im[..., :3] / np.maximum(a, 1e-3)
    c = c * 0.95
    c = np.clip((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0, 1) ** (1 / 2.2)
    q = np.concatenate([c, a], 2)
    q = (q * 255 + 0.5).astype('u1')
    b = Image.fromarray(q, 'RGBA').convert('RGBa').resize((RES, RES), Image.LANCZOS).convert('RGBA')
    return b


os.makedirs(out, exist_ok=True)
n = 0
for t in range(B['shots'][-1] + 1):
    g = B['grow'] * max(0, 1 - t / 16) ** 1.5
    push = None
    if g:  # διαστολή: η καυτή μάζα φουσκώνει, αλλού περισσότερο και αλλού λιγότερο
        push = (np.clip(heat * 3, 0, 1) * g * np.clip(1 + 1.1 * spikes, 0, 3)).astype(f4)
    fz, fy, fx = curl(w, v, u, B['eps'])
    w = w + fz + B['up'] * heat - (0.004 * soot if BOOM else 0)
    v = v + fy
    u = u + fx
    w, v, u = project(w, v, u, push)
    drag = 0.965
    W, V, U = w, v, u
    w, v, u = (advect(q, W, V, U, 1.0, drag) for q in (W, V, U))
    heat = sharp(heat, W, V, U, 1.0)
    soot = sharp(soot, W, V, U, 1.0)
    if BOOM:
        burnt = np.clip(heat - 0.12, 0, 1) * 0.075
        soot = soot + burnt * (1 if t < 40 else 0.3)
        heat = np.clip(heat * B['cool'] - 0.0045, 0, 2)
    else:
        heat = heat * B['cool']
    if t < (6 if BOOM else 5):
        soot = np.maximum(soot, ball * (0.45 if BOOM else 0.9))
        heat = np.maximum(heat, ball * (1.55 if BOOM else 0.7))
    soot = soot * ((0.982 if t > 55 else 1) if BOOM else 0.985)
    if not BOOM:
        soot = gaussian_filter(soot, G / 420)
    edge = np.clip(np.minimum.reduce([x, 1 - x, y, 1 - y, z, 1 - z]) * 14, 0, 1)
    soot *= edge
    heat *= edge
    if t in B['shots']:
        shoot().save(f'{out}/{kind}-{n:02d}.png')
        n += 1
print(kind, n, 'καρέ')
