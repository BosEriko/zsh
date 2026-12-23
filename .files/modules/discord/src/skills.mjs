import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { notesDir } from "./config.mjs"

const NAME = /^[a-z0-9_-]{1,32}$/
const UNAVAILABLE = new Set(["notify"])

export function listSkills(reserved, directory = join(notesDir, "Skills")) {
  return readdirSync(directory, { withFileTypes: true }).filter((item) => item.isDirectory() && NAME.test(item.name) && !UNAVAILABLE.has(item.name) && !reserved.includes(item.name)).flatMap(({ name }) => {
    const path = join(directory, name, "SKILL.md")
    try {
      const description = readFileSync(path, "utf8").match(/^---\n[\s\S]*?^description:[ \t]*["']?([^\n]*?)["']?$[\s\S]*?^---$/m)?.[1]
      return [{ name, path, description: (description || `Use the ${name} skill`).slice(0, 100) }]
    } catch {
      return []
    }
  })
}

export const skillCommands = (skills) => skills.slice(0, 90).map(({ name, description }) => ({
  name, description, options: [{ type: 3, name: "input", description: "Anything the skill should know" }],
}))

export function skillPrompt(agent, { name, path }, input) {
  if (agent === "claude") return `/${name} ${input}`.trim()
  return `I am calling the ${name} skill. Read ${path} and follow it.${input ? `\nArguments: ${input}` : ""}`
}
