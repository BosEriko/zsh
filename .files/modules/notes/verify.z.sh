[[ -n "$NOTES_DIR" ]] || source "$HOME/.zsh/paths.z.sh" || return 1
() {
  local origin
  if [[ ! -e "$NOTES_DIR/.git" || $(git -C "$NOTES_DIR" rev-parse --show-toplevel 2>/dev/null) != "${NOTES_DIR:A}" ]]; then
    print -u2 "Expected a Git checkout at $NOTES_DIR."
    return 1
  fi
  origin=$(git -C "$NOTES_DIR" remote get-url origin 2>/dev/null)
  case "${origin%.git}" in
    https://github.com/BosEriko/obsidian|git@github.com:BosEriko/obsidian|ssh://git@github.com/BosEriko/obsidian) ;;
    *)
      print -u2 "Unexpected Notes origin. Check $NOTES_DIR before linking agent files."
      return 1
      ;;
  esac
}
