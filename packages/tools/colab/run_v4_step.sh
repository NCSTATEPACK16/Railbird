#!/usr/bin/env bash
# Sequential runner for Railbird v3.5 Colab Overhaul Notebooks (NB 1, NB 2, NB 3).
# Enforces strict credit safety: always stops the Colab GPU session on exit or error.
set -euo pipefail

STEP="${1:?Usage: run_v4_step.sh <1|2|3>}"
GPU="${COLAB_GPU:-T4}"
REPO="/home/antigravity/NCSTATEPACK16/Railbird"
DL_DIR="$REPO/packages/tools/colab/downloads"
mkdir -p "$DL_DIR"

case "$STEP" in
  1)
    SESSION="railbird-v4-nb1"
    SCRIPT="$REPO/packages/tools/colab/run_v4_nb1_title_tables.py"
    REMOTE_ZIP="/content/v4_nb1_title_tables.zip"
    LOCAL_ZIP="$DL_DIR/v4_nb1_title_tables.zip"
    TIMEOUT=900
    ;;
  2)
    SESSION="railbird-v4-nb2"
    SCRIPT="$REPO/packages/tools/colab/run_v4_nb2_fluid_cast.py"
    REMOTE_ZIP="/content/v4_nb2_fluid_cast.zip"
    LOCAL_ZIP="$DL_DIR/v4_nb2_fluid_cast.zip"
    TIMEOUT=1800
    ;;
  3)
    SESSION="railbird-v4-nb3"
    SCRIPT="$REPO/packages/tools/colab/run_v4_nb3_cards_chips_fx.py"
    REMOTE_ZIP="/content/v4_nb3_cards_chips_fx.zip"
    LOCAL_ZIP="$DL_DIR/v4_nb3_cards_chips_fx.zip"
    TIMEOUT=900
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

echo "=== Starting Railbird v3.5 Colab NB $STEP on $GPU (session=$SESSION) ==="
colab usage || true
HIGH_MEM_FLAG=""
if [[ "$GPU" == "T4" || "$GPU" == "A100" ]]; then
  HIGH_MEM_FLAG="--high-mem"
fi
colab new -s "$SESSION" --gpu "$GPU" $HIGH_MEM_FLAG
colab upload -s "$SESSION" "$REPO/art/palette/railbird.hex" "/content/railbird.hex"

if [[ "$STEP" == "2" ]]; then
  echo "[NB 2] Packaging reference portraits for upload..."
  python3 -c '
import json, zipfile
from pathlib import Path
from PIL import Image
repo = Path("/home/antigravity/NCSTATEPACK16/Railbird")
out = repo / "packages/tools/colab/downloads/cast_refs.zip"
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:
    for who in ["dolly", "artie", "frank", "nora", "trixie"]:
        p = repo / "packages/game/public/assets" / f"{who}.png"
        im = Image.open(p).convert("RGBA")
        j = json.loads((repo / "packages/game/public/assets" / f"{who}.json").read_text())
        f0 = j["frames"]["0"]["frame"] if isinstance(j["frames"], dict) else j["frames"][0]["frame"]
        crop = im.crop((f0["x"], f0["y"], f0["x"] + f0["w"], f0["y"] + f0["h"]))
        tmp = repo / "packages/tools/colab/downloads" / f"ref_{who}.png"
        crop.save(tmp)
        zf.write(tmp, f"{who}.png")
        tmp.unlink()
print("Packed cast_refs.zip")
'
  colab upload -s "$SESSION" "$DL_DIR/cast_refs.zip" "/content/cast_refs.zip"
fi

colab exec -s "$SESSION" --timeout "$TIMEOUT" -f "$SCRIPT"
colab download -s "$SESSION" "$REMOTE_ZIP" "$LOCAL_ZIP"
python3 -m zipfile -t "$LOCAL_ZIP"
echo "[VERIFIED] $LOCAL_ZIP downloaded & integrity-checked!"
