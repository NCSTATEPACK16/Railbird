#!/usr/bin/env python3
"""
Railbird v2.5 — Colab Track 2: Streak-Reactive Lounge Stem, Character Voice Barks & Multi-Variation Foley.
- MusicGen-medium: 88 BPM hot-streak jazz lead layer (music_lounge_hot.ogg)
- Bark-small: 14 short 1990s card-room character voice barks (Artie, Dolly, 6 Regulars)
- AudioLDM: 10 multi-variation card/chip/shuffle foley OGGs
Outputs: /content/v3_02_audio_v2.zip
"""
import subprocess, sys, time, zipfile
from pathlib import Path

t0 = time.time()
print("[TRACK 2] Checking GPU...", flush=True)
print(subprocess.check_output(["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader"], text=True).strip(), flush=True)

print("[TRACK 2] Installing transformers/diffusers/scipy/soundfile...", flush=True)
subprocess.check_call([
    sys.executable, "-m", "pip", "install", "-q", "--upgrade",
    "transformers", "diffusers", "accelerate", "scipy", "soundfile",
])
subprocess.check_call(["apt-get", "-qq", "install", "-y", "ffmpeg"])

import numpy as np
import scipy.io.wavfile as wavfile
import torch
from transformers import AutoProcessor, BarkModel, MusicgenForConditionalGeneration
from diffusers import AudioLDMPipeline

OUT_DIR = Path("/content/out_v3_02")
MUSIC_DIR = OUT_DIR / "music"
VOICE_DIR = OUT_DIR / "voices"
FOLEY_DIR = OUT_DIR / "foley"
for d in (MUSIC_DIR, VOICE_DIR, FOLEY_DIR):
    d.mkdir(parents=True, exist_ok=True)


def save_ogg(audio_1d, sr: int, out_ogg: Path, crossfade_loop: bool = False):
    arr = np.asarray(audio_1d, dtype=np.float32).squeeze()
    if arr.ndim > 1:
        arr = arr.mean(axis=0)
    # Trim leading/trailing silence for voice barks
    if not crossfade_loop and len(arr) > int(sr * 0.2):
        amp = np.abs(arr)
        nz = np.where(amp > float(np.max(amp)) * 0.02)[0]
        if len(nz) > 0:
            s = max(0, int(nz[0]) - int(sr * 0.03))
            e = min(len(arr), int(nz[-1]) + int(sr * 0.08))
            arr = arr[s:e]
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
    assert out_ogg.exists() and out_ogg.stat().st_size > 400


generated: list[Path] = []

# 1. Hot-Streak Reactive Lounge Music Layer (MusicGen-medium)
print("[TRACK 2] Generating hot-streak lounge layer (MusicGen-medium)...", flush=True)
mg_proc = AutoProcessor.from_pretrained("facebook/musicgen-medium")
mg = MusicgenForConditionalGeneration.from_pretrained("facebook/musicgen-medium", torch_dtype=torch.float16).to("cuda")
mg_sr = mg.config.audio_encoder.sampling_rate
torch.manual_seed(202699)
inputs = mg_proc(
    text=["upbeat warm late-night vintage casino jazz solo layer, expressive muted trumpet melody, bright Rhodes electric piano chords, 88 BPM, celebratory hot streak lounge groove, no vocals"],
    padding=True,
    return_tensors="pt",
).to("cuda")
audio_vals = mg.generate(**inputs, do_sample=True, guidance_scale=3.2, max_new_tokens=900)
hot_ogg = MUSIC_DIR / "music_lounge_hot.ogg"
save_ogg(audio_vals[0, 0].float().cpu().numpy(), mg_sr, hot_ogg, crossfade_loop=True)
generated.append(hot_ogg)
print(f"[TRACK 2] OK: {hot_ogg.name} ({hot_ogg.stat().st_size:,} bytes, {(time.time() - t0)/60:.1f}m)", flush=True)
del mg, mg_proc
torch.cuda.empty_cache()

# 2. 1990s-Style Character Voice Barks (suno/bark-small)
print("[TRACK 2] Loading suno/bark-small for 14 character voice barks...", flush=True)
bark_proc = AutoProcessor.from_pretrained("suno/bark-small")
bark = BarkModel.from_pretrained("suno/bark-small", torch_dtype=torch.float16).to("cuda")
bark_sr = bark.generation_config.sample_rate

