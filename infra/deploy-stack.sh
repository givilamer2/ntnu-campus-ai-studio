#!/usr/bin/env bash
set -euo pipefail

api_image="${1:?Usage: deploy-stack.sh API_IMAGE GAME_IMAGE GAME_BACKEND DOMAIN}"
game_image="${2:?Usage: deploy-stack.sh API_IMAGE GAME_IMAGE GAME_BACKEND DOMAIN}"
game_backend="${3:?Usage: deploy-stack.sh API_IMAGE GAME_IMAGE GAME_BACKEND DOMAIN}"
domain="${4:?Usage: deploy-stack.sh API_IMAGE GAME_IMAGE GAME_BACKEND DOMAIN}"

if [[ ! "$api_image" =~ ^ghcr\.io/[a-z0-9._-]+/[a-z0-9._-]+:[a-f0-9]{40}-api$ ]]; then
  echo "Expected API image ghcr.io/owner/repository:<full-commit-sha>-api." >&2
  exit 1
fi
if [[ ! "$game_image" =~ ^ghcr\.io/[a-z0-9._-]+/[a-z0-9._-]+:[a-f0-9]{40}-game$ ]]; then
  echo "Expected game image ghcr.io/owner/repository:<full-commit-sha>-game." >&2
  exit 1
fi
if [ "$game_backend" != "custom" ] && [ "$game_backend" != "firebase" ]; then
  echo "game_backend must be 'custom' or 'firebase'." >&2
  exit 1
fi
if [[ ! "$domain" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ ]]; then
  echo "Invalid public domain: $domain" >&2
  exit 1
fi

# ---------------------------------------------------------------- data volume
# The SQLite database lives on a dedicated block volume so it survives every
# redeploy. Format only when the device has no filesystem yet, so an existing
# database is never wiped.
DATA_MOUNT=/var/lib/ntnu-campus
CADDYFILE=/etc/caddy/Caddyfile
CADDY_BACKUP=/etc/caddy/Caddyfile.ntnu-previous
API_PORT=3001
GAME_PORT=3000
MONITOR_PORT=9443
BESZEL_PORT=8090
BESZEL_DIR="$DATA_MOUNT/beszel"
BESZEL_SOCKET_DIR="$DATA_MOUNT/beszel_socket"
BESZEL_AGENT_DIR="$DATA_MOUNT/beszel_agent"
MONITOR_ENV_FILE=/etc/ntnu-campus-monitor.env

find_data_device() {
  for candidate in /dev/oracleoci/oraclevdb /dev/oracleoci/oraclevdc /dev/sdb /dev/vdb; do
    if [ -b "$candidate" ]; then
      echo "$candidate"
      return 0
    fi
  done
  return 1
}

DATA_DEVICE="$(find_data_device || true)"
sudo -n mkdir -p "$DATA_MOUNT"

if [ -n "$DATA_DEVICE" ]; then
  echo "Using data volume $DATA_DEVICE"
  if ! sudo -n blkid "$DATA_DEVICE" >/dev/null 2>&1; then
    echo "Formatting new data volume $DATA_DEVICE"
    sudo -n mkfs.ext4 -F "$DATA_DEVICE"
  fi
  if ! mountpoint -q "$DATA_MOUNT"; then
    sudo -n mount "$DATA_DEVICE" "$DATA_MOUNT"
  fi
  if ! grep -q "$DATA_DEVICE" /etc/fstab; then
    echo "$DATA_DEVICE $DATA_MOUNT ext4 defaults,nofail 0 2" | sudo -n tee -a /etc/fstab >/dev/null
  fi
else
  echo "WARNING: no data volume found; the database will live on the boot disk." >&2
fi

sudo -n mkdir -p "$DATA_MOUNT/db"
sudo -n chown -R 1000:1000 "$DATA_MOUNT/db"
echo "Database directory: $(df -h "$DATA_MOUNT/db" | tail -n 1)"

