const LIMIT = 1900
const MAX_INLINE = 7000
const HIDDEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g

export function createMask(secrets) {
  const values = secrets.filter((value) => value && value.length >= 4)
  return (text) => values.reduce((result, value) => result.replaceAll(value, "[hidden]"), String(text))
}

export const reveal = (text) => text.replace(HIDDEN, (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`)

export function split(text) {
  const parts = []
  let rest = text
  let reopened = ""
  while (rest) {
    let end = rest.length
    if (reopened.length + rest.length > LIMIT) {
      const room = LIMIT - reopened.length
      const line = rest.lastIndexOf("\n", room)
      end = line > room / 2 ? line + 1 : room
    }
    let part = reopened + rest.slice(0, end)
    rest = rest.slice(end)
    const fences = part.match(/^```.*$/gm) ?? []
    reopened = ""
    if (rest && fences.length % 2) {
      reopened = `${fences.at(-1).slice(0, 30)}\n`
      part += "\n```"
    }
    parts.push(part)
  }
  return parts
}

export function replyMessages(text) {
  const content = text.trim() || "The agent finished without a reply."
  if (content.length > MAX_INLINE) return [{ content: "The reply is long, so it is attached.", files: [{ attachment: Buffer.from(content), name: "reply.md" }] }]
  return split(content).map((part) => ({ content: part }))
}
