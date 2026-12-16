#!/bin/bash
cd "$(dirname "$0")"
PORT=8765
PID=$(lsof -nP -t -iTCP:"$PORT" -sTCP:LISTEN)
if [ -n "$PID" ]; then
  kill "$PID" 2>/dev/null
  sleep 0.3
fi
python3 start.py