#!/usr/bin/env bash
# Runs on the server. Usage: remote.sh <release.tar.gz>
# Layout: ~/apps/creative-guild/{src,backups,.env} + Docker named volume creative_guild_data (/app/data).
# Only the creative-guild container and its volume are touched.
set -euo pipefail

release=$(realpath "$1")
root="$HOME/apps/creative-guild"
image=creative-guild
volume_name=creative_guild_data
mkdir -p "$root/backups"
cd "$root"

if [ ! -f .env ]; then
  (umask 077 && printf 'GUILD_API_TOKEN=%s\n' "$(openssl rand -hex 24)" > .env)
  echo "Created $root/.env with a new API token."
fi

rm -rf src.new
mkdir src.new
tar -xzf "$release" -C src.new
docker build --tag "$image:next" src.new

APP_UID=$(id -u)
APP_GID=$(id -g)
export APP_UID APP_GID

backup_name=""
if [ "$(docker inspect -f '{{.State.Running}}' "$image" 2>/dev/null || true)" = "true" ]; then
  backup_name="guild-$(date +%Y%m%d-%H%M%S).db"
  mounts=$(docker inspect -f '{{range .Mounts}}{{.Destination}} {{end}}' "$image" 2>/dev/null || true)
  if printf ' %s ' "$mounts" | grep -q ' /app/backups '; then
    docker exec "$image" node scripts/manage.ts backup "/app/backups/$backup_name"
  else
    # Legacy container layout mounted ./var at /app/var.
    docker exec "$image" node scripts/manage.ts backup "var/$backup_name"
    mv "$root/var/$backup_name" "$root/backups/$backup_name"
  fi
  find "$root/backups" -maxdepth 1 -name 'guild-*.db' | sort | head -n -10 | xargs -r rm --
fi

# Ensure persistent named volume exists, directories are owned by APP_UID:APP_GID,
# and first-time upgrades losslessly migrate legacy ./var/guild.db (preferring the fresh WAL-merged hot backup).
docker volume create "$volume_name" >/dev/null
helper_mounts=(-v "${volume_name}:/app/data" -v "${root}/backups:/legacy-backups:ro")
if [ -d "$root/var" ]; then
  helper_mounts+=(-v "${root}/var:/legacy-var:ro")
fi

docker run --rm --user 0:0 \
  "${helper_mounts[@]}" \
  -e "APP_UID=${APP_UID}" \
  -e "APP_GID=${APP_GID}" \
  -e "BACKUP_NAME=${backup_name}" \
  "$image:next" \
  sh -eu -c '
    mkdir -p /app/data/db /app/data/uploads/thumbs /app/data/uploads/models /app/data/uploads/files /app/data/uploads/images
    if [ ! -f /app/data/db/guild.db ]; then
      if [ -n "${BACKUP_NAME}" ] && [ -f "/legacy-backups/${BACKUP_NAME}" ]; then
        cp -p "/legacy-backups/${BACKUP_NAME}" /app/data/db/guild.db
        echo "Migrated database into persistent volume from hot backup ${BACKUP_NAME}."
      elif [ -f /legacy-var/guild.db ]; then
        cp -p /legacy-var/guild.db /app/data/db/guild.db
        [ -f /legacy-var/guild.db-wal ] && cp -p /legacy-var/guild.db-wal /app/data/db/guild.db-wal
        [ -f /legacy-var/guild.db-shm ] && cp -p /legacy-var/guild.db-shm /app/data/db/guild.db-shm
        echo "Migrated legacy ./var/guild.db into persistent volume."
      fi
    fi
    chown -R "${APP_UID}:${APP_GID}" /app/data
  '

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
