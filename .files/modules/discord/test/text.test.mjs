import assert from "node:assert/strict"
import { test } from "node:test"
import { childEnv, loadConfig } from "../src/config.mjs"
import { replyMessages, split } from "../src/text.mjs"

test("splits long replies without losing text", () => {
  const text = Array.from({ length: 300 }, (_, index) => `line ${index}`).join("\n")
  const parts = split(text)
  assert.ok(parts.length > 1 && parts.every((part) => part.length <= 2000))
  assert.equal(parts.join(""), text)
})

test("keeps code blocks closed in every part", () => {
  const parts = split(`\`\`\`js\n${"const a = 1\n".repeat(400)}\`\`\`\nend`)
  assert.ok(parts.every((part) => part.length <= 2000 && part.match(/^```/gm).length % 2 === 0))
})

test("attaches very long replies and explains empty ones", () => {
  assert.equal(replyMessages("x".repeat(8000))[0].files[0].name, "reply.md")
  assert.match(replyMessages(" ")[0].content, /without a reply/)
})

test("needs valid settings and keeps them from agents", () => {
  const env = { DISCORD_BOT_TOKEN: "t", DISCORD_USER_ID: "123456789012345678", DISCORD_CHANNEL_ID: "123456789012345678", DISCORD_MASK: "p", PATH: "/bin" }
  assert.ok(loadConfig(env))
  assert.equal(loadConfig({ ...env, DISCORD_USER_ID: "" }), null)
  assert.equal(loadConfig({ ...env, DISCORD_CHANNEL_ID: "abc" }), null)
  assert.deepEqual(childEnv(env), { PATH: "/bin" })
})
