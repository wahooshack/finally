#!/usr/bin/env bash
# Stop and remove the FinAlly container. The finally-data volume is kept. Safe to run again.
set -euo pipefail

if docker container inspect finally > /dev/null 2>&1; then
  docker rm -f finally > /dev/null
fi
echo "Stopped. Data is kept in the finally-data volume."
