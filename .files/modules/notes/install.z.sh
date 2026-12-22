# =========================================================================== [Installation] ===== #

[[ -n "$NOTES_DIR" ]] || source "$HOME/.zsh/paths.z.sh" || return 1

# Clone repository
if [[ ! -e "$NOTES_DIR/.git" ]]; then
  mkdir -p "${NOTES_DIR:h}" || return 1
  git clone https://github.com/BosEriko/obsidian.git "$NOTES_DIR" || return 1
  (
    cd "$NOTES_DIR" || exit 1
    git remote rm origin || exit 1
    git remote add origin git@github.com:BosEriko/obsidian.git || exit 1
    git remote add github git@github.com:BosEriko/obsidian.git || exit 1
    git remote add gitlab git@gitlab.com:BosEriko/obsidian.git || exit 1
    git remote add bitbucket git@ssh.bitbucket.org:BosEriko/obsidian.git || exit 1
    git remote set-url --add --push origin git@github.com:BosEriko/obsidian.git || exit 1
    git remote set-url --add --push origin git@gitlab.com:BosEriko/obsidian.git || exit 1
    git remote set-url --add --push origin git@ssh.bitbucket.org:BosEriko/obsidian.git || exit 1
  ) || return 1
fi

source "$HOME/.files/modules/notes/verify.z.sh" || return 1

# Install Obsidian
if [[ "$OS_TYPE" == "mac" ]]; then
  [ -d "/Applications/Obsidian.app" ] || brew install --cask obsidian || return 1
fi

if [[ "$OS_TYPE" == "stm" ]]; then
  command -v obsidian >/dev/null 2>&1 || NIXPKGS_ALLOW_UNFREE=1 nix-env -iA nixpkgs.obsidian || return 1
fi

if [[ "$OS_TYPE" == "win" ]]; then
  if command -v winget.exe >/dev/null 2>&1; then
    winget.exe list -e --id Obsidian.Obsidian >/dev/null 2>&1 || winget.exe install -e --id Obsidian.Obsidian || return 1
  fi
fi
