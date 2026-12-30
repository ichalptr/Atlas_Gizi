@echo off
setlocal
set "PATH=%PATH%;C:\Program Files\nodejs"
for %%P in (8127 8128 8129) do (
  node "%~dp0start-atlas.cjs" %%P
  if not errorlevel 1 (
    if /i "%~1"=="--check" exit /b 0
    start "" "http://127.0.0.1:%%P/peta"
    exit /b 0
  )
)
echo Atlas belum siap. Periksa storage\logs\.
if /i not "%~1"=="--check" pause
exit /b 1

