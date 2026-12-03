#!/usr/bin/env bash
set -u

if [ "$#" -lt 2 ]; then
  echo "usage: ci-playwright-deps.sh <deb dir> <browser...>" >&2
  exit 2
fi

deb_dir=$1
shift
script_dir=$(cd "$(dirname "$0")" && pwd)
archives="${ETHLETE_APT_ARCHIVES:-/var/cache/apt/archives}"
conf_dir="${ETHLETE_APT_CONF_DIR:-/etc/apt/apt.conf.d}"

as_root=(sudo)
[ "$(id -u)" -eq 0 ] && as_root=()

mkdir -p "$deb_dir"

if [ -f "$deb_dir/complete" ]; then
  shopt -s nullglob
  debs=("$deb_dir"/*.deb)
  if [ ${#debs[@]} -eq 0 ] || "${as_root[@]}" dpkg -i --auto-deconfigure "${debs[@]}"; then
    echo "playwright deps: ${#debs[@]} cached packages, apt skipped"
    exec yarn playwright install "$@"
  fi
  echo "playwright deps: dpkg failed on the cached packages, installing through apt"
  "${as_root[@]}" dpkg --configure -a || true
  "${as_root[@]}" apt-get -f install -y || true
  rm -rf "${deb_dir:?}"/*
fi

printf 'APT::Keep-Downloaded-Packages "true";\nBinary::apt::APT::Keep-Downloaded-Packages "true";\n' |
  "${as_root[@]}" tee "$conf_dir/81-ci-keep-debs" >/dev/null
"${as_root[@]}" find "$archives" -maxdepth 1 -name '*.deb' -delete

bash "$script_dir/ci-apt-retry.sh" yarn playwright install --with-deps "$@" || exit $?

find "$archives" -maxdepth 1 -name '*.deb' -exec cp {} "$deb_dir/" \;
touch "$deb_dir/complete"
echo "playwright deps: kept $(find "$deb_dir" -maxdepth 1 -name '*.deb' | wc -l) packages for the cache"
