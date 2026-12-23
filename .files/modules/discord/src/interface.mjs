import { existsSync } from "node:fs"
import { join } from "node:path"

export const SHOT = "mcp__discord__screenshot_page"
const VISIBLE = /\.(tsx|jsx|vue|svelte|astro|html|css|scss|sass|less|svg)$/i
const HIDDEN = /\.(test|spec|stories)\.|(^|\/)(__tests__|tests?|e2e)\//i

export function trackInterface(cwd) {
  const calls = new Map()
  const changed = new Set()
  let seen = false
  let sent = false
  return {
    sent: () => sent,
    event(event) {
      if (!Array.isArray(event.message?.content)) return
      for (const item of event.message.content) {
        if (item.type === "tool_use") {
          calls.set(item.id, item)
          if (item.name === SHOT) seen = true
        }
        if (item.type !== "tool_result" || item.is_error) continue
        const { name, input } = calls.get(item.tool_use_id) ?? {}
        if (name === SHOT) sent = true
        const path = String(input?.file_path ?? "").replace(`${cwd}/`, "")
        if (!["Edit", "Write"].includes(name) || !VISIBLE.test(path) || HIDDEN.test(path)) continue
        changed.add(path)
        seen = false
      }
    },
    missing: () => (!seen && changed.size && existsSync(join(cwd, "package.json")) ? [...changed] : []),
  }
}
