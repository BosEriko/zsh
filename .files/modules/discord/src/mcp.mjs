import { randomBytes, timingSafeEqual } from "node:crypto"
import { readFile, realpath, rm, stat, writeFile } from "node:fs/promises"
import { createServer } from "node:http"
import { basename, extname, join, sep } from "node:path"
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js"
import { z } from "zod"
import { readAccess } from "./files.mjs"
import { capturePage } from "./page.mjs"

const IMAGES = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp"])
const MAX_IMAGE = 9 * 1024 * 1024
const reply = (text, isError = false) => ({ content: [{ type: "text", text }], isError })

async function readImage(path, cwd) {
  const file = await realpath(path)
  const roots = await Promise.all([cwd, "/private/tmp"].map((root) => realpath(root)))
  if (!IMAGES.has(extname(file).toLowerCase()) || !roots.some((root) => file.startsWith(root + sep))) throw new Error("Only images in the project or /tmp can be sent.")
  if (file.startsWith(await realpath(cwd) + sep) && readAccess(cwd, file) !== "allow") throw new Error("Git ignores this image, so it cannot be sent.")
  if ((await stat(file)).size > MAX_IMAGE) throw new Error("The image is larger than 9 MB.")
  return { attachment: await readFile(file), name: basename(file) }
}

export async function startMcp({ approvals, directory, log, capture = capturePage }) {
  const secret = randomBytes(32).toString("hex")
  const expected = Buffer.from(`Bearer ${secret}`)
  const threads = new Map()

  function build({ thread, cwd }) {
    const server = new McpServer({ name: "discord", version: "1.0.0" })
    server.registerTool("approve", {
      description: "Ask the user to approve a tool call. Called by Claude Code itself.",
      inputSchema: { tool_name: z.string(), input: z.record(z.string(), z.unknown()), tool_use_id: z.string().optional() },
    }, async ({ tool_name, input }) => {
      const access = tool_name === "Read" ? readAccess(cwd, String(input.file_path)) : "ask"
      if (access === "deny") return reply(JSON.stringify({ behavior: "deny", message: "This file does not exist or Git ignores it, so it cannot be read from Discord. Do not try to read it another way." }))
      const allowed = access === "allow" || await approvals.request(thread, tool_name, input)
      return reply(JSON.stringify(allowed ? { behavior: "allow", updatedInput: input } : { behavior: "deny", message: "The user denied this in Discord." }))
    })
    server.registerTool("screenshot_page", {
      description: "Send the user phone and desktop screenshots of a page on this computer, such as http://localhost:3000/settings. The dev server must be running.",
      inputSchema: { url: z.string() },
    }, async ({ url }) => {
      try {
        const { files, path, redirected } = await capture(url)
        await thread.send({ content: `\`${path}\``, files, allowedMentions: { parse: [] } })
        log("page sent")
        return reply(redirected ? `Sent, but the page redirected to ${path}. If that is a sign-in page, tell the user to run discord-browser in a terminal, sign in there once, quit it and ask again.` : "Sent.")
      } catch (error) {
        return reply(error.message, true)
      }
    })
    server.registerTool("send_image", {
      description: "Post an image file from the project or /tmp in this Discord conversation, such as a screenshot you made.",
      inputSchema: { path: z.string() },
    }, async ({ path }) => {
      try {
        await thread.send({ files: [await readImage(path, cwd)] })
        return reply("Sent.")
      } catch (error) {
        return reply(error.message, true)
      }
    })
    return server
  }

  const http = createServer(async (request, response) => {
    const given = Buffer.from(request.headers.authorization ?? "")
    const context = threads.get(request.url.slice(1))
    if (given.length !== expected.length || !timingSafeEqual(given, expected) || !context) return response.writeHead(404).end()
    if (request.method !== "POST") return response.writeHead(405).end()
    const server = build(context)
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined })
    const beat = setInterval(() => response.headersSent && !response.writableEnded && response.write(": waiting\n\n"), 20000)
    response.on("close", () => {
      clearInterval(beat)
      server.close()
    })
    try {
      await server.connect(transport)
      await transport.handleRequest(request, response)
    } catch {
      log("mcp request failed")
      if (!response.headersSent) response.writeHead(500).end()
    }
  })
  http.requestTimeout = 0
  await new Promise((resolve, reject) => http.once("error", reject).listen(0, "127.0.0.1", resolve))

  return {
    async open(thread, cwd) {
      threads.set(thread.id, { thread, cwd })
      const path = join(directory, `mcp-${thread.id}.json`)
      const url = `http://127.0.0.1:${http.address().port}/${thread.id}`
      await writeFile(path, JSON.stringify({ mcpServers: { discord: { type: "http", url, headers: { Authorization: `Bearer ${secret}` }, timeout: 2100000 } } }), { mode: 0o600 })
      return {
        path,
        async close() {
          threads.delete(thread.id)
          await rm(path, { force: true })
        },
      }
    },
    close() {
      http.closeAllConnections()
      http.close()
    },
  }
}
