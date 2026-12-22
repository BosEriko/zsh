# ========================================================================== [Configuration] ===== #

[[ -n "$NOTES_DIR" ]] || source "$HOME/.zsh/paths.z.sh" || return 1
HISTFILE="$NOTES_DIR/.zsh_history"

function notes() {
  local cmd="$1"

  (
    cd "$NOTES_DIR" || exit

    local BRANCH=$(git symbolic-ref --short HEAD)

    case "$cmd" in
    pull)
      git fetch origin
      local overwrite_files=(
        .obsidian/workspace.json
        .zsh_history
      )
      local file
      for file in "${overwrite_files[@]}"; do
        git cat-file -e "origin/$BRANCH:$file" 2>/dev/null && git checkout "origin/$BRANCH" -- "$file"
      done
      git pull origin "$BRANCH"
      ;;
    push)
      git fetch --quiet
      if [[ -z "$(git status --porcelain)" ]]; then
        echo "No changes to push."
      elif [[ $(git rev-list --count HEAD..origin/"$BRANCH") -gt 0 ]]; then
        echo "There are changes on origin. Please pull it first."
      else
        git add .
        timestamp=$(date "+%Y-%m-%d — %I:%M%p")
        git commit -m ":pencil: $timestamp"
        git push origin "$BRANCH"
      fi
      ;;
    *)
      echo "Usage: notes {pull|push}"
      ;;
    esac
  )
}

bos-append notes pull "Pull notes changes" "notes pull"
bos-append notes push "Push notes changes" "notes push"
