[[ -n "$AGENT_DIR" ]] || source "$HOME/.zsh/paths.z.sh" || return 1
() {
  emulate -L zsh
  local skill name target source_file
  local -A links
  local -i failed=0

  source "$HOME/.files/modules/notes/verify.z.sh" || return 1
  if [[ ! -f "$AGENT_DIR/AGENTS.md" || ! -d "$AGENT_SKILLS_DIR" ||
        -L "$AGENT_DIR" || -L "$AGENT_SKILLS_DIR" || -L "$AGENT_DIR/AGENTS.md" ]]; then
    print -u2 "Agent configuration unavailable. Check the Notes checkout before retrying."
    return 1
  fi

  if [[ -L "$AGENT_LINKS_DIR" || -L "$AGENT_LINKS_DIR/skills" ]]; then
    print -u2 "Agent links require a local $AGENT_LINKS_DIR/skills directory."
    return 1
  fi
  mkdir -p "$AGENT_LINKS_DIR/skills" "$HOME/.codex" "$HOME/.claude" "$HOME/.config/opencode" || return 1

  links=(
    "$AGENT_LINKS_DIR/AGENTS.md" "$AGENT_DIR/AGENTS.md"
    "$HOME/.codex/AGENTS.md" "$AGENT_LINKS_DIR/AGENTS.md"
    "$HOME/.claude/CLAUDE.md" "$AGENT_LINKS_DIR/AGENTS.md"
    "$HOME/.config/opencode/AGENTS.md" "$AGENT_LINKS_DIR/AGENTS.md"
    "$HOME/.codex/skills" "$AGENT_LINKS_DIR/skills"
    "$HOME/.claude/skills" "$AGENT_LINKS_DIR/skills"
    "$HOME/.config/opencode/skills" "$AGENT_LINKS_DIR/skills"
  )
  for skill in "$AGENT_SKILLS_DIR"/*(N/); do
    name=${skill:t}
    [[ $name == synced || -L "$skill/SKILL.md" || ! -f "$skill/SKILL.md" ]] && continue
    links[$AGENT_LINKS_DIR/skills/$name]="$skill"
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

  for target in "$AGENT_LINKS_DIR"/skills/*(N@); do
    name=${target:t}
    [[ $name == synced || -n ${links[$target]} ]] && continue
    if [[ $(readlink "$target") == "$AGENT_SKILLS_DIR/$name" ]]; then
      unlink "$target" || failed=1
    fi
  done
  return $failed
}
