import { notesDir } from "../config.mjs"
import { SHOT, trackInterface } from "../interface.mjs"
import { finish, rules, runAgent } from "./run.mjs"

const settings = {
  permissions: {
    defaultMode: "default",
    allow: [SHOT],
    ask: ["Read", "Bash", "Edit", "Write", "NotebookEdit", "WebFetch", "WebSearch"],
    deny: ["Read(~/env.z.sh)", "Read(~/.ssh/**)", "Read(~/Library/Application Support/discord-agent/**)", "Edit(~/env.z.sh)", "Edit(~/.ssh/**)"],
  },
}

const servers = "Start dev servers and other commands that do not end on their own detached, so they outlive this reply: nohup <command> > <log file> 2>&1 < /dev/null & echo $!. Put the log outside the project. Then check that it is ready, and give its address and process ID in your reply. When asked to stop it, stop only that process and its children."

const pages = `After changing how a web page looks, send screenshots before your final message. Make sure the dev server is running, then call ${SHOT} for each changed page, three at most. For a shared component, choose one or two pages that show it. Skip this when nothing visible changed.`
const reminder = (files) => `You changed ${files.slice(0, 10).join(", ")} without sending screenshots. Start the dev server if needed and call ${SHOT} for the affected pages now. Change nothing else. If the user asked for no screenshots, it is not possible or nothing visible changed, send none and say why in one sentence.`

async function turn({ prompt, session, cwd, memory, signal, mcpConfig }) {
  const visible = trackInterface(cwd)
  const state = { text: "", session, failed: false }
  const args = [
    "-p", "--output-format", "stream-json", "--verbose",
    "--permission-mode", "default",
    "--settings", JSON.stringify(settings),
    "--permission-prompt-tool", "mcp__discord__approve",
    "--mcp-config", mcpConfig, "--strict-mcp-config",
    "--tools", "Read,Bash,Edit,Write,NotebookEdit,Skill,Task,WebFetch,WebSearch",
    "--add-dir", notesDir,
    "--append-system-prompt", `${rules(memory)}\n${servers}\n${pages}`,
    ...(session ? ["--resume", session] : []),
  ]
  const code = await runAgent("claude", args, {
    cwd,
    input: prompt,
    env: { MCP_TOOL_TIMEOUT: "2100000", CLAUDE_CODE_DISABLE_ATTACHMENTS: "1", CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: "1" },
    signal,
    onEvent(event) {
      visible.event(event)
      if (event.session_id) state.session = event.session_id
      if (event.type === "result") {
        state.text = event.result ?? ""
        state.failed = Boolean(event.is_error)
      }
    },
  })
  return { ...finish("Claude Code", code, state), missing: visible.missing(), sent: visible.sent() }
}

export const claude = {
  label: "Claude Code",
  async run(options) {
    const first = await turn(options)
    if (!first.missing.length) return first
    try {
      const second = await turn({ ...options, prompt: reminder(first.missing), session: first.session })
      return { text: second.sent ? first.text : `${first.text}\n\n**No screenshot:** ${second.text}`, session: second.session }
    } catch (error) {
      if (options.signal.aborted) throw error
      return { text: `${first.text}\n\n**No screenshot:** the follow-up failed.`, session: error.session ?? first.session }
    }
  },
}
