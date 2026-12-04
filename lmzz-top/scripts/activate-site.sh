#!/usr/bin/env bash
set -euo pipefail
shopt -s nullglob

upload=$1
checksum=$2
[[ $upload =~ ^/tmp/lmzz-top\.[a-zA-Z0-9]{10}$ ]]
[[ $checksum =~ ^[a-f0-9]{64}$ ]]

exec 9>/run/lock/minstudio-backend.lock
flock -n 9 || { echo 'Another website release is running.' >&2; exit 1; }

base=/var/www/lmzz-top
assets_dir=lmzz-top-assets
origin=https://lmzz.top
for dir in "$base" "$base/releases" "$base/$assets_dir"; do
  [[ -d $dir && ! -L $dir ]]
done

previous=''
if [[ -L $base/current ]]; then
  previous=$(readlink -e "$base/current")
  [[ $(dirname "$previous") == "$base/releases" && -f $previous/index.html ]]
else
  [[ ! -e $base/current ]]
fi

release=$(mktemp -d "$base/releases/release.XXXXXXXX")
pending="$base/.current-$(basename "$release")"
switched=0
verified=0

point_to() {
  ln -s -- "$1" "$pending" && mv -Tf -- "$pending" "$base/current"
}

finish() {
  status=$?
  trap - EXIT
  if (( switched && ! verified )); then
    rm -f -- "$pending"
    if [[ -n $previous ]]; then
      point_to "$previous" || { echo "Could not restore: $previous" >&2; exit 1; }
    else
      rm -f -- "$base/current"
    fi
    echo 'Verification failed. Restored the previous homepage.' >&2
  fi
  rm -f -- "$pending" "$release/site.tar.gz"
  exit "$status"
}
trap finish EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

https() { curl -fsS --max-time 8 --resolve lmzz.top:443:127.0.0.1 "$@"; }

install -m 0600 "$upload/site.tar.gz" "$release/site.tar.gz"
printf '%s  %s\n' "$checksum" "$release/site.tar.gz" | sha256sum --check --status
tar --no-same-owner --no-same-permissions -xzf "$release/site.tar.gz" -C "$release"
rm -f -- "$release/site.tar.gz"
grep -Fq 'id="game-frame"' "$release/index.html"

pages=("$release/games/"*/index.html)
assets=("$release/$assets_dir/"*)
(( ${#pages[@]} > 0 && ${#assets[@]} > 0 ))
chmod 0644 "$release/index.html" "${pages[@]}"
chmod 0755 "$release/games" "$release/games/"*

# Keep earlier hashed files available to viewers of the preceding release.
for asset in "${assets[@]}"; do
  name=$(basename "$asset")
  [[ -f $asset && ! -L $asset && $name =~ ^[A-Za-z0-9._-]+$ ]]
  target="$base/$assets_dir/$name"
  [[ ! -L $target ]]
  if [[ -e $target ]]; then
    cmp -- "$asset" "$target"
  else
    chmod 0644 "$asset"
    ln -- "$asset" "$target"
  fi
  https "$origin/$assets_dir/$name" | cmp - "$asset"
done
rm -f -- "${assets[@]}"
rmdir -- "$release/$assets_dir"

chmod 0755 "$release"
switched=1
point_to "$release"
https "$origin/" | cmp - "$release/index.html"
for page in "${pages[@]}"; do
  route=${page#"$release/"}
  https "$origin/$route" | cmp - "$page"
done
verified=1
printf 'Homepage, %s games and %s assets verified over HTTPS.\n' "${#pages[@]}" "${#assets[@]}"
