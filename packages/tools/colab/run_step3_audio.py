#!/usr/bin/env python3
"""
Railbird v2 — Colab CLI Step 3: Lounge Music Loops & Casino Foley (L4 GPU).
Generates 5 seamless MusicGen lounge loops + 8 AudioLDM2 casino foley OGGs -> /content/03_audio.zip.
"""
import subprocess, sys, time, zipfile
from pathlib import Path

print("[STEP 3] Checking GPU...", flush=True)
print(subprocess.check_output(["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader"], text=True).strip(), flush=True)

print("[STEP 3] Installing transformers/diffusers/scipy/soundfile...", flush=True)
subprocess.check_call([
    sys.executable, "-m", "pip", "install", "-q", "--upgrade",
    "transformers", "diffusers", "accelerate", "scipy", "soundfile",
])
subprocess.check_call(["apt-get", "-qq", "install", "-y", "ffmpeg"])

import numpy as np
import scipy.io.wavfile as wavfile
import torch
from transformers import AutoProcessor, MusicgenForConditionalGeneration
from diffusers import AudioLDMPipeline

OUT_DIR = Path("/content/out_03")
MUSIC_DIR = OUT_DIR / "music"
SFX_DIR = OUT_DIR / "sfx"
MUSIC_DIR.mkdir(parents=True, exist_ok=True)
SFX_DIR.mkdir(parents=True, exist_ok=True)
ZIP_PATH = Path("/content/03_audio.zip")

MUSIC_TRACKS = [
    ("music_lounge", "warm cozy late-night vintage jazz lounge loop, upright bass, brushed snare drums, mellow Rhodes electric piano, relaxed 88 BPM, seamless instrumental background, no vocals"),
    ("music_tunica", "warm southern riverboat blues lounge instrumental loop, mellow acoustic bass, soft Hammond organ, gentle brushed drums, late-night card room ambiance, 86 BPM, no vocals"),
    ("music_atlantic_city", "classic boardwalk vintage cocktail jazz loop, warm muted trumpet, walking upright bass, soft piano chords, cozy 1990s casino lounge, 94 BPM, no vocals"),
    ("music_vegas", "sleek classic vintage Las Vegas midnight lounge jazz loop, crisp brushed snare, warm vibraphone, smooth upright bass, classy high-roller mood, 100 BPM, no vocals"),
    ("music_monaco", "prestigious Monte Carlo midnight grand salon jazz loop, warm acoustic grand piano, subtle cello pad, brushed cymbals, refined high-stakes atmosphere, 92 BPM, no vocals"),
]

FOLEY_CLIPS = [
    ("sfx_card_snap", "crisp single playing card snap onto green felt poker table, clean dry studio foley, no background music", 1.5),
    ("sfx_card_slide", "playing card sliding swiftly across wool felt poker table, crisp tactile foley, no music", 1.5),
    ("sfx_chip_clack", "two heavy clay casino poker chips clacking sharply together, crisp dry studio foley", 1.2),
    ("sfx_chip_stack", "short rhythmic stack of clay poker chips dropping neatly onto felt table, crisp casino foley", 2.0),
    ("sfx_chip_sweep", "dealer sweeping a pile of clay poker chips smoothly across felt table, crisp foley", 2.2),
    ("sfx_win_chord", "warm vintage Rhodes electric piano major ninth chord chime, short tasteful celebratory sting, cozy jazz", 2.5),
    ("sfx_big_hit", "warm brass and vibraphone triumphant classic casino jazz fanfare chord, short crisp 2 second sting", 3.0),
    ("sfx_room_tone", "subtle quiet cozy late-night card room ambient murmur, distant soft chip clinks, low steady room tone", 8.0),
]


