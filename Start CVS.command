#!/bin/bash
set -eu

project="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
export PATH="$HOME/.local/node/bin:$PATH"
url="http://127.0.0.1:5180/"

if ! cd "$project"; then
  printf 'CVS project folder is missing: %s\n' "$project" >&2
  exit 1
fi

if ! command -v npm >/dev/null || [ ! -x node_modules/.bin/vite ]; then
  printf 'CVS needs Node.js and its installed project dependencies.\n' >&2
  exit 1
fi

cvs_is_running() {
  curl --noproxy '*' --max-time 1 -fsS "$url" 2>/dev/null | grep -Fq 'Crappy Vex Simulator'
}

if cvs_is_running; then
  open "$url"
  exit 0
fi

# Run Vite directly so stopping this launcher also stops the process it started.
node_modules/.bin/vite --host 127.0.0.1 --port 5180 --strictPort &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

for ((attempt=0; attempt<60; attempt++)); do
  if ! kill -0 "$server" 2>/dev/null; then
    wait "$server"
    exit 1
  fi
  if cvs_is_running; then
    open "$url"
    printf '\nCVS is running. Press Control-C here to stop it.\n'
    wait "$server"
    exit $?
  fi
  sleep 0.25
done

printf 'CVS did not start at %s. Check the server output above.\n' "$url" >&2
exit 1
