#!/bin/sh
cd /game
GAME_PORT=9999 ./godot --headless --path . -- --server &
exec node /proxy/proxy.js
