# Reel Factory voice render: one WAV per script line, in the character's approved voice.
# scripts/render-voices.ts replaces the JOB placeholder with the job JSON and pushes this
# notebook with the reel-factory-model-cache output attached (gated Parler weights, no token needed).
import subprocess, sys, os, time, json
JOB = json.loads(r'''__JOB__''')
OUT = "/kaggle/working"
CLEAN = "env -u UV_SYSTEM_PYTHON -u UV_PYTHON -u PIP_TARGET -u PIP_PREFIX -u PYTHONPATH -u PYTHONUSERBASE -u VIRTUAL_ENV"
def sh(cmd):
    print("$", cmd, flush=True)
    return subprocess.run(cmd, shell=True).returncode == 0
json.dump(JOB, open("/tmp/job.json", "w"), ensure_ascii=False)
sh(f"{sys.executable} -m pip install -q uv")
sh("apt-get -qq install -y espeak-ng > /dev/null")
PARLER = r'''
import glob, json, os, torch, soundfile as sf
from parler_tts import ParlerTTSForConditionalGeneration
from transformers import AutoTokenizer
J = json.load(open("/tmp/job.json"))
lines = [l for l in J["lines"] if l["engine"] == "parler"]
if lines:
    DEV = "cuda" if torch.cuda.is_available() else "cpu"
    SRC = os.path.dirname(glob.glob("/kaggle/input/**/indic-parler-tts/config.json", recursive=True)[0])
    m = ParlerTTSForConditionalGeneration.from_pretrained(SRC).to(DEV)
    tok = AutoTokenizer.from_pretrained(SRC)
    dtok = AutoTokenizer.from_pretrained(m.config.text_encoder._name_or_path)
    for l in lines:
        for take in range(1, J.get("takes", 2) + 1):
            torch.manual_seed(take)
            d = dtok(f"{l['speaker']} {l['style']}", return_tensors="pt").to(DEV); p = tok(l["text"], return_tensors="pt").to(DEV)
            with torch.no_grad():
                g = m.generate(input_ids=d.input_ids, attention_mask=d.attention_mask, prompt_input_ids=p.input_ids, prompt_attention_mask=p.attention_mask)
            sf.write(f"/kaggle/working/{l['id']}_t{take}.wav", g.cpu().float().numpy().squeeze(), m.config.sampling_rate)
            print("voiced", l["id"], take, flush=True)
'''
KOKORO = r'''
import json, numpy as np, soundfile as sf
from kokoro import KPipeline
J = json.load(open("/tmp/job.json"))
pipes = {}
for l in [l for l in J["lines"] if l["engine"] == "kokoro"]:
    lang = "a" if l["speaker"][0] == "a" else "h"
    pipe = pipes.setdefault(lang, KPipeline(lang_code=lang))
    sf.write(f"/kaggle/working/{l['id']}_t1.wav", np.concatenate([a for _, _, a in pipe(l["text"], voice=l["speaker"])]), 24000)
    print("voiced", l["id"], flush=True)
'''
def model(name, packages, code):
    t = time.time(); env = f"/tmp/env-{name}"
    open(f"/tmp/{name}.py", "w").write(code)
    ok = sh(f"{CLEAN} uv venv -q -p 3.12 {env}") and sh(f"{CLEAN} uv pip install -q --python {env}/bin/python {packages}") and sh(f"{CLEAN} {env}/bin/python -I /tmp/{name}.py")
    print(f"{'OK' if ok else 'FAIL'} {name} in {time.time() - t:.0f}s", flush=True)
if any(l["engine"] == "parler" for l in JOB["lines"]):
    model("parler", "git+https://github.com/huggingface/parler-tts.git soundfile 'sentencepiece==0.2.0'", PARLER)
if any(l["engine"] == "kokoro" for l in JOB["lines"]):
    model("kokoro", "'kokoro>=0.9.4' soundfile 'misaki[en]' pip", KOKORO)
print("FILES:", sorted(f for f in os.listdir(OUT) if f.endswith(".wav")))
