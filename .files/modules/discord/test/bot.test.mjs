import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { createApprovals } from "../src/approvals.mjs"
import { createBot } from "../src/bot.mjs"
import { createPresence } from "../src/presence.mjs"
import { createSession } from "../src/session.mjs"
import { listSkills, skillCommands } from "../src/skills.mjs"
import { createStore } from "../src/store.mjs"
import { createMask } from "../src/text.mjs"
import { buttons, client, createChannel, ids, until } from "./fakes.mjs"

const config = { userId: "me", channelId: "channel", token: "secret-token" }
const echo = async ({ prompt }) => ({ text: `echo ${prompt}`, session: "s1" })
const both = [{ name: "A/life", path: "/a/life", memory: null }, { name: "B/life", path: "/b/life", memory: null }]

async function setup({ run = echo, expiry, agentName = "claude", chosen = true, directory = mkdtempSync(join(tmpdir(), "discord-test-")), projects = () => both } = {}) {
  const store = createStore(directory)
  const mask = createMask([config.token])
  const approvals = createApprovals({ mask, expiry })
  const calls = []
  const logs = []
  const notices = []
  const agent = (label) => ({ label, run: (options) => (calls.push({ label, ...options }), run(options, approvals)) })
  const agents = { claude: agent("Claude"), codex: agent("Codex") }
  const session = createSession({ id: "abc", host: "Mac", agents, projects, store })
  const dm = createChannel("dm")
  const bot = createBot({
    config, store, mask, approvals, agents, session, projects,
    skills: [{ name: "commit", path: "/skills/commit/SKILL.md", description: "Commit" }],
    presence: { notice: (message) => notices.push(message) },
    mcp: { open: async () => ({ path: "/mcp.json", close: async () => {} }) },
    takeScreenshot: async (display) => Buffer.from(`display ${display}`),
    log: (line) => logs.push(line),
  })
  await session.start(dm)
  const interaction = (kind, extra) => ({
    guildId: null, channelId: "dm", user: { id: "me" }, message: { edit: async () => {} },
    isStringSelectMenu: () => kind === "select", isButton: () => kind === "button", isChatInputCommand: () => kind === "command", deferUpdate: async () => {}, ...extra,
  })
  const click = async (customId, extra) => {
    let shown
    await bot.onInteraction(interaction("button", { customId, update: async (body) => (shown = body), ...extra }))
    return shown
  }
  const pick = async (value) => {
    let shown
    await bot.onInteraction(interaction("select", { customId: "project:abc", values: [value], update: async (body) => (shown = body) }))
    return shown
  }
  const command = async (commandName, extra) => {
    const replies = []
    const push = async (body) => replies.push(body)
    await bot.onInteraction(interaction("command", { commandName, reply: push, editReply: push, deferReply: async () => {}, options: { getInteger: () => 2 }, ...extra }))
    return replies
  }
  const post = (content, extra) => bot.onMessage({ client, content, author: { id: "me", bot: false }, guildId: null, channelId: "dm", channel: dm, webhookId: null, system: false, react: async () => {}, ...extra })
  if (chosen) {
    await click(`agent:abc:${agentName}`)
    await pick("A/life")
  }
  return { bot, session, store, calls, logs, notices, approvals, directory, dm, click, pick, command, post }
}
const last = (dm) => dm.sent.at(-1).body.content

test("ignores other people, bots, webhooks and every server channel", async () => {
  const { post, calls } = await setup()
  await post("x", { author: { id: "other" } })
  await post("x", { author: { id: "me", bot: true } })
  await post("x", { webhookId: "1" })
  await post("x", { guildId: "server", channelId: "channel" })
  assert.equal(calls.length, 0)
})

test("ignores clicks and commands from other people and from the server", async () => {
  const { click, command, session } = await setup({ chosen: false })
  assert.equal(await click("agent:abc:claude", { user: { id: "other" } }), undefined)
  assert.equal(await click("agent:abc:claude", { guildId: "server" }), undefined)
  assert.equal((await command("screenshot", { user: { id: "other" } })).length, 0)
  assert.equal((await command("screenshot", { guildId: "server" })).length, 0)
  assert.equal(session.conversation, null)
})

test("asks for the agent, then the project, and can change both", async () => {
  const { click, pick, session, post, calls, dm } = await setup({ chosen: false })
  await post("too early")
  assert.match(last(dm), /Choose an agent/)
  assert.equal(calls.length, 0)
  const list = await click("agent:abc:codex")
  assert.deepEqual(list.components[0].components[0].options.map(({ value }) => value), ["A/life", "B/life"])
  await pick("B/life")
  assert.deepEqual(session.conversation, { agent: "codex", project: "B/life" })
  await post("hello")
  assert.equal(calls[0].label, "Codex")
  assert.equal(calls[0].cwd, "/b/life")
  await click("change:abc")
  assert.equal(session.conversation, null)
})

