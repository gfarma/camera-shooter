# Σφαίρα σε τοίχο και εξοστρακισμός, από εγγραφές CC0 (βλ. CREDITS.md).
# python tools/make_impacts.py <φάκελος με rifle.mp3, objects.mp3, whipper.mp3> <φάκελος με τα bfh1_*.ogg> <ffmpeg> <έξοδος>
import subprocess, sys
import numpy as np
from scipy.signal import butter, sosfilt

REC, ROCK, FFMPEG, OUT = sys.argv[1:5]
SR = 44100

def load(path, start=0.0, dur=None, speed=1.0):
    x = np.frombuffer(subprocess.run([FFMPEG, "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout, np.float32).astype(float)
    x = x[int(start * SR):][: int(dur * SR) if dur else None]
    return np.interp(np.arange(0, len(x) - 1, speed), np.arange(len(x)), x) if speed != 1 else x

def band(x, lo=None, hi=None):
    if lo: x = sosfilt(butter(2, lo, "hp", fs=SR, output="sos"), x)
    if hi: x = sosfilt(butter(2, hi, "lp", fs=SR, output="sos"), x)
    return x

norm = lambda x: x / (np.abs(x).max() + 1e-9)
def onset(x, pre=0.001):
    return x[max(0, int(np.argmax(np.abs(x) > np.abs(x).max() * 0.15)) - int(pre * SR)):]
fall = lambda x, k: x * np.exp(-np.arange(len(x)) / SR * k)

def mix(dur, *layers):  # (δευτερόλεπτο, ένταση, ήχος)
    out = np.zeros(int(dur * SR))
    for at, gain, x in layers:
        i = int(at * SR); x = x[: max(0, len(out) - i)]; out[i:i + len(x)] += gain * x
    return out

def save(name, x, drive, fade):
    x = norm(np.tanh(norm(x) * drive)) * 0.95; n = int(fade * SR); x[-n:] *= np.linspace(1, 0, n) ** 1.5
    subprocess.run([FFMPEG, "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-c:a", "libmp3lame", "-b:a", "112k", f"{OUT}/{name}.mp3"], input=x.astype(np.float32).tobytes(), check=True)

rock = lambda n, speed=1.0: norm(onset(load(f"{ROCK}/bfh1_rock_{n}.ogg", speed=speed)))
# Το σκάσιμο, η πέτρα που σπάει, σφαίρα που χτυπά αντικείμενο, και τα κομματάκια που πέφτουν.
for i, (crack, body, brk, bits) in enumerate(((1.40, 5.22, "breaking_01", "falling_02"), (4.55, 8.55, "breaking_03", "falling_04"), (5.90, 5.22, "hit_01", "falling_06"), (12.88, 8.55, "breaking_02", "falling_07"))):
    save(f"impact{i + 1}", mix(.8,
        (0, 1, norm(onset(band(load(f"{REC}/whipper.mp3", crack, .3), 160)))),
        (0, .5, fall(norm(onset(band(load(f"{REC}/objects.mp3", body, .3), 90, 5000))), 16)),
        (.002, .75, fall(rock(brk, 1.12), 9)),
        (.13, .3, rock(bits, 1.25))), 2.0, .15)
for i, at in enumerate((1.76, 3.60, 11.47)):
    save(f"ricochet{i + 1}", band(onset(load(f"{REC}/rifle.mp3", at, 1.0)), 350, 9000), 1.3, .4)
