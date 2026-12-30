#!/usr/bin/env bash
# Sequential, credit-safe Colab GPU step runner.
# Guarantees `colab stop -s <session>` runs ONLY AFTER download succeeds OR immediately on error!
set -euo pipefail

STEP="${1:?Usage: run_step.sh <1|2|3>}"
GPU="${COLAB_GPU:-L4}"
DL_DIR="packages/tools/colab/downloads"
mkdir -p "$DL_DIR"

SESSION="railbird-s${STEP}"
cleanup() {
  local rc=$?
  echo "[CLEANUP] Releasing Colab GPU session ${SESSION} (exit=${rc})..."
  colab stop -s "$SESSION" || true
  colab usage || true
  exit "$rc"
}
trap cleanup EXIT INT TERM

echo "=== Starting Railbird Colab Step ${STEP} on ${GPU} (session=${SESSION}) ==="
colab usage || true
HIGH_MEM_FLAG=""
if [[ "$GPU" == "T4" || "$GPU" == "A100" ]]; then
  HIGH_MEM_FLAG="--high-mem"
fi
colab new -s "$SESSION" --gpu "$GPU" $HIGH_MEM_FLAG

case "$STEP" in
  1)
    colab upload -s "$SESSION" "art/palette/railbird.hex" "/content/railbird.hex"
    colab exec -s "$SESSION" --timeout 900 -f "packages/tools/colab/run_step1_cast_table.py"
    colab download -s "$SESSION" "/content/01_cast_and_table.zip" "${DL_DIR}/01_cast_and_table.zip"
    python3 -m zipfile -t "${DL_DIR}/01_cast_and_table.zip"
    echo "[VERIFIED] ${DL_DIR}/01_cast_and_table.zip downloaded & integrity-checked!"
    ;;
  2)
    # Bundle existing clean poses + Step 1 clean poses into /tmp/step2_inputs.zip
    python3 -c "
import pathlib, zipfile
zout = pathlib.Path('/tmp/step2_inputs.zip')
s1 = pathlib.Path('${DL_DIR}/01_cast_and_table.zip')
assert s1.exists(), 'Run Step 1 first!'
with zipfile.ZipFile(zout, 'w', zipfile.ZIP_DEFLATED) as zf:
    for who in ('dolly', 'dealer_alt', 'frank', 'trixie'):
        for p in sorted(pathlib.Path(f'art/clean/{who}').glob('*.png')):
            zf.write(p, f'{who}/{p.name}')
    with zipfile.ZipFile(s1, 'r') as z1:
        for name in z1.namelist():
            if name.startswith('clean/') and not name.startswith('clean/props/') and name.endswith('.png'):
                rel = name[len('clean/'):]
                zf.writestr(rel, z1.read(name))
print('Prepared step2_inputs.zip:', zout.stat().st_size, 'bytes')
"
    colab upload -s "$SESSION" "art/palette/railbird.hex" "/content/railbird.hex"
    colab upload -s "$SESSION" "/tmp/step2_inputs.zip" "/content/step2_inputs.zip"
    rm -f /tmp/step2_inputs.zip
    colab exec -s "$SESSION" --timeout 900 -f "packages/tools/colab/run_step2_animations.py"
    colab download -s "$SESSION" "/content/02_animations.zip" "${DL_DIR}/02_animations.zip"
    python3 -m zipfile -t "${DL_DIR}/02_animations.zip"
    echo "[VERIFIED] ${DL_DIR}/02_animations.zip downloaded & integrity-checked!"
    ;;
  3)
    colab exec -s "$SESSION" --timeout 900 -f "packages/tools/colab/run_step3_audio.py"
    colab download -s "$SESSION" "/content/03_audio.zip" "${DL_DIR}/03_audio.zip"
    python3 -m zipfile -t "${DL_DIR}/03_audio.zip"
    echo "[VERIFIED] ${DL_DIR}/03_audio.zip downloaded & integrity-checked!"
    ;;
  *)
    echo "Unknown step: $STEP (expected 1, 2, or 3)" >&2
    exit 2
    ;;
esac
