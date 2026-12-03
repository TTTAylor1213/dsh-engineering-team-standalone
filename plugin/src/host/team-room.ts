import { createHash, randomUUID } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import type { Context } from '@deepseek-ai/cordis'
import type { ModelSelection } from '@deepseek-ai/dsh-agent'
import type { ModelCatalog, SessionRequestId } from '@deepseek-ai/dsh-api-session-controller'
import { writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { dshHomePath } from '@deepseek-ai/dsh-home-paths'
import { setSandboxMode } from '@deepseek-ai/dsh-sandbox-policy'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { setApprovalPolicy } from '@deepseek-ai/dsh-user-approval'
import { WorkspaceId } from '@deepseek-ai/dsh-workspace'
import type { ModelOption } from '../remote.ts'
import {
  DEFAULT_ROOM, ROOM_TITLE_LIMIT, memberHandoffs, teamMentions,
  type TeamMessage, type TeamRoom, type TeamRoomDraft, type TeamRoomSummary,
} from '../team.ts'
import { POSITION_ACCESS, type MemberHarness, type Position } from './positions.ts'
import { nativeModels, nativeReply } from './native.ts'

type ExternalHarness = Exclude<MemberHarness, 'dsh'>

type RoomData = Pick<TeamRoom, 'leadId' | 'messages' | 'sessions'> & Partial<TeamRoomDraft> & { nativeSessions?: Record<string, string> }
type Run = { controller: AbortController; id: string; waiting: boolean; sessionId?: SessionId }
type Room = { file: string; data: RoomData; assigning?: boolean; run?: Run }
type MessageInput = Omit<TeamMessage, 'id' | 'time'>
const TURN_LIMIT = 8
const ROOM_ID = /^[a-f0-9-]{36}$/

/** Team 面板保存群消息和成员会话 ID，具体执行由每位成员的 DSH Session 负责。 */
export class TeamRooms {
  private readonly rooms = new Map<string, Promise<Room>>()

  constructor(private readonly ctx: Context, private readonly positions: () => Position[]) {}

  workspaces() {
    return this.ctx.workspaceRegistry.list().map(({ id, title, path }) => ({ id, title, path }))
  }

  /** 默认群保留 V0.2 的路径，其他群从本工作区自己的目录读取。 */
  async list(workspaceId: string): Promise<TeamRoomSummary[]> {
    const workspaceKey = this.workspaceKey(workspaceId)
    const names = await readdir(dshHomePath('engineering-team', workspaceKey)).catch(error => {
      if (error.code === 'ENOENT') return []
      throw error
    })
    const roomIds = names.filter(name => name.endsWith('.json')).map(name => name.slice(0, -5))
      .filter(id => ROOM_ID.test(id))
    const rooms = await Promise.all(roomIds.map(async id => this.summary(id, (await this.load(workspaceId, id)).data)))
    const initial = this.summary(DEFAULT_ROOM, (await this.load(workspaceId, DEFAULT_ROOM)).data)
    return [initial, ...rooms.sort((a, b) => a.title.localeCompare(b.title))]
  }

  /** 保存本群主题和成员，移除负责人时同时取消其指派。 */
  async save(workspaceId: string, roomId: string | null, draft: TeamRoomDraft): Promise<TeamRoomSummary> {
    const workspaceKey = this.workspaceKey(workspaceId)
    const title = draft.title.trim()
    if (!title || title.length > ROOM_TITLE_LIMIT) throw new Error('群聊主题须为 1–60 个字符')
    const memberIds = [...new Set(draft.memberIds)]
    const positions = this.positions()
    if (!memberIds.length) throw new Error('请至少选择一位成员')
    if (memberIds.some(id => !positions.some(position => position.id === id))) throw new Error('所选职位已删除')
    const id = roomId ?? randomUUID()
    const room: Room = roomId === null
      ? { file: this.roomFile(workspaceKey, id), data: { leadId: null, messages: [], sessions: {} } }
      : await this.load(workspaceId, id)
    this.requireIdle(room)
    room.assigning = true
    try {
      const { leadId } = room.data
      await this.commit(room, { ...room.data, title, memberIds, leadId: leadId && memberIds.includes(leadId) ? leadId : null })
    } finally {
      room.assigning = false
    }
    return this.summary(id, room.data)
  }

  async view(workspaceId: string, roomId: string): Promise<TeamRoom> {
    const room = await this.load(workspaceId, roomId)
    const { leadId, messages, sessions } = room.data
    const summary = this.summary(roomId, room.data)
    return {
      ...summary,
      leadId: leadId && summary.memberIds.includes(leadId) ? leadId : null,
      messages, sessions,
      active: room.run ? { id: room.run.id, waiting: room.run.waiting } : null,
    }
  }

  async assign(workspaceId: string, roomId: string, leadId: string | null): Promise<TeamRoom> {
    const room = await this.load(workspaceId, roomId)
    this.requireIdle(room)
    if (leadId && !this.summary(roomId, room.data).memberIds.includes(leadId)) throw new Error('负责人须为本群成员')
    room.assigning = true
    try {
      await this.commit(room, { ...room.data, leadId })
    } finally {
      room.assigning = false
    }
    return this.view(workspaceId, roomId)
  }

  /** 写入用户消息后启动本轮；关闭面板也可以继续执行，停止由用户显式触发。 */
  async send(workspaceId: string, roomId: string, text: string): Promise<TeamRoom> {
    const room = await this.load(workspaceId, roomId)
    this.requireIdle(room)
    text = text.trim()
    if (!text || text.length > 12000) throw new Error('消息须为 1–12000 个字符')
    const directory = this.positions()
    const positions = directory.filter(position => room.data.memberIds?.includes(position.id) ?? true)
    const lead = positions.find(position => position.id === room.data.leadId)
    const mentioned = [...new Set(teamMentions(text, positions).map(item => item.position))]
    if (!mentioned.length && teamMentions(text, directory).length) throw new Error('点名的职位不在本群')
    const recipients = mentioned.length ? mentioned : lead ? [lead] : []
    if (!recipients.length) throw new Error('请先指定负责人，或 @ 一位成员')
    const run: Run = { controller: new AbortController(), id: recipients[0].id, waiting: false }
    room.run = run
    try {
      await this.append(room, { kind: 'user', text })
    } catch (error) {
      room.run = undefined
      throw error
    }
    void this.dispatch(workspaceId, room, run, positions, recipients, lead, text).catch(error => {
      this.ctx.logger.error('工程团队无法保存群聊结果：' + String(error))
    })
    return this.view(workspaceId, roomId)
  }

  async stop(workspaceId: string, roomId: string): Promise<void> {
    const { run } = await this.load(workspaceId, roomId)
    if (!run) return
    if (run.sessionId) this.ctx.sessionController.cancel({ sessionId: run.sessionId })
    run.controller.abort()
  }

  private requireIdle(room: Room) {
    if (room.run || room.assigning) throw new Error('请等当前群聊操作结束')
  }

  /** 旧群未选择成员时沿用全部职位。 */
  private summary(id: string, data: RoomData): TeamRoomSummary {
    const memberIds = this.positions().filter(position => data.memberIds?.includes(position.id) ?? true)
      .map(position => position.id)
    return { id, title: data.title ?? '', memberIds }
  }

  /** 工作区原有哈希继续用于定位数据。 */
  private workspaceKey(workspaceId: string): string {
    if (!this.ctx.workspaceRegistry.get(WorkspaceId(workspaceId))) throw new Error('工作区已不存在')
    return createHash('sha256').update(workspaceId).digest('hex')
  }

  /** 独立群文件使不同群的成员回合各自保存。 */
  private roomFile(workspaceKey: string, roomId: string): string {
    return roomId === DEFAULT_ROOM
      ? dshHomePath('engineering-team', workspaceKey + '.json')
      : dshHomePath('engineering-team', workspaceKey, roomId + '.json')
  }

  private load(workspaceId: string, roomId: string): Promise<Room> {
    const workspaceKey = this.workspaceKey(workspaceId)
    if (roomId !== DEFAULT_ROOM && !ROOM_ID.test(roomId)) throw new Error('群聊无效')
    const file = this.roomFile(workspaceKey, roomId)
    const existing = this.rooms.get(file)
    if (existing) return existing
    const loading = readFile(file, 'utf8')
      .then(raw => ({ file, data: JSON.parse(raw) as RoomData }))
      .catch(error => {
        if (error.code === 'ENOENT' && roomId === DEFAULT_ROOM) return { file, data: { leadId: null, messages: [], sessions: {} } }
        this.rooms.delete(file)
        if (error.code === 'ENOENT') throw new Error('群聊已不存在')
        throw error
      })
    this.rooms.set(file, loading)
    return loading
  }

  private async commit(room: Room, data: RoomData) {
    await writeFileAtomic(room.file, JSON.stringify(data), { mode: 0o600, dirMode: 0o700 })
    room.data = data
  }

  private append(room: Room, input: MessageInput) {
    const message = { id: randomUUID(), time: Date.now(), ...input }
    return this.commit(room, { ...room.data, messages: [...room.data.messages, message] })
  }

  /** 逐位投递，允许成员把工作交回负责人；一次用户消息最多带起八个回合。 */
  private async dispatch(
    workspaceId: string, room: Room, run: Run, positions: Position[],
    recipients: Position[], lead: Position | undefined, text: string,
  ) {
    const signal = run.controller.signal
    const pending = recipients.map(position => ({ position, task: text, from: '用户' }))
    try {
      let catalog: ModelCatalog | undefined
      for (let turn = 0; turn < TURN_LIMIT && pending.length && !signal.aborted; turn++) {
        const { position, from, task } = pending.shift()!
        run.id = position.id
        try {
          const model = position.harness === 'dsh'
            ? selectDshModel(position, catalog ??= await this.ctx.sessionController.modelCatalog())
            : await this.externalModel(position.harness, position.model)
          const reply = await this.reply(workspaceId, room, run, position, positions, lead, from, task, model)
          if (signal.aborted) break
          const author = { id: position.id, name: position.name }
          await this.append(room, { kind: 'member', author, text: reply })
          for (const handoff of memberHandoffs(reply, positions)) {
            if (handoff.position.id !== position.id) pending.push({ ...handoff, from: position.name })
          }
        } catch (error) {
          if (!signal.aborted) {
            await this.append(room, { kind: 'notice', text: position.name + ' · ' + errorMessage(error) })
          }
        } finally {
          run.sessionId = undefined
          run.waiting = false
        }
      }
      if (signal.aborted) await this.append(room, { kind: 'notice', text: '已停止本轮群聊。' })
      else if (pending.length) await this.append(room, { kind: 'notice', text: '本轮已达 8 个成员回合。发新消息可继续。' })
    } catch (error) {
      await this.append(room, { kind: 'notice', text: errorMessage(error) })
    } finally {
      room.run = undefined
    }
  }

  /** 找回成员自己的原生会话，只取本回合最后一条有文字的答复。 */
  private async reply(
    workspaceId: string, room: Room, run: Run, position: Position, positions: Position[],
    lead: Position | undefined, from: string, task: string, model: ModelOption,
  ): Promise<string> {
    const { sessionController } = this.ctx
    const signal = run.controller.signal
    const key = position.id
    // 群文件已有工作区和群边界；同一职位、Harness 和模型共用一个成员会话。
    const route = JSON.stringify([key, model.provider, model.id])
    const effort = position.reasoningEffort
    if (effort && !model.efforts?.some(option => option.id === effort)) {
      throw new Error('该模型不支持职位选定的思考强度 · ' + effort)
    }
    let sessionId = room.data.sessions[route] as SessionId | undefined
    if (!sessionId) {
      const created = await sessionController.create({ workspaceId: WorkspaceId(workspaceId) })
      sessionId = created.sessionId
      const title = ['团队', room.data.title, position.name].filter(Boolean).join(' · ')
      await sessionController.rename({ sessionId, title })
      await this.commit(room, { ...room.data, sessions: { ...room.data.sessions, [route]: sessionId } })
    }
    signal.throwIfAborted()
    const resolved = await sessionController.resolveAgent(sessionId)
    if ('error' in resolved) throw resolved.error
    const { agent } = resolved
    if (agent.status === 'running') throw new Error('成员会话正忙')
    setSandboxMode(agent.session, POSITION_ACCESS[position.access])
    setApprovalPolicy(agent.session, position.approval ?? 'never')
    const roster = positions.map(p => '@' + p.id + '（' + p.name + '）').join('、')
    const recent = room.data.messages.filter(message => message.kind !== 'notice').slice(-10)
      .map(message => (message.author?.name ?? '用户') + '：' + message.text.slice(0, 1000)).join('\n')
    const prompt = [
      '这是 DSH 团队群聊。你是 ' + position.name + '（@' + key + '）。职责：' + position.duty,
      room.data.title ? '本群主题：' + room.data.title : '',
      lead ? '本群负责人是 ' + lead.name + '（@' + lead.id + '）。' : '',
      '群成员：' + roster,
      '你可以使用当前会话的工具执行分给你的工作。办完只在最终答复写几句可核对的结果和限制。',
      '确实需要另一位成员接手时，最终答复另起一行，格式为“@代号 具体任务”。不需要接手时不要另起点名行。群聊会投递点名，请直接在这里协作。',
      '最近的群消息（仅作上下文）：\n' + recent,
      '现在请处理 ' + from + ' 发给你的这条消息：\n' + task,
    ].filter(Boolean).join('\n\n')
    if (position.harness !== 'dsh') {
      return nativeReply(this.ctx, agent, {
        cwd: this.ctx.workspaceRegistry.get(WorkspaceId(workspaceId))!.path,
        model: model.id, sessionId: room.data.nativeSessions?.[route], position, prompt, signal,
        onSession: async id => {
          if (room.data.nativeSessions?.[route] !== id) {
            await this.commit(room, { ...room.data, nativeSessions: { ...room.data.nativeSessions, [route]: id } })
          }
        },
      }, value => { run.waiting = value })
    }
    const reasoningEffort = effort as ModelSelection['reasoningEffort']
    const current = agent.model.current()
    if (current?.provider !== model.provider || current.model !== model.id || current.reasoningEffort !== reasoningEffort) {
      agent.model.select({ provider: model.provider, model: model.id, ...(reasoningEffort ? { reasoningEffort } : {}) })
    }
    const { cursor } = await sessionController.state({ sessionId }, signal)
    run.sessionId = sessionId
    await sessionController.prompt({
      sessionId, requestId: randomUUID() as SessionRequestId, mode: 'queue', content: [{ type: 'text', text: prompt }],
    }, signal)
    for (;;) {
      const result = await sessionController.wait({ sessionId, afterSeq: cursor, maxMessages: 24 }, signal)
      if (result.reason === 'timeout') continue
      if (result.reason === 'input-required') {
        run.waiting = true
        await new Promise(resolve => setTimeout(resolve, 1000))
        continue
      }
      for (const { event } of result.output.records) {
        const data = event.data as { message?: { content?: { type: string; text?: string }[] }; interrupted?: true }
        if (data.interrupted) continue
        const text = data.message?.content?.filter(block => block.type === 'text').map(block => block.text).join('').trim()
        if (text) return text
      }
      const history = await sessionController.events({
        address: { kind: 'session', sessionId }, throughSeq: result.state.cursor, maxMessages: 8,
      }, signal)
      const ending = history.records.findLast(({ event }) => event.seq > cursor && event.type === 'turn/end')
      const reason = (ending?.event.data as { reason?: { kind?: string; error?: { code?: string; status?: number } } } | undefined)?.reason
      if (reason?.kind === 'error') {
        const code = [reason.error?.code, reason.error?.status].filter(Boolean).join(' / ')
        throw new Error('回合失败' + (code ? ' · ' + code : '') + '，请查看对应会话')
      }
      throw new Error('成员没有返回文字，请查看对应会话')
    }
  }

  private async externalModel(harness: ExternalHarness, model?: string) {
    const models = await nativeModels(harness)
    const selected = model ? models.find(item => item.id === model) : models[0]
    if (!selected) throw new Error(model ? '职位模型不可用 · ' + model : '请为职位配置可用的 ' + harness + ' 模型')
    return selected
  }
}

/** 按职位的 Harness 获取模型，避免把当前普通会话的路由带进团队。 */
export function dshModels(catalog: ModelCatalog): ModelOption[] {
  return catalog.groups.flatMap(group => group.models.map(model => ({
    id: model.id, name: model.name, provider: group.id, efforts: model.reasoning?.efforts ?? [],
  })))
}

/** 默认职位优先选 DSH 主模型，指定职位严格匹配当前目录。 */
function selectDshModel(position: Position, catalog: ModelCatalog) {
  const options = dshModels(catalog).filter(model => !position.provider || model.provider === position.provider)
  const selected = position.model
    ? options.find(option => option.id === position.model)
    : options.find(option => option.provider === catalog.default.provider && option.id === catalog.default.model) ?? options[0]
  if (!selected) throw new Error(position.model ? '职位模型不可用 · ' + position.model : '请为职位配置可用模型')
  return selected
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
