@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ==== تجربة البورتال على هالكمبيوتر (بدون إنترنت ولا Firebase) ====
where node >nul 2>nul || (echo لازم تنزّل Node.js من https://nodejs.org & pause & exit /b)
where java >nul 2>nul || (echo لازم تنزّل Java 21 من https://adoptium.net & pause & exit /b)
echo بعد ما يكتب "All emulators ready" افتح المتصفح على: http://localhost:5000
start "" http://localhost:5000
set IMP=
if exist ".local-data\firebase-export-metadata.json" set IMP=--import=.local-data
call npx --yes firebase-tools@14 emulators:start --project demo-ma3mal --only auth,firestore,hosting %IMP% --export-on-exit=.local-data
pause
