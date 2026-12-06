#!/usr/bin/env bash
# Send this working tree (committed or not) from the Linux dev box to the Mac
# and run Sticky there, in one command:  npm run mac
#
# Why rsync and not git push: you test on the Mac BEFORE committing, so the
# Mac must get uncommitted edits too, and WIP never lands on GitHub.
# The Mac copy lives in its own folder so it never touches a checkout you edit on the Mac.
#
# Config (env, ~/.config/sticky-mac.env, or .env.mac at repo root):
#   STICKY_MAC_HOST  ssh host/alias of the Mac   (default: mac)
#   STICKY_MAC_DIR   folder on the Mac           (default: sticky-test, relative to ~)
#
# Usage:
#   npm run mac            sync, install deps if lockfile changed, (re)start app, stream log
#   npm run mac -- sync    sync only
#   npm run mac -- stop    quit the Mac copy
#   npm run mac -- log     stream the Mac log again
#   npm run mac -- shell   open a shell in the Mac folder
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# Settings: one global file for every worktree, then a per-worktree override.
[ -f "$HOME/.config/sticky-mac.env" ] && . "$HOME/.config/sticky-mac.env"
[ -f "$ROOT/.env.mac" ] && . "$ROOT/.env.mac"
HOST="${STICKY_MAC_HOST:-mac}"
DIR="${STICKY_MAC_DIR:-sticky-test}"
CMD="${1:-run}"

# Login shell so nvm/Homebrew node is on PATH in non-interactive ssh.
remote() { ssh "$HOST" "zsh -lc $(printf '%q' "cd ~/$DIR && $1")"; }

sync() {
  echo "→ syncing to $HOST:~/$DIR"
  ssh "$HOST" "mkdir -p ~/$DIR"
  # .gitignore rules decide what is skipped (node_modules, myenv, shots, .env...).
  # node_modules is never sent: Electron binaries are per-OS.
  rsync -az --delete \
    --filter=':- .gitignore' --exclude='.git/' --exclude='node_modules/' \
    "$ROOT/" "$HOST:$DIR/"
  # Reinstall only when the lockfile changed, so normal syncs take a second.
  remote '
    h=$(shasum package-lock.json | cut -d" " -f1)
    if [ ! -d node_modules ] || [ "$(cat .lock-hash 2>/dev/null)" != "$h" ]; then
      echo "→ npm ci on mac"; npm ci && echo "$h" > .lock-hash
    fi'
}

stop() { remote 'pkill -f "$PWD/node_modules/electron" || true'; }

start() {
  stop
  echo "→ starting Sticky on $HOST"
  # `open` of a .command file runs it in the logged-in GUI session (a Terminal
  # window opens), not the ssh session, so windows, the tray and screen-capture
  # permission prompts appear on the Mac. launchctl asuser did this before, but
  # it fails with "Could not switch to audit session" without root.
  remote 'printf "#!/bin/zsh -l\ncd %q && exec npx electron . > sticky.log 2>&1\n" "$PWD" > .run.command
    chmod +x .run.command && open -g .run.command
    sleep 2; echo "  running. Ctrl-C stops the log, not the app."'
}

log() { remote 'tail -n 50 -F sticky.log'; }

case "$CMD" in
  run)   sync; start; log ;;
  sync)  sync ;;
  stop)  stop; echo "stopped" ;;
  log)   log ;;
  shell) ssh -t "$HOST" "cd ~/$DIR && exec zsh -l" ;;
  *) echo "unknown command: $CMD (run|sync|stop|log|shell)"; exit 1 ;;
esac
