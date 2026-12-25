#!/usr/bin/env bash
# Hermetic tests for scripts/devbox-rustup.sh using a stand-in rustup and
# temporary directories only (HOME is isolated so real ~/.rustup is never read
# or modified).
set -uo pipefail

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
WORK=$(mktemp -d)
trap 'chmod -R u+w "$WORK" 2>/dev/null || true; rm -rf "$WORK"' EXIT

export HOME="$WORK/isolated-home"; mkdir -p "$HOME"
unset RUSTUP_HOME RUSTUP_TOOLCHAIN DEVBOX_PROJECT_ROOT

PROJ="$WORK/project"; mkdir -p "$PROJ/scripts" "$PROJ/.devbox/gen/scripts"
cp "$SCRIPT_DIR/devbox-rustup.sh" "$PROJ/scripts/devbox-rustup.sh"
chmod +x "$PROJ/scripts/devbox-rustup.sh"

failed=0
pass() { echo "  ok    $1"; }
fail() { echo "  FAIL  $1: $2" >&2; failed=1; }

make_standin_bin() {
  mkdir -p "$1"
  cat > "$1/rustc" <<'EOF'
#!/usr/bin/env bash
home="${RUSTUP_HOME:-$HOME/.rustup}"; tc="${RUSTUP_TOOLCHAIN:-}"
if [ -z "$tc" ] && [ -f "$home/default-toolchain" ]; then read -r tc < "$home/default-toolchain"; fi
if [ -n "$tc" ] && [ -x "$home/toolchains/$tc/bin/rustc" ]; then exec "$home/toolchains/$tc/bin/rustc" "$@"; fi
echo "error: toolchain '${tc:-none}' is not installed" >&2; exit 1
EOF
  cat > "$1/rustup" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
echo "$*" >> "${FAKE_RUSTUP_LOG:?}"
if [ "${RUSTUP_TOOLCHAIN+set}" = "set" ] && [ -z "$RUSTUP_TOOLCHAIN" ]; then exit 96; fi
case "${1:-}" in
  default) echo "FORBIDDEN" >> "$FAKE_RUSTUP_LOG"; exit 99 ;;
  show)    echo "Default host: ${FAKE_RUSTUP_HOST:-aarch64-apple-darwin}" ;;
  toolchain)
    [ "${2:-}" = "install" ] || exit 1
    tc="${3:?}"
    if [ -n "${FAKE_RUSTUP_OVERLAP_DIR:-}" ]; then
      mkdir "$FAKE_RUSTUP_OVERLAP_DIR/active" 2>/dev/null || { echo "OVERLAP" >> "$FAKE_RUSTUP_LOG"; exit 98; }
      trap 'rmdir "$FAKE_RUSTUP_OVERLAP_DIR/active" 2>/dev/null || true' EXIT
    fi
    if [ -n "${FAKE_RUSTUP_SLEEP:-}" ]; then sleep "$FAKE_RUSTUP_SLEEP"; fi
    if [ "${FAKE_RUSTUP_FAIL:-}" = "1" ]; then echo "error: offline" >&2; exit 1; fi
    tc_dir="${RUSTUP_HOME:?}/toolchains/$tc"; mkdir -p "$tc_dir/bin"
    printf '#!/bin/sh\necho "rustc %s"\n' "${tc%%-*}" > "$tc_dir/bin/rustc"
    chmod +x "$tc_dir/bin/rustc"
    if [ "${FAKE_RUSTUP_KILL:-}" = "1" ]; then touch "$tc_dir/partial-leftover"; kill -9 "$$"; fi
    ;;
esac
EOF
  chmod +x "$1/rustc" "$1/rustup"
}

BIN="$WORK/bin"; make_standin_bin "$BIN"
case "$(uname -s):$(uname -m)" in
  Darwin:arm64 | Darwin:aarch64) HOST="aarch64-apple-darwin" ;;
  Darwin:x86_64)                 HOST="x86_64-apple-darwin" ;;
  Linux:x86_64)                  HOST="x86_64-unknown-linux-gnu" ;;
  Linux:aarch64 | Linux:arm64)   HOST="aarch64-unknown-linux-gnu" ;;
