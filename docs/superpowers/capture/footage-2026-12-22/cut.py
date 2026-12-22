# cut.py raw out hold "a-b a-b ..."  : concat real-speed segments of raw, hold last frame
import subprocess, sys
raw, out, hold, segs = sys.argv[1], sys.argv[2], sys.argv[3], [s.split('-') for s in sys.argv[4].split()]
fc = ''.join(f'[0:v]trim={a}:{b},setpts=PTS-STARTPTS[v{i}];' for i, (a, b) in enumerate(segs))
fc += ''.join(f'[v{i}]' for i in range(len(segs))) + f'concat=n={len(segs)}:v=1:a=0,tpad=start_mode=clone:start_duration={__import__('os').environ.get('LEAD','0')}:stop_mode=clone:stop_duration={hold},fps=30,format=yuv420p[out]'
subprocess.run(['ffmpeg','-v','error','-y','-i',raw,'-filter_complex',fc,'-map','[out]','-c:v','libx264','-crf','16','-preset','slow','-an',out],check=True)
