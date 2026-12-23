import { execFileSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { appendFileSync, chmodSync, readdirSync, rmSync, statSync } from "node:fs"
import { createConnection, createServer } from "node:net"
import { hostname } from "node:os"
import { join } from "node:path"
import { Client, Events, GatewayIntentBits, Partials } from "discord.js"
import { claude } from "./agents/claude.mjs"
import { codex } from "./agents/codex.mjs"
import { opencode } from "./agents/opencode.mjs"
import { createApprovals } from "./approvals.mjs"
import { createBot } from "./bot.mjs"
import { loadConfig, prepareState, socketPath, stateDir } from "./config.mjs"
import { startMcp } from "./mcp.mjs"
import { createPresence } from "./presence.mjs"
import { listProjects } from "./projects.mjs"
import { takeScreenshot } from "./screenshot.mjs"
import { createSession } from "./session.mjs"
import { listSkills, skillCommands } from "./skills.mjs"
import { createStore } from "./store.mjs"
import { createMask } from "./text.mjs"

const EXIT = { missing: 3, rejected: 4, unavailable: 5, running: 7, taken: 8, closed: 9 }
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

const builtIn = [
  { name: "new", description: "Start a fresh conversation with the same agent and project" },
  { name: "change", description: "Choose another agent and project" },
  { name: "screenshot", description: "Show the Mac's screen", options: [{ type: 4, name: "display", description: "Display number, starting at 1", min_value: 1, max_value: 8 }] },
  { name: "stop", description: "Stop the running task" },
  { name: "status", description: "Show what is running" },
]
const skills = listSkills(builtIn.map(({ name }) => name))
const commands = [...builtIn, ...skillCommands(skills)].map((command) => ({ ...command, contexts: [1] }))
const agents = { claude, codex, opencode }
const mask = createMask([config.token])
const approvals = createApprovals({ mask })
const mcp = await startMcp({ approvals, directory: stateDir, log })
const id = randomBytes(6).toString("hex")
const host = hostName()
const store = createStore(stateDir)
const presence = createPresence({ id, host, onTaken: () => shutdown(EXIT.taken) })
const session = createSession({ id, host, agents, projects: listProjects, store })
const bot = createBot({ config, store, agents, session, presence, projects: listProjects, skills, approvals, mcp, takeScreenshot, mask, log })
const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.DirectMessages],
  partials: [Partials.Channel],
})

const control = createServer((socket) => {
  socket.on("error", () => {})
  socket.end(JSON.stringify({ connected: client.isReady(), ...bot.status() }))
})
await new Promise((resolve, reject) => control.once("error", reject).listen(socketPath, resolve))
chmodSync(socketPath, 0o600)

function hostName() {
  try {
    return execFileSync("/usr/sbin/scutil", ["--get", "ComputerName"], { encoding: "utf8" }).trim()
  } catch {
    return hostname()
  }
}

let closing = false
async function shutdown(code = 0) {
  if (closing) return
  closing = true
  log("stopping")
  setTimeout(() => process.exit(code), 6000).unref()
  await bot.stop()
  await Promise.race([Promise.all([session.end(), presence.disconnected(code === EXIT.taken)]), new Promise((resolve) => setTimeout(resolve, 1500))])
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


const AWAY = 60 * 1000
let lastReady = Date.now()
let away = false
function track() {
  if (Date.now() - lastReady > AWAY) away = true
  if (client.isReady()) lastReady = Date.now()
}
setInterval(track, 15000).unref()
async function resumed() {
  log("reconnected")
  track()
  await presence.check()
  if (!away) return
  away = false
  await presence.reconnected()
}

const guard = (handler) => (event) => handler(event).catch(() => log("handler failed"))
client.on(Events.MessageCreate, guard(bot.onMessage))
client.on(Events.InteractionCreate, guard(bot.onInteraction))
client.on(Events.Error, () => log("connection error"))
client.on(Events.ShardDisconnect, () => log("disconnected"))
client.on(Events.ShardResume, guard(resumed))
client.once(Events.ClientReady, guard(async () => {
  const channel = await client.channels.fetch(config.channelId).catch(() => null)
  if (!channel?.guild) {
    log("channel not available")
    return shutdown(EXIT.rejected)
  }
  try {
    await client.application.commands.set(commands)
    await channel.guild.commands.set([])
    await presence.connected(channel)
  } catch {
    log("channel setup failed")
    return shutdown(EXIT.rejected)
  }
  try {
    await session.start(await client.users.createDM(config.userId))
  } catch {
    log("direct message failed")
    return shutdown(EXIT.closed)
  }
  client.on(Events.ShardReady, guard(resumed))
  log("ready")
  console.log("ready")
}))

try {
  await client.login(config.token)
} catch (error) {
  log("sign-in failed")
  await shutdown(error.code === "TokenInvalid" ? EXIT.rejected : EXIT.unavailable)
}
