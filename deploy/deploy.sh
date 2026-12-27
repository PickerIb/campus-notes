#!/usr/bin/env bash
# Activity 17 - Automated deployment with rollback
# Runs on the target Ubuntu VM

set -euo pipefail

IMAGE="${1:?usage: deploy.sh <image> <bind-ip>}"
BIND_IP="${2:?usage: deploy.sh <image> <bind-ip>}"

NAME=campus-notes
APP_DIR=/opt/campus-notes
ENV_FILE="$APP_DIR/campus-notes.env"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-60}"

# Restrict deployment to the isolated lab interface
if [ "$BIND_IP" != "192.168.56.101" ]; then
    echo "ERROR: Deployment must use the lab IP"
    exit 1
fi

# 1. Store the session secret received through standard input
umask 077

SECRET="$(cat)"

if [ -n "$SECRET" ]; then
    printf 'SESSION_SECRET=%s\n' "$SECRET" > "$ENV_FILE"
fi

[ -s "$ENV_FILE" ] || {
    echo "No session secret available"
    exit 1
}

chmod 600 "$ENV_FILE"
unset SECRET

# 2. Remember the currently deployed image
PREVIOUS="$(docker inspect --format '{{.Config.Image}}' \
    "$NAME" 2>/dev/null || true)"

echo "Current image: ${PREVIOUS:-none}"
echo "New image: $IMAGE"

# 3. Pull the new image before removing the running container
docker pull "$IMAGE"

# Start the application
start() {
    docker run -d \
        --name "$NAME" \
        --restart unless-stopped \
        -p "$BIND_IP:3000:3000" \
        --env-file "$ENV_FILE" \
        -v campus-notes-data:/app/data \
        "$1" >/dev/null
}

# Wait for Docker to report a healthy container
wait_healthy() {
    local timeout="$1"

    for _ in $(seq "$timeout"); do
        STATUS="$(docker inspect \
            --format '{{.State.Health.Status}}' \
            "$NAME" 2>/dev/null || true)"

        if [ "$STATUS" = "healthy" ]; then
            return 0
        fi

        sleep 1
    done

    return 1
}

# 4. Recreate the application container
docker rm -f "$NAME" >/dev/null 2>&1 || true

# 5. Verify deployment or automatically roll back
if start "$IMAGE" && wait_healthy "$HEALTH_TIMEOUT"; then

    echo "$(date -u +%FT%TZ) $IMAGE" \
        >> "$APP_DIR/releases.log"

    echo "DEPLOYED $IMAGE"

else

    echo "NOT HEALTHY after ${HEALTH_TIMEOUT}s"

    docker logs --tail 20 "$NAME" || true

    docker rm -f "$NAME" >/dev/null 2>&1 || true

    if [ -n "$PREVIOUS" ]; then

        echo "Restoring previous release"

        if start "$PREVIOUS" && wait_healthy 60; then
            echo "ROLLED BACK to $PREVIOUS"
        else
            echo "ROLLBACK ALSO UNHEALTHY"
            exit 2
        fi

    fi

    exit 1
fi
