# ========================================================================== [Configuration] ===== #

discord-node() {
  (
    local script="$1"
    shift
    source "$HOME/env.z.sh" || exit 3
    export DISCORD_BOT_TOKEN DISCORD_USER_ID DISCORD_CHANNEL_ID
    export PATH="$HOME/.local/bin:/opt/homebrew/bin:$PATH"
    exec node "$HOME/.files/modules/discord/src/$script.mjs" "$@"
  )
}

discord-start() {
  discord-node server "$@"
}

discord-status() {
  discord-node status
}

discord-notify() {
  discord-node notify "$@"
}

discord-browser() {
  local app
  for app in "Brave Browser" "Google Chrome" "Microsoft Edge" "Chromium"; do
    [[ -d "/Applications/$app.app" ]] || continue
    open -na "$app" --args --user-data-dir="$HOME/Library/Application Support/discord-agent/browser" --no-first-run --no-default-browser-check "${1:-http://localhost:3000}"
    return
  done
  echo "No supported browser is installed."
  return 1
}

discord-logs() {
  tail -n 50 -f "$HOME/Library/Application Support/discord-agent/server.log"
}

if [[ $ZSH_EVAL_CONTEXT == toplevel ]]; then
  case "$1" in
  discord-start | discord-status | discord-notify) "$@" ;;
  *) exit 2 ;;
  esac
  exit $?
fi

bos-append discord browser "Sign in to local pages for Discord screenshots" "discord-browser"
bos-append discord logs "Follow the Discord bot log" "discord-logs"
bos-append discord notify "Send a task notification card to Discord" "discord-notify --test"
bos-append discord start "Run the Discord bot in this terminal" "discord-start"
bos-append discord status "Show whether the Discord bot is running" "discord-status"
