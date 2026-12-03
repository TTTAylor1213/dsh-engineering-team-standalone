export const MEMBER_HARNESSES = ['dsh', 'codex', 'claude-code'] as const
export const BUILTIN_AVATARS = ['compass', 'code', 'check', 'document', 'terminal', 'branch', 'gear', 'layers'] as const
export const POSITION_ID = /^[a-z][a-z0-9-]{0,31}$/
export const POSITION_ACCESS = { read: 'read-only', write: 'workspace-write', full: 'danger-full-access' } as const

export type MemberHarness = typeof MEMBER_HARNESSES[number]
export type PositionAccess = keyof typeof POSITION_ACCESS

export interface Position {
  id: string
  name: string
  duty: string
  avatar: string
  harness: MemberHarness
  provider?: string
  model?: string
  reasoningEffort?: string
  access: PositionAccess
  approval?: 'ask' | 'never'
}

export const DEFAULT_POSITIONS: readonly Position[] = [
  {
    id: 'lead', name: '项目负责人', avatar: 'builtin:compass', harness: 'dsh', access: 'read',
    duty: '理解需求、拆分任务、按职位派活并汇总结果。由开发成员实施代码改动。',
  },
  {
    id: 'dev', name: '开发', avatar: 'builtin:code', harness: 'codex', access: 'write',
    duty: '分析、实现和自测。交付时说明改动文件、复现步骤和验证结果。',
  },
  {
    id: 'review', name: '审查', avatar: 'builtin:check', harness: 'claude-code', access: 'write',
    duty: '根据原始需求和自己的用例独立重编并验证。验证文件只写入 .review/，被审代码保持原样。',
  },
]

/** 检查头像格式和解码后的大小，图片只采用可安全显示的栅格格式。 */
function validAvatar(value: string): boolean {
  if (BUILTIN_AVATARS.some(key => value === 'builtin:' + key)) return true
  const data = /^data:image\/(?:png|webp|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value)?.[1]
  if (data === undefined || data.length % 4 !== 0) return false
  const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0
  return data.length * 3 / 4 - padding <= 32 * 1024
}

/** 验证来自 Client 的职位并返回可写入配置的字段。 */
export function validatePosition(input: unknown): Position {
  if (typeof input !== 'object' || input === null) throw new Error('职位数据无效')
  const { id, name, duty, avatar, access, approval, provider, model, reasoningEffort } = input as Record<string, unknown>
  const storedHarness = (input as Record<string, unknown>).harness
  // V0.1 的占位负责人现在可作为普通 DSH 职位配置。
  const harness = storedHarness === 'lead' && id === 'lead' ? 'dsh' : storedHarness
  if (typeof id !== 'string' || !POSITION_ID.test(id)) throw new Error('职位代号须以小写字母开头，最多 32 位')
  if (typeof name !== 'string' || !name.trim() || [...name.trim()].length > 12) throw new Error('职位名须为 1–12 个字符')
  if (typeof duty !== 'string' || [...duty].length > 2000) throw new Error('职责最多 2000 个字符')
  if (typeof avatar !== 'string' || !validAvatar(avatar)) throw new Error('请选择内置头像或不超过 32 KB 的 PNG、WebP、JPEG 图片')
  if (harness !== 'dsh' && harness !== 'codex' && harness !== 'claude-code') throw new Error('Harness 无效')
  if (access !== 'read' && access !== 'write' && access !== 'full') throw new Error('权限无效')
  if (approval !== undefined && approval !== 'ask' && approval !== 'never') throw new Error('审批方式无效')
  if (provider !== undefined && (typeof provider !== 'string' || harness !== 'dsh')) throw new Error('仅 DSH 职位接受 provider')
  if (model !== undefined && typeof model !== 'string') throw new Error('模型无效')
  if (reasoningEffort !== undefined && (typeof reasoningEffort !== 'string' || !reasoningEffort.trim() || reasoningEffort.length > 64)) {
    throw new Error('思考强度无效')
  }

  return {
    id, name: name.trim(), duty, avatar, harness, access,
    ...(approval ? { approval } : {}),
    ...(provider ? { provider } : {}),
    ...(model ? { model } : {}),
    ...(reasoningEffort ? { reasoningEffort } : {}),
  }
}

/** 新建时拒绝重复代号，编辑时要求原职位仍存在。 */
export function savePosition(positions: readonly Position[], position: Position, create: boolean): Position[] {
  const index = positions.findIndex(item => item.id === position.id)
  if (create) {
    if (index >= 0) throw new Error('职位代号已存在')
    return [...positions, position]
  }
  if (index < 0) throw new Error('职位已不存在')
  return positions.map((item, current) => current === index ? position : item)
}

/** 负责人是群聊的指派，名册里的职位均可删除。 */
export function removePosition(positions: readonly Position[], id: string): Position[] {
  return positions.filter(position => position.id !== id)
}

/** 回放 V0.1 的历史消息时折叠其中的派活参数。 */
export function matchPositionText(text: string, from: number) {
  const tokens = /(@[^\r\n]{1,48})\n<position id="[a-z][a-z0-9-]{0,31}">\n[\s\S]*?\n<\/position>(?:\n<position-roster>\n[\s\S]*?\n<\/position-roster>)?\n/gu
  tokens.lastIndex = from
  const match = tokens.exec(text)
  if (match === null) return
  return {
    id: 'text' as const,
    start: match.index,
    end: match.index + match[0].length,
    data: { text: match[0], display: match[1] },
  }
}
