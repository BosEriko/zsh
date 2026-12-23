import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { codexArgs } from "../src/agents/codex.mjs"
import { readAccess, sharedFiles } from "../src/files.mjs"

function repository() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "discord-files-")))
  execFileSync("git", ["-C", root, "init", "-q"])
  mkdirSync(join(root, "private"))
  writeFileSync(join(root, ".gitignore"), ".env.local\nprivate/\n")
  for (const name of ["a.txt", "with [odd] name.txt", ".env.local", "private/n.txt"]) writeFileSync(join(root, name), name)
  symlinkSync("private/n.txt", join(root, "link.txt"))
  symlinkSync("/etc/hosts", join(root, "outside.txt"))
  return root
}

test("lists only regular files that Git does not ignore", () => {
  assert.deepEqual(sharedFiles(repository()).sort(), [".gitignore", "a.txt", "with [odd] name.txt"])
})

test("reads shared files, refuses ignored ones and asks outside the project", () => {
  const root = repository()
  const results = ["a.txt", "with [odd] name.txt", ".env.local", "private/n.txt", "link.txt", "missing", ".git/config", "outside.txt", "/etc/hosts"].map((path) => readAccess(root, path))
  assert.deepEqual(results, ["allow", "allow", "deny", "deny", "deny", "deny", "deny", "ask", "ask"])
})

test("picks up new files and new ignore rules", () => {
  const root = repository()
  writeFileSync(join(root, "new.txt"), "")
  assert.equal(readAccess(root, "new.txt"), "allow")
  writeFileSync(join(root, ".gitignore"), "new.txt\n")
  assert.equal(readAccess(root, "new.txt"), "deny")
})

test("fails instead of opening everything when Git cannot answer", () => {
  const root = repository()
  rmSync(join(root, ".git", "HEAD"))
  assert.throws(() => sharedFiles(root))
  assert.throws(() => readAccess(root, "a.txt"))
})

test("Codex receives only the shared files", () => {
  const root = repository()
  const args = codexArgs(root, sharedFiles(root)).join(" ")
  assert.ok(args.includes(join(root, "a.txt")))
  assert.ok(!args.includes(".env.local") && !args.includes("private/n.txt") && !args.includes(":workspace_roots"))
})