MONITOR_EMAIL="$(sudo -n sed -n 's/^MONITOR_EMAIL=//p' "$MONITOR_ENV_FILE" 2>/dev/null | head -n 1 || true)"
MONITOR_PASSWORD="$(sudo -n sed -n 's/^MONITOR_PASSWORD=//p' "$MONITOR_ENV_FILE" 2>/dev/null | head -n 1 || true)"
if [ -z "$MONITOR_EMAIL" ] || [ -z "$MONITOR_PASSWORD" ]; then
  echo "Missing MONITOR_EMAIL or MONITOR_PASSWORD in $MONITOR_ENV_FILE." >&2
  exit 1
fi

# ------------------------------------------------------------ previous state
previous_api_image="$(docker inspect --format '{{.Config.Image}}' ntnu-campus-api 2>/dev/null || true)"
previous_game_image="$(docker inspect --format '{{.Config.Image}}' ntnu-campus-game 2>/dev/null || true)"
legacy_image="$(docker inspect --format '{{.Config.Image}}' ntnu-campus 2>/dev/null || true)"
had_caddy_backup=0
if sudo -n cp -a "$CADDYFILE" "$CADDY_BACKUP" 2>/dev/null; then
  had_caddy_backup=1
fi

run_api() {
  docker run -d \
    --name ntnu-campus-api \
    --restart unless-stopped \
    --publish "127.0.0.1:${API_PORT}:3000" \
    --env-file /etc/ntnu-campus.env \
    --env DATA_DIR=/data \
    --env SERVE_GAME=0 \
    --volume "$DATA_MOUNT/db:/data" \
    "$1"
}

run_game() {
  docker run -d \
    --name ntnu-campus-game \
    --restart unless-stopped \
    --publish "127.0.0.1:${GAME_PORT}:80" \
    "$1"
}

