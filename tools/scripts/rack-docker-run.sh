#!/usr/bin/env bash
# Usage (inside the rack's WSL distro or the Mac's Colima VM): rack-docker-run.sh <sha> <slot> -- <suite command>
# Checks <sha> out of the host-side mirror into ~/rack-linux/<slot> (ext4) and runs the suite in the
# Playwright image CI pins, so tank, rack and CI render the same pixels. The container runs as the distro user, so
# the checkout stays writable for the next fetch.
set -euo pipefail

image="${RACK_PLAYWRIGHT_IMAGE:-mcr.microsoft.com/playwright@sha256:2f05f8a734509a7b3f26a912639488ee08f58a7b292d14d62271bcff9038768f}"
mirror="${RACK_MIRROR:-/mnt/c/Users/trbor/ethlete-mirror.git}"

[ "$#" -ge 4 ] && [ "$3" = "--" ] || { echo "usage: rack-docker-run.sh <sha> <slot> -- <suite command>" >&2; exit 2; }
sha="$1" slot="$2"
shift 3

mkdir -p "$HOME/rack-linux"
# A second run in the same slot would re-checkout the tree under the first one's running container.
exec 9>"$HOME/rack-linux/$slot.lock"
flock 9
# A container a killed run left behind still writes to the slot checkout.
leftover=$(docker ps -aq --filter "label=ethlete-rr-slot=$slot")
[ -z "$leftover" ] || docker rm -f $leftover >/dev/null

work="$HOME/rack-linux/$slot"
if [ ! -d "$work/.git" ]; then
  mkdir -p "$work"
  git -C "$work" init --quiet
fi
# One copy per slot: two slots copying into one mirror collide on the same pack file.
# Git reads a pack on /mnt/c through 9p at ~150 objects/s; a plain copy reads it at disk speed.
local_mirror="$HOME/rack-linux/mirror-$slot.git"
[ -d "$local_mirror" ] || git init --quiet --bare "$local_mirror"
rr_home="${mirror%/*}/ethlete-rr"
. "$RR_GUARD"
rr_copy_objects "$mirror" "$local_mirror"
rr_checkout "$work" "$local_mirror" "$sha"
git -C "$work" clean -fdxq -e node_modules -e .yarn/install-state.gz -e .yarn/cache -e target
if [ -f "$rr_home/lfs-lists/$sha" ]; then
  mkdir -p "$HOME/rack-linux/lfs"
  cp -ru "$rr_home/lfs/." "$HOME/rack-linux/lfs/"
  rr_lfs "$work" "$HOME/rack-linux/lfs" "$rr_home/lfs-lists/$sha"
fi

docker image inspect "$image" >/dev/null 2>&1 || docker pull --quiet "$image"
# The CI image has no C linker or Rust; Studio e2e builds its design host with cargo. The tag follows the base
# digest and the setup revision (-rN, bump it when the Dockerfile changes), so either builds a new image.
build_image="rack-linux-ci:${image##*sha256:}"
build_image="${build_image:0:32}-r2"
own_home=""
if [ "$(id -u)" != 1000 ]; then
  build_image="$build_image-u$(id -u)"
  own_home="RUN usermod -u $(id -u) ubuntu && chown -R ubuntu /home/ubuntu"
fi
docker image inspect "$build_image" >/dev/null 2>&1 || docker build --quiet -t "$build_image" - >/dev/null <<DOCKERFILE
FROM $image
RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends build-essential pkg-config tmux >/dev/null && rm -rf /var/lib/apt/lists/*
ENV CARGO_HOME=/usr/local/cargo RUSTUP_HOME=/usr/local/rustup PATH=/usr/local/cargo/bin:\$PATH
RUN curl -sSf https://sh.rustup.rs | sh -s -- -y --quiet --profile minimal --no-modify-path && chmod -R a+rwX /usr/local/cargo /usr/local/rustup
$own_home
DOCKERFILE

cache="$HOME/rack-linux/.cache"
mkdir -p "$cache/yarn-$slot" "$cache/tools" "$cache/cargo-registry"

# RR_ENV names the variables remote-run --env forwards, each value in RR_ENV_<name>; -e NAME takes the value from
# this environment.
env_args=()
for name in ${RR_ENV:-}; do
  value_var="RR_ENV_$name"
  export "$name=${!value_var}"
  env_args+=(-e "$name")
done

cpu_args=()
[ -z "${RR_CPUS:-}" ] || cpu_args=(--cpus "$RR_CPUS" -e "RR_CPUS=$RR_CPUS")

# Electron's sandbox needs user namespaces: Docker's default seccomp profile plus clone, setns and unshare.
security_args=()
[ -z "${RR_ELECTRON:-}" ] || security_args=(--security-opt "seccomp=$work/tools/scripts/rack-seccomp.json")

exec docker run --rm --init --ipc=host --label "ethlete-rr-slot=$slot" "${env_args[@]}" "${cpu_args[@]}" "${security_args[@]}" \
  --user "$(id -u):$(id -g)" -e HOME=/home/ubuntu \
  --add-host=host.docker.internal:host-gateway \
  -v "$work:/work" -w /work \
  -v "$cache/yarn-$slot:/home/ubuntu/.yarn/berry" -v "$cache/tools:/opt/tools" -v "$cache/cargo-registry:/usr/local/cargo/registry" \
  -e CI=1 -e NX_NO_CLOUD=true -e NX_DAEMON=false -e COREPACK_ENABLE_DOWNLOAD_PROMPT=0 -e COREPACK_HOME=/opt/tools/corepack \
  "$build_image" bash -c '
[ -x /opt/tools/bin/corepack ] || npm install --global --silent --prefix /opt/tools corepack >/dev/null || exit 1
export PATH=/opt/tools/bin:$PATH
corepack enable --install-directory /opt/tools/bin || exit 1
if [ -f .node-version ]; then
pin=$(tr -d "v \r\n" < .node-version) || exit 1
[ "$(node --version 2>/dev/null)" = "v$pin" ] || npm install --global --silent --prefix /opt/tools node@$pin >/dev/null || { echo "[rack-linux] cannot install node $pin" >&2; exit 1; }
[ "$(node --version)" = "v$pin" ] || { echo "[rack-linux] node $(node --version) is not the pinned v$pin" >&2; exit 1; }
else
echo "[rack-linux] no .node-version, image node $(node --version)"
fi
started=$SECONDS
yarn install --immutable >/tmp/yarn-install.log 2>&1 || { tail -40 /tmp/yarn-install.log; exit 1; }
echo "[rack-linux] install $((SECONDS - started))s"
started=$SECONDS
'"$*"'
code=$?
echo "[rack-linux] suite exit $code after $((SECONDS - started))s"
exit $code'
