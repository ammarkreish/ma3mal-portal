#!/bin/sh
# بيعمل نسخة تجريبية من البورتال بمجلد demo/ بتشتغل بالمتصفح بدون Firebase
set -e
cd "$(dirname "$0")/.."
rm -rf demo && cp -r docs demo && rm -f demo/sw.js
cp src/demo-firebase.js demo/vendor/firebase.js
sed -i.bak 's/apiKey: "[^"]*"/apiKey: "demo-browser"/' demo/firebase-config.js && rm -f demo/firebase-config.js.bak
echo "demo/ جاهز"
