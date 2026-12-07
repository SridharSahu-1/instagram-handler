# One-time private cache of gated models (licence accepted by the owner on Hugging Face).
# Run from the Kaggle editor with the HF_TOKEN secret attached; CLI-started runs cannot read secrets.
import os
from kaggle_secrets import UserSecretsClient
from huggingface_hub import snapshot_download
token = UserSecretsClient().get_secret("HF_TOKEN")  # never printed
for repo in ["ai4bharat/indic-parler-tts"]:
    path = snapshot_download(repo, local_dir=f"/kaggle/working/{repo.split('/')[1]}", token=token)
    print("CACHED", repo, sorted(os.listdir(path)), flush=True)
