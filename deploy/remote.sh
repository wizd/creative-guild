#!/usr/bin/env bash
# Runs on the server. Usage: remote.sh <release.tar.gz>
# Layout: ~/apps/creative-guild/{src,var,backups,.env}. Only the creative-guild container is touched.
set -euo pipefail

release=$(realpath "$1")
root="$HOME/apps/creative-guild"
image=creative-guild
mkdir -p "$root/var" "$root/backups"
cd "$root"

if [ ! -f .env ]; then
  (umask 077 && printf 'GUILD_API_TOKEN=%s\n' "$(openssl rand -hex 24)" > .env)
  echo "Created $root/.env with a new API token."
fi

rm -rf src.new
mkdir src.new
tar -xzf "$release" -C src.new
docker build --tag "$image:next" src.new

if [ "$(docker inspect -f '{{.State.Running}}' "$image" 2>/dev/null)" = true ]; then
  name="guild-$(date +%Y%m%d-%H%M%S).db"
  docker exec "$image" node scripts/manage.ts backup "var/$name"
  mv "var/$name" backups/
  find backups -name 'guild-*.db' | sort | head -n -10 | xargs -r rm --
fi

APP_UID=$(id -u)
APP_GID=$(id -g)
export APP_UID APP_GID
start() {
  docker compose --project-directory "$root" -f "$1/deploy/compose.yml" up -d --force-recreate --remove-orphans --wait --wait-timeout 120
}

had_previous=false
if docker image inspect "$image:latest" >/dev/null 2>&1; then
  docker tag "$image:latest" "$image:previous"
  had_previous=true
fi
docker tag "$image:next" "$image:latest"

if ! start src.new; then
  docker logs --tail 60 "$image" || true
  if $had_previous && [ -d src ]; then
    echo 'New release is unhealthy; going back to the previous one.'
    docker tag "$image:previous" "$image:latest"
    start src
  fi
  exit 1
fi

rm -rf src
mv src.new src
docker rmi "$image:next" >/dev/null
docker ps --filter "name=^$image\$" --format '{{.Names}} {{.Status}}'
