# ========================================================================== [Configuration] ===== #

agent-notify() {
  /usr/bin/python3 -I - "$@" 3<&0 <<'PYTHON'
import argparse
import json
import platform
import re
import subprocess
from datetime import datetime, timezone
from pathlib import Path

SETTINGS = Path.home() / "Library/Application Support/agent-notify"
ICON_BASE = "https://unpkg.com/@lobehub/icons-static-png@2.13.0/light"
AVATARS = {
    "obsidian": ("Obsidian", "https://obsidian.md/apple-touch-icon.png"),
    "codex": ("Codex", f"{ICON_BASE}/codex-color.png"),
    "claude": ("Claude", f"{ICON_BASE}/claude-color.png"),
    "opencode": ("OpenCode", f"{ICON_BASE}/opencode.png"),
}
CARDS = {
    "input": ("Input required", 0xF5B942, "Return to your agent session to respond."),
    "completed": ("Task completed", 0x22C55E, "Open your agent session for details."),
    "failed": ("Task failed", 0xEF4444, "Open your agent session to review the failure."),
}
SERVICE = "Obsidian-Agent-Discord"
KEY = ["-s", SERVICE, "-a", "webhook"]
WEBHOOK = re.compile(r"https://discord\.com/api/webhooks/([0-9]{15,22})/[A-Za-z0-9._-]{30,200}")


def run(command, data=""):
    return subprocess.run(command, input=data, capture_output=True, text=True,
                          timeout=12, env={"PATH": "/usr/bin:/bin"})


def stored_url():
    result = run(["/usr/bin/security", "find-generic-password", *KEY, "-w"])
    if result.returncode == 44:
        return None
    if result.returncode:
        raise SystemExit(6)
    return result.stdout.strip()


def discord(url, card=None, avatar=None):
    match = WEBHOOK.fullmatch(url)
    if not match:
        raise SystemExit(4)
    config = 'url = "' + url + ('?wait=true' if card else '') + '"\n'
    if card:
        body = {"embeds": [card], "allowed_mentions": {"parse": []}}
        if avatar:
            body["username"] = avatar[0]
            body["avatar_url"] = avatar[1]
        payload = json.dumps(body)
        config += 'header = "Content-Type: application/json"\ndata = ' + json.dumps(payload) + '\n'
    result = run(["/usr/bin/curl", "-q", "--silent", "--max-time", "9",
                  "--write-out", "\n%{http_code}", "--config", "-"], config)
    body, _, status = result.stdout.rpartition("\n")
    if result.returncode or status != "200":
        raise SystemExit(4 if status in ("401", "403", "404") else 5)
    response = json.loads(body)
    if not isinstance(response, dict) or response.get("webhook_id" if card else "id") != match[1]:
        raise SystemExit(5)
    if not card and response.get("type") != 1:
        raise SystemExit(4)


def disabled(kind):
    return SETTINGS / (kind + ".disabled")


def show_settings():
    print(json.dumps({kind: not disabled(kind).exists() for kind in CARDS}))


def main():
    parser = argparse.ArgumentParser(prog="agent-notify", description="Send a Discord task notification card.")
    mode = parser.add_mutually_exclusive_group()
    for action in ("connect", "disconnect", "status", "test"):
        mode.add_argument("--" + action, action="store_true")
    mode.add_argument("--enable", choices=CARDS)
    mode.add_argument("--disable", choices=CARDS)
    mode.add_argument("--type", choices=CARDS)
    parser.add_argument("--agent", default="Agent")
    parser.add_argument("--project", default=Path.cwd().name)
    parser.add_argument("message", nargs="?")
    args = parser.parse_args()
    if args.enable or args.disable:
        if args.enable:
            disabled(args.enable).unlink(missing_ok=True)
        else:
            SETTINGS.mkdir(parents=True, exist_ok=True)
            disabled(args.disable).touch()
        return
    if args.disconnect:
        result = run(["/usr/bin/security", "delete-generic-password", *KEY])
        if result.returncode not in (0, 44):
            raise SystemExit(6)
        return
    if args.connect:
        url = open(3).read(300).strip()
        discord(url)
        run(["/usr/bin/security", "-i"], f"add-generic-password -U -s {SERVICE} -a webhook -w {url}\n")
        if stored_url() != url:
            raise SystemExit(6)
        show_settings()
        return
    kind = args.type or "input"
    if not args.status and not args.test and disabled(kind).exists():
        return
    url = stored_url()
    if not url:
        raise SystemExit(3)
    if args.status:
        discord(url)
        show_settings()
        return
    if args.test:
        title, color, footer = "Test notification", 0x8B78E6, "Agent Sidebar"
        message = "Discord notifications are working."
    else:
        title, color, footer = CARDS[kind]
        message = (args.message or "").strip()
        if not message:
            parser.error("Provide a message or use --test.")
    agent = "Obsidian" if args.test else args.agent.strip()
    key = agent.casefold().replace(" ", "").replace("-", "")
    avatar = AVATARS.get({"claudecode": "claude", "codexcli": "codex"}.get(key, key))
    fields = [("Agent", avatar[0] if avatar else agent),
              ("Project", "Notes" if args.test else args.project), ("Machine", platform.node())]
    discord(url, {
        "title": title,
        "color": color,
        "description": message[:1500],
        "fields": [{"name": name, "value": value.strip()[:128] or "Unknown", "inline": True}
                   for name, value in fields],
        "footer": {"text": footer},
        "timestamp": datetime.now(timezone.utc).isoformat()
    }, avatar)
    if args.test:
        show_settings()


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, subprocess.TimeoutExpired):
        raise SystemExit(5)
