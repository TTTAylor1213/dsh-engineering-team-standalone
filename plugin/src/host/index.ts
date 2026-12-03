import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/cordis-plugin-loader'
import type {} from '@deepseek-ai/dsh-api-session-controller'
import type {} from '@deepseek-ai/dsh-config-editor'
import { principalOf, Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import z from '@deepseek-ai/schemastery'
import { SERVICE, type ModelOption, type SaveRequest } from '../remote.ts'
import type { TeamRoomDraft } from '../team.ts'
import { dshModels, TeamRooms } from './team-room.ts'
import { nativeModels } from './native.ts'
import {
  DEFAULT_POSITIONS, MEMBER_HARNESSES, removePosition, savePosition, validatePosition,
  type MemberHarness, type Position,
} from './positions.ts'

/** 职位列表使用 DSH 配置持久化，字段变更即时生效。 */
export default class PositionsService extends TypertRemoteService {
  static Config = z.object({
    positions: z.array(z.object({
      id: z.string().required(),
      name: z.string().required(),
      duty: z.string().required(),
      avatar: z.string().required(),
      harness: z.union(['lead', 'dsh', 'codex', 'claude-code']).required(),
      provider: z.string(),
      model: z.string(),
      reasoningEffort: z.string(),
      access: z.union(['read', 'write', 'full']).required(),
      approval: z.union(['ask', 'never']),
    })).default([...DEFAULT_POSITIONS]).volatile(),
  })

  static inject = ['sessionController', 'configEditor', 'workspaceRegistry', 'agents', 'approval']

  private readonly entry: Context['fiber']['entry']
  private readonly teamRooms: TeamRooms

  constructor(ctx: Context, private readonly config: { positions: { get(): Position[] } }) {
    super(ctx, SERVICE)
    // Remote 调用会重绑定 this.ctx，持久化必须使用插件启动时的配置行。
    this.entry = ctx.fiber.entry
    this.teamRooms = new TeamRooms(ctx, () => this.list())
  }

  @Remote('workspaces')
  workspaces() {
    this.requireOwner()
    return this.teamRooms.workspaces()
  }

  /** 列出工作区的群聊和当前成员。 */
  @Remote('rooms')
  rooms(workspaceId: string) {
    this.requireOwner()
    return this.teamRooms.list(workspaceId)
  }

  /** 新建群聊或保存当前群的主题与成员。 */
  @Remote('saveRoom')
  saveRoom(workspaceId: string, roomId: string | null, draft: TeamRoomDraft) {
    this.requireOwner()
    return this.teamRooms.save(workspaceId, roomId, draft)
  }

  @Remote('room')
  room(workspaceId: string, roomId: string) {
    this.requireOwner()
    return this.teamRooms.view(workspaceId, roomId)
  }

  @Remote('assignLead')
  assignLead(workspaceId: string, roomId: string, leadId: string | null) {
    this.requireOwner()
    return this.teamRooms.assign(workspaceId, roomId, leadId)
  }

  @Remote('sendTeam')
  sendTeam(workspaceId: string, roomId: string, text: string) {
    this.requireOwner()
    return this.teamRooms.send(workspaceId, roomId, text)
  }

  @Remote('stopTeam')
  async stopTeam(workspaceId: string, roomId: string) {
    this.requireOwner()
    await this.teamRooms.stop(workspaceId, roomId)
    return this.teamRooms.view(workspaceId, roomId)
  }

  /** 读取当前职位快照。 */
  @Remote('list')
  list(): Position[] {
    this.requireOwner()
    return this.config.positions.get().map(position => validatePosition(position))
  }

  /** 新建或编辑职位，返回编辑器持久化后的快照。 */
  @Remote('save')
  async save(request: SaveRequest): Promise<Position[]> {
    this.requireOwner()
    if (typeof request?.create !== 'boolean') throw new Error('请选择新建或编辑职位')
    const position = validatePosition(request.position)
    return this.edit(positions => savePosition(positions, position, request.create))
  }

  /** 删除指定职位。 */
  @Remote('removePosition')
  async removePosition(id: string): Promise<Position[]> {
    this.requireOwner()
    return this.edit(positions => removePosition(positions, id))
  }

  /** 在职位页和派发时共用各 Harness 的模型目录。 */
  @Remote('models')
  async models(harness: MemberHarness): Promise<ModelOption[]> {
    this.requireOwner()
    if (!MEMBER_HARNESSES.includes(harness)) throw new Error('Harness 无效')
    if (harness !== 'dsh') {
      // 冻结的 V0.3 编辑器按此本地选择键匹配档位。它不是一个注册的模型路由。
      return (await nativeModels(harness)).map(option => ({ ...option, provider: 'codingns-cli-' + harness }))
    }
    return dshModels(await this.ctx.sessionController.modelCatalog())
  }

  private requireOwner() {
    if (principalOf(this.ctx.invocation)) {
      throw new RemoteError('gateway/interactions-forbidden', '团队面板仅供本机所有者使用', { endpoint: SERVICE })
    }
  }

  /** 由 DSH 配置编辑器串行读取和写入插件自己的配置行。 */
  private async edit(change: (positions: readonly Position[]) => Position[]): Promise<Position[]> {
    const entry = this.entry
    const editor = this.ctx.get('configEditor')
    if (entry?.options.id !== 'dsh-engineering-team' || editor === undefined) throw new Error('当前配置无法保存职位')
    await editor.edit(entry, current => ({
      ...current,
      positions: change(Array.isArray(current.positions) ? current.positions.map(validatePosition) : DEFAULT_POSITIONS),
    }))
    return this.list()
  }
}
