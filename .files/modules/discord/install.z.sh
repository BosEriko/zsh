# =========================================================================== [Installation] ===== #

# Install Discord bot dependencies
if [[ "$(uname -s)" == "Darwin" ]]; then
  (
    cd "$HOME/.files/modules/discord" || exit 1
    npm_config_strict_ssl=true command pnpm install --frozen-lockfile --ignore-scripts --config.strict-ssl=true
  ) || return 1
fi
