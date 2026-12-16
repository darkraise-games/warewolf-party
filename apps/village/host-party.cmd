@echo off
setlocal
cd /d "%~dp0"
echo Private LAN host for Werewolf: Lies by Firelight
echo Only run this on a network you trust. Closing this console ends all hosted games.
echo Browser players can open the local HTTP link printed below.
echo For native offline play, choose Wi-Fi or hotspot in the game.
set "VILLAGE_BIND=0.0.0.0"
set "VILLAGE_MATCHMAKING=1"
node.exe host.cjs 17971 "..\web"
pause
