import { basename } from "node:path"
import { parseArgs } from "node:util"
import { buildCard, CARDS, cardSettings, setCard } from "./cards.mjs"
import { loadConfig, stateDir } from "./config.mjs"
import { createMask } from "./text.mjs"

const EXIT = { usage: 2, missing: 3, rejected: 4, unavailable: 5 }
const text = { type: "string" }
const flag = { type: "boolean" }

async function discord(config, path, body) {
  let response
  try {
    response = await fetch(`https://discord.com/api/v10${path}`, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Bot ${config.token}`, "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(9000),
    })
  } catch {
    process.exit(EXIT.unavailable)
  }
  if (response.ok) return response.json()
  process.exit([401, 403, 404].includes(response.status) ? EXIT.rejected : EXIT.unavailable)
}

let parsed
try {
  parsed = parseArgs({ allowPositionals: true, options: { type: text, agent: text, project: text, enable: text, disable: text, status: flag, settings: flag, test: flag } })
} catch (error) {
  console.error(error.message)
  process.exit(EXIT.usage)
}
const { values, positionals } = parsed
const kind = values.enable ?? values.disable ?? values.type ?? "input"
if (!Object.hasOwn(CARDS, kind)) process.exit(EXIT.usage)

if (values.enable || values.disable) {
  setCard(stateDir, kind, Boolean(values.enable))
  process.exit(0)
}
if (values.settings) {
  console.log(JSON.stringify(cardSettings(stateDir)))
  process.exit(0)
}
if (!values.status && !values.test && !cardSettings(stateDir)[kind]) process.exit(0)

const config = loadConfig()
if (!config) process.exit(EXIT.missing)
if (values.status) {
  await discord(config, `/channels/${config.channelId}`)
} else {
  const message = values.test ? "Discord notifications are working." : positionals.join(" ").trim()
  if (!message) process.exit(EXIT.usage)
  const mask = createMask([config.token])
  const card = buildCard({
    kind,
    test: values.test,
    agent: values.test ? "Obsidian" : (values.agent ?? "Agent"),
    project: mask(values.test ? "Notes" : (values.project ?? basename(process.cwd()))),
    message: mask(message),
  })
  const dm = await discord(config, "/users/@me/channels", { recipient_id: config.userId })
  await discord(config, `/channels/${dm.id}/messages`, { embeds: [card], allowed_mentions: { parse: [] } })
}
if (values.status || values.test) console.log(JSON.stringify(cardSettings(stateDir)))
