# Reel Factory image-to-video test: Wan 2.2 TI2V-5B (Apache-2.0) animates reviewed shot images.
# The pusher fills __JOB__ ({name: {image: base64 jpeg, prompt}}) and pushes it to Kaggle GPU.
import subprocess, os, sys, time, json, base64
OUT = "/kaggle/working"
CLEAN = "env -u UV_SYSTEM_PYTHON -u UV_PYTHON -u PIP_TARGET -u PIP_PREFIX -u PYTHONPATH -u PYTHONUSERBASE -u VIRTUAL_ENV"
def sh(cmd):
    print("$", cmd, flush=True)
    return subprocess.run(cmd, shell=True).returncode == 0
JOB = json.loads(r'''__JOB__''')
os.makedirs("/tmp/in", exist_ok=True)
for name, shot in JOB.items():
    open(f"/tmp/in/{name}.jpg", "wb").write(base64.b64decode(shot["image"]))
json.dump({n: s["prompt"] for n, s in JOB.items()}, open("/tmp/prompts.json", "w"))
sh(f"{sys.executable} -m pip install -q uv")
sh("nvidia-smi --query-gpu=name,memory.total --format=csv")

WAN = r'''
import json, time, torch
from diffusers import AutoencoderKLWan, WanImageToVideoPipeline
from diffusers.utils import export_to_video, load_image
P = json.load(open("/tmp/prompts.json"))
mid = "Wan-AI/Wan2.2-TI2V-5B-Diffusers"
NEG = "static, frozen, blurry, distorted face, extra fingers, extra limbs, deformed hands, text, watermark, low quality, jitter"
# T4 has no native bf16; try fp16 first and fall back if it produces NaNs or errors.
for dtype in (torch.float16, torch.bfloat16):
    try:
        vae = AutoencoderKLWan.from_pretrained(mid, subfolder="vae", torch_dtype=torch.float32)
        pipe = WanImageToVideoPipeline.from_pretrained(mid, vae=vae, torch_dtype=dtype)
        pipe.enable_model_cpu_offload()
        for name, prompt in P.items():
            t = time.time()
            frames = pipe(image=load_image(f"/tmp/in/{name}.jpg").resize((480, 832)), prompt=prompt, negative_prompt=NEG,
                          height=832, width=480, num_frames=81, num_inference_steps=30, guidance_scale=5.0,
                          generator=torch.Generator("cpu").manual_seed(1)).frames[0]
            export_to_video(frames, f"/kaggle/working/wan_{name}.mp4", fps=24)
            print("saved", name, dtype, f"{time.time() - t:.0f}s", flush=True)
        break
    except Exception as e:
        print("dtype failed", dtype, repr(e), flush=True)
'''
t = time.time()
open("/tmp/wan.py", "w").write(WAN)
ok = (sh(f"{CLEAN} uv venv -q -p 3.12 /tmp/env-wan")
      and sh(f"{CLEAN} uv pip install --python /tmp/env-wan/bin/python torch 'git+https://github.com/huggingface/diffusers.git' "
             "transformers accelerate sentencepiece ftfy imageio imageio-ffmpeg 2>&1 | tail -3")
      and sh(f"{CLEAN} /tmp/env-wan/bin/python -I /tmp/wan.py"))
print(f"{'OK' if ok else 'FAIL'} wan in {time.time() - t:.0f}s", flush=True)
print("FILES:", sorted(f for f in os.listdir(OUT) if f.endswith(".mp4")))
