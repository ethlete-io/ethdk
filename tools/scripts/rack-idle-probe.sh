#!/usr/bin/env bash
set -u

processes=$(ps -eo comm=,args=) || exit 1
job=$(awk '
  $1 ~ /^(node|nodejs|yarn|docker|flock)$/ ||
  /(^|[ /])(rack-docker-run|remote-guard)\.sh([[:space:]]|$)/ { print $1; exit }
' <<<"$processes") || exit 1
[ -z "$job" ] || exit 10

containers=$(timeout 10s docker ps --quiet) || exit 1
[ -z "$containers" ] || exit 10

# Lock files persist after jobs exit. Test the live flock on the existing inode.
for lock in "$HOME"/rack-linux/*.lock "$HOME"/ethlete-rr/locks/*.lock; do
  [ -f "$lock" ] || continue
  (
    flock -n -E 10 9
  ) 9<"$lock"
  result=$?
  [ "$result" -eq 0 ] || exit "$result"
done