test("continues the conversation, and /new and /change leave it", async () => {
  const { post, calls, command, session, dm } = await setup()
  await post("one")
  assert.equal(last(dm), "echo one")
  await post("two")
  assert.equal(calls[1].session, "s1")
  await command("new")
  await post("three")
  assert.equal(calls[2].session, undefined)
  await command("change")
  assert.equal(session.conversation, null)
  assert.deepEqual(dm.sent[0].edits.at(-1).components, [])
})

test("offers the last conversation after a restart", async () => {
  const first = await setup()
  await first.post("one")
  const second = await setup({ directory: first.directory, chosen: false })
  assert.ok(buttons(second.dm).includes("continue:abc"))
  await second.click("continue:abc")
  await second.post("two")
  assert.equal(second.calls[0].session, "s1")
  const elsewhere = await setup({ directory: first.directory, chosen: false, projects: () => both.slice(1) })
  assert.ok(!buttons(elsewhere.dm).includes("continue:abc"))
})

test("refuses a project that disappeared", async () => {
  let available = both
  const { click, pick, session, post, calls, dm } = await setup({ chosen: false, projects: () => available })
  await click("agent:abc:claude")
  available = both.slice(0, 1)
  await pick("B/life")
  assert.equal(session.conversation, null)
  await pick("A/life")
  available = []
  await post("hello")
  assert.match(last(dm), /not available on this Mac/)
  assert.equal(calls.length, 0)
  await click("change:abc")
  assert.match((await click("agent:abc:claude")).embeds[0].description, /No projects are available/)
})

test("ignores buttons from an old session", async () => {
  const { click, session } = await setup({ chosen: false })
  assert.equal(await click("agent:old:claude"), undefined)
  assert.equal(session.conversation, null)
})

test("runs one task at a time", async () => {
  let active = 0
  let most = 0
  const { post, calls } = await setup({ run: async () => {
    most = Math.max(most, ++active)
    await new Promise((resolve) => setTimeout(resolve, 30))
    active--
    return { text: "ok", session: "s" }
  } })
  await Promise.all([post("one"), post("two"), post("three")])
  assert.equal(calls.length, 3)
  assert.equal(most, 1)
})

test("changing during a task keeps its session out of the new conversation", async () => {
  let finish
  const { post, command, session, store } = await setup({ run: () => new Promise((resolve) => (finish = resolve)) })
  const task = post("slow")
  await until(() => finish)
  await command("new")
  finish({ text: "ok", session: "old" })
  await task
  assert.equal(session.conversation.session, undefined)
  assert.equal(store.last, null)
})

test("hides secrets in replies, errors, approvals and logs", async () => {
  const { post, dm } = await setup({ run: async (_, approvals) => {
    approvals.request(dm, "Bash", { command: "echo secret-token" })
    return { text: "the secret-token", session: "s" }
  } })
  await post("x")
  assert.ok(!JSON.stringify(dm.sent.map(({ body }) => body)).includes("secret-token"))
  const failing = await setup({ run: async () => {
    throw new Error("secret-token failed")
  } })
  await failing.post("x")
  assert.match(last(failing.dm), /Failed/)
  assert.ok(!JSON.stringify(failing.dm.sent.map(({ body }) => body)).includes("secret-token"))
  assert.ok(!failing.logs.join().includes("secret-token"))
})

test("approval works once and only for the owner in the direct message", async () => {
  const { approvals, click, dm } = await setup()
  let result
  approvals.request(dm, "Bash", { command: "ls" }).then((value) => (result = value))
  const [allow, deny] = buttons(dm).slice(-2)
  await click(allow, { user: { id: "other" } })
  await click(allow, { guildId: "server" })
  await click(allow, { channelId: "elsewhere" })
  assert.equal(result, undefined)
  await click(allow)
  await click(deny)
  await until(() => result !== undefined)
  assert.equal(result, true)
  assert.equal(dm.sent.at(-1).edits.length, 1)
})

test("approval expires as denied, and a failed send denies", async () => {
  const { approvals, dm } = await setup({ expiry: 20 })
  assert.equal(await approvals.request(dm, "Bash", { command: "ls" }), false)
  assert.equal(await approvals.request({ id: "dm", send: async () => Promise.reject(new Error()) }, "Bash", {}), false)
})

