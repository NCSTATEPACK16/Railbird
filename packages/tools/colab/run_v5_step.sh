#!/usr/bin/env bash
# Sequential runner for Railbird v4 App-Ready Colab Overhaul (NB 1, NB 2, NB 3).
# Tries preferred GPU (L4/A100), gracefully falls back to T4 --high-mem on 503 capacity,
# and ALWAYS stops the Colab session on exit or error.
set -euo pipefail

STEP="${1:?Usage: run_v5_step.sh <1|2|3>}"
PREF_GPU="${COLAB_GPU:-L4}"
REPO="/home/antigravity/NCSTATEPACK16/Railbird"
ART_BRAIN="/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/133afc17-6171-4ebc-a7ca-9aed9ca0062c"
DL_DIR="$REPO/packages/tools/colab/downloads"
mkdir -p "$DL_DIR"

case "$STEP" in
  1)
    SESSION="railbird-v5-nb1"
    SCRIPT="$REPO/packages/tools/colab/run_v5_nb1_cast_studio.py"
    REMOTE_ZIP="/content/v5_nb1_cast_studio.zip"
    LOCAL_ZIP="$DL_DIR/v5_nb1_cast_studio.zip"
    TIMEOUT=2400
    ;;
  2)
    SESSION="railbird-v5-nb2"
    SCRIPT="$REPO/packages/tools/colab/run_v5_nb2_deck_ui_props.py"
    REMOTE_ZIP="/content/v5_nb2_deck_ui_props.zip"
    LOCAL_ZIP="$DL_DIR/v5_nb2_deck_ui_props.zip"
    TIMEOUT=1200
    ;;
  3)
    SESSION="railbird-v5-nb3"
    SCRIPT="$REPO/packages/tools/colab/run_v5_nb3_floors_fx_audio.py"
    REMOTE_ZIP="/content/v5_nb3_floors_fx_audio.zip"
    LOCAL_ZIP="$DL_DIR/v5_nb3_floors_fx_audio.zip"
    TIMEOUT=1800
    ;;
  *)
    echo "Usage: $0 <1|2|3>" >&2
    exit 1
    ;;
esac

cleanup() {
  local rc=$?
  echo "[CLEANUP] Releasing Colab GPU session $SESSION (exit=$rc)..."
  colab stop -s "$SESSION" || true
  colab usage || true
  exit "$rc"
}
trap cleanup EXIT INT TERM

echo "=== Starting Railbird v4 App-Ready Colab NB $STEP (preferred=$PREF_GPU, session=$SESSION) ==="
colab usage || true

allocate_gpu() {
  local g="$1"
  local hm=""
  if [[ "$g" == "T4" || "$g" == "A100" ]]; then
    hm="--high-mem"
  fi
  colab new -s "$SESSION" --gpu "$g" $hm
}

if ! allocate_gpu "$PREF_GPU"; then
  echo "[WARN] $PREF_GPU unavailable, falling back to T4 --high-mem..."
  colab stop -s "$SESSION" 2>/dev/null || true
  allocate_gpu "T4"
fi

colab upload -s "$SESSION" "$REPO/art/palette/railbird.hex" "/content/railbird.hex"

if [[ "$STEP" == "1" ]]; then
  echo "[NB 1] Packaging Gemini Dolly/Artie 8-pose master + Regulars portraits..."
  python3 -c '
import json, zipfile
from pathlib import Path
from PIL import Image
repo = Path("/home/antigravity/NCSTATEPACK16/Railbird")
art = Path("/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/133afc17-6171-4ebc-a7ca-9aed9ca0062c")
out = repo / "packages/tools/colab/downloads/v5_cast_masters.zip"
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:
    zf.write(art / "v4_dolly_artie_poses_1798688145537.jpg", "dolly_artie_poses.jpg")
    for who in ["frank", "nora", "trixie", "lou", "maya", "tommy"]:
        p = repo / "packages/game/public/assets" / f"{who}.png"
        im = Image.open(p).convert("RGBA")
        j = json.loads((repo / "packages/game/public/assets" / f"{who}.json").read_text())
        f0 = j["frames"]["0"]["frame"] if isinstance(j["frames"], dict) else j["frames"][0]["frame"]
        crop = im.crop((f0["x"], f0["y"], f0["x"] + f0["w"], f0["y"] + f0["h"]))
        tmp = repo / "packages/tools/colab/downloads" / f"_ref_{who}.png"
        crop.save(tmp)
        zf.write(tmp, f"reg_{who}.png")
        tmp.unlink()
print("Packed v5_cast_masters.zip")
'
  colab upload -s "$SESSION" "$DL_DIR/v5_cast_masters.zip" "/content/v5_cast_masters.zip"
elif [[ "$STEP" == "2" ]]; then
  echo "[NB 2] Packaging Gemini court cards & HUD/prop masters..."
  python3 -c '
import zipfile
from pathlib import Path
repo = Path("/home/antigravity/NCSTATEPACK16/Railbird")
art = Path("/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/133afc17-6171-4ebc-a7ca-9aed9ca0062c")
out = repo / "packages/tools/colab/downloads/v5_prop_masters.zip"
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:
    zf.write(art / "v4_court_cards_master_1798688148638.jpg", "court_cards_master.jpg")
    zf.write(art / "v4_hud_props_master_1798688145700.jpg", "hud_props_master.jpg")
print("Packed v5_prop_masters.zip")
'
  colab upload -s "$SESSION" "$DL_DIR/v5_prop_masters.zip" "/content/v5_prop_masters.zip"
fi

colab exec -s "$SESSION" --timeout "$TIMEOUT" -f "$SCRIPT"
colab download -s "$SESSION" "$REMOTE_ZIP" "$LOCAL_ZIP"
python3 -m zipfile -t "$LOCAL_ZIP"
echo "[VERIFIED] $LOCAL_ZIP downloaded & integrity-checked!"
