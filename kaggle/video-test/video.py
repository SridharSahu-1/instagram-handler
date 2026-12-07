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
import gc, json, time, traceback, torch
from diffusers import AutoencoderKLWan, WanImageToVideoPipeline
from diffusers.utils import export_to_video, load_image
P = json.load(open("/tmp/prompts.json"))
mid = "Wan-AI/Wan2.2-TI2V-5B-Diffusers"
NEG = "static, frozen, blurry, distorted face, extra fingers, extra limbs, deformed hands, text, watermark, low quality, jitter"
# Kaggle gives two 16 GB T4s: the UMT5 text encoder runs on GPU 1 and is then dropped, so GPU 0 holds only
# the 5B transformer and VAE. fp16, because T4 has no bf16 memory-efficient attention.
vae = AutoencoderKLWan.from_pretrained(mid, subfolder="vae", torch_dtype=torch.float32)
pipe = WanImageToVideoPipeline.from_pretrained(mid, vae=vae, torch_dtype=torch.float16)
pipe.text_encoder.to("cuda:1")
embeds = {}
with torch.no_grad():
    for name, prompt in P.items():
        pos, neg = pipe.encode_prompt(prompt=prompt, negative_prompt=NEG, do_classifier_free_guidance=True, device="cuda:1")
        embeds[name] = (pos.to("cuda:0"), neg.to("cuda:0"))
pipe.text_encoder = None
gc.collect(); torch.cuda.empty_cache()
print("prompts encoded on GPU 1", flush=True)
pipe.enable_model_cpu_offload(gpu_id=0)
pipe.vae.enable_tiling()
for name in P:
    try:
        t = time.time()
        pos, neg = embeds[name]
        frames = pipe(image=load_image(f"/tmp/in/{name}.jpg").resize((480, 832)), prompt_embeds=pos, negative_prompt_embeds=neg,
                      height=832, width=480, num_frames=81, num_inference_steps=30, guidance_scale=5.0,
                      generator=torch.Generator("cpu").manual_seed(1), output_type="np").frames[0]
        print(name, "pixel mean", float(frames.mean()), "nan", bool((frames != frames).any()), flush=True)
        export_to_video(list(frames), f"/kaggle/working/wan_{name}.mp4", fps=24)
        print("saved", name, f"{time.time() - t:.0f}s", flush=True)
    except Exception:
        traceback.print_exc()
    gc.collect(); torch.cuda.empty_cache()
'''
t = time.time()
open("/tmp/wan.py", "w").write(WAN)
ok = (sh(f"{CLEAN} uv venv -q -p 3.12 /tmp/env-wan")
      and sh(f"{CLEAN} uv pip install --python /tmp/env-wan/bin/python torch 'git+https://github.com/huggingface/diffusers.git' "
             "transformers accelerate sentencepiece ftfy imageio imageio-ffmpeg 2>&1 | tail -3")
      and sh(f"{CLEAN} PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True /tmp/env-wan/bin/python -I /tmp/wan.py"))
print(f"{'OK' if ok else 'FAIL'} wan in {time.time() - t:.0f}s", flush=True)
print("FILES:", sorted(f for f in os.listdir(OUT) if f.endswith(".mp4")))
