# Ήχοι των εχθρών από εγγραφές CC0 (βλ. CREDITS.md).
# python tools/make_foe_sounds.py <φάκελος με dog-1, dog-3, roar-1, ground_slam-1 .mp3> <snd>
import subprocess, sys
SRC, OUT = sys.argv[1:3]

def make(name, graph, *files):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *[a for f in files for a in ("-i", f)], "-filter_complex", graph, "-ac", "1", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "96k", f"{OUT}/{name}.mp3"], check=True)

rate = lambda k: f"aresample=44100,asetrate={int(44100 * k)},aresample=44100"
make("bark", f"[0]{rate(.92)},volume=1.6[a];[1]{rate(.9)},volume=1.5,adelay=330[b];[a][b]amix=2:normalize=0,alimiter=limit=.95", f"{SRC}/dog-1.mp3", f"{SRC}/dog-3.mp3")
make("growl", f"[0]{rate(.95)},atrim=0:1.2,afade=t=out:st=0.8:d=0.4,volume=2.2,alimiter=limit=.95", f"{SRC}/roar-1.mp3")
make("yelp", f"[0]{rate(1.75)},volume=1.5,asplit[a][b];[b]adelay=170,volume=.6[c];[a][c]amix=2:normalize=0,alimiter=limit=.9", f"{SRC}/dog-1.mp3")
make("thud", "[0]lowpass=1800,volume=1.4,alimiter=limit=.95", f"{SRC}/ground_slam-1.mp3")
make("foe-shot", "[0]lowpass=2600,volume=1.1", f"{OUT}/rifle1.mp3")
