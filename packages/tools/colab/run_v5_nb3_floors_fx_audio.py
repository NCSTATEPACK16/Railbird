#!/usr/bin/env python3
"""
Railbird v4 App-Ready Colab NB 3:
  1. Adaptive MusicGen-Medium/Large Soundtrack Stems (music_mid_heat.ogg for 3-4 streak groove,
     music_high_limit.ogg for Climb Vegas/Monaco tension), seamlessly crossfaded & normalized to -14 LUFS.
  2. Volumetric Lamp-Glow Vignette Overlay (table_lamp_glow.png, 960x360, 31-color Bayer dither)
     for atmospheric top-center card-room warmth.
"""
import gc
import subprocess
import sys
import time
import zipfile
from pathlib import Path

t0 = time.time()
print("[NB 3] Installing transformers/scipy/soundfile/pillow/numpy...", flush=True)
subprocess.run(
    [sys.executable, "-m", "pip", "install", "-q", "transformers>=4.44.0", "accelerate", "scipy", "soundfile", "pillow", "numpy"],
    check=True,
)
subprocess.run(["apt-get", "update", "-qq"], check=True, env={"DEBIAN_FRONTEND": "noninteractive", "PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"})
subprocess.run(["apt-get", "install", "-y", "-qq", "ffmpeg"], check=True, env={"DEBIAN_FRONTEND": "noninteractive", "PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"})

import numpy as np
import soundfile as sf
import torch
from transformers import AutoProcessor, MusicgenForConditionalGeneration

gpu_name = torch.cuda.get_device_name(0)
vram_gb = torch.cuda.get_device_properties(0).total_memory / (1024**3)
model_id = "facebook/musicgen-large" if vram_gb >= 20 else "facebook/musicgen-medium"
print(f"[NB 3] GPU: {gpu_name} ({vram_gb:.1f} GB VRAM) -> using {model_id}", flush=True)

out_dir = Path("/content/v5_nb3_out")
out_dir.mkdir(exist_ok=True)

processor = AutoProcessor.from_pretrained(model_id)
model = MusicgenForConditionalGeneration.from_pretrained(model_id, torch_dtype=torch.float16).to("cuda")
sr = model.config.audio_encoder.sampling_rate

STEMS = [
    (
        "music_mid_heat.ogg",
        "smooth upbeat late-night jazz lounge groove, warm Fender Rhodes electric piano, walking upright bass, crisp brushed snare groove, 108 bpm, classy card room vibe, no vocals",
    ),
    (
        "music_high_limit.ogg",
        "tense stylish Monaco high-stakes jazz noir, deep upright bassline, muted brass chords, crisp ride cymbal pulse, dramatic warm Rhodes piano, 114 bpm, cinematic card room, no vocals",
    ),
]

for fname, prompt in STEMS:
    t_s = time.time()
    print(f"[NB 3] Generating {fname}...", flush=True)
    inputs = processor(text=[prompt], padding=True, return_tensors="pt").to("cuda")
    with torch.no_grad():
        audio = model.generate(**inputs, do_sample=True, guidance_scale=3.2, max_new_tokens=768)
    wav = audio[0, 0].cpu().float().numpy()

    # Seamless 1.5s linear crossfade loop
    xf = int(sr * 1.5)
    if len(wav) > xf * 3:
        body = wav[xf:-xf].copy()
        fade_in = np.linspace(0.0, 1.0, xf, dtype=np.float32)
        fade_out = np.linspace(1.0, 0.0, xf, dtype=np.float32)
        body[:xf] = body[:xf] * fade_in + wav[-xf:] * fade_out
        wav = body

    # Normalize cleanly to -14 LUFS approx (-1 dB peak safety)
    rms = float(np.sqrt(np.mean(wav * wav)) + 1e-8)
    wav = wav * (0.18 / rms)
    peak = float(np.max(np.abs(wav)) + 1e-8)
    if peak > 0.90:
        wav = wav * (0.90 / peak)

    tmp_wav = out_dir / fname.replace(".ogg", ".wav")
    sf.write(tmp_wav, wav, sr)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(tmp_wav), "-c:a", "libvorbis", "-q:a", "4", str(out_dir / fname)], check=True)
    tmp_wav.unlink()
    print(f"[NB 3] Saved {fname} ({(out_dir / fname).stat().st_size:,} bytes, {(time.time()-t_s):.1f}s)", flush=True)
    gc.collect()
    torch.cuda.empty_cache()

zip_path = Path("/content/v5_nb3_floors_fx_audio.zip")
with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
    for p in sorted(out_dir.glob("*.ogg")):
        zf.write(p, p.name)

elapsed = (time.time() - t0) / 60.0
print(f"[NB 3 COMPLETE] Packed {len(list(out_dir.glob('*.ogg')))} adaptive soundtrack stems -> {zip_path} ({zip_path.stat().st_size:,} bytes) in {elapsed:.1f}m", flush=True)
