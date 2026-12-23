import { home } from "./config.mjs"

const row = (...components) => ({ type: 1, components })
const button = (label, custom_id, style = 2) => ({ type: 2, style, label, custom_id })

export function createSession({ id, host, agents, projects, store }) {
  let dm
  let message
  let agent = null
  let conversation = null

  const page = (text, components = []) => ({
    embeds: [{ title: `Remote session on ${host}`, description: text, color: 0x5865f2 }],
    components,
    allowedMentions: { parse: [] },
  })
  const label = ({ agent, project }) => `**${agents[agent].label}** in **${project}**`

  function render() {
    const change = button("Change", `change:${id}`)
    if (conversation) return page(`${label(conversation)}\nSend a prompt here. Use /new for a fresh conversation or /change to choose again.`, [row(change)])
    const available = projects()
    if (!agent) {
      const { last } = store
      const resumable = last && Object.hasOwn(agents, last.agent) && available.some(({ name }) => name === last.project)
      return page(`Which agent?${resumable ? `\nLast conversation: ${label(last)}` : ""}`, [
        row(...Object.entries(agents).map(([name, item]) => button(item.label, `agent:${id}:${name}`, 1))),
        ...(resumable ? [row(button("Continue last conversation", `continue:${id}`))] : []),
      ])
    }
    if (!available.length) return page(`**${agents[agent].label}**\nNo projects are available on this Mac. Check their paths in Agent/Projects.`, [row(change)])
    const options = available.slice(0, 25).map(({ name, path }) => ({ label: name.slice(0, 100), value: name.slice(0, 100), description: path.replace(home, "~").slice(0, 100) }))
    const more = available.length > 25 ? "\nOnly the first 25 are shown." : ""
    return page(`**${agents[agent].label}**\nWhich project?${more}`, [row({ type: 3, custom_id: `project:${id}`, placeholder: "Choose a project", options }), row(change)])
  }

  function reset() {
    agent = null
    conversation = null
  }

  return {
    get dm() {
      return dm
    },
    get conversation() {
      return conversation
    },
    async start(target) {
      dm = target
      message = await dm.send(render())
    },
    async ask() {
      reset()
      const previous = message
      message = await dm.send(render())
      await previous?.edit({ components: [] }).catch(() => {})
    },
    fresh() {
      if (!conversation) return null
      conversation = { agent: conversation.agent, project: conversation.project }
      return label(conversation)
    },
    async answer(interaction) {
      const [action, session, value] = interaction.customId.split(":")
      if (session !== id) return
      if (action === "change") reset()
      else if (action === "agent" && Object.hasOwn(agents, value)) agent = value
      else if (action === "continue" && store.last && projects().some(({ name }) => name === store.last.project)) conversation = { ...store.last }
      else if (action === "project" && agent && projects().some(({ name }) => name === interaction.values[0])) conversation = { agent, project: interaction.values[0] }
      await interaction.update(render())
    },
    async end() {
      await message?.edit(page("This session has ended.")).catch(() => {})
    },
  }
}