run_monitor() {
  local login_json login_body auth_token info_json beszel_key token_json beszel_token
  docker rm -f ntnu-campus-monitor ntnu-campus-monitor-agent >/dev/null 2>&1 || true
  sudo -n mkdir -p "$BESZEL_DIR" "$BESZEL_SOCKET_DIR" "$BESZEL_AGENT_DIR"
  sudo -n chown -R 1000:1000 "$BESZEL_DIR" "$BESZEL_SOCKET_DIR" "$BESZEL_AGENT_DIR"

  docker run -d \
    --name ntnu-campus-monitor \
    --restart unless-stopped \
    --publish "127.0.0.1:${BESZEL_PORT}:8090" \
    --env APP_URL="https://${domain}:${MONITOR_PORT}" \
    --env USER_EMAIL="$MONITOR_EMAIL" \
    --env USER_PASSWORD="$MONITOR_PASSWORD" \
    --env CHECK_UPDATES=false \
    --volume "$BESZEL_DIR:/beszel_data" \
    --volume "$BESZEL_SOCKET_DIR:/beszel_socket" \
    henrygd/beszel:0.21.2 || return 1

  for _attempt in $(seq 1 30); do
    if curl --fail --silent --max-time 5 "http://127.0.0.1:${BESZEL_PORT}/api/beszel/first-run" >/dev/null 2>&1; then
      break
    fi
    sleep 2
  done

  login_body="$(printf '{"identity":"%s","password":"%s"}' "$MONITOR_EMAIL" "$MONITOR_PASSWORD")"
  login_json="$(curl --fail --silent --show-error --max-time 10 -X POST \
    "http://127.0.0.1:${BESZEL_PORT}/api/collections/users/auth-with-password" \
    -H 'Content-Type: application/json' --data "$login_body" 2>/dev/null)" || return 1
  auth_token="$(printf '%s' "$login_json" | python3 -c 'import json,sys; print(json.load(sys.stdin)["token"])' 2>/dev/null)" || return 1
  info_json="$(curl --fail --silent --show-error --max-time 10 \
    "http://127.0.0.1:${BESZEL_PORT}/api/beszel/info" \
    -H "Authorization: $auth_token" 2>/dev/null)" || return 1
  beszel_key="$(printf '%s' "$info_json" | python3 -c 'import json,sys; print(json.load(sys.stdin)["key"])' 2>/dev/null)" || return 1
  token_json="$(curl --fail --silent --show-error --max-time 10 \
    "http://127.0.0.1:${BESZEL_PORT}/api/beszel/universal-token" \
    -H "Authorization: $auth_token" 2>/dev/null)" || return 1
  beszel_token="$(printf '%s' "$token_json" | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d.get("token","") if d.get("active") else "")' 2>/dev/null)" || return 1
  if [ -z "$beszel_token" ]; then
    token_json="$(curl --fail --silent --show-error --max-time 10 -X POST \
      "http://127.0.0.1:${BESZEL_PORT}/api/beszel/universal-token" \
      -H "Authorization: $auth_token" -H 'Content-Type: application/json' \
      --data '{"enable":1,"permanent":1}' 2>/dev/null)" || return 1
    beszel_token="$(printf '%s' "$token_json" | python3 -c 'import json,sys; print(json.load(sys.stdin)["token"])' 2>/dev/null)" || return 1
  fi
  test -n "$beszel_key" && test -n "$beszel_token" || return 1

  docker run -d \
    --name ntnu-campus-monitor-agent \
    --restart unless-stopped \
    --network host \
    --volume "$BESZEL_AGENT_DIR:/var/lib/beszel-agent" \
    --volume "$BESZEL_SOCKET_DIR:/beszel_socket" \
    --volume /var/run/docker.sock:/var/run/docker.sock:ro \
    --env LISTEN=/beszel_socket/beszel.sock \
    --env HUB_URL="http://127.0.0.1:${BESZEL_PORT}" \
    --env TOKEN="$beszel_token" \
    --env KEY="$beszel_key" \
    henrygd/beszel-agent:0.21.2 || return 1

  local systems_json systems_count="0"
  for _attempt in $(seq 1 30); do
    systems_json="$(curl --fail --silent --show-error --max-time 10 \
      "http://127.0.0.1:${BESZEL_PORT}/api/collections/systems/records?perPage=1" \
      -H "Authorization: $auth_token" 2>/dev/null)" || systems_json=""
    systems_count="$(printf '%s' "$systems_json" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("totalItems", 0))' 2>/dev/null || echo 0)"
    [ "$systems_count" -gt 0 ] && break
    sleep 2
  done
  if [ "$systems_count" -le 0 ]; then
    docker logs --tail 50 ntnu-campus-monitor-agent >&2 || true
    echo "Beszel agent did not register a system." >&2
    return 1
  fi
}

run_legacy() {
  docker run -d \
    --name ntnu-campus \
    --restart unless-stopped \
    --publish "127.0.0.1:3000:3000" \
    --env-file /etc/ntnu-campus.env \
    --env DATA_DIR=/data \
    --volume "$DATA_MOUNT/db:/data" \
    "$1"
}

remove_stack_containers() {
  docker rm -f ntnu-campus-api ntnu-campus-game ntnu-campus >/dev/null 2>&1 || true
}

start_stack() {
  remove_stack_containers
  run_api "$1" || return 1
  run_game "$2" || return 1
}

write_caddyfile() {
  local config ws_route=""
  if [ "$game_backend" = "custom" ]; then
    ws_route="    handle /ws* {
        reverse_proxy 127.0.0.1:$API_PORT
    }"
  fi
  config="$(cat <<CADDY
