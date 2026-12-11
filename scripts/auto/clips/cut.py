#!/usr/bin/env python3
"""Mix a recorded run's audio under its video and cut the review clip.
   python3 scripts/auto/clips/cut.py <runDir> <out.mp4> "start-end|caption" ...
Times are seconds on the run's clock (marks.json). Output: H.264/AAC MP4, 390x844, phone-ready."""
import json, os, subprocess, sys, tempfile
run, out, segs = sys.argv[1], sys.argv[2], sys.argv[3:]
aud = json.load(open(os.path.join(run, 'audio.json')))
ok = lambda f: subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', os.path.join(run, f)], capture_output=True).returncode == 0
aud = [a for a in aud if ok(a['file'])]   # a recorder cut off by a reload in its first instant leaves a stub file
font = next((f for f in ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'] if os.path.exists(f)), None)
mixed = os.path.join(run, 'mixed.mp4')
if not os.path.exists(mixed):
    args = ['ffmpeg', '-y', '-v', 'error', '-i', os.path.join(run, 'raw.webm')]
    for a in aud: args += ['-i', os.path.join(run, a['file'])]
    f = ''.join(f"[{i+1}:a]adelay={int(a['offset']*1000)}:all=1[a{i}];" for i, a in enumerate(aud))
    f += ''.join(f'[a{i}]' for i in range(len(aud))) + f'amix=inputs={len(aud)}:normalize=0:duration=longest[am]'
    args += ['-filter_complex', f, '-map', '0:v', '-map', '[am]', '-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-r', '25', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', mixed]
    subprocess.run(args, check=True)
tmp = tempfile.mkdtemp(); parts = []
for i, s in enumerate(segs):
    rng, cap = (s.split('|', 1) + [''])[:2]; a, b = map(float, rng.split('-'))
    vf = 'scale=390:844'
    if cap and font:
        txt = os.path.join(tmp, f'c{i}.txt'); open(txt, 'w').write(cap)
        vf += f",drawbox=x=0:y=ih-150:w=iw:h=64:color=black@0.62:t=fill,drawtext=fontfile={font}:textfile={txt}:fontcolor=white:fontsize=17:x=(w-tw)/2:y=h-150+(64-th)/2"
    p = os.path.join(tmp, f'p{i}.mp4'); parts.append(p)
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-ss', str(a), '-to', str(b), '-i', mixed, '-vf', vf, '-af', 'afade=t=in:d=0.15', '-c:v', 'libx264', '-preset', 'fast', '-crf', '23', '-r', '25', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '112k', '-ar', '44100', '-ac', '2', p], check=True)
lst = os.path.join(tmp, 'l.txt'); open(lst, 'w').write(''.join(f"file '{p}'\n" for p in parts))
subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', '-movflags', '+faststart', out], check=True)
print(out, os.path.getsize(out))
