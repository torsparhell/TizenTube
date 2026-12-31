#!/bin/sh
# Tor: bygger LG-pakken. Kjør fra hvor som helst: sh webos/build.sh
# Trenger: npm ci i mods/, og «ares-package» (npm i -g @webos-tools/cli).
set -e
cd "$(dirname "$0")/.."
(cd mods && npx rollup -c rollup.webos.config.js)
rm -rf webos/build/app webos/build/ipk
mkdir -p webos/build/app/webOSUserScripts webos/build/ipk
cp webos/app/* webos/build/app/
cp webos/build/userScript.js webos/build/app/webOSUserScripts/
"${ARES_PACKAGE:-ares-package}" -n webos/build/app webos/service -o webos/build/ipk
cp webos/build/ipk/*.ipk webos/TorTube.ipk
ls -l webos/TorTube.ipk
