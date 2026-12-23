import { notesDir } from "../config.mjs"
import { finish, rules, runAgent } from "./run.mjs"

const settings = {
  permissions: {
    defaultMode: "default",
    ask: ["Bash", "Edit", "Write", "NotebookEdit", "WebFetch", "WebSearch"],
    deny: ["Read(~/env.z.sh)", "Read(~/.ssh/**)", "Edit(~/env.z.sh)", "Edit(~/.ssh/**)"],
  },
}

export const claude = {
  label: "Claude Code",
  async run({ prompt, session, cwd, memory, signal, mcpConfig }) {
    const state = { text: "", session, failed: false }
    const args = [
      "-p", "--output-format", "stream-json", "--verbose",
      "--permission-mode", "default",
      "--settings", JSON.stringify(settings),
      "--permission-prompt-tool", "mcp__discord__approve",
      "--mcp-config", mcpConfig, "--strict-mcp-config",
      "--disallowedTools", "AskUserQuestion",
      "--add-dir", notesDir,
      "--append-system-prompt", rules(memory),
      ...(session ? ["--resume", session] : []),
    ]
    const code = await runAgent("claude", args, {
      cwd,
      input: prompt,
      env: { MCP_TOOL_TIMEOUT: "2100000" },
      signal,
      onEvent(event) {
        if (event.session_id) state.session = event.session_id
        if (event.type === "result") {
          state.text = event.result ?? ""
          state.failed = Boolean(event.is_error)
        }
      },
    })
    return finish("Claude Code", code, state)
  },
}
