#!/usr/bin/env bash
set -euo pipefail

game_image="${1:?Usage: deploy-game-only.sh GAME_IMAGE}"

if [[ ! "$game_image" =~ ^ghcr\.io/[a-z0-9._-]+/[a-z0-9._-]+:[a-f0-9]{40}-game$ ]]; then
  echo "Expected game image ghcr.io/owner/repository:<full-commit-sha>-game." >&2
  exit 1
fi

api_image="$(docker inspect --format '{{.Config.Image}}' ntnu-campus-api 2>/dev/null || true)"
if [ -z "$api_image" ]; then
  echo "The API stack is not deployed. Run the full deploy first." >&2
  exit 1
fi
if [ "$(docker inspect --format '{{.State.Running}}' ntnu-campus-api 2>/dev/null || true)" != "true" ]; then
  echo "The API container is not running. Run the full deploy first." >&2
  exit 1
fi

previous_game_image="$(docker inspect --format '{{.Config.Image}}' ntnu-campus-game 2>/dev/null || true)"

run_game() {
  docker run -d \
    --name ntnu-campus-game \
    --restart unless-stopped \
    --publish "127.0.0.1:3000:80" \
    "$1"
}

restore_previous() {
  docker rm -f ntnu-campus-game >/dev/null 2>&1 || true
  if [ -n "$previous_game_image" ]; then
    run_game "$previous_game_image" || true
  fi
}

echo "Pulling game image $game_image"
docker pull "$game_image"
docker rm -f ntnu-campus-game >/dev/null 2>&1 || true

if ! run_game "$game_image"; then
  docker logs --tail 50 ntnu-campus-game >&2 || true
  restore_previous
  echo "Could not start the game image; restored the previous game when available." >&2
  exit 1
fi

healthy=0
for _attempt in $(seq 1 30); do
  if curl --fail --silent --show-error --max-time 5 "http://127.0.0.1:3000/" >/dev/null; then
    healthy=1
    break
  fi
  sleep 2
done

if [ "$healthy" -ne 1 ]; then
  docker logs --tail 50 ntnu-campus-game >&2 || true
  restore_previous
  echo "Game health check failed; restored the previous game when available." >&2
  exit 1
fi

if [ -n "$previous_game_image" ] && [ "$previous_game_image" != "$game_image" ]; then
  docker image rm "$previous_game_image" >/dev/null 2>&1 || true
fi

echo "Game: $game_image -> 127.0.0.1:3000 (API unchanged: $api_image)"
