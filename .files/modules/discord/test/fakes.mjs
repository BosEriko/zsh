export const client = { user: { id: "bot" } }

export function createChannel(id) {
  const sent = []
  return {
    id,
    sent,
    sendTyping: async () => {},
    async send(body) {
      const message = { id: String(sent.length + 1), author: { id: "bot" }, client, body, edits: [], ...body, edit: async (change) => message.edits.push(change) }
      sent.push(message)
      return message
    },
    messages: { fetch: async ({ after }) => new Map(sent.filter((message) => Number(message.id) > Number(after)).map((message) => [message.id, message])) },
  }
}

export const ids = (body) => (body.components ?? []).flatMap(({ components }) => components).map(({ custom_id }) => custom_id)
export const buttons = (channel) => channel.sent.flatMap(({ body }) => ids(body))

export async function until(check, timeout = 2000) {
  const end = Date.now() + timeout
  while (!check()) {
    if (Date.now() > end) throw new Error("Timed out")
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}