PYTHON
}

if [[ $ZSH_EVAL_CONTEXT == toplevel ]]; then
  [[ $1 == agent-notify ]] || exit 2
  shift
  agent-notify "$@"
  exit $?
fi

source "$HOME/.files/modules/agent/links.z.sh"

agent-projects() {
  python3 "$HOME/.files/modules/agent/projects.py" "$@"
}

agent-cd() {
  mkdir -p "$AGENT_CONFIG_DIR" && cd "$AGENT_CONFIG_DIR"
}

agent-diff() {
  git -C "$AGENT_CONFIG_DIR" diff "$@"
}

agent-sync() {
  find "$AGENT_CONFIG_DIR" -type f -name AGENTS.md -not -path "$AGENT_CONFIG_DIR/.git/*" -print0 |
    while IFS= read -r -d '' agents_source; do
      relative_path=${agents_source#"$AGENT_CONFIG_DIR"/}
      relative_repo_path=${relative_path%/AGENTS.md}

      repo_root="$HOME/$relative_repo_path"

      agents_target="$repo_root/AGENTS.md"
      claude_target="$repo_root/CLAUDE.md"

      skills_source="$AGENT_CONFIG_DIR/$relative_repo_path/.agents/skills"
      skills_target="$repo_root/.agents/skills"
      claude_skills_target="$repo_root/.claude/skills"

      if [ ! -d "$repo_root" ]; then
        printf 'Skipping %s: target repository does not exist\n' "$relative_repo_path" >&2
        continue
      fi

      # ------------------------------------------------------------------- AGENTS.md

      if [ -L "$agents_target" ]; then
        current_source=$(readlink "$agents_target")

        if [ "$current_source" != "$agents_source" ]; then
          printf 'Skipping %s: symlink points to %s\n' "$agents_target" "$current_source" >&2
          continue
        fi
      elif [ -e "$agents_target" ]; then
        printf 'Skipping %s: a non-symlink file already exists\n' "$agents_target" >&2
        continue
      else
        ln -s "$agents_source" "$agents_target"
        printf 'Linked %s -> %s\n' "$agents_target" "$agents_source"
      fi

      # ------------------------------------------------------------------- CLAUDE.md

      if [ -L "$claude_target" ]; then
        current_source=$(readlink "$claude_target")

        if [ "$current_source" != "$agents_source" ]; then
          rm "$claude_target"
          ln -s "$agents_source" "$claude_target"
          printf 'Relinked %s -> %s\n' "$claude_target" "$agents_source"
        fi
      elif [ -e "$claude_target" ]; then
        printf 'Skipping %s: a non-symlink file already exists\n' "$claude_target" >&2
      else
        ln -s "$agents_source" "$claude_target"
        printf 'Linked %s -> %s\n' "$claude_target" "$agents_source"
      fi

      # ---------------------------------------------------------------------- Skills

      if [ -d "$skills_source" ]; then
        mkdir -p "$repo_root/.agents"

        if [ -L "$skills_target" ]; then
          current_source=$(readlink "$skills_target")

          if [ "$current_source" != "$skills_source" ]; then
            rm "$skills_target"
            ln -s "$skills_source" "$skills_target"
            printf 'Relinked %s -> %s\n' "$skills_target" "$skills_source"
          fi
        elif [ -e "$skills_target" ]; then
          printf 'Skipping %s: a non-symlink file or directory already exists\n' "$skills_target" >&2
        else
          ln -s "$skills_source" "$skills_target"
          printf 'Linked %s -> %s\n' "$skills_target" "$skills_source"
        fi

        # --------------------------------------------------------------- Claude Skills

        mkdir -p "$repo_root/.claude"

        if [ -L "$claude_skills_target" ]; then
          current_source=$(readlink "$claude_skills_target")

          if [ "$current_source" != "$skills_source" ]; then
            rm "$claude_skills_target"
            ln -s "$skills_source" "$claude_skills_target"
            printf 'Relinked %s -> %s\n' "$claude_skills_target" "$skills_source"
          fi
        elif [ -e "$claude_skills_target" ]; then
          printf 'Skipping %s: a non-symlink file or directory already exists\n' "$claude_skills_target" >&2
        else
          ln -s "$skills_source" "$claude_skills_target"
          printf 'Linked %s -> %s\n' "$claude_skills_target" "$skills_source"
        fi
      fi

      # ---------------------------------------------------------------- Git Ignore

      if git_dir=$(git -C "$repo_root" rev-parse --absolute-git-dir 2>/dev/null); then
        exclude_file="$git_dir/info/exclude"

        mkdir -p "${exclude_file%/exclude}"

        if ! grep -Fqx 'AGENTS.md' "$exclude_file" 2>/dev/null; then
          printf '%s\n' 'AGENTS.md' >>"$exclude_file"
          printf 'Ignored AGENTS.md in %s\n' "$repo_root"
        fi

        if ! grep -Fqx 'CLAUDE.md' "$exclude_file" 2>/dev/null; then
          printf '%s\n' 'CLAUDE.md' >>"$exclude_file"
          printf 'Ignored CLAUDE.md in %s\n' "$repo_root"
        fi

        if ! grep -Fqx '.agents/skills' "$exclude_file" 2>/dev/null; then
          printf '%s\n' '.agents/skills' >>"$exclude_file"
          printf 'Ignored .agents/skills in %s\n' "$repo_root"
        fi

        if ! grep -Fqx '.claude/skills' "$exclude_file" 2>/dev/null; then
          printf '%s\n' '.claude/skills' >>"$exclude_file"
          printf 'Ignored .claude/skills in %s\n' "$repo_root"
        fi
      else
        printf 'Skipping ignore rules for %s: not a Git repository\n' "$repo_root" >&2
      fi
    done
}

agent-create() {
  repo_root=$(git rev-parse --show-toplevel 2>/dev/null) || {
    echo "Not inside a Git repository."
    return 1
  }

  case "$repo_root" in
  "$HOME"/*)
    relative_path=${repo_root#"$HOME"/}
    ;;
  *)
    echo "Repository is not inside \$HOME: $repo_root"
    return 1
    ;;
  esac

  agents_dir="$AGENT_CONFIG_DIR/$relative_path"

  agents_file="$agents_dir/AGENTS.md"
  skills_dir="$agents_dir/.agents/skills"
  template_skill_dir="$skills_dir/template"
  template_skill_file="$template_skill_dir/SKILL.md"

  repo_name=$(basename "$repo_root")

  mkdir -p "$template_skill_dir"

  # ------------------------------------------------------------------- AGENTS.md

  if [ -e "$agents_file" ]; then
    echo "AGENTS.md already exists:"
    echo "$agents_file"
  else
    printf '# %s Agent\n' "$repo_name" >"$agents_file"

    echo "Created:"
    echo "$agents_file"
  fi

  # ---------------------------------------------------------------- Template Skill

  if [ -e "$template_skill_file" ]; then
    echo "Template skill already exists:"
    echo "$template_skill_file"
  else
    cat >"$template_skill_file" <<'EOF'
---
name: template
description: Template for creating repository-specific agent skills. Do not invoke this skill directly.
---

# Workflow

1. Define the specific task this skill should handle.
2. Identify the existing repository patterns relevant to the task.
3. Follow those patterns instead of introducing unnecessary abstractions.
4. Perform the implementation.
5. Verify the result using the repository's existing tests, linting, and validation commands.

# Rules

- Keep the skill focused on one workflow.
- Follow existing repository conventions.
- Prefer existing helpers and abstractions.
- Avoid unrelated changes.
- Include verification steps.
EOF

    echo "Created:"
    echo "$template_skill_file"
  fi

  # ------------------------------------------------------------------------- Git

  git -C "$AGENT_CONFIG_DIR" add "$agents_dir"

  if git -C "$AGENT_CONFIG_DIR" diff --cached --quiet; then
    echo "No agent configuration changes to commit."
  else
    git -C "$AGENT_CONFIG_DIR" commit -m "✨ Add agent config for $relative_path"
    git -C "$AGENT_CONFIG_DIR" push -u origin main
  fi

  agent-sync
}

agent-push() {
  git -C "$AGENT_CONFIG_DIR" add -A

  if git -C "$AGENT_CONFIG_DIR" diff --cached --quiet; then
    echo "No agent changes to push."
    return 0
  fi

  git -C "$AGENT_CONFIG_DIR" commit -m "${1:-🔧 Update agent configuration}"
  git -C "$AGENT_CONFIG_DIR" push -u origin main
}

agent-pull() {
  git -C "$AGENT_CONFIG_DIR" pull --ff-only || return 1
  agent-sync
}

agent-select() {
  local noun="$1"
  local article="a"

  if [[ "$noun" == [aeiouAEIOU]* || "$noun" == [FHLMNRSX][A-Z]* ]]; then
    article="an"
  fi

  local prompt="Select $article $noun (j/k, Enter; Esc to cancel):"
  local default_name="$2"
  local countdown="$3"
  shift 3

  local -a options
  local selected=1 countdown_active=0
  local index key

  options=("$@")

  if [ -n "$default_name" ] && ((countdown > 0)); then
    countdown_active=1
  fi

  while true; do
    printf '\033[2J\033[H'
    echo "$prompt"

    if ((countdown_active)); then
      echo "Starting ${default_name} in ${countdown}s..."
    else
      echo
    fi

    for ((index = 1; index <= ${#options}; index++)); do
      if ((index == selected)); then
        printf '  \033[7m> %s\033[0m\n' "${options[index]}"
      else
        printf '    %s\n' "${options[index]}"
      fi
    done

    key=

    if ((countdown_active)); then
      if ! read -rs -k 1 -t 1 key </dev/tty; then
        ((countdown--))

        if ((countdown == 0)); then
          REPLY="$default_name"
          break
        fi

        continue
      fi
    else
      read -rs -k 1 key </dev/tty || return 1
    fi

    case "$key" in
    k)
      ((selected = selected > 1 ? selected - 1 : ${#options}))
      countdown_active=0
      ;;
    j)
      ((selected = selected < ${#options} ? selected + 1 : 1))
      countdown_active=0
      ;;
    $'\n' | $'\r')
      REPLY="${options[selected]}"
      break
      ;;
    $'\e')
      printf '\033[2J\033[H'
      echo "Cancelled."
      return 1
      ;;
    esac
  done

  printf '\033[2J\033[H'
}

agent-clear() {
  setopt localoptions RM_STAR_SILENT

  printf "Press Enter to delete ALL Codex, Claude, and OpenCode sessions (anything else cancels): "
  read -r answer

  if [ -n "$answer" ]; then
    echo "Cancelled."
    return 0
  fi

  # ---------------------------------------------------------------------- Codex

  if command -v codex >/dev/null 2>&1; then
    rm -rf -- \
      "$HOME/.codex/sessions" \
      "$HOME/.codex/session_index.jsonl"(N) \
      "$HOME/.codex/"thread_history_*.sqlite*(N)
    echo "All Codex sessions deleted."
  fi

  # --------------------------------------------------------------------- Claude

  if command -v claude >/dev/null 2>&1; then
    claude purge --all --yes
    echo "All Claude sessions deleted."
  fi

  # ------------------------------------------------------------------- OpenCode

  if command -v opencode >/dev/null 2>&1; then
    opencode session list --format json | jq -r '.[].id' | xargs -I {} opencode session delete {}
    echo "All OpenCode sessions deleted."
  fi
}

agent-sessions() {
  local -a agent_names
  local agent_name

  agent_names=(Codex Claude OpenCode)

  agent-select \
    "agent" \
    "" \
    0 \
    "${agent_names[@]}" || return 0

  agent_name="$REPLY"

  case "$agent_name" in
  Codex)
    codex resume --all
    ;;
  Claude)
    claude --resume
    ;;
  OpenCode)
    opencode session list
    ;;
  esac
}

agent-mcp-connect() {
  local agent_name="$1" mcp_name="$2" mcp_url="$3"

  case "$agent_name" in
  Codex)
    if ! command -v codex >/dev/null 2>&1; then
      echo "Codex: not installed or in PATH."
      return 1
    fi

    if codex mcp get "$mcp_name" >/dev/null 2>&1; then
      echo "Codex: reconnecting $mcp_name"
      codex mcp logout "$mcp_name" >/dev/null 2>&1
      codex mcp login "$mcp_name"
    else
      echo "Codex: adding $mcp_name"
      codex mcp add "$mcp_name" --url "$mcp_url" && codex mcp login "$mcp_name"
    fi
    ;;
  Claude)
    if ! command -v claude >/dev/null 2>&1; then
      echo "Claude: not installed or in PATH."
      return 1
    fi

    if claude mcp get "$mcp_name" >/dev/null 2>&1; then
      echo "Claude: reconnecting $mcp_name"
      claude mcp logout "$mcp_name" >/dev/null 2>&1
      claude mcp login "$mcp_name"
    else
      echo "Claude: adding $mcp_name"
      claude mcp add --transport http --scope user "$mcp_name" "$mcp_url" && claude mcp login "$mcp_name"
    fi
    ;;
  OpenCode)
    if ! command -v opencode >/dev/null 2>&1; then
      echo "OpenCode: not installed or in PATH."
      return 1
    fi

    if opencode mcp list 2>/dev/null | grep -qi "$mcp_name"; then
      echo "OpenCode: reconnecting $mcp_name"
      opencode mcp logout "$mcp_name" >/dev/null 2>&1
      opencode mcp auth "$mcp_name"
    else
      echo "OpenCode: adding $mcp_name"
      opencode mcp add "$mcp_name" --url "$mcp_url" && opencode mcp auth "$mcp_name"
    fi
    ;;
  esac
}

agent-connect() {
  local -a agent_names mcp_names
  local agent_name mcp_name mcp_url

  agent_names=(All Codex Claude OpenCode)
  mcp_names=(atlassian)

  agent-select \
    "agent" \
    "" \
    0 \
    "${agent_names[@]}" || return 0

  agent_name="$REPLY"

  agent-select \
    "MCP server" \
    "" \
    0 \
    "${mcp_names[@]}" || return 0

  mcp_name="$REPLY"

  case "$mcp_name" in
  atlassian)
    mcp_url="https://mcp.atlassian.com/v1/mcp/authv2"
    ;;
  *)
    echo "Unknown MCP server: $mcp_name"
    return 1
    ;;
  esac

  if [ "$agent_name" = "All" ]; then
    agent-mcp-connect Codex "$mcp_name" "$mcp_url"
    agent-mcp-connect Claude "$mcp_name" "$mcp_url"
    agent-mcp-connect OpenCode "$mcp_name" "$mcp_url"
  else
    agent-mcp-connect "$agent_name" "$mcp_name" "$mcp_url"
  fi
}

bos-append agent cd "Go to agents repo" "agent-cd"
bos-append agent clear "Clear all agent sessions" "agent-clear"
bos-append agent connect "Connect an MCP server" "agent-connect"
bos-append agent create "Create agent config" "agent-create"
bos-append agent diff "Show agent config changes" "agent-diff"
bos-append agent notify "Send a task notification card to Discord" "agent-notify"
bos-append agent pull "Pull and sync agent changes" "agent-pull"
bos-append agent projects "List remembered projects" "agent-projects"
bos-append agent push "Push agent changes" "agent-push"
bos-append agent sessions "List all sessions" "agent-sessions"
bos-append agent sync "Sync agent configuration" "agent-sync"
