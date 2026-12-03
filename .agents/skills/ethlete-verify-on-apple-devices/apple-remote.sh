#!/usr/bin/env bash
# Drive the team Mac's iOS Simulator and the real iPad from a Linux PC over LAN.
# See SKILL.md in this directory for setup, gotchas, and usage examples.
# SIM_DEVELOPER_DIR picks the Xcode, SIM_RUNTIME the iOS runtime (e.g. iOS-26-3) for every simulator call.
set -euo pipefail

MAC_HOST=${ETHLETE_MAC_HOST:-ethlete-mac}
STORYBOOK_URL=${ETHLETE_STORYBOOK_URL:-}
DRIVER_PORT=${ETHLETE_SAFARIDRIVER_PORT:-4444}
STATE_DIR=${TMPDIR:-/tmp}/ethlete-apple-remote
SID_FILE=$STATE_DIR/ipad-session-id

SIM_DEVELOPER_DIR=${SIM_DEVELOPER_DIR:-}
SIM_RUNTIME=${SIM_RUNTIME:-}
[[ -z $SIM_RUNTIME || $SIM_RUNTIME == com.apple.CoreSimulator.SimRuntime.* ]] || SIM_RUNTIME=com.apple.CoreSimulator.SimRuntime.$SIM_RUNTIME

mac() {
  local prefix=
  [[ -z $SIM_DEVELOPER_DIR ]] || prefix="export DEVELOPER_DIR=$(remote_arg "$SIM_DEVELOPER_DIR"); "
  ssh -T -o BatchMode=yes -o ConnectTimeout=8 "$MAC_HOST" "$prefix$*"
}

remote_arg() { printf "'%s'" "${1//\'/\'\\\'\'}"; }

usage_error() { printf 'Usage: apple-remote.sh %s\n' "$1" >&2; exit 2; }

pc_ip() {
  local mac_ip
  mac_ip=$(ssh -G "$MAC_HOST" | awk '/^hostname /{print $2}')
  ip route get "$mac_ip" | grep -oP 'src \K\S+'
}

storybook_base() {
  local lan_ip
  if [[ -n $STORYBOOK_URL ]]; then
    printf '%s\n' "${STORYBOOK_URL%/}"
  else
    lan_ip=$(pc_ip) || return
    printf 'http://%s:4400\n' "$lan_ip"
  fi
}

page_url() {
  local base
  if [[ $1 =~ ^[a-zA-Z][a-zA-Z0-9+.-]*: ]]; then
    printf '%s\n' "$1"
  else
    base=$(storybook_base) || return
    printf '%s/iframe.html?id=%s&viewMode=story\n' "$base" "$1"
  fi
}

wd() {
  curl -s -X "$1" "http://localhost:$DRIVER_PORT$2" \
    ${3:+-H "Content-Type: application/json" -d "$3"}
}

sid() { cat "$SID_FILE"; }

SIM_UDID_FILE=$STATE_DIR/sim-udid

sim_udid() {
  mac 'xcrun simctl list devices available -j' | python3 -I -c '
import json, re, sys
name, wanted = sys.argv[1], sys.argv[2]
best = None
for runtime, devices in json.load(sys.stdin)["devices"].items():
    if wanted and runtime != wanted:
        continue
    match = re.search(r"\.iOS-(\d+(?:-\d+)*)$", runtime)
    if not match:
        continue
    version = tuple(int(part) for part in match.group(1).split("-"))
    for device in devices:
        if device["name"] == name and device.get("isAvailable", True) and (best is None or version > best[0]):
            best = (version, device["udid"])
if best:
    print(best[1])
' "$1" "$SIM_RUNTIME"
}

