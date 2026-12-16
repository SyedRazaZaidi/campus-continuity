@echo off
setlocal EnableExtensions DisableDelayedExpansion
title Campus Continuity
pushd "%~dp0" || goto error
echo.
echo   Campus Continuity   /   Local simulation
echo   Keep this window open. Press Ctrl+C to stop.
echo.
if not exist "scripts\windows.py" goto extract
if not exist "web\dist\index.html" goto extract
if exist "runtime\python.exe" goto launch
echo   Preparing a private Python runtime for this project...
powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $file='python-embed.zip'; Invoke-WebRequest 'https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip' -UseBasicParsing -OutFile $file; if ((Get-FileHash $file -Algorithm SHA256).Hash -ne '4acbed6dd1c744b0376e3b1cf57ce906f9dc9e95e68824584c8099a63025a3c3') {throw 'Invalid Python download'}; Expand-Archive -LiteralPath $file -DestinationPath runtime -Force; Remove-Item -LiteralPath $file"
if errorlevel 1 goto error
:launch
"runtime\python.exe" -X utf8 -B -u "scripts\windows.py" %*
if errorlevel 1 goto error
popd
exit /b 0

:extract
echo   Use Extract All on the ZIP before opening START.bat.
echo   Keep the launcher in the folder with scripts, backend and web.
goto wait
:error
echo.
echo   Startup stopped. Check the message above.
echo   Extract the whole project into a writable folder such as C:\Campus.
echo   The source-only version needs internet for its first start.
:wait
pause
exit /b 1
