# Reel Factory media bake-off: character/scene images (FLUX.2 klein 4B, Apache-2.0) and
# background music (ACE-Step 1.5, MIT). Each model runs in its own Python 3.12 env.
# Push with `kaggle kernels push -p kaggle/media-bakeoff`.
import subprocess, os, sys, time, json
OUT = "/kaggle/working"
CLEAN = "env -u UV_SYSTEM_PYTHON -u UV_PYTHON -u PIP_TARGET -u PIP_PREFIX -u PYTHONPATH -u PYTHONUSERBASE -u VIRTUAL_ENV"
def sh(cmd):
    print("$", cmd, flush=True)
    return subprocess.run(cmd, shell=True).returncode == 0
sh(f"{sys.executable} -m pip install -q uv")
sh("nvidia-smi --query-gpu=name,memory.total --format=csv")

# Original series cast (no real people, brands or existing characters).
STYLE = ("stylized 3D animated feature-film look, soft global illumination, expressive faces, "
         "clean appealing character design, vibrant but natural colours, high detail")
IMAGES = {
    "mom_ref": (f"Full-body character sheet of an original Indian mother in her early 40s, cotton saree, small bindi, hair in a bun, "
                f"hands on hips, raised eyebrow, half-annoyed half-loving expression, plain light grey background, {STYLE}", 768, 1344),
    "son_ref": (f"Full-body character sheet of an original 12-year-old Indian boy, school uniform with loose tie, messy hair, "
                f"mischievous grin, holding a school book, plain light grey background, {STYLE}", 768, 1344),
    "comedy_scene": (f"Vertical shot inside a cosy middle-class Indian living room in the evening, the mother stands with hands on hips "
                     f"glaring at her 12-year-old son who sits on the sofa holding a textbook upside down and smiling innocently, "
                     f"ceiling fan, framed family photos, warm tube light, {STYLE}", 768, 1344),
    "edu_scene": ("Vertical cinematic photo inside a crowded Mumbai local train in the morning, one passenger yawns widely and two "
                  "passengers next to him start yawning too, natural light from windows, shallow depth of field, photorealistic, "
                  "35mm film look, no text", 768, 1344),
}
FLUX = r'''
import json, torch
from diffusers import Flux2KleinPipeline
from diffusers.utils import load_image
J = json.load(open("/tmp/images.json"))
for dtype in (torch.bfloat16, torch.float16):
    try:
        pipe = Flux2KleinPipeline.from_pretrained("black-forest-labs/FLUX.2-klein-4B", torch_dtype=dtype)
        pipe.enable_model_cpu_offload()
        for name, (prompt, w, h) in J.items():
            for seed in (1, 2):
                img = pipe(prompt=prompt, width=w, height=h, guidance_scale=1.0, num_inference_steps=4,
                           generator=torch.Generator("cuda").manual_seed(seed)).images[0]
                img.save(f"/kaggle/working/flux_{name}_s{seed}.png"); print("saved", name, seed, dtype, flush=True)
        break
    except Exception as e:
        print("dtype failed", dtype, repr(e), flush=True)
# Consistency test: the scene again, conditioned on the two character sheets.
try:
    refs = [load_image("/kaggle/working/flux_mom_ref_s1.png").resize((384, 672)), load_image("/kaggle/working/flux_son_ref_s1.png").resize((384, 672))]
    prompt = J["comedy_scene"][0] + ". The mother is the woman from image 1 and the boy is the boy from image 2."
    for seed in (1, 2):
        img = pipe(image=refs, prompt=prompt, width=768, height=1344, guidance_scale=1.0, num_inference_steps=4,
                   generator=torch.Generator("cuda").manual_seed(seed)).images[0]
        img.save(f"/kaggle/working/flux_comedy_scene_refs_s{seed}.png"); print("saved refs", seed, flush=True)
except Exception as e:
    print("reference test failed", repr(e), flush=True)
'''
MUSIC = {
    "comedy_bed": "playful quirky comedy background music, pizzicato strings, bouncy bassoon, light tabla and shaker, "
                  "Indian family sitcom feel, light and cheerful, no vocals",
    "edu_bed": "curious light documentary background music, soft plucked synths, warm pads, gentle steady beat, "
               "uplifting and focused, no vocals",
}
ACE = r'''
import json, os, shutil
from acestep.handler import AceStepHandler
from acestep.llm_inference import LLMHandler
from acestep.inference import GenerationParams, GenerationConfig, generate_music
M = json.load(open("/tmp/music.json"))
root = "/tmp/ace"
dit = AceStepHandler(); dit.initialize_service(project_root=root, config_path="acestep-v15-turbo", device="cuda")
llm = LLMHandler(); llm.initialize(checkpoint_dir=f"{root}/checkpoints", lm_model_path="acestep-5Hz-lm-0.6B", backend="pt", device="cuda")
for name, caption in M.items():
    r = generate_music(dit, llm, GenerationParams(caption=caption, instrumental=True, duration=30),
                       GenerationConfig(batch_size=2, audio_format="wav"), save_dir=f"/tmp/ace-out/{name}")
    print(name, "success" if r.success else r.error, flush=True)
    for i, a in enumerate(r.audios if r.success else []):
        shutil.copy(a["path"], f"/kaggle/working/ace_{name}_{i + 1}.wav")
'''
def run(name, setup, code):
    t = time.time()
    open(f"/tmp/{name}.py", "w").write(code)
    ok = all(sh(c) for c in setup) and sh(f"{CLEAN} /tmp/env-{name}/bin/python -I /tmp/{name}.py")
    print(f"{'OK' if ok else 'FAIL'} {name} in {time.time() - t:.0f}s", flush=True)
json.dump(IMAGES, open("/tmp/images.json", "w")); json.dump(MUSIC, open("/tmp/music.json", "w"))
run("flux", [f"{CLEAN} uv venv -q -p 3.12 /tmp/env-flux",
             f"{CLEAN} uv pip install --python /tmp/env-flux/bin/python torch 'git+https://github.com/huggingface/diffusers.git' transformers accelerate sentencepiece 2>&1 | tail -3"], FLUX)
run("ace", ["git clone -q --depth 1 https://github.com/ACE-Step/ACE-Step-1.5.git /tmp/ace",
            f"cd /tmp/ace && {CLEAN} UV_PROJECT_ENVIRONMENT=/tmp/env-ace uv sync -q -p 3.12 2>&1 | tail -3"], "import sys; sys.path.insert(0, '/tmp/ace')\n" + ACE)
print("FILES:", sorted(f for f in os.listdir(OUT) if f.endswith((".png", ".wav"))))
