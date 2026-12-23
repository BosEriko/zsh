import { mkdirSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

const ID = /^[0-9]{15,22}$/

export const home = homedir()
export const stateDir = process.env.DISCORD_STATE_DIR ?? join(home, "Library/Application Support/discord-agent")
export const socketPath = join(stateDir, "server.sock")
export const notesDir = join(home, "Documents/Notes/Agent")

export function prepareState() {
  mkdirSync(stateDir, { recursive: true, mode: 0o700 })
}

export function loadConfig(env = process.env) {
  const config = { token: env.DISCORD_BOT_TOKEN ?? "", userId: env.DISCORD_USER_ID ?? "", channelId: env.DISCORD_CHANNEL_ID ?? "" }
  return config.token && ID.test(config.userId) && ID.test(config.channelId) ? config : null
}

export function childEnv(env = process.env) {
  return Object.fromEntries(Object.entries(env).filter(([key]) => !key.startsWith("DISCORD_")))
}
