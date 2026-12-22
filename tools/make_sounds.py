# Φτιάχνει τους ήχους του παιχνιδιού από εγγραφές CC0 (βλ. CREDITS.md).
# python tools/make_sounds.py <Prepared SFX Library> <φάκελος με τα reload wav> <ffmpeg> <έξοδος> <φάκελος με swishes και sword>
import subprocess, sys
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve

LIB, FOLEY, FFMPEG, OUT, BLADE = sys.argv[1:6]
SR = 44100
rng = np.random.default_rng(4)

def load(path, start=0.0, dur=None, speed=1.0):
    cmd = [FFMPEG, "-v", "error", "-i", path, "-af", "pan=mono|c0=.5*c0+.5*c1" if "SFX" in path else "aformat=channel_layouts=mono", "-ar", str(SR), "-f", "f32le", "-"]
    x = np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, np.float32).astype(float)
    x = x[int(start * SR):][: int(dur * SR) if dur else None]
    return np.interp(np.arange(0, len(x) - 1, speed), np.arange(len(x)), x) if speed != 1 else x

def band(x, lo=None, hi=None, order=2):
    if lo: x = sosfilt(butter(order, lo, "hp", fs=SR, output="sos"), x)
    if hi: x = sosfilt(butter(order, hi, "lp", fs=SR, output="sos"), x)
    return x

def onset(x, pre=0.002):
    i = int(np.argmax(np.abs(x) > np.abs(x).max() * 0.12))
    return x[max(0, i - int(pre * SR)):]

t = lambda d: np.arange(int(d * SR)) / SR
norm = lambda x, p=1.0: x / (np.abs(x).max() + 1e-9) * p

def mix(dur, *layers):  # (δευτερόλεπτο, ένταση, ήχος)
    out = np.zeros(int(dur * SR))
    for at, gain, x in layers:
        i = int(at * SR); x = x[: max(0, len(out) - i)]
        out[i:i + len(x)] += gain * x
    return out

def thump(f0, f1, d, curve=9):  # το χτύπημα στο στήθος
    x = t(d); f = f1 + (f0 - f1) * np.exp(-x * curve * 2)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-x * curve)

def room(x, d, wet, dark=3500):  # ηχώ χώρου
    n = rng.standard_normal(int(d * SR)) * np.exp(-t(d) * 6.9 / d); n[: int(.012 * SR)] = 0
    tail = fftconvolve(x, band(n, 120, dark))
    return np.pad(x, (0, len(tail) - len(x))) + wet * norm(tail, np.abs(x).max())

def finish(x, drive=1.0, fade=0.12):
    x = norm(np.tanh(norm(x) * drive), 0.97); n = min(len(x), int(fade * SR))
    x[-n:] *= np.linspace(1, 0, n) ** 1.5
    return x

def save(name, x):
    subprocess.run([FFMPEG, "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-c:a", "libmp3lame", "-b:a", "112k", f"{OUT}/{name}.mp3"], input=x.astype(np.float32).tobytes(), check=True)
    rms = np.sqrt(np.mean(x[: int(.25 * SR)] ** 2)); print(f"{name:16s} {len(x) / SR:.2f}s  ένταση {20 * np.log10(rms + 1e-9):.1f} dB")

gun = lambda d, f, at, dur=2.4: norm(onset(load(f"{LIB}/{d}/{f}.wav", at - .02, dur)))
foley = lambda f, speed=1.0, a=0.0, d=None: norm(onset(load(f"{FOLEY}/{f}.wav", a, d, speed), .004))
low = lambda x, hz: norm(band(x, 28, hz))

mag_out, mag_in = foley("clipload2", .82), foley("clipload1", .9)
shell_in = lambda s: foley("singlebullet1", s)
pump = foley("shotguncock_0")
half = len(pump) // 2
bolt = mix(.62, (0, .7, foley("clipload2", 1.15)), (.11, .9, pump[:half]), (.33, .9, pump[half:]), (.5, .8, foley("clipload1", 1.1)))

for i, at in enumerate((1.08, 5.25)):
    b = gun("Walther PPQ", "X_31P", at); body = low(gun("Bersa", "F_47P", (.34, 4.42)[i]), 260)
    save(f"pistol{i + 1}", finish(room(mix(.75, (0, 1, b), (0, .75, body), (0, .55, thump(165, 58, .22, 16))), .55, .16), 4.6))
for i, at in enumerate((.55, 3.92)):
    b = gun("AR-15", "D_24P", at); body = low(gun("AR-15", "D_32P", .70), 240)
    save(f"rifle{i + 1}", finish(room(mix(.55, (0, 1, b), (0, .6, body), (0, .5, thump(150, 52, .18, 19))), .4, .13), 4.2, .2))
