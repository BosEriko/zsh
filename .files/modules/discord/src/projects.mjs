import { execFileSync } from "node:child_process"
import { join } from "node:path"
import { childEnv, home } from "./config.mjs"

const helper = join(home, ".files/modules/agent/projects.py")

export const listProjects = () => JSON.parse(execFileSync("/usr/bin/python3", [helper, "available"], { encoding: "utf8", env: childEnv(), timeout: 10000 }))