esac

echo "== devbox-rustup.sh =="

# 1. Ignores Devbox plugin's project RUSTUP_HOME (.devbox/virtenv/rustup) + warm shell fast path
LOG="$WORK/1.log"; : > "$LOG"
OUT=$(/bin/sh -c '
  export HOME="$1" PATH="$2:$PATH" FAKE_RUSTUP_LOG="$3" RUST_VERSION="1.97.1" DEVBOX_PROJECT_ROOT="$4"
  export RUSTUP_HOME="$4/.devbox/virtenv/rustup"
  mkdir -p "$HOME"; . "$4/scripts/devbox-rustup.sh" 2>"$1/err"
  printf "%s|%s|%s\n" "$RUSTUP_HOME" "$RUSTUP_TOOLCHAIN" "${_sr_rc:-unset}"
' sh "$WORK/h1" "$BIN" "$LOG" "$PROJ")
if [ "$OUT" = "$WORK/h1/.rustup|1.97.1-$HOST|unset" ] &&
   [ ! -e "$PROJ/.devbox/virtenv/rustup" ] &&
   grep -qxF "toolchain install 1.97.1-$HOST --component rust-analyzer --target wasm32-wasip1" "$LOG" &&
   grep -q "setting up Rust 1.97.1-$HOST" "$WORK/h1/err"; then
  pass "ignores devbox plugin RUSTUP_HOME and installs once in \$HOME/.rustup"
else
  fail "first install / devbox RUSTUP_HOME" "out='$OUT' virtenv_exists=$([ -e "$PROJ/.devbox/virtenv/rustup" ] && echo yes || echo no)"
fi

POISON="$WORK/poison"; mkdir -p "$POISON"
printf '#!/bin/sh\nexit 97\n' > "$POISON/rustup"; chmod +x "$POISON/rustup"
if (export HOME="$WORK/h1" RUSTUP_HOME="$PROJ/.devbox/virtenv/rustup" PATH="$POISON:$PATH" \
      RUST_VERSION="1.97.1" DEVBOX_PROJECT_ROOT="$PROJ"
    . "$PROJ/scripts/devbox-rustup.sh" 2>"$WORK/h1/warm.err" &&
      [ "$RUSTUP_HOME" = "$WORK/h1/.rustup" ]) && [ ! -s "$WORK/h1/warm.err" ]; then
  pass "warm shell overrides devbox RUSTUP_HOME with zero rustup calls and no output"
else
  fail "warm shell" "called rustup or kept project RUSTUP_HOME"
fi

# 2. Failed install exports RUSTUP_HOME and RUSTUP_TOOLCHAIN so shell never falls back to default 1.98.1
LOG="$WORK/2.log"; : > "$LOG"; DEFAULT_TC="1.98.1-$HOST"
mkdir -p "$WORK/h2/.rustup/toolchains/$DEFAULT_TC/bin"
printf '%s\n' "$DEFAULT_TC" > "$WORK/h2/.rustup/default-toolchain"
printf '#!/bin/sh\necho "rustc 1.98.1"\n' > "$WORK/h2/.rustup/toolchains/$DEFAULT_TC/bin/rustc"
chmod +x "$WORK/h2/.rustup/toolchains/$DEFAULT_TC/bin/rustc"
FAIL_CHECK=$(
  export HOME="$WORK/h2" PATH="$BIN:$PATH" FAKE_RUSTUP_LOG="$LOG" FAKE_RUSTUP_FAIL="1"
  export RUST_VERSION="1.97.1" DEVBOX_PROJECT_ROOT="$PROJ"; unset RUSTUP_HOME RUSTUP_TOOLCHAIN
  . "$PROJ/scripts/devbox-rustup.sh" >/dev/null 2>&1; src_rc=$?
  rustc_out=$(rustc --version 2>&1); rustc_rc=$?
  printf '%d|%d|%s|%s\n' "$src_rc" "$rustc_rc" "${RUSTUP_TOOLCHAIN:-}" "$rustc_out"
)
if [ "$FAIL_CHECK" = "1|1|1.97.1-$HOST|error: toolchain '1.97.1-$HOST' is not installed" ]; then
  pass "failed install exports RUSTUP_TOOLCHAIN and refuses instead of running default 1.98.1"
else
  fail "failed install isolation" "got '$FAIL_CHECK'"
fi

# 3. Healthy hand-installed toolchain survives two failed offline installs in a row
LOG="$WORK/2b.log"; : > "$LOG"
HAND_BIN="$WORK/h2b/.rustup/toolchains/1.97.1-$HOST/bin"
mkdir -p "$HAND_BIN"
printf '#!/bin/sh\necho "rustc 1.97.1"\n' > "$HAND_BIN/rustc"
chmod +x "$HAND_BIN/rustc"
OFFLINE_OUT=$(
  export HOME="$WORK/h2b" PATH="$BIN:$PATH" FAKE_RUSTUP_LOG="$LOG" FAKE_RUSTUP_FAIL="1"
  export RUST_VERSION="1.97.1" DEVBOX_PROJECT_ROOT="$PROJ"
  . "$PROJ/scripts/devbox-rustup.sh" >/dev/null 2>&1; r1=$?
  . "$PROJ/scripts/devbox-rustup.sh" >/dev/null 2>&1; r2=$?
  printf '%d|%d|%s\n' "$r1" "$r2" "$(rustc --version 2>&1)"
)
if [ "$OFFLINE_OUT" = "1|1|rustc 1.97.1" ] &&
   [ -x "$HAND_BIN/rustc" ] &&
   [ ! -e "$WORK/h2b/.rustup/.state-1.97.1-$HOST" ]; then
  pass "healthy hand-installed toolchain survives two failed offline installs in a row"
else
  fail "offline hand-installed preservation" "got '$OFFLINE_OUT'"
fi

# 4. Two shells starting at once serialize and install once
LOG="$WORK/3.log"; : > "$LOG"; mkdir -p "$WORK/ov3" "$WORK/h3"
(export HOME="$WORK/h3" PATH="$BIN:$PATH" FAKE_RUSTUP_LOG="$LOG" FAKE_RUSTUP_SLEEP="0.25" \
   FAKE_RUSTUP_OVERLAP_DIR="$WORK/ov3" RUST_VERSION="1.97.1" DEVBOX_PROJECT_ROOT="$PROJ"
 . "$PROJ/scripts/devbox-rustup.sh" 2>/dev/null) & p1=$!
(export HOME="$WORK/h3" PATH="$BIN:$PATH" FAKE_RUSTUP_LOG="$LOG" FAKE_RUSTUP_SLEEP="0.25" \
   FAKE_RUSTUP_OVERLAP_DIR="$WORK/ov3" RUST_VERSION="1.97.1" DEVBOX_PROJECT_ROOT="$PROJ"
 . "$PROJ/scripts/devbox-rustup.sh" 2>/dev/null) & p2=$!
wait "$p1"; r1=$?; wait "$p2"; r2=$?
if [ "$r1" -eq 0 ] && [ "$r2" -eq 0 ] && [ "$(wc -l < "$LOG" | tr -d ' ')" -eq 1 ]; then
  pass "two shells starting at once serialize and install once"
else
  fail "concurrent shells" "rc=($r1,$r2) log='$(cat "$LOG")'"
fi

# 5. Halfway-killed install leaves 'installing', is not trusted, and is wiped on next run
LOG="$WORK/4.log"; : > "$LOG"; mkdir -p "$WORK/h4"
(export HOME="$WORK/h4" PATH="$BIN:$PATH" FAKE_RUSTUP_LOG="$LOG" FAKE_RUSTUP_KILL="1" \
   RUST_VERSION="1.97.1" DEVBOX_PROJECT_ROOT="$PROJ"
 . "$PROJ/scripts/devbox-rustup.sh") >/dev/null 2>&1
LEFTOVER="$WORK/h4/.rustup/toolchains/1.97.1-$HOST/partial-leftover"
if [ ! -e "$LEFTOVER" ] || (export HOME="$WORK/h4" PATH="$POISON:$PATH" RUST_VERSION="1.97.1" \
     DEVBOX_PROJECT_ROOT="$PROJ"; . "$PROJ/scripts/devbox-rustup.sh") >/dev/null 2>&1; then
  fail "halfway install" "partial install missing or trusted by next shell"
elif (export HOME="$WORK/h4" PATH="$BIN:$PATH" FAKE_RUSTUP_LOG="$LOG" RUST_VERSION="1.97.1" \
        DEVBOX_PROJECT_ROOT="$PROJ"; . "$PROJ/scripts/devbox-rustup.sh" 2>/dev/null) && [ ! -e "$LEFTOVER" ]; then
  pass "halfway-killed install is deleted and cleanly reinstalled on next shell"
else
  fail "halfway recovery" "leftover remained after reinstall"
fi

# 6. Unwritable $HOME/.rustup falls back to <project>/.rustup/<host>
LOG="$WORK/5.log"; : > "$LOG"; mkdir -p "$WORK/h5"
if [ "$(id -u)" -eq 0 ]; then touch "$WORK/h5/.rustup"; else mkdir -p "$WORK/h5/.rustup"; chmod 0555 "$WORK/h5/.rustup"; fi
OUT5=$(cd "$PROJ/.devbox/gen/scripts" && export HOME="$WORK/h5" PATH="$BIN:$PATH" FAKE_RUSTUP_LOG="$LOG" \
  RUST_VERSION="1.97.1" DEVBOX_PROJECT_ROOT="$PROJ" && . "$PROJ/scripts/devbox-rustup.sh" 2>"$WORK/5.err" && printf '%s' "$RUSTUP_HOME")
if [ "$OUT5" = "$PROJ/.rustup/$HOST" ] && grep -q "not writable" "$WORK/5.err" && [ ! -e "$PROJ/.devbox/gen/scripts/.rustup" ]; then
  pass "unwritable \$HOME/.rustup warns and falls back to project .rustup/<host>"
else
  fail "unwritable fallback" "out='$OUT5' err='$(cat "$WORK/5.err")'"
fi

# 7. Linux host + flock path, and missing lock-tool error
LBIN="$WORK/lbin"; make_standin_bin "$LBIN"
printf '#!/bin/sh\n[ "${1:-}" = "-s" ] && echo Linux || echo x86_64\n' > "$LBIN/uname"; chmod +x "$LBIN/uname"
command -v flock >/dev/null 2>&1 || { printf '#!/bin/sh\nf="$1"; shift; exec /usr/bin/lockf -k "$f" "$@"\n' > "$LBIN/flock"; chmod +x "$LBIN/flock"; }
LOG="$WORK/6.log"; : > "$LOG"; mkdir -p "$WORK/h6"
NLBIN="$WORK/nlbin"; mkdir -p "$NLBIN" "$WORK/h7"
for cmd in uname mkdir mktemp rm; do ln -s "$(command -v "$cmd")" "$NLBIN/$cmd"; done
if OUT6=$(export HOME="$WORK/h6" PATH="$LBIN:$PATH" FAKE_RUSTUP_LOG="$LOG" RUST_VERSION="1.97.1" DEVBOX_PROJECT_ROOT="$PROJ"
          . "$PROJ/scripts/devbox-rustup.sh" 2>/dev/null && printf '%s' "$RUSTUP_TOOLCHAIN") &&
   [ "$OUT6" = "1.97.1-x86_64-unknown-linux-gnu" ] &&
   ! (export HOME="$WORK/h7" PATH="$NLBIN" RUST_VERSION="1.97.1" DEVBOX_PROJECT_ROOT="$PROJ"
      . "$PROJ/scripts/devbox-rustup.sh" 2>"$WORK/7.err") &&
   grep -q "neither flock nor lockf" "$WORK/7.err"; then
  pass "Linux host/flock path and missing lock-tool check succeed"
else
  fail "Linux / missing lock check" "out='${OUT6:-}' err='$(cat "$WORK/7.err" 2>/dev/null)'"
fi

exit "$failed"
