import { join } from "node:path"
import { notesDir } from "../config.mjs"
import { finish, rules, runAgent } from "./run.mjs"

const permission = {
  "*": "deny",
  read: { "*": "allow", "*.env": "deny", "*.env.*": "deny", "*env.z.sh": "deny" },
  glob: "allow",
  grep: "allow",
  list: "allow",
  skill: "allow",
  external_directory: { "*": "deny", [join(notesDir, "**")]: "allow" },
  edit: "deny",
  bash: "deny",
}

export const opencode = {
  label: "OpenCode (read-only)",
  async run({ prompt, session, cwd, memory, signal }) {
    const state = { text: "", session, failed: false }
    const texts = []
    const args = ["run", "--format", "json", ...(session ? ["--session", session] : []), "--", `${rules(memory)}\nYou have read-only access.\n\n${prompt}`]
    const code = await runAgent("opencode", args, {
      cwd,
      env: { OPENCODE_CONFIG_CONTENT: JSON.stringify({ permission }) },
      signal,
      onEvent(event) {
        if (event.sessionID) state.session = event.sessionID
        if (event.type === "text") texts.push(event.part.text)
        if (event.type === "error") state.failed = true
      },
    })
    state.text = texts.at(-1) ?? ""
    return finish("OpenCode", code, state)
  },
}
