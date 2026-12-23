# ========================================================================== [Configuration] ===== #

discord-node() {
  (
    local script="$1"
    shift
    source "$HOME/env.z.sh" || exit 3
    export DISCORD_BOT_TOKEN DISCORD_USER_ID DISCORD_CHANNEL_ID DISCORD_MASK="$PASSWORD"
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

bos-append discord logs "Follow the Discord bot log" "discord-logs"
bos-append discord notify "Send a task notification card to Discord" "discord-notify --test"
bos-append discord start "Run the Discord bot in this terminal" "discord-start"
bos-append discord status "Show whether the Discord bot is running" "discord-status"
