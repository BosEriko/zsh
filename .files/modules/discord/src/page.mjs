import { spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { childEnv, stateDir } from "./config.mjs"

const BROWSERS = ["Brave Browser", "Google Chrome", "Microsoft Edge", "Chromium"].map((name) => `/Applications/${name}.app/Contents/MacOS/${name}`)
const SIZES = [{ name: "phone", width: 390, height: 844, deviceScaleFactor: 2, mobile: true }, { name: "desktop", width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }]
const MAX_HEIGHT = 3000
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export function localUrl(value) {
  const url = URL.canParse(value) ? new URL(value) : null
  if (!url || !["http:", "https:"].includes(url.protocol) || !["localhost", "127.0.0.1"].includes(url.hostname) || url.username || url.password) throw new Error("Only pages on http://localhost can be captured.")
  return url
}

function connect(child) {
  const waiting = new Map()
  let next = 0
  let buffer = ""
  child.stdio[4].setEncoding("utf8").on("data", (chunk) => {
    const parts = (buffer + chunk).split("\0")
    buffer = parts.pop()
    for (const part of parts) {
      const { id, result, error } = JSON.parse(part)
      const entry = waiting.get(id)
      waiting.delete(id)
      if (error) entry?.reject(new Error("The browser could not open this page."))
      else entry?.resolve(result)
    }
  })
  const closed = new Error("The screenshot browser closed. If its window is open for signing in, quit it first.")
  child.on("close", () => waiting.forEach(({ reject }) => reject(closed)))
  child.on("error", () => waiting.forEach(({ reject }) => reject(closed)))
  child.stdio[3].on("error", () => {})
  child.stdio[4].on("error", () => {})
  return (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    if (child.exitCode !== null) return reject(closed)
    waiting.set(++next, { resolve, reject })
    child.stdio[3].write(`${JSON.stringify({ id: next, method, params, sessionId })}\0`)
  })
}

async function capture(value, profile) {
  const url = localUrl(value)
  const browser = BROWSERS.find((path) => existsSync(path))
  if (!browser) throw new Error("No supported browser is installed.")
  const child = spawn(browser, ["--headless=new", "--remote-debugging-pipe", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--disable-sync", "--hide-scrollbars", "--mute-audio", "about:blank"], {
    env: childEnv(), stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"],
  })
  const exited = new Promise((resolve) => child.once("close", resolve).once("error", resolve))
  const send = connect(child)
  const limit = setTimeout(() => child.kill("SIGKILL"), 45000)
  try {
    const { targetId } = await send("Target.createTarget", { url: "about:blank" })
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true })
    const page = (method, params) => send(method, params, sessionId)
    const read = async (expression) => (await page("Runtime.evaluate", { expression, returnByValue: true })).result.value
    const settle = async () => {
      let previous
      let steady = 0
      for (let count = 0; count < 48 && steady < 8; count++) {
        await wait(250)
        const current = await read("document.readyState + '|' + location.href + '|' + document.body?.innerText.length + '|' + document.body?.querySelectorAll('*').length")
        steady = current === previous && current.startsWith("complete") ? steady + 1 : 0
        previous = current
      }
    }
    await page("Page.enable")
    const files = []
    for (const { name, ...size } of SIZES) {
      await page("Emulation.setDeviceMetricsOverride", size)
      const { errorText } = await page("Page.navigate", { url: url.href })
      if (errorText) throw new Error("The page did not open. Check that the dev server is running.")
      await settle()
      await page("Runtime.evaluate", { expression: `(async () => {
        for (let y = 0; y < Math.min(document.documentElement.scrollHeight, ${MAX_HEIGHT}); y += innerHeight / 2) {
          scrollTo({ top: y, behavior: "instant" })
          await new Promise((done) => setTimeout(done, 150))
        }
        scrollTo({ top: 0, behavior: "instant" })
        await new Promise((done) => setTimeout(done, 600))
      })()`, awaitPromise: true })
      localUrl(await read("location.href"))
      const height = Math.min(MAX_HEIGHT, Math.max(size.height, await read("Math.ceil(document.documentElement.scrollHeight)")))
      const { data } = await page("Page.captureScreenshot", { format: "jpeg", quality: 85, captureBeyondViewport: true, clip: { x: 0, y: 0, width: size.width, height, scale: 1 } })
      files.push({ attachment: Buffer.from(data, "base64"), name: `${name}.jpg` })
    }
    const final = new URL(await read("location.href"))
    return { files, path: final.pathname, redirected: final.pathname !== url.pathname }
  } finally {
    clearTimeout(limit)
    send("Browser.close").catch(() => {})
    const force = setTimeout(() => child.kill("SIGKILL"), 3000)
    await exited
    clearTimeout(force)
  }
}

let queue = Promise.resolve()
export function capturePage(url, profile = join(stateDir, "browser")) {
  const result = queue.then(() => capture(url, profile))
  queue = result.catch(() => {})
  return result
}