for i, (f, at) in enumerate((("O_17P", .69), ("O_17P", 3.71))):
    b = gun("Nova", f, at); body = low(gun("Mossberg", "N_30P", 1.70), 300)
    shot = room(mix(1.3, (0, 1, b), (0, 1, body), (0, .95, thump(120, 38, .5, 8))), 1.1, .24)
    save(f"shotgun{i + 1}", finish(mix(1.75, (0, 1, np.tanh(norm(shot) * 2.8)), (.43, .5, pump[:half]), (.62, .5, pump[half:])), 1.15, .3))
for i, at in enumerate((.76, 5.38)):
    b = gun("Tikka", "W_24P", at); body = low(gun("Tikka", "W_29P", (.57, 5.67)[i]), 220)
    shot = room(mix(2.0, (0, 1, b), (0, 1, body), (0, 1, thump(135, 32, .7, 6)), (.07, .3, low(b, 900))), 2.2, .34, 2600)
    save(f"sniper{i + 1}", finish(mix(2.5, (0, 1, np.tanh(norm(shot) * 3)), (.56, .42, bolt)), 1.15, .6))

save("rifle-reload", finish(mix(2.0, (.5, .9, mag_out), (.3, .6, foley("assaultriflereload1_0")), (1.36, 1, mag_in), (1.62, .8, foley("clipload1", 1.15))), 1.5))
save("shotgun-reload", finish(mix(2.6, *[(.56 + .655 * k, 1, shell_in(.86 + .05 * k)) for k in range(3)], (.12, .3, foley('clipload2', 1.2)), (2.3, .35, foley('clipload1', 1.2))), 1.5))
save("sniper-reload", finish(mix(2.2, (.55, 1, mag_out), (.78, .5, shell_in(.9)), (1.42, 1, mag_in), (1.62, .5, foley("clipload2", 1.1))), 1.5))
save("empty", finish(foley("clipload2", 1.7)[: int(.12 * SR)], 1, .05) * .6)
save("swap", finish(mix(.35, (0, .6, foley("clipload2", 1.3)), (.13, .8, foley("clipload1", 1.25))), 1.2) * .6)
ring = sum(np.sin(2 * np.pi * f * t(.5)) * np.exp(-t(.5) * k) for f, k in ((3150, 16), (4720, 22), (6900, 30)))
save("pin", finish(mix(.75, (0, .9, shell_in(1.5)), (.05, .16, ring), (.12, .7, foley("clipload1", 1.6))), 1.2) * .8)
x = t(.42); whoosh = band(rng.standard_normal(len(x)), 350, 1500) * np.sin(np.pi * x / .42) ** 2
save("throw", finish(whoosh, 1.4) * .7)

big = [norm(onset(load(f"{LIB}/{d}/{f}.wav", a - .02, 2.4, s))) for d, f, a, s in (("Nova", "O_17P", .69, .42), ("Tikka", "W_24P", .76, .33), ("Mossberg", "N_26P", .79, .5))]
rumble = band(rng.standard_normal(int(3.2 * SR)), 28, 130) * np.exp(-t(3.2) * 1.7)
debris = np.zeros(int(3 * SR))
for _ in range(70):
    at = .25 + rng.exponential(.55); g = band(rng.standard_normal(int(.03 * SR)), 1200, 6000) * np.exp(-t(.03) * 150)
    if at < 2.9: debris[int(at * SR):][: len(g)] += g * rng.uniform(.1, 1) * np.exp(-at)
boom = room(mix(3.3, (0, 1, big[0]), (0, .8, big[1]), (.015, .9, big[2]), (0, 1.3, thump(95, 26, 1.6, 3)), (.02, .9, norm(rumble))), 2.4, .3, 2200)
save("boom", finish(mix(3.4, (0, 1, np.tanh(norm(boom) * 3.4)), (0, .16, norm(debris))), 1.2, .9))
save("boom-far", finish(band(boom[: int(2.6 * SR)], 30, 700), 1.6, .8) * .75)

