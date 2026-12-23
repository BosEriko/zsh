import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { createApprovals } from "../src/approvals.mjs"
import { createBot } from "../src/bot.mjs"
import { createStore } from "../src/store.mjs"
import { createMask } from "../src/text.mjs"
import { buttons, createThread, until } from "./fakes.mjs"

const config = { userId: "me", channelId: "channel", token: "secret-token" }

function setup(run = async ({ prompt }) => ({ text: `echo ${prompt}`, session: "s1" }), expiry) {
  const directory = mkdtempSync(join(tmpdir(), "discord-test-"))
  const store = createStore(directory)
  const mask = createMask([config.token])
  const approvals = createApprovals({ mask, expiry })
  const calls = []
  const agent = { label: "Fake", run: (options) => (calls.push(options), run(options, approvals)) }
  const logs = []
  const bot = createBot({
    config, store, mask, approvals,
    agents: { claude: agent, codex: agent },
    projects: () => [{ name: "demo", path: "/demo" }],
    memoryPath: () => null,
    mcp: { open: async () => ({ path: "/mcp.json", close: async () => {} }) },
    takeScreenshot: async (display) => Buffer.from(`display ${display}`),
    log: (line) => logs.push(line),
  })
  return { bot, store, calls, logs, approvals, directory }
}

const post = (content, { author = "me", channel, bot = false, webhookId = null } = {}) => {
  const thread = createThread("t1")
  return { content, author: { id: author, bot }, webhookId, system: false, thread, react: async () => {}, channel: channel ?? { id: "channel", isThread: () => false }, startThread: async () => thread }
}

const press = (customId, thread, user = "me") => ({
  user: { id: user }, channel: thread, customId, message: { edit: async () => {} },
  isButton: () => true, isAutocomplete: () => false, isChatInputCommand: () => false, deferUpdate: async () => {},
})

test("ignores other people, bots, webhooks and channels", async () => {
  const { bot, calls } = setup()
  await bot.onMessage(post("x", { author: "other" }))
  await bot.onMessage(post("x", { bot: true }))
  await bot.onMessage(post("x", { webhookId: "1" }))
  await bot.onMessage(post("x", { channel: { id: "elsewhere", isThread: () => false } }))
  await bot.onMessage(post("x", { channel: createThread("t9", "elsewhere") }))
  await bot.onMessage(post("x", { channel: createThread("unknown") }))
  assert.equal(calls.length, 0)
})

test("starts a thread, replies and continues the session after a restart", async () => {
  const { bot, calls, directory } = setup()
  const message = post("hello")
  await bot.onMessage(message)
  assert.equal(message.thread.sent.at(-1).body.content, "echo hello")
  await bot.onMessage(post("again", { channel: message.thread }))
  assert.equal(calls[1].session, "s1")
  assert.equal(createStore(directory).thread("t1").session, "s1")
})

test("runs one task at a time in a thread", async () => {
  let active = 0
  let most = 0
  const { bot } = setup(async () => {
    most = Math.max(most, ++active)
    await new Promise((resolve) => setTimeout(resolve, 30))
    active--
    return { text: "ok", session: "s" }
  })
  const message = post("one")
  await bot.onMessage(message)
  await Promise.all([bot.onMessage(post("two", { channel: message.thread })), bot.onMessage(post("three", { channel: message.thread }))])
  assert.equal(most, 1)
})

test("hides secrets in replies, errors and approvals", async () => {
  const { bot } = setup(async (_, approvals) => {
    approvals.request(thread, "Bash", { command: "echo secret-token" })
    return { text: "the secret-token", session: "s" }
  })
  const message = post("x")
  const thread = message.thread
  await bot.onMessage(message)
  assert.ok(!JSON.stringify(thread.sent.map(({ body }) => body)).includes("secret-token"))
  const failing = setup(async () => {
    throw new Error("secret-token failed")
  })
  const second = post("x")
  await failing.bot.onMessage(second)
  assert.ok(!JSON.stringify(second.thread.sent.map(({ body }) => body)).includes("secret-token"))
  assert.ok(!failing.logs.join().includes("secret-token"))
})

test("approval works once and only for the owner in the same thread", async () => {
  const { bot, approvals } = setup()
  const thread = createThread("t1")
  let result
  approvals.request(thread, "Bash", { command: "ls" }).then((value) => (result = value))
  await until(() => buttons(thread).length)
  const [allow, deny] = buttons(thread)
  await bot.onInteraction(press(allow, thread, "other"))
  await bot.onInteraction(press(allow, createThread("t2")))
  assert.equal(result, undefined)
  await bot.onInteraction(press(allow, thread))
  await bot.onInteraction(press(deny, thread))
  await until(() => result !== undefined)
  assert.equal(result, true)
  assert.equal(thread.sent[0].edits.length, 1)
})

test("approval expires as denied, and a failed send denies", async () => {
  const { approvals } = setup(undefined, 20)
  assert.equal(await approvals.request(createThread("t1"), "Bash", { command: "ls" }), false)
  assert.equal(await approvals.request({ id: "t1", send: async () => Promise.reject(new Error()) }, "Bash", {}), false)
})

test("approval shows long and hidden content", async () => {
  const { approvals } = setup(undefined, 20)
  const thread = createThread("t1")
  await approvals.request(thread, "Write", { file_path: "/a", content: "y".repeat(5000) })
  assert.equal(thread.sent[0].body.files[0].attachment.length, 5004)
  await approvals.request(thread, "Bash", { command: "ls \u202e``` x" })
  assert.ok(thread.sent[1].body.content.includes("\\u202e"))
  assert.equal(thread.sent[1].body.content.match(/```/g).length, 2)
})

test("stop aborts the task and denies its approvals", async () => {
  let decision
  const { bot, approvals } = setup(({ signal }, waiting) => new Promise((_, reject) => {
    waiting.request(message.thread, "Bash", { command: "ls" }).then((value) => (decision = value))
    signal.addEventListener("abort", () => reject(new Error("Stopped.")))
  }))
  const message = post("long")
  const done = bot.onMessage(message)
  await until(() => buttons(message.thread).length)
  assert.deepEqual(bot.status(), { running: 1 })
  await bot.stop()
  await done
  assert.equal(decision, false)
  assert.equal(message.thread.sent.at(-1).body.content, "Stopped.")
  assert.deepEqual(bot.status(), { running: 0 })
  assert.ok(approvals)
})

test("screenshot uses the requested display and only answers the owner", async () => {
  const { bot } = setup()
  const replies = []
  const command = (user) => ({
    user: { id: user }, channel: { id: "channel", isThread: () => false }, commandName: "screenshot", options: { getInteger: () => 2 },
    isButton: () => false, isAutocomplete: () => false, isChatInputCommand: () => true, deferReply: async () => {}, editReply: async (body) => replies.push(body),
  })
  await bot.onInteraction(command("other"))
  await bot.onInteraction(command("me"))
  assert.equal(replies.length, 1)
  assert.equal(replies[0].files[0].attachment.toString(), "display 2")
})
