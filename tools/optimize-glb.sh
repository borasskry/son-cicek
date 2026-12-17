#!/usr/bin/env bash
# Shrink a (Meshy) GLB for the phone budget: dedup/prune, optional simplify to a triangle ratio,
# textures resized + WebP, meshopt geometry/animation compression. Runs gltf-transform through npx
# (no project dependency). Keeps skins/animations.
# usage: tools/optimize-glb.sh in.glb out.glb [textureSize=1024] [simplifyRatio=1 (no simplify)]
# example: tools/optimize-glb.sh assets-src/meshy/pas7/pas7_rigged.glb public/models/pas7.glb 1024 0.5
set -euo pipefail
IN="$1"; OUT="$2"; TEX="${3:-1024}"; RATIO="${4:-1}"
GT="npx --yes @gltf-transform/cli@4"
SIMPLIFY="false"; [ "$RATIO" != "1" ] && SIMPLIFY="true"
$GT optimize "$IN" "$OUT" \
  --compress meshopt \
  --texture-compress webp --texture-size "$TEX" \
  --simplify "$SIMPLIFY" --simplify-ratio "$RATIO" --simplify-error 0.001 \
  --instance false --join false --flatten false --palette false
ls -l "$IN" "$OUT" | awk '{print $5, $9}'
SIZE=$(stat -c %s "$OUT")
if [ "$SIZE" -gt 2097152 ]; then echo "UYARI: $OUT 2 MB'tan büyük ($SIZE bayt) — doku boyutunu (512) ya da sadeleştirme oranını düşür."; fi
