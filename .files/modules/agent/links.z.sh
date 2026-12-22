() {
  emulate -L zsh
  local vault="$HOME/Documents/Notes" shared="$HOME/.agents"
  local source_dir="$vault/Agent" skill name target source_file
  local -A links
  local -i failed=0

  source "$HOME/.files/modules/notes/verify.z.sh" || return 1
  if [[ ! -f "$source_dir/AGENTS.md" || ! -d "$source_dir/Skills" ||
        -L "$source_dir" || -L "$source_dir/Skills" || -L "$source_dir/AGENTS.md" ]]; then
    print -u2 "Agent configuration unavailable. Check the Notes checkout before retrying."
    return 1
  fi

  if [[ -L "$shared" || -L "$shared/skills" ]]; then
    print -u2 "Agent links require a local ~/.agents/skills directory."
    return 1
  fi
  mkdir -p "$shared/skills" "$HOME/.codex" "$HOME/.claude" "$HOME/.config/opencode" || return 1

  links=(
    "$shared/AGENTS.md" "$source_dir/AGENTS.md"
    "$HOME/.codex/AGENTS.md" "$shared/AGENTS.md"
    "$HOME/.claude/CLAUDE.md" "$shared/AGENTS.md"
    "$HOME/.config/opencode/AGENTS.md" "$shared/AGENTS.md"
    "$HOME/.codex/skills" "$shared/skills"
    "$HOME/.claude/skills" "$shared/skills"
    "$HOME/.config/opencode/skills" "$shared/skills"
  )
  for skill in "$source_dir"/Skills/*(N/); do
    name=${skill:t}
    [[ $name == synced || -L "$skill/SKILL.md" || ! -f "$skill/SKILL.md" ]] && continue
    links[$shared/skills/$name]="$skill"
  done

  for target source_file in "${(@kv)links}"; do
    if [[ -L "$target" ]]; then
      [[ $(readlink "$target") == "$source_file" ]] && continue
    elif [[ ! -e "$target" ]]; then
      ln -s "$source_file" "$target" || failed=1
      continue
    fi
    print -u2 "Keeping conflicting agent path: $target"
    failed=1
  done

  for target in "$shared"/skills/*(N@); do
    name=${target:t}
    [[ $name == synced || -n ${links[$target]} ]] && continue
    if [[ $(readlink "$target") == "$source_dir/Skills/$name" ]]; then
      unlink "$target" || failed=1
    fi
  done
  return $failed
}
