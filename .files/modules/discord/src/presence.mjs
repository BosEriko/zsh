const MARKER = /^Session ([0-9a-f]{12})$/
const sessionId = (message) => message.embeds?.[0]?.footer?.text?.match(MARKER)?.[1]

export function createPresence({ id, host, onTaken }) {
  let channel
  let message
  let ended = false

  const post = (title, color, footer) => channel.send({ embeds: [{ title, description: host, color, footer }], allowedMentions: { parse: [] } })

  function notice(other) {
    const found = sessionId(other)
    if (ended || !message || !found || found === id || BigInt(other.id) <= BigInt(message.id)) return
    ended = true
    onTaken()
  }

  async function check() {
    if (!message) return
    const recent = await channel.messages.fetch({ after: message.id, limit: 100 })
    for (const other of recent.values()) if (other.author.id === other.client.user.id) notice(other)
  }

  return {
    notice,
    check,
    async connected(target) {
      channel = target
      message = await post("Connected", 0x3ba55d, { text: `Session ${id}` })
      await check()
    },
    async reconnected() {
      if (message && !ended) await post("Reconnected", 0x3ba55d)
    },
    async disconnected(taken) {
      ended = true
      if (message) await post(taken ? "Disconnected, another Mac took over" : "Disconnected", 0x747f8d).catch(() => {})
    },
  }
}
