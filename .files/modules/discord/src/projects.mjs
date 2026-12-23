import { execFileSync } from "node:child_process"
import { existsSync, realpathSync } from "node:fs"
import { basename, join } from "node:path"
import { childEnv, home } from "./config.mjs"

const helper = join(home, ".files/modules/agent/projects.py")
const run = (args) => execFileSync("/usr/bin/python3", [helper, ...args], { encoding: "utf8", env: childEnv(), timeout: 10000 })

export function listProjects() {
  return run(["list"]).split("\n").filter(Boolean).map((line) => line.replace(/^~/, home))
    .filter((path) => existsSync(path) && realpathSync(path) !== realpathSync(home))
    .map((path) => ({ name: basename(path), path }))
}

export function memoryPath(path) {
  try {
    const line = run(["check", path]).split("\n").find((item) => item.startsWith("Memory: "))
    return line ? join(home, line.slice(8)) : null
  } catch {
    return null
  }
}