test("approval shows long and hidden content", async () => {
  const { approvals, dm } = await setup({ expiry: 20 })
  await approvals.request(dm, "Write", { file_path: "/a", content: "y".repeat(5000) })
  assert.equal(dm.sent.at(-1).body.files[0].attachment.length, 5004)
  await approvals.request(dm, "Bash", { command: "ls \u202e``` x" })
  assert.ok(last(dm).includes("\\u202e"))
  assert.equal(last(dm).match(/```/g).length, 2)
})

for (const way of ["command", "shutdown"]) test(`stopping by ${way} aborts the task and denies its approvals`, async () => {
  let decision
  const { bot, post, command, dm } = await setup({ run: ({ signal }, approvals) => new Promise((_, reject) => {
    approvals.request(dm, "Bash", { command: "ls" }).then((value) => (decision = value))
    signal.addEventListener("abort", () => reject(new Error("Stopped.")))
  }) })
  const done = post("long")
  await until(() => buttons(dm).some((id) => id.startsWith("allow:")))
  assert.deepEqual(bot.status(), { running: 1 })
  await (way === "command" ? command("stop") : bot.stop())
  await done
  assert.equal(decision, false)
  assert.equal(last(dm), "Stopped.")
  assert.deepEqual(bot.status(), { running: 0 })
})

test("screenshot uses the requested display", async () => {
  const { command } = await setup()
  const [reply] = await command("screenshot")
  assert.equal(reply.files[0].attachment.toString(), "display 2")
})

test("channel shows only the status and the Mac, and a newer session takes over", async () => {
  const channel = createChannel("channel")
  const taken = []
  const create = (id, host) => createPresence({ id, host, onTaken: () => taken.push(host) })
  const first = create("aaaaaaaaaaaa", "Mac 1")
  const second = create("bbbbbbbbbbbb", "Mac 2")
  await first.connected(channel)
  await first.reconnected()
  await second.connected(channel)
  second.notice(channel.sent[0])
  assert.deepEqual(taken, [])
  await first.check()
  first.notice(channel.sent[2])
  assert.deepEqual(taken, ["Mac 1"])
  await first.reconnected()
  await first.disconnected(true)
  await second.check()
  await second.disconnected(false)
  assert.deepEqual(taken, ["Mac 1"])
  assert.deepEqual(channel.sent.map(({ embeds: [{ title, description }] }) => `${title} · ${description}`), [
    "Connected · Mac 1", "Reconnected · Mac 1", "Connected · Mac 2", "Disconnected, another Mac took over · Mac 1", "Disconnected · Mac 2",
  ])
})

test("passes only its own channel messages to the takeover check", async () => {
  const { post, notices } = await setup()
  await post("", { author: client.user, guildId: "server", channelId: "channel" })
  await post("", { author: client.user })
  assert.equal(notices.length, 1)
})

test("a skill command reaches the agent in the current conversation", async () => {
  const options = { getString: () => "only the docs" }
  const { command, calls, post } = await setup()
  await post("one")
  await command("commit", { options })
  assert.equal(calls[1].prompt, "/commit only the docs")
  assert.equal(calls[1].session, "s1")
  assert.equal((await command("unknown", { options })).length, 0)
  const codex = await setup({ agentName: "codex" })
  await codex.command("commit", { options: { getString: () => null } })
  assert.match(codex.calls[0].prompt, /Read \/skills\/commit\/SKILL.md and follow it/)
  const early = await setup({ chosen: false })
  assert.match((await early.command("commit", { options }))[0].content, /Choose an agent/)
  assert.equal(early.calls.length, 0)
})

test("lists valid skills without the built-in names", () => {
  const directory = mkdtempSync(join(tmpdir(), "discord-skills-"))
  const add = (name, text) => {
    mkdirSync(join(directory, name))
    if (text) writeFileSync(join(directory, name, "SKILL.md"), text)
  }
  add("commit", `---\nname: commit\ndescription: ${"long ".repeat(60)}\n---\n`)
  add("plain", "No frontmatter")
  add("stop", "---\ndescription: x\n---\n")
  add("notify", "---\ndescription: x\n---\n")
  add("Bad Name", "---\ndescription: x\n---\n")
  add("empty")
  const skills = listSkills(["stop"], directory)
  assert.deepEqual(skills.map(({ name }) => name), ["commit", "plain"])
  assert.ok(skillCommands(skills).every(({ description }) => description.length > 0 && description.length <= 100))
})
