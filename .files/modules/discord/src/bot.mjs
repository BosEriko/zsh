import { replyMessages } from "./text.mjs"

const quiet = { parse: [] }

export function createBot({ config, store, agents, projects, memoryPath, approvals, mcp, takeScreenshot, mask, log }) {
  const running = new Map()
  const queues = new Map()
  let stopping = false

  const permitted = (userId, channel) => userId === config.userId && Boolean(channel)
    && (channel.id === config.channelId || (channel.isThread?.() && channel.parentId === config.channelId))
  const send = (channel, body) => channel.send({ ...body, allowedMentions: quiet })
  const defaultProject = () => projects().find(({ name }) => name === store.lastProject) ?? projects()[0]

  async function work(thread, prompt) {
    const saved = store.thread(thread.id)
    if (!saved || stopping) return
    const controller = new AbortController()
    running.set(thread.id, { controller, agent: saved.agent, project: saved.project })
    const typing = () => thread.sendTyping().catch(() => {})
    typing()
    const timer = setInterval(typing, 8000)
    let bridge
    try {
      const project = projects().find(({ name }) => name === saved.project)
      if (!project) throw new Error("This project is no longer available.")
      if (saved.agent === "claude") bridge = await mcp.open(thread, project.path)
      log(`start ${saved.agent}`)
      const result = await agents[saved.agent].run({
        prompt,
        session: saved.session,
        cwd: project.path,
        memory: memoryPath(project.path),
        signal: controller.signal,
        mcpConfig: bridge?.path,
      })
      store.setThread(thread.id, { session: result.session })
      for (const message of replyMessages(mask(result.text))) await send(thread, message)
      log(`done ${saved.agent}`)
    } catch (error) {
      if (error.session) store.setThread(thread.id, { session: error.session })
      log(`${controller.signal.aborted ? "stopped" : "failed"} ${saved.agent}`)
      const [message] = replyMessages(mask(controller.signal.aborted ? "Stopped." : `**Failed.** ${error.message}`))
      await send(thread, message).catch(() => {})
    } finally {
      clearInterval(timer)
      await approvals.denyAll(thread.id)
      await bridge?.close()
      running.delete(thread.id)
    }
  }

  function enqueue(thread, prompt) {
    const next = (queues.get(thread.id) ?? Promise.resolve()).then(() => work(thread, prompt)).catch(() => log("task error"))
    queues.set(thread.id, next)
    next.finally(() => queues.get(thread.id) === next && queues.delete(thread.id))
    return next
  }

  async function stopThread(id) {
    const task = running.get(id)
    task?.controller.abort()
    await approvals.denyAll(id)
    return Boolean(task)
  }

  const title = (prompt) => mask(prompt).replace(/\s+/g, " ").trim().slice(0, 90) || "New task"

  const commands = {
    async new(interaction) {
      const agent = interaction.options.getString("agent", true)
      const project = projects().find(({ name }) => name === interaction.options.getString("project", true))
      const prompt = interaction.options.getString("prompt", true)
      if (!Object.hasOwn(agents, agent) || !project) return interaction.reply({ content: "Choose an agent and project from the list.", flags: 64 })
      if (interaction.channel.isThread()) return interaction.reply({ content: "Use this in the main channel.", flags: 64 })
      await interaction.reply({ content: `**${agents[agent].label}** in **${project.name}**\n${mask(prompt).slice(0, 1500)}`, allowedMentions: quiet })
      const thread = await (await interaction.fetchReply()).startThread({ name: title(prompt) })
      store.lastProject = project.name
      store.setThread(thread.id, { agent, project: project.name })
      enqueue(thread, prompt)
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
      const stopped = await stopThread(interaction.channel.id)
      await interaction.reply({ content: stopped ? "Stopping this task." : "Nothing is running in this thread.", flags: 64 })
    },
    async status(interaction) {
      const lines = [...running].map(([id, task]) => `<#${id}>: ${agents[task.agent].label} in ${task.project}`)
      await interaction.reply({ content: lines.join("\n") || "Nothing is running.", flags: 64 })
    },
  }

  return {
    async onMessage(message) {
      if (stopping || message.author.bot || message.webhookId || message.system || !permitted(message.author.id, message.channel)) return
      const prompt = message.content.trim()
      if (!prompt) return
      if (message.channel.isThread()) {
        if (!store.thread(message.channel.id)) return
        if (running.has(message.channel.id)) await message.react("⏳").catch(() => {})
        return enqueue(message.channel, prompt)
      }
      const project = defaultProject()
      if (!project) return send(message.channel, { content: "No project is registered." })
      const thread = await message.startThread({ name: title(prompt) })
      store.setThread(thread.id, { agent: "claude", project: project.name })
      await send(thread, { content: `**${agents.claude.label}** in **${project.name}**` })
      return enqueue(thread, prompt)
    },
    async onInteraction(interaction) {
      if (stopping || !permitted(interaction.user.id, interaction.channel)) return
      if (interaction.isButton()) {
        const [action, id] = interaction.customId.split(":")
        if (action !== "allow" && action !== "deny") return
        await interaction.deferUpdate()
        const settled = await approvals.answer(id, interaction.channel.id, action === "allow")
        if (!settled) await interaction.message.edit({ components: [] }).catch(() => {})
        return
      }
      if (interaction.isAutocomplete()) {
        const typed = interaction.options.getFocused().toLowerCase()
        return interaction.respond(projects().filter(({ name }) => name.toLowerCase().includes(typed)).slice(0, 25).map(({ name }) => ({ name, value: name })))
      }
      if (interaction.isChatInputCommand() && Object.hasOwn(commands, interaction.commandName)) return commands[interaction.commandName](interaction)
    },
    status: () => ({ running: running.size }),
    async stop() {
      stopping = true
      await Promise.all([...running.keys()].map(stopThread))
      await Promise.race([Promise.all(queues.values()), new Promise((resolve) => setTimeout(resolve, 4000))])
    },
  }
}