sim_create() {
  local type_id
  type_id=$(mac 'xcrun simctl list devicetypes -j' | python3 -I -c '
import json, sys
for t in json.load(sys.stdin)["devicetypes"]:
    if t["name"] == sys.argv[1]:
        print(t["identifier"])
        break
' "$1")
  [[ -n $type_id ]] || { echo "no device type named '$1'" >&2; return 1; }
  echo "no '$1' on $SIM_RUNTIME: creating one" >&2
  mac "xcrun simctl create $(remote_arg "$1") $type_id $SIM_RUNTIME"
}

sim_target() {
  [[ -s $SIM_UDID_FILE ]] || { echo 'no simulator booted by this script: run sim-open or sim-probe first' >&2; return 1; }
  cat "$SIM_UDID_FILE"
}

sim_edge_back() {
  local udid skill_dir
  udid=$(sim_target) || return
  skill_dir=$(dirname -- "${BASH_SOURCE[0]}")
  mac "set -e
       work=\$(mktemp -d)
       trap 'rm -rf -- \"\$work\"' EXIT
       xcrun clang -x objective-c -fobjc-arc -framework AppKit -o \"\$work/edge-back\" -
       \"\$work/edge-back\" $(remote_arg "$udid") \"\${DEVELOPER_DIR:-\$(xcode-select -p)}\"" < "$skill_dir/sim-edge-back.m"
}

sim_boot() {
  # simctl alone boots headless (black framebuffer, blank keyboard area, no window on
  # the Mac) and openurl right after bootstatus times out - SpringBoard isn't up yet.
  # Only the UDID of the requested device is ever passed to simctl: other agents' simulators stay untouched.
  local udid
  udid=$(sim_udid "$1")
  if [[ -z $udid && -n $SIM_RUNTIME ]]; then
    udid=$(sim_create "$1") || return 1
  fi
  [[ -n $udid ]] || { echo "no available device named '$1'" >&2; return 1; }
  mkdir -p "$STATE_DIR"
  printf '%s\n' "$udid" > "$SIM_UDID_FILE"
  if mac "xcrun simctl list devices booted | grep -qF $udid && pgrep -xq Simulator"; then
    return 0
  elif [[ $? == 255 ]]; then
    return 255
  fi
  echo "booting $1 ($udid; cold boot can take ~60s; anything past that is an error, not patience)..." >&2
  mac "xcrun simctl boot $udid 2>/dev/null || true; open -g \"\$(xcode-select -p)/Applications/Simulator.app\" --args -CurrentDeviceUDID $udid; xcrun simctl bootstatus $udid" >/dev/null
  mac "for i in \$(seq 1 20); do
         xcrun simctl spawn $udid launchctl list 2>/dev/null | grep -q com.apple.SpringBoard && exit 0
         sleep 3
       done
       echo 'SpringBoard did not come up within 60s' >&2; exit 1"
}

sim_restart_app() {
  local others
  others=$(mac "xcrun simctl list devices booted | grep -oE '[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}' | grep -vF $1 || true")
  if [[ -n $others ]]; then
    echo "not restarting Simulator.app: other devices are booted ($(echo $others)); only $1 was shut down" >&2
    return 0
  fi
  mac 'killall Simulator 2>/dev/null || true'
}

sim_openurl() {
  local udid cmd
  udid=$(sim_target)
  cmd="xcrun simctl openurl $udid $(remote_arg "$1")"
  mac "$cmd" && return 0
  echo 'openurl failed, retrying once...' >&2
  sleep 2
  mac "$cmd"
}

sim_wait_loaded() {
  local udid limit
  udid=$(sim_target)
  limit=${SIM_LOAD_TIMEOUT:-30}
  mac "export PATH=/usr/local/bin:\$PATH; idle=0
       for i in \$(seq 1 $limit); do
         xcrun simctl spawn $udid launchctl list 2>/dev/null | grep -q com.apple.mobilesafari && break
         sleep 1
       done
       for i in \$(seq 1 $limit); do
         if ~/Library/Python/*/bin/idb ui describe-all --udid $udid --json 2>/dev/null | grep -q StopButton; then idle=0; else idle=\$((idle + 1)); fi
         (( idle >= 2 )) && exit 0
         sleep 1
       done
       exit 3" && return 0
  echo "page still loading after ${limit}s (Safari StopButton present): shot may be partial; raise SIM_LOAD_TIMEOUT" >&2
}

sim_tip_present() {
  mac "export PATH=/usr/local/bin:\$PATH; ~/Library/Python/*/bin/idb ui describe-all --udid $(sim_target) --json 2>/dev/null | grep -q PopoverDismissRegion"
}

sim_dismiss_tips() {
  local udid i
  udid=$(sim_target)
  for i in $(seq 0 "${SIM_TIP_WAIT:-5}"); do
    if sim_tip_present; then
      mac "export PATH=/usr/local/bin:\$PATH; idb=\$(echo ~/Library/Python/*/bin/idb)
           set -- \$(\$idb ui describe-all --udid $udid --json | python3 -c \"import json,sys; d=json.load(sys.stdin); print(*next(([int(e['frame']['x']+e['frame']['width']/2), int(e['frame']['y']+e['frame']['height']/2)] for e in d if e.get('AXUniqueId')=='xmark.circle.fill'), []))\")
           [ -n \"\$1\" ] && \$idb ui tap \$1 \$2 --udid $udid"
      sleep 1
      sim_tip_present && echo 'a Safari tip popover is still open after one tap on its close button' >&2
      return 0
    fi
    sleep 1
  done
}

find_el() {
  local body
  body=$(python3 -c 'import json,sys; print(json.dumps({"using": "css selector", "value": sys.argv[1]}))' "$1")
  wd POST "/session/$(sid)/element" "$body" \
    | python3 -c "import json,sys; v=json.load(sys.stdin)['value']; assert isinstance(v,dict) and 'error' not in v, v; print(list(v.values())[0])"
}

VIEWPORT_PROBE='return (() => {
  const p = document.createElement("div");
  p.style.cssText = "position:fixed;top:0;width:0;";
  document.body.appendChild(p);
  const h = (v) => { p.style.height = v; return p.getBoundingClientRect().height; };
  const sizes = { vh: h("100vh"), dvh: h("100dvh"), svh: h("100svh"), lvh: h("100lvh") };
  p.style.cssText = "padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)";
  const cs = getComputedStyle(p);
  const safeArea = { top: cs.paddingTop, right: cs.paddingRight, bottom: cs.paddingBottom, left: cs.paddingLeft };
  p.remove();
  const vv = window.visualViewport;
  return { innerWidth, innerHeight, ...sizes, safeArea,
    visualViewport: vv ? { width: vv.width, height: vv.height, offsetTop: vv.offsetTop, scale: vv.scale } : null,
    keyboardLikelyOpen: vv ? innerHeight - vv.height > 100 : null,
    activeElement: document.activeElement?.tagName };
})()'

case ${1:-help} in
  detect) # [--storybook [url]] — check Mac and Apple devices, with an optional Storybook probe
    case ${2:-} in
      --storybook)
        (( $# <= 3 )) || usage_error 'detect [--storybook [url]]'
        STORYBOOK_URL=${3:-$STORYBOOK_URL}
        ;;
      '') ;;
      *) usage_error 'detect [--storybook [url]]' ;;
    esac
    mac 'echo "mac: $(hostname) ($(sw_vers -productVersion))"'
    mac 'xcrun simctl list devices available | grep -ci iphone | sed "s/^/iphone sims: /"'
    mac 'xcrun devicectl list devices 2>/dev/null | tail -n +3 | sed "s/^/device: /"' || true
    if [[ ${2:-} == --storybook || -n $STORYBOOK_URL ]]; then
      if URL=$(storybook_base) &&
         STATUS=$(mac "curl -s --max-time 8 -o /dev/null -w '%{http_code}' -- $(remote_arg "$URL/")"); then
        printf 'storybook from mac: %s\n' "$STATUS"
      else
        echo 'storybook from mac: unreachable'
      fi
    fi
    ;;

  sim-open) # <url-or-story-id> [device-name] — open a page in the simulator
    [[ -n ${2:-} && $# -le 3 ]] || usage_error 'sim-open <url-or-story-id> [device-name]'
    URL=$(page_url "$2")
    sim_boot "${3:-iPhone 16}"
    sim_openurl "$URL"
    sim_wait_loaded
    sim_dismiss_tips
    echo "opened on simulator: $URL"
    ;;

  sim-probe) # <story-id> [device-name] — open story wrapped in the live viewport HUD (assets/viewport-probe.html);
             # use with sim-tap/sim-type, read metrics off sim-shot (works without a WebDriver session)
    URL="$(storybook_base)/assets/viewport-probe.html?story=$2"
    sim_boot "${3:-iPhone 16}"
    sim_openurl "$URL"
    sim_wait_loaded
    sim_dismiss_tips
    echo "opened probe: $URL"
    ;;

  sim-shot) # [out.png] — save a full-device screenshot
    (( $# <= 2 )) || usage_error 'sim-shot [out.png]'
    OUTPUT=${2:-sim.png}
    sim_wait_loaded
    if sim_tip_present; then
      echo 'a Safari tip popover covers the page: the shot would hide the bottom bar. Close it with sim-tap on its close button and shoot again' >&2
      exit 4
    fi
    TEMP_SHOT=$(mktemp -- "$OUTPUT.XXXXXX")
    trap 'rm -f -- "$TEMP_SHOT"' EXIT
    mac "xcrun simctl io $(sim_target) screenshot -" > "$TEMP_SHOT"
    mv -f -- "$TEMP_SHOT" "$OUTPUT"
    file -- "$OUTPUT"
    ;;

  sim-tap) # <x> <y> — real touch tap (device points); focusing an input opens the soft keyboard
    UDID=$(sim_target)
    mac "export PATH=/usr/local/bin:\$PATH; ~/Library/Python/*/bin/idb ui tap $2 $3 --udid $UDID 2>/dev/null"
    ;;

  sim-swipe) # edge-back | <x1> <y1> <x2> <y2> [duration-s] — real touch swipe in device points
    if [[ $# == 2 && $2 == edge-back ]]; then
      sim_edge_back
      exit
    fi
    SWIPE_USAGE='sim-swipe edge-back | sim-swipe <x1> <y1> <x2> <y2> [duration-s]'
    (( $# == 5 || $# == 6 )) || usage_error "$SWIPE_USAGE"
    DURATION=${6:-0.3}
    for POINT in "$2" "$3" "$4" "$5" "$DURATION"; do
      [[ $POINT =~ ^-?([0-9]+([.][0-9]*)?|[.][0-9]+)$ ]] || usage_error "$SWIPE_USAGE"
    done
    UDID=$(sim_target)
    mac "export PATH=/usr/local/bin:\$PATH; ~/Library/Python/*/bin/idb ui swipe --duration $DURATION $2 $3 $4 $5 --udid $UDID 2>/dev/null"
    ;;

  sim-type) # <text> — types on the open soft keyboard (tap a field first via sim-tap)
    UDID=$(sim_target)
    TEXT=$(printf %q "$2")
    mac "export PATH=/usr/local/bin:\$PATH; ~/Library/Python/*/bin/idb ui text $TEXT --udid $UDID 2>/dev/null"
    ;;

  sim-keyboard-reset) # [device-name] — bring back soft-keyboard keys hidden by sim-type's HID keyboard events.
    # `idb ui text` registers as a hardware keyboard; iOS then hides the keys (only the „Fertig"
    # accessory bar shows). That state lives in the RUNNING Simulator.app process — it survives
    # device reboots and pref writes, and dies only with the app. Restart it + reboot the device.
    if [[ -s $SIM_UDID_FILE ]]; then
      mac "xcrun simctl shutdown $(sim_target) 2>/dev/null || true"
      sim_restart_app "$(sim_target)"
    else
      sim_restart_app none
    fi
    sim_boot "${2:-iPhone 16}"
    echo "keyboard reset for ${2:-iPhone 16} — reopen your URL (sim-open/sim-probe) and tap a field"
    ;;

  sim-keyboard) # on|off [device-name] — detach the hardware keyboard so the soft keyboard shows (restarts sims)
    # Modern Simulator reads the per-device DevicePreferences key, NOT the legacy global
    # ConnectHardwareKeyboard — writing only the global one silently does nothing.
    [ "$2" = on ] && V=false && D=0 || { V=true; D=1; }
    DEVICE=${3:-iPhone 16}
    UDID=$(sim_udid "$DEVICE")
    [ -n "$UDID" ] || { echo "no available device named '$DEVICE'" >&2; exit 1; }
    mac "defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool $V; defaults write com.apple.iphonesimulator DevicePreferences -dict-add '$UDID' '{ConnectHardwareKeyboard = $D;}'; xcrun simctl shutdown $UDID 2>/dev/null || true"
    sim_restart_app "$UDID"
    echo "soft keyboard $2 for $DEVICE ($UDID); re-run sim-open / sim-probe"
    ;;

  sim-stop)
    [[ ! -s $SIM_UDID_FILE ]] || mac "xcrun simctl shutdown $(sim_target) 2>/dev/null || true"
    ;;

  ipad-start) # [sim] — tunnel + safaridriver + session (against the real iPad, or the booted simulator with `sim`)
    mkdir -p "$STATE_DIR"
    if ! curl -sf "http://localhost:$DRIVER_PORT/status" >/dev/null 2>&1; then
      mac 'pkill -x safaridriver 2>/dev/null || true'   # stale driver from a dead tunnel
      ssh -f -T -o BatchMode=yes -o ExitOnForwardFailure=yes \
        -L "$DRIVER_PORT:localhost:$DRIVER_PORT" "$MAC_HOST" \
        "/usr/bin/safaridriver --port $DRIVER_PORT"
      for _ in $(seq 1 10); do
        curl -sf "http://localhost:$DRIVER_PORT/status" >/dev/null 2>&1 && break
        sleep 1
      done
    fi
    CAPS='{"browserName":"safari","platformName":"ios"}'
    [ "${2:-}" = sim ] && CAPS='{"browserName":"safari","platformName":"ios","safari:useSimulator":true}'
    RESP=$(wd POST /session "{\"capabilities\":{\"alwaysMatch\":$CAPS}}")
    SID=$(echo "$RESP" | python3 -c "import json,sys; print(json.load(sys.stdin)['value'].get('sessionId',''))" 2>/dev/null || true)
    if [ -z "$SID" ] && echo "$RESP" | grep -q "already paired"; then
      # stale pairing from a dead session: drop it and restart the driver, then retry once
      [ -f "$SID_FILE" ] && wd DELETE "/session/$(sid)" >/dev/null 2>&1 && rm -f "$SID_FILE"
      pkill -f "ssh.*-L $DRIVER_PORT:localhost:$DRIVER_PORT" 2>/dev/null || true
      mac 'pkill -x safaridriver 2>/dev/null || true'
      ssh -f -T -o BatchMode=yes -o ExitOnForwardFailure=yes \
        -L "$DRIVER_PORT:localhost:$DRIVER_PORT" "$MAC_HOST" \
        "/usr/bin/safaridriver --port $DRIVER_PORT"
      for _ in $(seq 1 10); do
        curl -sf "http://localhost:$DRIVER_PORT/status" >/dev/null 2>&1 && break
        sleep 1
      done
      RESP=$(wd POST /session "{\"capabilities\":{\"alwaysMatch\":$CAPS}}")
      SID=$(echo "$RESP" | python3 -c "import json,sys; print(json.load(sys.stdin)['value'].get('sessionId',''))" 2>/dev/null || true)
    fi
    if [ -z "$SID" ]; then echo "session failed: $RESP" >&2; exit 1; fi
    echo "$SID" > "$SID_FILE"
    echo "$RESP" | python3 -c "import json,sys; c=json.load(sys.stdin)['value']['capabilities']; print(c.get('safari:deviceName'), c.get('browserVersion'))"
    echo "session: $SID"
    ;;

  ipad-open) # <story-id-or-url>
    URL=$(page_url "$2")
    BODY=$(python3 -c 'import json,sys; print(json.dumps({"url": sys.argv[1]}))' "$URL")
    wd POST "/session/$(sid)/url" "$BODY" >/dev/null
    echo "opened on iPad: $URL"
    ;;

  ipad-js) # <script> — sync script, `return` its result
    SCRIPT=$(python3 -c 'import json,sys; print(json.dumps({"script": sys.argv[1], "args": []}))' "$2")
    wd POST "/session/$(sid)/execute/sync" "$SCRIPT"
    echo
    ;;

  ipad-viewport) # probe vh/dvh/svh/lvh, safe-area, visualViewport, keyboard state
    SCRIPT=$(python3 -c 'import json,sys; print(json.dumps({"script": sys.argv[1], "args": []}))' "$VIEWPORT_PROBE")
    wd POST "/session/$(sid)/execute/sync" "$SCRIPT" | python3 -m json.tool
    ;;

  ipad-type) # <css-selector> <text> — tap the field and type; opens the real soft keyboard
    EID=$(find_el "$2")
    wd POST "/session/$(sid)/element/$EID/click" '{}' >/dev/null
    BODY=$(python3 -c 'import json,sys; print(json.dumps({"text": sys.argv[1]}))' "$3")
    wd POST "/session/$(sid)/element/$EID/value" "$BODY"
    echo
    ;;

  ipad-tap) # <css-selector>
    EID=$(find_el "$2")
    wd POST "/session/$(sid)/element/$EID/click" '{}'
    echo
    ;;

  ipad-shot) # <out.png> [css-selector] — element screenshot (full-screen endpoint is broken on real devices)
    EID=$(find_el "${3:-html}")
    wd GET "/session/$(sid)/element/$EID/screenshot" \
      | python3 -c "import json,sys,base64; open(sys.argv[1],'wb').write(base64.b64decode(json.load(sys.stdin)['value']))" "$2"
    file "$2"
    ;;

  ipad-end)
    [ -f "$SID_FILE" ] && wd DELETE "/session/$(sid)" >/dev/null && rm -f "$SID_FILE"
    pkill -f "ssh.*-L $DRIVER_PORT:localhost:$DRIVER_PORT" 2>/dev/null || true
    mac 'pkill -x safaridriver 2>/dev/null || true'
    echo "session + tunnel closed"
    ;;

  *)
    sed -n "s/^  \([a-z-]*\)) #\?/\1 /p" "$0"
    echo "state: $STATE_DIR   mac host: $MAC_HOST (override: ETHLETE_MAC_HOST)"
    ;;
esac
