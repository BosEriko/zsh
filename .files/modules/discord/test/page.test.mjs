import assert from "node:assert/strict"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { SHOT, trackInterface } from "../src/interface.mjs"
import { localUrl } from "../src/page.mjs"

test("captures only pages on this computer", () => {
  assert.equal(localUrl("http://localhost:3000/settings").pathname, "/settings")
  for (const url of ["https://example.com", "http://localhost.example.com", "http://192.168.0.1", "file:///etc/hosts", "http://user:pass@localhost", "javascript:alert(1)", "nonsense"]) assert.throws(() => localUrl(url))
})

function project() {
  const cwd = mkdtempSync(join(tmpdir(), "discord-page-"))
  writeFileSync(join(cwd, "package.json"), "{}")
  const tracker = trackInterface(cwd)
  let id = 0
  const use = (name, file, failed = false) => {
    const input = file ? { file_path: join(cwd, file) } : { url: "http://localhost:3000" }
    tracker.event({ message: { content: [{ type: "tool_use", id: String(++id), name, input }] } })
    tracker.event({ message: { content: [{ type: "tool_result", tool_use_id: String(id), is_error: failed }] } })
  }
  return { tracker, use }
}

test("notices page changes without a screenshot", () => {
  const { tracker, use } = project()
  use("Read", "src/page.tsx")
  use("Edit", "src/lib/data.ts")
  use("Edit", "src/page.test.tsx")
  use("Edit", "src/denied.tsx", true)
  assert.deepEqual(tracker.missing(), [])
  use("Edit", "src/page.tsx")
  assert.deepEqual(tracker.missing(), ["src/page.tsx"])
  use(SHOT)
  assert.deepEqual(tracker.missing(), [])
  assert.equal(tracker.sent(), true)
  use("Write", "src/app.css")
  assert.equal(tracker.missing().length, 2)
})

test("a failed screenshot is not repeated or counted as sent", () => {
  const { tracker, use } = project()
  use("Edit", "src/page.tsx")
  use(SHOT, null, true)
  assert.deepEqual(tracker.missing(), [])
  assert.equal(tracker.sent(), false)
})
