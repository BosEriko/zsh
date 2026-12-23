import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { hostname } from "node:os"
import { join } from "node:path"

const ICONS = "https://unpkg.com/@lobehub/icons-static-png@2.13.0/light"
const AGENTS = {
  obsidian: ["Obsidian", "https://obsidian.md/apple-touch-icon.png"],
  codex: ["Codex", `${ICONS}/codex-color.png`],
  claude: ["Claude", `${ICONS}/claude-color.png`],
  opencode: ["OpenCode", `${ICONS}/opencode.png`],
}
const ALIASES = { claudecode: "claude", codexcli: "codex" }

export const CARDS = {
  input: ["Input required", 0xf5b942, "Return to your agent session to respond."],
  completed: ["Task completed", 0x22c55e, "Open your agent session for details."],
  failed: ["Task failed", 0xef4444, "Open your agent session to review the failure."],
}

const disabled = (directory, kind) => join(directory, `${kind}.disabled`)

export const cardSettings = (directory) => Object.fromEntries(Object.keys(CARDS).map((kind) => [kind, !existsSync(disabled(directory, kind))]))

export function setCard(directory, kind, enabled) {
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  if (enabled) rmSync(disabled(directory, kind), { force: true })
  else writeFileSync(disabled(directory, kind), "")
}

export function buildCard({ kind, agent, project, message, test = false }) {
  const [title, color, footer] = test ? ["Test notification", 0x8b78e6, "Agent Sidebar"] : CARDS[kind]
  const key = agent.toLowerCase().replace(/[ -]/g, "")
  const [name, icon] = AGENTS[ALIASES[key] ?? key] ?? [agent.trim().slice(0, 128) || "Agent"]
  return {
    author: { name, ...(icon && { icon_url: icon }) },
    title,
    color,
    description: message.slice(0, 1500),
    fields: [["Project", project], ["Machine", hostname()]].map(([label, value]) => ({ name: label, value: value.trim().slice(0, 128) || "Unknown", inline: true })),
    footer: { text: footer },
    timestamp: new Date().toISOString(),
  }
}
