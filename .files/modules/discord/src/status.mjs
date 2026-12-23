import { createConnection } from "node:net"
import { loadConfig, socketPath } from "./config.mjs"

const socket = createConnection(socketPath)
let body = ""
socket.on("data", (chunk) => (body += chunk))
socket.on("end", () => console.log(JSON.stringify({ configured: Boolean(loadConfig()), online: true, ...JSON.parse(body) })))
socket.on("error", () => console.log(JSON.stringify({ configured: Boolean(loadConfig()), online: false, connected: false, running: 0 })))
