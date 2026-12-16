@echo off
setlocal
cd /d "%~dp0"
set "VILLAGE_BIND=127.0.0.1"
set "VILLAGE_MATCHMAKING=1"
set "VILLAGE_MANAGEMENT=1"
set "VILLAGE_ADMIN_PORT=17972"
echo Werewolf: Lies by Firelight - local server
echo Game        http://127.0.0.1:17971
echo Dashboard   http://127.0.0.1:17972
echo Keep this window open. Closing it ends the games on this server.
node.exe host.cjs 17971 "..\web"
pause
