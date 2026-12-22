() {
  local checkout="$HOME/Documents/Notes" origin
  if [[ ! -e "$checkout/.git" || $(git -C "$checkout" rev-parse --show-toplevel 2>/dev/null) != "${checkout:A}" ]]; then
    print -u2 "Expected a Git checkout at $checkout."
    return 1
  fi
  origin=$(git -C "$checkout" remote get-url origin 2>/dev/null)
  case "${origin%.git}" in
    https://github.com/BosEriko/obsidian|git@github.com:BosEriko/obsidian|ssh://git@github.com/BosEriko/obsidian) ;;
    *)
      print -u2 "Unexpected Notes origin. Check $checkout before linking agent files."
      return 1
      ;;
  esac
}
