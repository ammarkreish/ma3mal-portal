#!/bin/bash
cd "$(dirname "$0")"
echo "==== تجربة البورتال على هالكمبيوتر (بدون Firebase حقيقي) ===="
command -v node >/dev/null || { echo "لازم تنزّل Node.js من https://nodejs.org"; read; exit 1; }
command -v java >/dev/null || { echo "لازم تنزّل Java 21 من https://adoptium.net"; read; exit 1; }
echo "بعد ما يكتب All emulators ready افتح المتصفح على: http://localhost:5000"
(sleep 25; open http://localhost:5000) &
IMP=""; [ -f .local-data/firebase-export-metadata.json ] && IMP="--import=.local-data"
npx --yes firebase-tools@14 emulators:start --project demo-ma3mal --only auth,firestore,hosting $IMP --export-on-exit=.local-data