$domain {
    handle /api/* {
        reverse_proxy 127.0.0.1:$API_PORT
    }
$ws_route
    handle {
        reverse_proxy 127.0.0.1:$GAME_PORT
    }
    encode gzip zstd
}

https://$domain:$MONITOR_PORT {
    reverse_proxy 127.0.0.1:$BESZEL_PORT
}
CADDY
)"
  printf '%s\n' "$config" | sudo -n tee "$CADDYFILE" >/dev/null || return 1
  sudo -n caddy fmt --overwrite "$CADDYFILE" >/dev/null 2>&1 || true
  sudo -n caddy validate --config "$CADDYFILE" >/dev/null || return 1
  sudo -n systemctl reload caddy || return 1
}

restore_caddyfile() {
  if [ "$had_caddy_backup" -eq 1 ]; then
    sudo -n cp "$CADDY_BACKUP" "$CADDYFILE" || true
    sudo -n caddy validate --config "$CADDYFILE" >/dev/null 2>&1 || true
    sudo -n systemctl reload caddy >/dev/null 2>&1 || true
  fi
}

wait_for_health() {
  for _attempt in $(seq 1 30); do
    if curl --fail --silent --show-error --max-time 5 "http://127.0.0.1:${API_PORT}/api/health" >/dev/null \
      && curl --fail --silent --show-error --max-time 5 "http://127.0.0.1:${GAME_PORT}/" >/dev/null; then
      return 0
    fi
    sleep 2
  done
  return 1
}

rollback() {
  echo "Deployment failed; restoring the previous runtime." >&2
  docker logs --tail 50 ntnu-campus-api >&2 || true
  docker logs --tail 50 ntnu-campus-game >&2 || true
  remove_stack_containers
  restore_caddyfile

  if [ -n "$previous_api_image" ] && [ -n "$previous_game_image" ]; then
    echo "Restoring previous API and game images." >&2
    run_api "$previous_api_image" || true
    run_game "$previous_game_image" || true
  elif [ -n "$legacy_image" ]; then
    echo "Restoring the previous single-container image." >&2
    run_legacy "$legacy_image" || true
  else
    echo "No previous image was available to restore." >&2
  fi
}

# Pull both images before stopping the running stack, so a registry failure
# leaves the live service untouched.
docker pull "$api_image"
docker pull "$game_image"

docker pull henrygd/beszel:0.21.2
docker pull henrygd/beszel-agent:0.21.2
if ! run_monitor; then
  echo "WARNING: Beszel monitor did not start." >&2
fi
for _attempt in $(seq 1 30); do
  if curl --fail --silent --max-time 5 "http://127.0.0.1:${BESZEL_PORT}/api/beszel/first-run" >/dev/null 2>&1; then
    break
  fi
  sleep 2
done
if ! curl --fail --silent --max-time 5 "http://127.0.0.1:${BESZEL_PORT}/api/beszel/first-run" >/dev/null 2>&1; then
  echo "WARNING: Beszel monitor health check did not pass; app deployment will continue." >&2
fi
docker ps --filter name=ntnu-campus-monitor --format '{{.Names}}\t{{.Status}}' || true

if ! start_stack "$api_image" "$game_image"; then
  rollback
  exit 1
fi

if ! write_caddyfile; then
  rollback
  exit 1
fi

if ! wait_for_health; then
  rollback
  exit 1
fi

# Success: the legacy single-container deployment is no longer needed.
docker rm -f ntnu-campus >/dev/null 2>&1 || true
for old_image in "$previous_api_image" "$previous_game_image" "$legacy_image"; do
  if [ -n "$old_image" ] && [ "$old_image" != "$api_image" ] && [ "$old_image" != "$game_image" ]; then
    docker image rm "$old_image" >/dev/null 2>&1 || true
  fi
done
sudo -n rm -f "$CADDY_BACKUP" 2>/dev/null || true

echo "API:  $api_image -> 127.0.0.1:${API_PORT}"
echo "Game: $game_image -> 127.0.0.1:${GAME_PORT}"
echo "Monitor: https://${domain}:${MONITOR_PORT} -> 127.0.0.1:${BESZEL_PORT}"
if [ "$game_backend" = "custom" ]; then
  echo "Caddy: /api/* and /ws* -> API, everything else -> game"
else
  echo "Caddy: /api/* -> API, everything else -> game (Firebase mode has no /ws proxy)"
fi
