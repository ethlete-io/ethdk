#!/usr/bin/env bash
# Usage: remote-guard.sh <slot> -- <command...>, or source it and call rr_guard <slot> <command...>.
# Runs the command in its own process group and writes a NUL byte to stdout every RR_HEARTBEAT_S seconds.
# A dropped ssh session turns that write into an error: the guard then kills the group and removes the slot's
# containers, so a killed local remote-run leaves nothing behind. remote-run.mjs strips the NUL bytes.
# One guard per slot at a time: a second one waits on the slot's lock file, which dies with the process.

rr_remove_containers() {
  command -v docker >/dev/null 2>&1 || return 0
  local ids
  ids=$(docker ps -aq --filter "label=ethlete-rr-slot=$1" 2>/dev/null)
  [ -z "$ids" ] || docker rm -f $ids >/dev/null 2>&1
}

# Usage: rr_checkout <work> <source-repo> <sha> checks <sha> out detached with its whole history, merges included:
# a depth-limited fetch hides the commits behind a merge's second parent from a `<parent>..<sha>` check.
rr_checkout() {
  local shallow=()
  [ ! -f "$1/.git/shallow" ] || shallow=(--unshallow)
  # A fetch offers only refs as known commits, never a detached HEAD, and slots alternate between unrelated histories:
  # without a ref for each of the last commits it copies a whole history again.
  local base
  if base=$(git -C "$1" rev-parse --quiet --verify HEAD); then
    git -C "$1" update-ref "refs/rr/$base" "$base" || return 1
    git -C "$1" for-each-ref --sort=-committerdate --format='delete %(refname)' refs/rr | tail -n +33 |
      git -C "$1" update-ref --stdin || return 1
  fi
  git -C "$1" fetch --quiet --force "${shallow[@]}" "$2" "$3" || return 1
  git -C "$1" checkout --quiet --force --detach FETCH_HEAD || return 1
  rr_tidy "$1"
}

# Usage: rr_copy_objects <mirror> <local> copies the new objects of the bare repo <mirror> into <local>.
# Other jobs push into the mirror meanwhile, so git's temporary files must not reach cp: they vanish under it.
# Git writes commit-graph files read-only, so cp -u cannot replace a changed one in place.
# Objects and packs never change under their name, so a name that is already here needs no slow stat over 9p.
rr_copy_objects() (
  set -o pipefail
  dest=$(cd "$2/objects" && pwd) || exit 1
  cd "$1/objects" || exit 1
  names=$(find . -ignore_readdir_race ! -name 'tmp_*' ! -name '.tmp-*' ! -name '*.lock' ! -name '*.keep' -type f | LC_ALL=C sort) || exit 1
  have=$(cd "$dest" && find . -type f | LC_ALL=C sort) || exit 1
  {
    LC_ALL=C comm -23 <(printf '%s\n' "$names") <(printf '%s\n' "$have")
    printf '%s\n' "$names" | grep -vE '^\./([0-9a-f]{2}/|pack/pack-)' || true
  } | sed '/^$/d' | sort -u | xargs -d '\n' -r cp -u --remove-destination --parents -t "$dest"
)

# Usage: rr_tidy <work> repacks once fetched packs pile up and writes a commit-graph with changed-path filters;
# without both, a path-limited `git log` slows with every fetch.
rr_tidy() {
  local packs
  packs=$( (find "$1/.git/objects/pack" -name '*.pack' 2>/dev/null || true) | wc -l)
  if [ "$packs" -gt 8 ]; then git -C "$1" repack -adq || return 1; fi
  git -C "$1" rev-parse HEAD | git -C "$1" commit-graph write --stdin-commits --changed-paths --split --no-progress || return 1
}

# Usage: rr_fetch <dir> <tar> <path>... packs the paths that exist under <dir>; missing ones are reported, not fatal.
rr_fetch() {
  local dir=$1 tar=$2 path keep=()
  shift 2
  for path in "$@"; do
    if [ -e "$dir/$path" ]; then keep+=("$path"); else echo "[remote-run] fetch: missing $path"; fi
  done
  [ "${#keep[@]}" -gt 0 ] || return 0
  tar -C "$dir" -cf "$tar" "${keep[@]}" && echo "[remote-run] fetch: packed ${keep[*]}"
  return 0
}

# Usage: rr_lfs <work> <store> <list> replaces the Git LFS pointer files of a checkout with the objects in <store>;
# each <list> line is "<oid> <path>".
rr_lfs() {
  local work=$1 store=$2 list=$3 oid path n=0
  while IFS=' ' read -r oid path; do
    [ -f "$store/$oid" ] || continue
    cp -f "$store/$oid" "$work/$path" && n=$((n + 1))
  done <"$list"
  echo "[remote-run] lfs: $n files"
}

rr_lock() {
  local file="${RR_LOCK_DIR:-$HOME/ethlete-rr/locks}/$1.lock"
  mkdir -p "${file%/*}"
  exec 9>"$file" || return 1
  if command -v flock >/dev/null 2>&1; then
    flock -n 9 && return 0
    echo "[remote-run] slot $1 busy, waiting"
    flock 9
    return
  fi
  local dir="$file.d" waited=0
  until mkdir "$dir" 2>/dev/null; do
    if [ -f "$dir/pid" ] && ! kill -0 "$(cat "$dir/pid")" 2>/dev/null; then
      rm -rf "$dir"
      continue
    fi
    [ "$waited" -eq 0 ] && echo "[remote-run] slot $1 busy, waiting"
    waited=1
    sleep 1
  done
  echo $$ >"$dir/pid"
  RR_LOCK_DIR_HELD=$dir
}

rr_unlock() {
  exec 9>&-
  [ -z "${RR_LOCK_DIR_HELD:-}" ] || rm -rf "$RR_LOCK_DIR_HELD"
  RR_LOCK_DIR_HELD=
}

rr_guard() {
  local slot=$1 job beat code
  shift
  rr_lock "$slot" || return 1
  trap '' PIPE
  set -m
  "$@" &
  job=$!
  (
    while sleep "${RR_HEARTBEAT_S:-2}"; do
      printf '\0' 2>/dev/null && continue
      trap '' TERM
      kill -TERM -- "-$job" 2>/dev/null
      rr_remove_containers "$slot"
      sleep "${RR_GRACE_S:-5}"
      kill -KILL -- "-$job" 2>/dev/null
      rr_remove_containers "$slot"
      exit 0
    done
  ) &
  beat=$!
  set +m
  wait "$job"
  code=$?
  kill -- "-$beat" 2>/dev/null
  rr_unlock
  return $code
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  [ "$#" -ge 3 ] && [ "$2" = "--" ] || { echo "usage: remote-guard.sh <slot> -- <command...>" >&2; exit 2; }
  slot=$1
  shift 2
  rr_guard "$slot" "$@"
fi