VOICE_LINES = [
    ("voice_artie_hmm", "v2/en_speaker_6", "Hmm... interesting spot."),
    ("voice_artie_nice", "v2/en_speaker_6", "That's the play!"),
    ("voice_artie_tough", "v2/en_speaker_6", "Ooh, tough break."),
    ("voice_artie_chuckle", "v2/en_speaker_6", "[laughs] Nicely played."),
    ("voice_dolly_luck", "v2/en_speaker_9", "Good luck!"),
    ("voice_dolly_nice", "v2/en_speaker_9", "Nice hand!"),
    ("voice_dolly_house", "v2/en_speaker_9", "House takes this one."),
    ("voice_frank_win", "v2/en_speaker_1", "Boom! Four X baby!"),
    ("voice_nora_fold", "v2/en_speaker_9", "[sighs] Too rich for me."),
    ("voice_trixie_win", "v2/en_speaker_9", "Trips pay! Love it!"),
    ("voice_lou_win", "v2/en_speaker_3", "[laughs] Never fold!"),
    ("voice_maya_hmm", "v2/en_speaker_9", "Right by the math."),
    ("voice_tommy_tilt", "v2/en_speaker_2", "[sighs] Are you kidding me?"),
    ("voice_tommy_win", "v2/en_speaker_2", "Yes! Finally!"),
]

for idx, (name, preset, text) in enumerate(VOICE_LINES):
    out_ogg = VOICE_DIR / f"{name}.ogg"
    torch.manual_seed(3000 + idx)
    inp = bark_proc(text, voice_preset=preset).to("cuda")
    with torch.no_grad():
        speech = bark.generate(**inp, pad_token_id=10000)
    save_ogg(speech.float().cpu().numpy().squeeze(), bark_sr, out_ogg, crossfade_loop=False)
    generated.append(out_ogg)
    print(f"[TRACK 2] Voice {idx + 1}/{len(VOICE_LINES)} OK: {out_ogg.name} ({out_ogg.stat().st_size:,} bytes)", flush=True)

del bark, bark_proc
torch.cuda.empty_cache()

# 3. Multi-Variation Casino Foley Bank (AudioLDM)
print("[TRACK 2] Loading AudioLDM for 10 multi-variation foley clips...", flush=True)
ldm = AudioLDMPipeline.from_pretrained("cvssp/audioldm-s-full-v2", torch_dtype=torch.float16).to("cuda")

FOLEY_VARIANTS = [
    ("sfx_card_snap_1", "crisp single playing card snap onto green wool poker felt, dry studio foley", 1.2, 401),
    ("sfx_card_snap_2", "sharp playing card flick and snap onto felt table, clean close-mic foley", 1.2, 402),
    ("sfx_card_snap_3", "quick crisp playing card flip snap on poker table, dry foley", 1.2, 403),
    ("sfx_card_slide_1", "single playing card gliding swiftly across poker felt table, clean foley", 1.2, 411),
    ("sfx_card_slide_2", "fast playing card dealt sliding onto felt surface, crisp dry foley", 1.2, 412),
    ("sfx_card_slide_3", "soft swift playing card slide over baize felt table, clean foley", 1.2, 413),
    ("sfx_chip_clack_1", "two heavy clay poker chips clacking sharply together, crisp dry foley", 1.0, 421),
    ("sfx_chip_clack_2", "clay casino chip dropping cleanly onto a small chip stack, crisp foley", 1.0, 422),
    ("sfx_chip_clack_3", "heavy ceramic poker chips clicking together on felt, dry studio foley", 1.0, 423),
    ("sfx_riffle_shuffle", "crisp casino dealer riffle shuffling a fresh deck of playing cards, clean studio foley", 2.2, 431),
]

for idx, (name, prompt, dur_s, seed) in enumerate(FOLEY_VARIANTS):
    out_ogg = FOLEY_DIR / f"{name}.ogg"
    gen = torch.Generator("cuda").manual_seed(seed)
    audio = ldm(
        prompt,
        negative_prompt="music, vocals, speech, static, muffled",
        num_inference_steps=40,
        audio_length_in_s=dur_s,
        generator=gen,
    ).audios[0]
    save_ogg(audio, 16000, out_ogg, crossfade_loop=False)
    generated.append(out_ogg)
    print(f"[TRACK 2] Foley {idx + 1}/{len(FOLEY_VARIANTS)} OK: {out_ogg.name} ({out_ogg.stat().st_size:,} bytes)", flush=True)

ZIP_PATH = Path("/content/v3_02_audio_v2.zip")
with zipfile.ZipFile(ZIP_PATH, "w", zipfile.ZIP_DEFLATED) as zf:
    for p in generated:
        zf.write(p, p.relative_to(OUT_DIR))

print(f"[TRACK 2 COMPLETE] Packed {len(generated)} audio files -> {ZIP_PATH} ({ZIP_PATH.stat().st_size:,} bytes) in {(time.time() - t0)/60:.1f}m", flush=True)
