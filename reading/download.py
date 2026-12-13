"""Fetch only the model and processor files for local inference."""
from pathlib import Path
from huggingface_hub import snapshot_download

models = Path(__file__).resolve().parent / "models"
for directory, repository, revision in [
    ("tashkeel3-full", "NAMAA-Space/Cohere-Speech-Tashkeel-3", "a705b758835af534ed92b571f6a57a12ebc08885"),
    ("asr", "CohereLabs/cohere-transcribe-2.0-nano", "bb5db01cc62986c11ea68c7e141ca95a262cc35b"),
]:
    snapshot_download(repository, revision=revision, local_dir=models / directory,
                      allow_patterns=["*.json", "*.txt", "*.safetensors", "*.model", "*.jinja"])
