import { execFileSync } from "node:child_process"
import { existsSync, lstatSync, realpathSync } from "node:fs"
import { join, relative, resolve, sep } from "node:path"
import { childEnv, home, notesDir } from "./config.mjs"

const inside = (path, root) => path === root || path.startsWith(root + sep)
const allowedByGit = (root, ...paths) => execFileSync("git", ["-C", root, "ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", ...paths], {
  encoding: "utf8", env: childEnv(), timeout: 20000, maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"],
}).split("\0").filter(Boolean)
const isFile = (path) => lstatSync(path, { throwIfNoEntry: false })?.isFile() ?? false

export function sharedFiles(root) {
  if (!existsSync(join(root, ".git"))) return null
  return [...new Set(allowedByGit(root))].filter((path) => isFile(join(root, path)))
}

export function readAccess(root, path) {
  let file
  try {
    file = realpathSync.native(resolve(root, path.replace(/^~(?=\/|$)/, home)))
  } catch {
    return "deny"
  }
  const base = realpathSync.native(root)
  if (inside(file, realpathSync.native(notesDir))) return "allow"
  if (!inside(file, base)) return "ask"
  if (!existsSync(join(base, ".git"))) return "allow"
  const name = relative(base, file)
  return name && allowedByGit(base, `:(literal)${name}`).includes(name) ? "allow" : "deny"
}
