# Retime a raw screencast: drop duplicate frames, keep real spacing of changing frames,
# cap idle holds at CAP seconds, hold the final frame END seconds. Nothing is sped up.
import subprocess, sys, re, os, tempfile
src, out, cap, end = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4])
start = float(sys.argv[5]) if len(sys.argv) > 5 else 0.0
d = tempfile.mkdtemp(dir=os.path.dirname(out))
log = subprocess.run(['ffmpeg','-v','info','-ss',str(start),'-i',src,'-vf','mpdecimate=hi='+os.environ.get('HI','8000')+':lo='+os.environ.get('LO','4000')+':frac=0.5,showinfo','-fps_mode','vfr',f'{d}/%05d.png'],capture_output=True,text=True).stderr
ts = [float(m) for m in re.findall(r'pts_time:([\d.]+)', log)]
frames = sorted(os.listdir(d)); assert len(frames) == len(ts), (len(frames), len(ts))
lst = []
for i, f in enumerate(frames):
    dur = (ts[i+1]-ts[i]) if i+1 < len(ts) else end
    lst.append(f"file '{d}/{f}'\nduration {min(dur, cap) if i+1 < len(ts) else end:.4f}")
lst.append(f"file '{d}/{frames[-1]}'")
open(f'{d}/list.txt','w').write('\n'.join(lst))
subprocess.run(['ffmpeg','-y','-v','error','-f','concat','-safe','0','-i',f'{d}/list.txt','-vf','fps=30,format=yuv420p','-c:v','libx264','-crf','18','-preset','slow',out],check=True)
print(len(frames),'frames; total', sum(min(ts[i+1]-ts[i],cap) for i in range(len(ts)-1))+end)
