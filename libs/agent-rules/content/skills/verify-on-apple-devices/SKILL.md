---
name: verify-on-apple-devices
description: Drive a Mac's iOS Simulator over SSH to verify any reachable URL in Mobile Safari. Also supports WebDriver checks on a paired iPad.
kind: skill
scope: both
modelInvocation: false
---

# Verify a URL on Apple devices

After syncing agent-rules, invoke `/ethlete-verify-on-apple-devices` when you need to verify behavior in iOS Safari.
Run {%resource:apple-remote.sh%} with Bash. In the examples below, `<skill-dir>` is the directory containing this file.

```bash
bash <skill-dir>/apple-remote.sh detect
bash <skill-dir>/apple-remote.sh sim-open https://example.com
bash <skill-dir>/apple-remote.sh sim-shot safari.png
```

## Setup

- Enable Remote Login on the Mac and authorize your SSH key for non-interactive login.
  The script uses the SSH host alias `ethlete-mac` by default. Set `ETHLETE_MAC_HOST` to use another alias or hostname.
- Install Xcode and an iOS Simulator runtime on the Mac. The default simulator is `iPhone 16`.
  Pass a different device name as the second argument to `sim-open` if needed.
- The Mac and simulator must be able to reach the page. For a local app, bind the dev server to
  `0.0.0.0` and use the dev machine's LAN address and port, for example `http://192.168.1.20:4200/`.
  You can also use a staging URL reachable from the Mac. `localhost` in Simulator Safari refers
  to the Mac. The simulator commands open the supplied URL directly.
- For taps, coordinate swipes and typing, install idb on the Mac. Run
  `brew trust facebook/fb && brew install idb-companion` and install the Python CLI with
  `pip3 install --user fb-idb`. The script expects the CLI under `~/Library/Python/*/bin/idb`.
- For WebDriver commands, run `safaridriver --enable` on the Mac. For a real iPad, pair it with the Mac
  over USB and enable Web Inspector and Remote Automation under Settings → Apps → Safari → Advanced.

Checks run on iOS 26 only; do not install or select an older runtime. Use Xcode 26 with an iOS 26 runtime to verify Safari 26 behavior such as toolbar tinting.
Pick the Xcode and the runtime per call with `SIM_DEVELOPER_DIR` (the Xcode's `Contents/Developer` path, passed
to every remote `xcrun`, `simctl` and `open`) and `SIM_RUNTIME` (for example `iOS-26-3`). When the runtime has no
device of the requested name, `sim-open` creates one. Without them the Mac's selected Xcode and the newest runtime
are used. Never switch the Mac's Xcode with `xcode-select -s`. Record the runtime used in the verification report.
[Apple's Xcode simulator requirements](https://developer.apple.com/xcode/system-requirements)
and [WebKit issue 301756](https://bugs.webkit.org/show_bug.cgi?id=301756) cover the version requirements and tinting behavior.

## Simulator commands

| Command                                    | Behavior                                                                                                                                                                                       |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `detect`                                   | Check SSH, available iPhone simulators and paired Apple devices.                                                                                                                               |
| `sim-open <url> [device]`                  | Boot the requested device if needed and open the URL in Safari. Quote URLs containing shell characters.                                                                                        |
| `sim-shot [file]`                          | Capture the full display, including Safari chrome and the keyboard. Defaults to `sim.png` in the working directory. Waits first until Safari stops loading (`SIM_LOAD_TIMEOUT`, default 30 s). |
| `sim-swipe edge-back`                      | Send a left-edge touch gesture in portrait. Visit two pages in the same Safari tab before testing back navigation.                                                                             |
| `sim-swipe <x1> <y1> <x2> <y2> [duration]` | Swipe using device points. Duration is in seconds and defaults to 0.3.                                                                                                                         |
| `sim-tap <x> <y>`                          | Tap at device coordinates. Divide screenshot pixels by the display scale, typically 3 on iPhone 16.                                                                                            |
| `sim-type <text>`                          | Type into a focused field via idb. iOS autocorrect and capitalization apply.                                                                                                                   |
| `sim-keyboard on\|off [device]`            | Detach or attach the hardware keyboard preference. Reopen the page afterward.                                                                                                                  |
| `sim-keyboard-reset [device]`              | Restart Simulator.app and boot the device to restore the soft keys after `sim-type`.                                                                                                           |
| `sim-stop`                                 | Shut down the device selected by `sim-open` or `sim-probe` at the end of the session.                                                                                                          |

A cold boot can take about a minute. If a command stalls, check the exact SSH or
Simulator error and whether Simulator.app is running. Simulator.app provides the UI that
`sim-shot` captures. Keep the device booted between verification rounds.

`sim-swipe edge-back` compiles {%resource:sim-edge-back.m%} with the selected Xcode on the Mac.
The helper sends an edge-tagged SimulatorKit touch directly to the selected device, so the Simulator
window can stay in the background. Verified with Xcode 26.3 and iOS 26.3. When running parallel sessions,
use a separate simulator and a separate existing `TMPDIR` on the machine running the script for each session.

## Optional Storybook commands

Run `detect --storybook [url]` to also probe Storybook from the Mac. With no URL, the default is
the dev machine's LAN IP on port 4400. Set `ETHLETE_STORYBOOK_URL` to use a different reachable
Storybook base URL and include that probe whenever you run `detect`. Plain `detect` skips the
probe when the variable is unset.

`sim-open <story-id>` and `ipad-open <story-id>` still open the Storybook iframe.
`sim-probe <story-id> [device]` opens the viewport HUD when the Storybook instance serves
`/assets/viewport-probe.html`. Use `sim-tap` and `sim-shot` to read live viewport metrics
while the keyboard is open. The HUD disables focus zoom, so open the page directly to
check zoom on small inputs.

## WebDriver commands

| Command                     | Behavior                                                                                  |
| --------------------------- | ----------------------------------------------------------------------------------------- |
| `ipad-start [sim]`          | Start Safari WebDriver on the paired iPad or, with `sim`, on an already booted simulator. |
| `ipad-open <url>`           | Navigate the session to a reachable URL.                                                  |
| `ipad-js <script>`          | Run JavaScript in the page. Use `return` to read a value.                                 |
| `ipad-viewport`             | Read viewport units, safe-area insets, visual viewport and estimated keyboard state.      |
| `ipad-tap <css>`            | Click an element through WebDriver.                                                       |
| `ipad-type <css> <text>`    | Call WebDriver send-keys. Safari on iOS may leave the field empty.                        |
| `ipad-shot <out.png> [css]` | Capture an element, defaulting to `html`.                                                 |
| `ipad-end`                  | End the session and close the WebDriver tunnel.                                           |

`ipad-start` opens a blank Safari page. Follow it with `ipad-open`. Safari chrome turns
orange while WebDriver is active. End the session before using idb taps or swipes since
real input interrupts active automation. If Safari reports that it is already paired
with another WebDriver session, try `ipad-open` with the stored session first.

When reporting a result, include the device, iOS version, URL, interaction and observed
behavior. Save the screenshot alongside the report.
