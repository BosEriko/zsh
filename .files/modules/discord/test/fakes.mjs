export function createThread(id, parentId = "channel") {
  const sent = []
  return {
    id,
    parentId,
    sent,
    isThread: () => true,
    sendTyping: async () => {},
    async send(body) {
      const message = { body, edits: [], edit: async (change) => message.edits.push(change) }
      sent.push(message)
      return message
    },
  }
}

export const buttons = (thread) => thread.sent.flatMap(({ body }) => body.components?.[0]?.components ?? []).map(({ custom_id }) => custom_id)

export async function until(check, timeout = 2000) {
  const end = Date.now() + timeout
  while (!check()) {
    if (Date.now() > end) throw new Error("Timed out")
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}