hit = low(gun("Bersa", "F_47P", .34), 420)
save("hurt", finish(mix(.5, (0, 1, hit), (0, .9, thump(150, 45, .3, 11)), (0, .5, band(rng.standard_normal(int(.09 * SR)), 300, 2400) * np.exp(-t(.09) * 45))), 2.4))
click = lambda f, d, k: np.sin(2 * np.pi * f * t(d)) * np.exp(-t(d) * k)
save("hit", finish(mix(.16, (0, 1, band(rng.standard_normal(int(.02 * SR)), 2500) * np.exp(-t(.02) * 260)), (0, .8, click(1750, .12, 48)), (0, .5, click(2630, .1, 60))), 1.5) * .75)
save("head", finish(mix(.6, (0, .9, band(rng.standard_normal(int(.02 * SR)), 2500) * np.exp(-t(.02) * 260)), (0, .9, click(2350, .5, 13)), (0, .55, click(3530, .45, 16)), (0, .3, click(5880, .3, 22))), 1.4) * .85)
bell = lambda f: sum(a * click(f * r, 1.1, k) for r, a, k in ((1, 1, 5), (2.01, .5, 8), (3.02, .22, 12)))
save("kill", finish(room(mix(1.4, (0, .9, thump(130, 48, .35, 9)), (.03, .6, bell(587)), (.13, .75, bell(880)), (.25, .5, bell(1175))), 1.2, .3), 1.5, .4) * .9)
x = t(1.3); fall = np.sin(2 * np.pi * np.cumsum(190 * np.exp(-x * 1.5) + 38) / SR) * np.exp(-x * 2.4)
save("die", finish(room(mix(1.4, (0, 1, hit), (.02, 1, fall)), 1.3, .4, 1500), 2, .5))
rise = np.sin(2 * np.pi * np.cumsum(330 + 420 * (t(.4) / .4) ** 1.5) / SR) * np.sin(np.pi * t(.4) / .4)
save("spawn", finish(room(mix(.6, (0, .8, rise), (.32, .7, click(880, .25, 12))), .7, .3), 1.3) * .7)
save("beep", finish(click(980, .13, 14) + .4 * click(1960, .13, 18), 1.8, .03) * .7)
save("go", finish(room(mix(.8, (0, 1, click(1310, .7, 5)), (0, .5, click(1965, .7, 6)), (0, .8, thump(140, 50, .3, 10))), .8, .25), 1.8, .2) * .85)
lub = lambda g: mix(.3, (0, g, thump(82, 40, .22, 14)), (0, g * .3, band(rng.standard_normal(int(.03 * SR)), 60, 300) * np.exp(-t(.03) * 90)))
save("heart", finish(mix(.62, (0, 1, lub(1)), (.24, .72, lub(1))), 1.9, .1) * .95)
x = t(.38); rip = sum(band(rng.standard_normal(len(x)), 900 + 500 * k, 4200 + 900 * k) * np.exp(-((x - .06 - .035 * k) / .045) ** 2) for k in range(3))
save("claw", finish(mix(.6, (0, .9, norm(rip)), (.05, .8, thump(120, 46, .3, 11)), (0, .5, norm(band(rng.standard_normal(len(x)), 300, 1300) * np.sin(np.pi * x / .38) ** 2))), 2.6))
x = t(1.5); growl = np.tanh(3 * np.sin(2 * np.pi * np.cumsum(64 + 16 * np.sin(2 * np.pi * 2.1 * x) + 9 * rng.standard_normal(len(x)).cumsum() / 260) / SR) * (1 + .7 * np.sin(2 * np.pi * 27 * x))) * np.sin(np.pi * x / 1.5) ** .7
save("infected", finish(room(mix(1.6, (0, 1, norm(band(growl, 60, 1100))), (0, .5, norm(band(growl * rng.standard_normal(len(x)), 500, 2400)))), 1.4, .35, 1800), 2.2, .5))
save("took", finish(room(mix(.7, (0, .7, click(660, .3, 12)), (.09, .8, click(990, .3, 12)), (.18, 1, click(1320, .5, 9)), (0, .5, mag_in)), .7, .25), 1.4, .2) * .85)
save("denied", finish(mix(.32, (0, 1, np.sign(np.sin(2 * np.pi * 150 * t(.12)))), (.17, 1, np.sign(np.sin(2 * np.pi * 120 * t(.14))))), 1, .04) * .4)
gong = sum(a * click(f, 1.6, k) for f, a, k in ((392, 1, 3), (784, .7, 4), (1183, .5, 5), (1570, .35, 7), (2360, .2, 9)))
save("draw", finish(mix(1.6, (0, 1, norm(gong)), (0, 1, thump(170, 55, .3, 10)), (0, .6, band(rng.standard_normal(int(.02 * SR)), 2000) * np.exp(-t(.02) * 200))), 2.6, .4))
blade = lambda f, speed=1.0: norm(onset(load(f"{BLADE}/{f}", 0, None, speed), .01))
for i, (a, s) in enumerate((("swish-4.wav", .86), ("swish-6.wav", .92))):
    save(f"knife{i + 1}", finish(mix(.5, (.03, 1, blade(a, s)), (.05, .35, band(blade(f"sword.{(4, 6)[i]}.ogg", 1.25), 1800))), 2.2) * .9)
wet = band(rng.standard_normal(int(.16 * SR)), 250, 1900) * np.exp(-t(.16) * 26) * (1 + .8 * np.sin(2 * np.pi * 48 * t(.16)))
save("stab", finish(mix(.55, (0, 1, hit), (0, .9, thump(140, 44, .28, 12)), (.012, .85, norm(wet)), (0, .3, band(blade("sword.6.ogg", 1.1), 1500))), 2.6))
save("unsheathe", finish(room(mix(.9, (0, 1, band(blade("sword.9.ogg", 1.05), 900))), .6, .18, 6000), 1.8, .2) * .8)
save("shutter", finish(mix(.2, (0, .9, foley("clipload2", 2.2)), (.07, .9, foley("clipload1", 2.4))), 1.3, .05) * .7)
save("zoom", finish(foley("clipload2", 1.9)[: int(.09 * SR)], 1, .05) * .45)
