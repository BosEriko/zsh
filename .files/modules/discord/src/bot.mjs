import { skillPrompt } from "./skills.mjs"
import { replyMessages } from "./text.mjs"

const quiet = { parse: [] }
const CHOOSE = "Choose an agent and a project first."

export function createBot({ config, store, agents, session, presence, projects, skills = [], approvals, mcp, takeScreenshot, mask, log }) {
  let running = null
  let queue = Promise.resolve()
  let stopping = false

  const send = (dm, body) => dm.send({ ...body, allowedMentions: quiet })

  async function work(dm, conversation, prompt) {
    if (stopping) return
    const { agent } = conversation
    const controller = new AbortController()
    running = { controller, ...conversation }
    const typing = () => dm.sendTyping().catch(() => {})
    typing()
    const timer = setInterval(typing, 8000)
    const remember = (id) => {
      conversation.session = id
      if (session.conversation === conversation) store.save(conversation)
    }
    let bridge
    try {
      const project = projects().find(({ name }) => name === conversation.project)
      if (!project) throw new Error("This project is not available on this Mac. Check its path in Agent/Projects.")
      if (agent === "claude") bridge = await mcp.open(dm, project.path)
      log(`start ${agent}`)
      const result = await agents[agent].run({
        prompt,
        session: conversation.session,
        cwd: project.path,
        memory: project.memory,
        signal: controller.signal,
        mcpConfig: bridge?.path,
      })
      remember(result.session)
      for (const message of replyMessages(mask(result.text))) await send(dm, message)
      log(`done ${agent}`)
    } catch (error) {
      if (error.session) remember(error.session)
      log(`${controller.signal.aborted ? "stopped" : "failed"} ${agent}`)
      const [message] = replyMessages(mask(controller.signal.aborted ? "Stopped." : `**Failed.** ${error.message}`))
      await send(dm, message).catch(() => {})
    } finally {
      clearInterval(timer)
      await approvals.denyAll(dm.id)
      await bridge?.close()
      running = null
    }
  }

  function enqueue(dm, conversation, prompt) {
    queue = queue.then(() => work(dm, conversation, prompt)).catch(() => log("task error"))
    return queue
  }

  async function useSkill(interaction, skill) {
    const { conversation, dm } = session
    if (!conversation) return interaction.reply({ content: CHOOSE })
    const input = interaction.options.getString("input")?.trim() ?? ""
    await interaction.reply({ content: `${running ? "⏳ " : ""}**/${skill.name}** ${mask(input).slice(0, 1500)}`, allowedMentions: quiet })
    return enqueue(dm, conversation, skillPrompt(conversation.agent, skill, input))
  }

  const commands = {
    async new(interaction) {
      const label = session.fresh()
      await interaction.reply({ content: label ? `New conversation: ${label}` : CHOOSE })
    },
    async change(interaction) {
      await interaction.reply({ content: "Choose again below." })
      await session.ask()
    },
    async screenshot(interaction) {
      await interaction.deferReply()
      try {
        const image = await takeScreenshot(interaction.options.getInteger("display") ?? 1)
        await interaction.editReply({ files: [{ attachment: image, name: "screenshot.jpg" }] })
        log("screenshot sent")
      } catch (error) {
        await interaction.editReply({ content: error.message })
      }
    },
    async stop(interaction) {
      const task = running
      task?.controller.abort()
      await approvals.denyAll(interaction.channelId)
      await interaction.reply({ content: task ? "Stopping this task." : "Nothing is running." })
    },
    async status(interaction) {
      await interaction.reply({ content: running ? `Running: ${agents[running.agent].label} in ${running.project}` : "Nothing is running." })
    },
  }

  return {
    async onMessage(message) {
      if (message.author.id === message.client.user.id) {
        if (message.channelId === config.channelId) presence.notice(message)
        return
      }
      if (stopping || message.guildId || message.author.bot || message.webhookId || message.system || message.author.id !== config.userId) return
      const prompt = message.content.trim()
      if (!prompt) return
      const { conversation } = session
      if (!conversation) return send(message.channel, { content: CHOOSE })
      if (running) await message.react("⏳").catch(() => {})
      return enqueue(message.channel, conversation, prompt)
    },
    async onInteraction(interaction) {
      if (stopping || interaction.guildId || interaction.user.id !== config.userId) return
      if (interaction.isStringSelectMenu()) return session.answer(interaction)
      if (interaction.isButton()) {
        const [action, id] = interaction.customId.split(":")
        if (action !== "allow" && action !== "deny") return session.answer(interaction)
        await interaction.deferUpdate()
        const settled = await approvals.answer(id, interaction.channelId, action === "allow")
        if (!settled) await interaction.message.edit({ components: [] }).catch(() => {})
        return
      }
      if (!interaction.isChatInputCommand()) return
      if (Object.hasOwn(commands, interaction.commandName)) return commands[interaction.commandName](interaction)
      const skill = skills.find(({ name }) => name === interaction.commandName)
      if (skill) return useSkill(interaction, skill)
    },
    status: () => ({ running: running ? 1 : 0 }),
    async stop() {
      stopping = true
      running?.controller.abort()
      await approvals.denyAll()
      await Promise.race([queue, new Promise((resolve) => setTimeout(resolve, 4000))])
    },
  }
}
