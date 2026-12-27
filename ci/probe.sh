#!/usr/bin/env bash
# probe.sh - measures how long campus-notes is unavailable during a deployment.
# Usage: ci/probe.sh http://<target-ip>:3000/health [seconds]
# Default: 120 seconds

URL="${1:?usage: probe.sh <url> [seconds]}"
DURATION="${2:-120}"
INTERVAL=0.2

# Five requests per second
ok=0
failed=0
run=0
longest=0

start_s=$(date +%s)

while [ $(( $(date +%s) - start_s )) -lt "$DURATION" ]; do

    # Give up on any single request after one second
    code=$(curl -s -m 1 -o /dev/null -w '%{http_code}' "$URL")

    if [ "$code" = 200 ]; then
        ok=$((ok + 1))
        run=0
    else
        failed=$((failed + 1))
        run=$((run + 1))

        [ "$run" -gt "$longest" ] && longest=$run

        echo "$(date +%T) DOWN (HTTP $code)"
    fi

    sleep "$INTERVAL"
done

echo "requests ok=$ok failed=$failed longest-outage=${longest} consecutive failures (~$(awk "BEGIN{print $longest*$INTERVAL}")s or more)"
