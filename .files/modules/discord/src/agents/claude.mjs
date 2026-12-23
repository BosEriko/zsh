import { notesDir } from "../config.mjs"
import { finish, rules, runAgent } from "./run.mjs"

const settings = {
  permissions: {
    defaultMode: "default",
    ask: ["Read", "Bash", "Edit", "Write", "NotebookEdit", "WebFetch", "WebSearch"],
    deny: ["Read(~/env.z.sh)", "Read(~/.ssh/**)", "Edit(~/env.z.sh)", "Edit(~/.ssh/**)"],
  },
}

const servers = "Start dev servers and other commands that do not end on their own detached, so they outlive this reply: nohup <command> > <log file> 2>&1 < /dev/null & echo $!. Put the log outside the project. Then check that it is ready, and give its address and process ID in your reply. When asked to stop it, stop only that process and its children."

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
      "--tools", "Read,Bash,Edit,Write,NotebookEdit,Skill,Task,WebFetch,WebSearch",
      "--add-dir", notesDir,
      "--append-system-prompt", `${rules(memory)}\n${servers}`,
      ...(session ? ["--resume", session] : []),
    ]
    const code = await runAgent("claude", args, {
      cwd,
      input: prompt,
      env: { MCP_TOOL_TIMEOUT: "2100000", CLAUDE_CODE_DISABLE_ATTACHMENTS: "1", CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: "1" },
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
