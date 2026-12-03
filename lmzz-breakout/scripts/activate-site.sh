#!/usr/bin/env bash
set -euo pipefail

upload=$1
checksum=$2
[[ $upload =~ ^/tmp/lmzz-breakout\.[a-zA-Z0-9]{10}$ ]]
[[ $checksum =~ ^[a-f0-9]{64}$ ]]

exec 9>/run/lock/minstudio-backend.lock
flock -n 9 || { echo 'Another website release is running.' >&2; exit 1; }

site=/var/www/lmzz-breakout
assets_dir=lmzz-breakout-assets
origin=https://lmzz.top
[[ -d $site && ! -L $site ]]
[[ -d $site/$assets_dir && ! -L $site/$assets_dir ]]
[[ -f $site/index.html && ! -L $site/index.html ]]

https() { curl -fsS --max-time 8 --resolve lmzz.top:443:127.0.0.1 "$@"; }
https "$origin/" | cmp - "$site/index.html"

stage=$(mktemp -d "$site/.release.XXXXXXXX")
switched=0
verified=0

finish() {
  status=$?
  trap - EXIT
  if (( switched && ! verified )); then
    if ! mv -Tf -- "$stage/previous-index.html" "$site/index.html"; then
      echo "Could not restore the homepage. Backup: $stage/previous-index.html" >&2
      exit 1
    fi
    echo 'Verification failed. Restored the previous homepage.' >&2
  fi
  rm -f -- "$stage/breakout.tar.gz" "$stage/index.html" "$stage/previous-index.html" "$stage/$assets_dir/"*
  if [[ -d $stage/$assets_dir ]]; then rmdir -- "$stage/$assets_dir"; fi
  rmdir -- "$stage"
  exit "$status"
}
trap finish EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

install -m 0600 "$upload/breakout.tar.gz" "$stage/breakout.tar.gz"
printf '%s  %s\n' "$checksum" "$stage/breakout.tar.gz" | sha256sum --check --status
tar --no-same-owner --no-same-permissions -xzf "$stage/breakout.tar.gz" -C "$stage"
grep -Fq 'id="game-canvas"' "$stage/index.html"
chmod 0644 "$stage/index.html"

# Keep earlier hashed files available for browsers with the previous homepage open.
for asset in "$stage/$assets_dir/"*; do
  name=$(basename "$asset")
  [[ -f $asset && ! -L $asset && $name =~ ^[A-Za-z0-9._-]+$ ]]
  target="$site/$assets_dir/$name"
  [[ ! -L $target ]]
  if [[ -e $target ]]; then
    cmp -- "$asset" "$target"
  else
    chmod 0644 "$asset"
    ln -- "$asset" "$target"
  fi
  https "$origin/$assets_dir/$name" | cmp - "$asset"
done
echo 'Game assets verified over HTTPS.'

if ! cmp -s -- "$stage/index.html" "$site/index.html"; then
  cp -p -- "$site/index.html" "$stage/previous-index.html"
  switched=1
  mv -Tf -- "$stage/index.html" "$site/index.html"
  https "$origin/" | cmp - "$site/index.html"
  verified=1
  echo 'New homepage verified over HTTPS.'
else
  echo 'This homepage is already live.'
fi
