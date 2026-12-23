import { spawn } from "node:child_process"
import { createInterface } from "node:readline"
import { childEnv } from "../config.mjs"
import { sharedFiles } from "../files.mjs"

export const rules = (memory) => [
  "This conversation runs through Discord. Your final message is posted there, so skip the notify skill.",
  "Nobody can answer interactive questions. Ask in your final message instead.",
  "Read files with your file tools instead of shell commands where possible.",
  memory ? `The project lookup for the remember skill is already done. Project memory: ${memory}` : "This project has no registered memory.",
].join("\n")

const LISTED = 1000

export function readOnlyFiles(cwd, limit) {
  const files = sharedFiles(cwd)
  if (files?.length > limit) throw new Error("This project has too many files for this agent. Use Claude Code instead.")
  return files
}

export function readOnlyPrompt({ prompt, session, memory, files }) {
  const list = files && !session ? `\nYou can read only these project files:\n${files.slice(0, LISTED).join("\n")}${files.length > LISTED ? "\n(more files exist)" : ""}` : ""
  return `${rules(memory)}\nYou have read-only access. Files that Git ignores are blocked, and directories may not be listable.${list}\n\n${prompt}`
}

export function runAgent(command, args, { cwd, input = "", env = {}, signal, onEvent }) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new Error("Stopped."))
    const child = spawn(command, args, { cwd, env: { ...childEnv(), ...env, PWD: cwd }, detached: true, stdio: ["pipe", "pipe", "ignore"] })
    const kill = (name) => {
      try {
        process.kill(-child.pid, name)
      } catch {}
    }
    let timer
    const stop = () => {
      kill("SIGTERM")
      timer = setTimeout(() => kill("SIGKILL"), 3000)
    }
    signal.addEventListener("abort", stop, { once: true })
    child.stdin.on("error", () => {})
    child.stdin.end(input)
    createInterface({ input: child.stdout }).on("line", (line) => {
      let event
      try {
        event = JSON.parse(line)
      } catch {
        return
      }
      onEvent(event)
    })
    child.on("error", () => reject(new Error(`${command} could not be started.`)))
    child.on("close", (code) => {
      clearTimeout(timer)
      signal.removeEventListener("abort", stop)
      if (signal.aborted) reject(new Error("Stopped."))
      else resolve(code)
    })
  })
}

export function finish(name, code, { text, session, failed }) {
  if (code || failed || !session) throw Object.assign(new Error(text || `${name} ended with an error.`), { session })
  return { text, session }
}