def save_ogg(audio_1d, sr: int, out_ogg: Path, crossfade_loop: bool = False):
    arr = np.asarray(audio_1d, dtype=np.float32).squeeze()
    if arr.ndim > 1:
        arr = arr.mean(axis=0)
    if crossfade_loop and len(arr) > sr * 4:
        cf = int(sr * 1.5)
        fade_out = np.cos(np.linspace(0, np.pi / 2, cf, dtype=np.float32))
        fade_in = np.sin(np.linspace(0, np.pi / 2, cf, dtype=np.float32))
        head = arr[:cf] * fade_in + arr[-cf:] * fade_out
        arr = np.concatenate([head, arr[cf:-cf]])
    peak = float(np.max(np.abs(arr))) + 1e-8
    arr = np.clip(arr / peak * 0.88, -1.0, 1.0)
    tmp_wav = out_ogg.with_suffix(".wav")
    wavfile.write(tmp_wav, sr, (arr * 32767.0).astype(np.int16))
    subprocess.check_call(["ffmpeg", "-y", "-loglevel", "error", "-i", str(tmp_wav), "-c:a", "libvorbis", "-q:a", "4", str(out_ogg)])
    tmp_wav.unlink(missing_ok=True)
    assert out_ogg.exists() and out_ogg.stat().st_size > 500


t0 = time.time()
generated: list[Path] = []
total = len(MUSIC_TRACKS) + len(FOLEY_CLIPS)
done = 0

print("[STEP 3] Loading MusicGen-medium...", flush=True)
processor = AutoProcessor.from_pretrained("facebook/musicgen-medium")
mg = MusicgenForConditionalGeneration.from_pretrained("facebook/musicgen-medium", torch_dtype=torch.float16).to("cuda")
mg_sr = mg.config.audio_encoder.sampling_rate

for idx, (name, prompt) in enumerate(MUSIC_TRACKS):
    out_ogg = MUSIC_DIR / f"{name}.ogg"
    torch.manual_seed(202600 + idx)
    inputs = processor(text=[prompt], padding=True, return_tensors="pt").to("cuda")
    audio_vals = mg.generate(**inputs, do_sample=True, guidance_scale=3.0, max_new_tokens=900)
    save_ogg(audio_vals[0, 0].float().cpu().numpy(), mg_sr, out_ogg, crossfade_loop=True)
    generated.append(out_ogg)
    done += 1
    print(f"[STEP 3] {done}/{total} OK: {out_ogg.name} ({out_ogg.stat().st_size:,} bytes, {(time.time() - t0)/60:.1f}m)", flush=True)

del mg, processor
torch.cuda.empty_cache()

print("[STEP 3] Loading AudioLDM (cvssp/audioldm-s-full-v2)...", flush=True)
ldm = AudioLDMPipeline.from_pretrained("cvssp/audioldm-s-full-v2", torch_dtype=torch.float16).to("cuda")

for idx, (name, prompt, dur_s) in enumerate(FOLEY_CLIPS):
    out_ogg = SFX_DIR / f"{name}.ogg"
    gen = torch.Generator("cuda").manual_seed(202650 + idx)
    audio = ldm(
        prompt,
        negative_prompt="low quality, muffled, loud static, speech, vocals",
        num_inference_steps=45,
        audio_length_in_s=dur_s,
        generator=gen,
    ).audios[0]
    save_ogg(audio, 16000, out_ogg, crossfade_loop=(name == "sfx_room_tone"))
    generated.append(out_ogg)
    done += 1
    print(f"[STEP 3] {done}/{total} OK: {out_ogg.name} ({out_ogg.stat().st_size:,} bytes, {(time.time() - t0)/60:.1f}m)", flush=True)

with zipfile.ZipFile(ZIP_PATH, "w", zipfile.ZIP_DEFLATED) as zf:
    for p in generated:
        zf.write(p, p.relative_to(OUT_DIR))

print(f"[STEP 3 COMPLETE] Packed {len(generated)} files -> {ZIP_PATH} ({ZIP_PATH.stat().st_size:,} bytes) in {(time.time() - t0)/60:.1f}m", flush=True)
