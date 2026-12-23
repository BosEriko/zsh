import { execFile } from "node:child_process"
import { randomUUID } from "node:crypto"
import { readFile, rm } from "node:fs/promises"
import { join } from "node:path"
import { promisify } from "node:util"
import { stateDir } from "./config.mjs"

const run = promisify(execFile)

async function locked() {
  const { stdout } = await run("/usr/sbin/ioreg", ["-n", "Root", "-d1", "-a"], { maxBuffer: 8 * 1024 * 1024 })
  return /CGSSessionScreenIsLocked<\/key>\s*<true\/>/.test(stdout)
}

export async function takeScreenshot(display = 1) {
  if (await locked()) throw new Error("The Mac is locked.")
  const path = join(stateDir, `${randomUUID()}.jpg`)
  try {
    await run("/usr/sbin/screencapture", ["-x", "-t", "jpg", "-D", String(display), path], { timeout: 15000 })
    return await readFile(path)
  } catch {
    throw new Error(`Display ${display} could not be captured. Check the number, and that Obsidian is allowed under Screen Recording.`)
  } finally {
    await rm(path, { force: true })
  }
}
