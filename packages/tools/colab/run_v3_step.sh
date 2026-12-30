#!/usr/bin/env bash
# Sequential, credit-safe Colab GPU runner for Railbird v2.5 Tracks 1-3.
# Guarantees `colab stop -s <session>` runs ONLY AFTER download succeeds OR immediately on error!
set -euo pipefail

TRACK="${1:?Usage: run_v3_step.sh <1|2|3>}"
GPU="${COLAB_GPU:-T4}"
DL_DIR="packages/tools/colab/downloads"
mkdir -p "$DL_DIR"

SESSION="railbird-v3-s${TRACK}"
cleanup() {
  local rc=$?
  echo "[CLEANUP] Releasing Colab GPU session ${SESSION} (exit=${rc})..."
  colab stop -s "$SESSION" || true
  colab usage || true
  exit "$rc"
}
trap cleanup EXIT INT TERM

echo "=== Starting Railbird v2.5 Colab Track ${TRACK} on ${GPU} (session=${SESSION}) ==="
colab usage || true
HIGH_MEM_FLAG=""
if [[ "$GPU" == "T4" || "$GPU" == "A100" ]]; then
  HIGH_MEM_FLAG="--high-mem"
fi
colab new -s "$SESSION" --gpu "$GPU" $HIGH_MEM_FLAG

case "$TRACK" in
  1)
    colab upload -s "$SESSION" "art/palette/railbird.hex" "/content/railbird.hex"
    colab exec -s "$SESSION" --timeout 900 -f "packages/tools/colab/run_v3_step1_blender.py"
    colab download -s "$SESSION" "/content/v3_01_blender.zip" "${DL_DIR}/v3_01_blender.zip"
    python3 -m zipfile -t "${DL_DIR}/v3_01_blender.zip"
    echo "[VERIFIED] ${DL_DIR}/v3_01_blender.zip downloaded & integrity-checked!"
    ;;
  2)
    colab exec -s "$SESSION" --timeout 900 -f "packages/tools/colab/run_v3_step2_audio_v2.py"
    colab download -s "$SESSION" "/content/v3_02_audio_v2.zip" "${DL_DIR}/v3_02_audio_v2.zip"
    python3 -m zipfile -t "${DL_DIR}/v3_02_audio_v2.zip"
    echo "[VERIFIED] ${DL_DIR}/v3_02_audio_v2.zip downloaded & integrity-checked!"
    ;;
  3)
    colab exec -s "$SESSION" --timeout 900 -f "packages/tools/colab/run_v3_step3_solver_drills.py"
    colab download -s "$SESSION" "/content/v3_03_solver_drills.zip" "${DL_DIR}/v3_03_solver_drills.zip"
    python3 -m zipfile -t "${DL_DIR}/v3_03_solver_drills.zip"
    echo "[VERIFIED] ${DL_DIR}/v3_03_solver_drills.zip downloaded & integrity-checked!"
    ;;
  *)
    echo "Unknown track: $TRACK (expected 1, 2, or 3)" >&2
    exit 2
    ;;
esac
