#!/bin/sh
# Ensures the pinned Rust toolchain is in $HOME/.rustup and selects it via
# RUSTUP_TOOLCHAIN without changing rustup's default toolchain.

if [ "${1:-}" = "--install-locked" ]; then
  set -eu
  home="$2"; tc="$3"; mark="$home/.state-$tc"; tc_dir="$home/toolchains/$tc"
  if [ -f "$mark" ] && [ -x "$tc_dir/bin/rustc" ] &&
     read -r state < "$mark" 2>/dev/null && [ "$state" = "ready" ]; then
    exit 0
  fi
  if [ -f "$mark" ] && read -r state < "$mark" 2>/dev/null && [ "$state" = "installing" ]; then
    rm -rf "$tc_dir" "$home/update-hashes/$tc"
  fi
  printf 'installing\n' > "$mark"
  export RUSTUP_HOME="$home"
  unset RUSTUP_TOOLCHAIN
  rc=0
  rustup toolchain install "$tc" --component rust-analyzer --target wasm32-wasip1 || rc=$?
  if [ "$rc" -ne 0 ]; then
    [ "$rc" -lt 128 ] && rm -f "$mark"
    exit "$rc"
  fi
  if [ ! -x "$tc_dir/bin/rustc" ]; then rm -f "$mark"; exit 1; fi
  printf 'ready\n' > "$mark"
  exit 0
fi

_simple_devbox_rustup() {
  [ -n "${RUST_VERSION:-}" ] || { echo "devbox-rustup: RUST_VERSION is not set" >&2; return 1; }
  case "$(uname -s):$(uname -m)" in
    Darwin:arm64 | Darwin:aarch64) _sr_host="aarch64-apple-darwin" ;;
    Darwin:x86_64)                 _sr_host="x86_64-apple-darwin" ;;
    Linux:x86_64)                  _sr_host="x86_64-unknown-linux-gnu" ;;
    Linux:aarch64 | Linux:arm64)   _sr_host="aarch64-unknown-linux-gnu" ;;
    *) _sr_host=$(rustup show 2>/dev/null | sed -n 's/^Default host: //p') ;;
  esac
  [ -n "$_sr_host" ] || { echo "Unable to determine the native Rust host target" >&2; return 1; }

  _sr_root="${DEVBOX_PROJECT_ROOT:-}"
  if [ -z "$_sr_root" ] || [ ! -f "$_sr_root/scripts/devbox-rustup.sh" ]; then
    if [ -n "${BASH_SOURCE:-}" ]; then _sr_root=$(cd "$(dirname "$BASH_SOURCE")/.." && pwd)
    elif [ -n "${ZSH_VERSION:-}" ]; then eval '_sr_src="${(%):-%x}"'; _sr_root=$(cd "$(dirname "$_sr_src")/.." && pwd)
    else _sr_root="$PWD"; fi
  fi

  # Devbox's rustup plugin sets RUSTUP_HOME=.devbox/virtenv/rustup before hooks;
  # always start from $HOME/.rustup so worktrees share one toolchain per version.
  _sr_home="$HOME/.rustup"; _sr_tc="${RUST_VERSION}-${_sr_host}"
  export RUSTUP_HOME="$_sr_home" RUSTUP_TOOLCHAIN="$_sr_tc"
  _sr_ready() {
    [ -f "$1/.state-$2" ] && [ -x "$1/toolchains/$2/bin/rustc" ] &&
      read -r _sr_state < "$1/.state-$2" 2>/dev/null && [ "$_sr_state" = "ready" ]
  }
  _sr_ready "$_sr_home" "$_sr_tc" && return 0

  if ! mkdir -p "$_sr_home" 2>/dev/null || ! _sr_probe=$(mktemp "$_sr_home/.probe.XXXXXX" 2>/dev/null); then
    _sr_orig="$_sr_home"; _sr_home="${DEVBOX_PROJECT_ROOT:-$_sr_root}/.rustup/$_sr_host"
    export RUSTUP_HOME="$_sr_home"
    echo "devbox-rustup: $_sr_orig is not writable; falling back to $_sr_home" >&2
    _sr_ready "$_sr_home" "$_sr_tc" && return 0
    mkdir -p "$_sr_home" || return 1
  else
    rm -f "$_sr_probe"
  fi

  echo "devbox-rustup: setting up Rust $_sr_tc in $_sr_home..." >&2
  if command -v flock >/dev/null 2>&1; then
    flock "$_sr_home/.install.lock" /bin/sh "$_sr_root/scripts/devbox-rustup.sh" --install-locked "$_sr_home" "$_sr_tc"
  elif command -v lockf >/dev/null 2>&1; then
    lockf -k "$_sr_home/.install.lock" /bin/sh "$_sr_root/scripts/devbox-rustup.sh" --install-locked "$_sr_home" "$_sr_tc"
  else
    echo "devbox-rustup: neither flock nor lockf is available" >&2; return 1
  fi
}

_simple_devbox_rustup; _sr_rc=$?
unset -f _simple_devbox_rustup _sr_ready 2>/dev/null || true
unset _sr_host _sr_root _sr_src _sr_home _sr_orig _sr_tc _sr_state _sr_probe
if [ "$_sr_rc" -ne 0 ]; then unset _sr_rc; return 1 2>/dev/null || exit 1; fi
unset _sr_rc
