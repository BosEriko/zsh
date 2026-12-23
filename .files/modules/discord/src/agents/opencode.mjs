import { join, relative } from "node:path"
import { home, notesDir } from "../config.mjs"
import { finish, readOnlyFiles, readOnlyPrompt, runAgent } from "./run.mjs"

const permission = (cwd, files) => ({
  "*": "deny",
  read: files
    ? { "*": "deny", [`*${relative(home, notesDir)}/*`]: "allow", ...Object.fromEntries(files.flatMap((path) => [[path, "allow"], [join(cwd, path), "allow"]])) }
    : { "*": "allow", "*.env": "deny", "*.env.*": "deny", "*env.z.sh": "deny" },
  skill: "allow",
  external_directory: { "*": "deny", [join(notesDir, "**")]: "allow" },
  edit: "deny",
  bash: "deny",
})

export const opencode = {
  label: "OpenCode (read-only)",
  async run({ prompt, session, cwd, memory, signal }) {
    const state = { text: "", session, failed: false }
    const texts = []
    const files = readOnlyFiles(cwd, 2000)
    const args = ["run", "--format", "json", ...(session ? ["--session", session] : []), "--", readOnlyPrompt({ prompt, session, memory, files })]
    const code = await runAgent("opencode", args, {
      cwd,
      env: { OPENCODE_CONFIG_CONTENT: JSON.stringify({ permission: permission(cwd, files) }) },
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
