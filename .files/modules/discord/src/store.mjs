import { readFileSync, renameSync, writeFileSync } from "node:fs"
import { join } from "node:path"

export function createStore(directory) {
  const path = join(directory, "threads.json")
  let data = { threads: {}, lastProject: null }
  try {
    data = { ...data, ...JSON.parse(readFileSync(path, "utf8")) }
  } catch (error) {
    if (error.code !== "ENOENT") throw error
  }
  const save = () => {
    writeFileSync(`${path}.tmp`, JSON.stringify(data), { mode: 0o600 })
    renameSync(`${path}.tmp`, path)
  }
  return {
    thread: (id) => data.threads[id],
    setThread(id, value) {
      data.threads[id] = { ...data.threads[id], ...value }
      save()
    },
    get lastProject() {
      return data.lastProject
    },
    set lastProject(value) {
      data.lastProject = value
      save()
    },
  }
}
