import { join } from "node:path"
import { home, notesDir } from "../config.mjs"
import { finish, readOnlyFiles, readOnlyPrompt, runAgent } from "./run.mjs"

const inHome = (path) => join(home, path)
const readable = ["/opt/homebrew", inHome(".codex/AGENTS.md"), inHome(".codex/skills"), inHome(".agents"), inHome(".files/modules/agent"), notesDir]
const denied = [inHome("env.z.sh"), inHome(".ssh")]
const entry = (path, access) => `${JSON.stringify(path)}="${access}"`
const filesystem = (cwd, files) => `{${[
  entry(":minimal", "read"),
  ...readable.map((path) => entry(path, "read")),
  ...denied.map((path) => entry(path, "deny")),
  ...(files ? files.map((path) => entry(join(cwd, path), "read")) : [`":workspace_roots"={"."="read"}`]),
].join(",")}}`

export const codexArgs = (cwd, files) => [
  "--ignore-user-config", "--disable", "apps", "--disable", "plugins", "--disable", "view_image",
  "-c", 'approval_policy="never"',
  "-c", 'default_permissions="discord"',
  "-c", `permissions.discord.filesystem=${filesystem(cwd, files)}`,
]

export const codex = {
  label: "Codex (read-only)",
  async run({ prompt, session, cwd, memory, signal }) {
    const state = { text: "", session, failed: false }
    const files = readOnlyFiles(cwd, 5000)
    const args = ["exec", "--json", "--skip-git-repo-check", ...codexArgs(cwd, files), ...(session ? ["resume", session] : []), "-"]
    const code = await runAgent("codex", args, {
      cwd,
      input: readOnlyPrompt({ prompt, session, memory, files }),
      signal,
      onEvent(event) {
        if (event.type === "thread.started") state.session = event.thread_id
        if (event.type === "item.completed" && event.item?.type === "agent_message") state.text = event.item.text
        if (event.type === "turn.failed") state.failed = true
      },
    })
    return finish("Codex", code, state)
  },
}
