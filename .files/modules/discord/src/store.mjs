import { readFileSync, renameSync, writeFileSync } from "node:fs"
import { join } from "node:path"

export function createStore(directory) {
  const path = join(directory, "conversation.json")
  let last = null
  try {
    last = JSON.parse(readFileSync(path, "utf8"))
  } catch (error) {
    if (error.code !== "ENOENT") throw error
  }
  return {
    get last() {
      return last
    },
    save({ agent, project, session }) {
      last = { agent, project, session }
      writeFileSync(`${path}.tmp`, JSON.stringify(last), { mode: 0o600 })
      renameSync(`${path}.tmp`, path)
    },
  }
}
