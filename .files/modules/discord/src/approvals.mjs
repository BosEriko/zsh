import { randomUUID } from "node:crypto"
import { reveal } from "./text.mjs"

const EXPIRY = 30 * 60 * 1000
const INLINE = 1500

function describe(tool, input) {
  if (tool === "Bash") return `${input.command ?? ""}`
  if (tool === "Write") return `${input.file_path}\n\n${input.content ?? ""}`
  if (tool === "Edit") return `${input.file_path}${input.replace_all ? " (every match)" : ""}\n\n--- before\n${input.old_string}\n\n+++ after\n${input.new_string}`
  return JSON.stringify(input, null, 2)
}

export function createApprovals({ mask, expiry = EXPIRY }) {
  const pending = new Map()

  async function settle(id, allowed, note) {
    const entry = pending.get(id)
    if (!entry) return false
    pending.delete(id)
    clearTimeout(entry.timer)
    entry.resolve(allowed)
    await entry.message?.edit({ content: `${entry.title}\n**${note}**`, components: [] }).catch(() => {})
    return true
  }

  return {
    async request(thread, tool, input) {
      const id = randomUUID()
      const detail = mask(reveal(describe(tool, input)))
      const title = `**${tool}** needs your approval.`
      const inline = detail.length <= INLINE
      const answer = new Promise((resolve) => pending.set(id, { resolve, title, threadId: thread.id }))
      const entry = pending.get(id)
      try {
        entry.message = await thread.send({
          content: inline ? `${title}\n\`\`\`\n${detail.replaceAll("```", "'''")}\n\`\`\`` : `${title} The full request is attached.`,
          files: inline ? [] : [{ attachment: Buffer.from(detail), name: "request.txt" }],
          components: [{
            type: 1,
            components: [
              { type: 2, style: 3, label: "Allow", custom_id: `allow:${id}` },
              { type: 2, style: 4, label: "Deny", custom_id: `deny:${id}` },
            ],
          }],
          allowedMentions: { parse: [] },
        })
      } catch {
        await settle(id, false, "Denied")
        return answer
      }
      if (pending.has(id)) entry.timer = setTimeout(() => settle(id, false, "Expired and denied"), expiry)
      return answer
    },
    answer: (id, threadId, allowed) => (pending.get(id)?.threadId === threadId ? settle(id, allowed, allowed ? "Allowed" : "Denied") : false),
    denyAll: (threadId) => Promise.all([...pending].filter(([, entry]) => !threadId || entry.threadId === threadId).map(([id]) => settle(id, false, "Stopped and denied"))),
  }
}
