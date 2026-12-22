# =========================================================================== [Installation] ===== #

source "$HOME/.files/modules/agent/links.z.sh" || return 1

# Clone repository
if [ ! -d "$AGENT_CONFIG_DIR" ]; then
  mkdir -p "${AGENT_CONFIG_DIR:h}" || return 1
  git clone https://github.com/BosEriko/AGENTS.md.git "$AGENT_CONFIG_DIR" || return 1
  (
    cd "$AGENT_CONFIG_DIR" || exit 1
    git remote rm origin || exit 1
    git remote add origin git@github.com:BosEriko/AGENTS.md.git || exit 1
    git remote add github git@github.com:BosEriko/AGENTS.md.git || exit 1
    git remote add gitlab git@gitlab.com:BosEriko/AGENTS.md.git || exit 1
    git remote add bitbucket git@ssh.bitbucket.org:BosEriko/AGENTS.md.git || exit 1
    git remote set-url --add --push origin git@github.com:BosEriko/AGENTS.md.git || exit 1
    git remote set-url --add --push origin git@gitlab.com:BosEriko/AGENTS.md.git || exit 1
    git remote set-url --add --push origin git@ssh.bitbucket.org:BosEriko/AGENTS.md.git || exit 1
  ) || return 1
fi

# Install Agent (Claude Code)
if ! command -v claude >/dev/null 2>&1; then
  (setopt pipefail; curl -fsSL https://claude.ai/install.sh | bash) || return 1
fi

# Install Agent (Codex, OpenCode)
if [[ "$OS_TYPE" == "mac" ]]; then
  command -v codex >/dev/null 2>&1 || brew install --cask codex || return 1
  command -v opencode >/dev/null 2>&1 || brew install anomalyco/tap/opencode || return 1
fi

if [[ "$OS_TYPE" == "stm" ]]; then
  command -v codex >/dev/null 2>&1 || nix-env -iA nixpkgs.codex || return 1
  command -v opencode >/dev/null 2>&1 || nix-env -iA nixpkgs.opencode || return 1
fi

if [[ "$OS_TYPE" == "win" ]]; then
  command -v opencode >/dev/null 2>&1 || (setopt pipefail; curl -fsSL https://opencode.ai/install | bash) || return 1

  if ! command -v codex >/dev/null 2>&1; then
    case "$(uname -m)" in
    x86_64 | amd64) codex_arch="x86_64" ;;
    aarch64 | arm64) codex_arch="aarch64" ;;
    *) codex_arch="" ;;
    esac

    if [[ -n "$codex_arch" ]]; then
      mkdir -p ~/.local/bin || return 1
      curl -fsSL -o /tmp/codex.tar.gz \
        "https://github.com/openai/codex/releases/latest/download/codex-${codex_arch}-unknown-linux-musl.tar.gz" || return 1
      tar -xzf /tmp/codex.tar.gz -C ~/.local/bin || return 1
      mv "$HOME/.local/bin/codex-${codex_arch}-unknown-linux-musl" ~/.local/bin/codex || return 1
      chmod +x ~/.local/bin/codex || return 1
      rm /tmp/codex.tar.gz
    fi
  fi
fi
