#!/bin/sh
# Makes the mounted folders writable, then runs the app as an ordinary user instead of root.
set -e
if [ "$(id -u)" = 0 ]; then
  uid="${PUID:-1000}" gid="${PGID:-1000}"
  for dir in "$DATA_DIR" "$BACKUP_DIR"; do
    mkdir -p "$dir"
    # Some network shares refuse chown. The write test below decides whether that matters.
    chown -R "$uid:$gid" "$dir" 2>/dev/null || true
    if ! setpriv --reuid="$uid" --regid="$gid" --clear-groups sh -c 'test -w "$1"' _ "$dir"; then
      echo "ERROR: user $uid:$gid cannot write to $dir. Set PUID and PGID in .env to a user who can, or fix the folder's permissions." >&2
      exit 1
    fi
  done
  exec setpriv --reuid="$uid" --regid="$gid" --clear-groups --no-new-privs "$@"
fi
exec "$@"
