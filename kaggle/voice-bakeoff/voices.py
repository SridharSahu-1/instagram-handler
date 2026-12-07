# Reel Factory voice bake-off: each model runs in its own Python 3.12 env to avoid Kaggle image conflicts.
# Push with `kaggle kernels push -p kaggle/voice-bakeoff`. Gated Parler weights come from kaggle/model-cache,
# because API-started Kaggle runs cannot read notebook secrets.
import subprocess, sys, os, time, json
OUT = "/kaggle/working"
LINES = {
    "comedy_mom": "बेटा, ये किताब उल्टी क्यों पकड़ी है? पढ़ाई हो रही है या ड्रामा?",
    "comedy_son": "मम्मी, ये नया तरीका है! उल्टा पढ़ो, तो दिमाग सीधा चलता है।",
    "hinglish_edu": "कभी सोचा है, किसी को उबासी लेते देखकर हमें भी उबासी क्यों आती है? असल में, हमारा दिमाग बिना पूछे उसकी नकल कर लेता है।",
    "english_edu": "Why do we yawn when someone else yawns? Your brain copies them, before it even asks you.",
}
json.dump(LINES, open("/tmp/lines.json", "w"), ensure_ascii=False)
def sh(cmd):
    print("$", cmd, flush=True)
    return subprocess.run(cmd, shell=True).returncode == 0
sh(f"{sys.executable} -m pip install -q uv")
sh("apt-get -qq install -y espeak-ng > /dev/null")
print("ENV:", {k: v for k, v in os.environ.items() if k.startswith(("UV_", "PIP_", "PYTHON", "VIRTUAL"))}, flush=True)
CLEAN = "env -u UV_SYSTEM_PYTHON -u UV_PYTHON -u PIP_TARGET -u PIP_PREFIX -u PYTHONPATH -u PYTHONUSERBASE -u VIRTUAL_ENV"

KOKORO = r'''
import json, numpy as np, soundfile as sf
from kokoro import KPipeline
L = json.load(open("/tmp/lines.json"))
for lang, voices, keys in [("h", ["hf_alpha","hf_beta","hm_omega","hm_psi"], ["comedy_mom","comedy_son","hinglish_edu"]),
                           ("a", ["af_heart","am_michael","am_fenrir"], ["english_edu"])]:
    pipe = KPipeline(lang_code=lang)
    for v in voices:
        for k in keys:
            sf.write(f"/kaggle/working/kokoro_{v}_{k}.wav", np.concatenate([a for _,_,a in pipe(L[k], voice=v)]), 24000)
'''
PARLER = r'''
import glob, json, os, torch, soundfile as sf
from parler_tts import ParlerTTSForConditionalGeneration
from transformers import AutoTokenizer
L = json.load(open("/tmp/lines.json"))
DEV = "cuda" if torch.cuda.is_available() else "cpu"
# Gated weights come from the owner's private reel-factory-model-cache notebook output.
SRC = os.path.dirname(glob.glob("/kaggle/input/**/indic-parler-tts/config.json", recursive=True)[0])
m = ParlerTTSForConditionalGeneration.from_pretrained(SRC).to(DEV)
tok = AutoTokenizer.from_pretrained(SRC)
dtok = AutoTokenizer.from_pretrained(m.config.text_encoder._name_or_path)
clear = "with very clear, close-sounding studio audio and no background noise."
ROLES = {
    "comedy_mom": "speaks in a scolding, exasperated, highly expressive tone at a moderate pace, " + clear,
    "comedy_son": "speaks in a cheeky, playful, excited tone at a slightly fast pace, " + clear,
    "hinglish_edu": "speaks in a warm, curious, engaging tone at a moderate pace, " + clear,
    "english_edu": "speaks in a confident, curious, engaging tone at a moderate pace, " + clear,
}
for spk, keys in [("Divya",["comedy_mom","hinglish_edu"]),("Rani",["comedy_mom","hinglish_edu"]),("Rohit",["comedy_son","hinglish_edu"]),
                  ("Aman",["comedy_son","hinglish_edu"]),("Thoma",["english_edu"]),("Mary",["english_edu"])]:
    for k in keys:
        d = dtok(f"{spk} {ROLES[k]}", return_tensors="pt").to(DEV); p = tok(L[k], return_tensors="pt").to(DEV)
        with torch.no_grad():
            g = m.generate(input_ids=d.input_ids, attention_mask=d.attention_mask, prompt_input_ids=p.input_ids, prompt_attention_mask=p.attention_mask)
        sf.write(f"/kaggle/working/parler_{spk}_{k}.wav", g.cpu().float().numpy().squeeze(), m.config.sampling_rate)
'''
def model(name, packages, code):
    t = time.time(); env = f"/tmp/env-{name}"
    open(f"/tmp/{name}.py", "w").write(code)
    ok = sh(f"{CLEAN} uv venv -q -p 3.12 {env}") and sh(f"{CLEAN} uv pip install --python {env}/bin/python {packages} 2>&1 | tail -5") and sh(f"{CLEAN} {env}/bin/python -c 'import sys, torch; print(sys.prefix, torch.__version__)'") and sh(f"{CLEAN} {env}/bin/python -I /tmp/{name}.py")
    print(f"{'OK' if ok else 'FAIL'} {name} in {time.time()-t:.0f}s", flush=True)
model("kokoro", "'kokoro>=0.9.4' soundfile 'misaki[en]' pip", KOKORO)
model("parler", "git+https://github.com/huggingface/parler-tts.git soundfile 'sentencepiece==0.2.0'", PARLER)
print("FILES:", sorted(f for f in os.listdir(OUT) if f.endswith(".wav")))
