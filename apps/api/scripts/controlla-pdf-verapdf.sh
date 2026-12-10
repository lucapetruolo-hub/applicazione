#!/usr/bin/env bash
# Controlla che i PDF dei documenti siano PDF/A-2a (conservazione) e PDF/UA-1
# (accessibili) con veraPDF, lo strumento di riferimento della PDF Association
# (docs/changelog/2026-12-09-pdf-accessibili.md). Si usa nella CI, job foto-pdf.
#
# Uso: controlla-pdf-verapdf.sh <cartella con i PDF>
set -euo pipefail

DIR="${1:?cartella dei PDF}"
VERSION="1.30.4"
URL="https://software.verapdf.org/rel/1.30/verapdf-greenfield-${VERSION}-installer.zip"
# Impronta dell'installatore: se cambia, il download non è quello controllato.
SHA256="04415ef3f149526a3048b9889723e81320ddf013bd891bcc7f0f297f3eadcc23"
WORK="$(mktemp -d)"

curl -fsSL "$URL" -o "$WORK/installer.zip"
echo "$SHA256  $WORK/installer.zip" | sha256sum -c -
unzip -q "$WORK/installer.zip" -d "$WORK/installer"
cat > "$WORK/auto.xml" <<EOF
<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<AutomatedInstallation langpack="eng">
<com.izforge.izpack.panels.htmlhello.HTMLHelloPanel id="welcome"/>
<com.izforge.izpack.panels.target.TargetPanel id="install_dir"><installpath>$WORK/verapdf</installpath></com.izforge.izpack.panels.target.TargetPanel>
<com.izforge.izpack.panels.packs.PacksPanel id="sdk_pack_select">
<pack index="0" name="veraPDF GUI" selected="true"/>
<pack index="1" name="veraPDF Batch files" selected="true"/>
<pack index="2" name="veraPDF Validation model" selected="true"/>
<pack index="3" name="veraPDF Documentation" selected="false"/>
<pack index="4" name="veraPDF Sample Plugins" selected="false"/>
</com.izforge.izpack.panels.packs.PacksPanel>
<com.izforge.izpack.panels.install.InstallPanel id="install"/>
<com.izforge.izpack.panels.finish.FinishPanel id="finish"/>
</AutomatedInstallation>
EOF
java -jar "$WORK"/installer/verapdf-greenfield-*/verapdf-izpack-installer-*.jar "$WORK/auto.xml" >/dev/null
VERAPDF="$WORK/verapdf/verapdf"

failed=0
for flavour in 2a ua1; do
  echo "== veraPDF, profilo $flavour"
  # Testo semplice: una riga PASS/FAIL per file, poi le regole non rispettate.
  out="$("$VERAPDF" --flavour "$flavour" --format text --verbose "$DIR"/*.pdf || true)"
  echo "$out"
  if ! grep -q "^PASS" <<<"$out" || grep -q "^FAIL" <<<"$out"; then failed=1; fi
done
exit "$failed"
