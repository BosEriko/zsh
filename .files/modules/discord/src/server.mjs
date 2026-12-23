import { appendFileSync, chmodSync, readdirSync, rmSync, statSync } from "node:fs"
import { createConnection, createServer } from "node:net"
import { join } from "node:path"
import { Client, Events, GatewayIntentBits, Partials } from "discord.js"
import { claude } from "./agents/claude.mjs"
import { codex } from "./agents/codex.mjs"
import { opencode } from "./agents/opencode.mjs"
import { createApprovals } from "./approvals.mjs"
import { createBot } from "./bot.mjs"
import { loadConfig, prepareState, socketPath, stateDir } from "./config.mjs"
import { startMcp } from "./mcp.mjs"
import { listProjects, memoryPath } from "./projects.mjs"
import { takeScreenshot } from "./screenshot.mjs"
import { createStore } from "./store.mjs"
import { createMask } from "./text.mjs"

const EXIT = { missing: 3, rejected: 4, unavailable: 5, running: 7 }
process.umask(0o077)
const config = loadConfig()
if (!config) {
  console.error("Set DISCORD_BOT_TOKEN, DISCORD_USER_ID and DISCORD_CHANNEL_ID in ~/env.z.sh.")
  process.exit(EXIT.missing)
}
prepareState()

const logPath = join(stateDir, "server.log")
if ((statSync(logPath, { throwIfNoEntry: false })?.size ?? 0) > 1024 * 1024) rmSync(logPath)
const log = (event) => appendFileSync(logPath, `${new Date().toISOString()} ${event}\n`)

const alreadyRunning = await new Promise((resolve) => {
  const probe = createConnection(socketPath)
  probe.once("connect", () => {
    probe.destroy()
    resolve(true)
  })
  probe.once("error", () => resolve(false))
})
if (alreadyRunning) {
  console.error("The Discord bot is already running.")
  process.exit(EXIT.running)
}
rmSync(socketPath, { force: true })
for (const name of readdirSync(stateDir)) if (/^mcp-.*\.json$|\.jpg$/.test(name)) rmSync(join(stateDir, name))

const agents = { claude, codex, opencode }
const mask = createMask([config.token, process.env.DISCORD_MASK])
const approvals = createApprovals({ mask })
const mcp = await startMcp({ approvals, directory: stateDir, log })
const bot = createBot({ config, store: createStore(stateDir), agents, projects: listProjects, memoryPath, approvals, mcp, takeScreenshot, mask, log })
const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
  partials: [Partials.Channel],
})

const control = createServer((socket) => {
  socket.on("error", () => {})
  socket.end(JSON.stringify({ connected: client.isReady(), ...bot.status() }))
})
await new Promise((resolve, reject) => control.once("error", reject).listen(socketPath, resolve))
chmodSync(socketPath, 0o600)

let closing = false
async function shutdown(code = 0) {
  if (closing) return
  closing = true
  log("stopping")
  setTimeout(() => process.exit(code), 6000).unref()
  await bot.stop()
  mcp.close()
  control.close()
  await client.destroy()
  rmSync(socketPath, { force: true })
  log("stopped")
  process.exit(code)
}
process.stdin.on("end", () => shutdown()).on("error", () => shutdown()).resume()
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => shutdown())
process.on("unhandledRejection", () => log("unhandled rejection"))

const string = (name, description, extra = {}) => ({ type: 3, name, description, required: true, ...extra })
const commands = [
  {
    name: "new",
    description: "Start a task with an agent",
    options: [
      string("agent", "Which agent to use", { choices: Object.entries(agents).map(([value, { label }]) => ({ name: label, value })) }),
      string("project", "Which project to use", { autocomplete: true }),
      string("prompt", "What the agent should do"),
    ],
  },
  { name: "screenshot", description: "Show the Mac's screen", options: [{ type: 4, name: "display", description: "Display number, starting at 1", min_value: 1, max_value: 8 }] },
  { name: "stop", description: "Stop the task in this thread" },
  { name: "status", description: "Show running tasks" },
]

const guard = (handler) => (event) => handler(event).catch(() => log("handler failed"))
client.on(Events.MessageCreate, guard(bot.onMessage))
client.on(Events.InteractionCreate, guard(bot.onInteraction))
client.on(Events.Error, () => log("connection error"))
client.on(Events.ShardDisconnect, () => log("disconnected"))
client.on(Events.ShardResume, () => log("reconnected"))
client.once(Events.ClientReady, guard(async () => {
  const channel = await client.channels.fetch(config.channelId).catch(() => null)
  if (!channel?.guild) {
    log("channel not available")
    return shutdown(EXIT.rejected)
  }
  await channel.guild.commands.set(commands)
  log("ready")
  console.log("ready")
}))

try {
  await client.login(config.token)
} catch (error) {
  log("sign-in failed")
  const rejected = error.code === "TokenInvalid" || /intents/i.test(error.message)
  await shutdown(rejected ? EXIT.rejected : EXIT.unavailable)
}
