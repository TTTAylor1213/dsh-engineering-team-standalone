import type { Position } from './host/positions.ts'

export interface TeamWorkspace { id: string; title: string; path: string }
export const DEFAULT_ROOM = 'default'
export const ROOM_TITLE_LIMIT = 60

export interface TeamMessage {
  id: string
  time: number
  kind: 'user' | 'member' | 'notice'
  text: string
  author?: { id: string; name: string }
}

export interface TeamRoomDraft {
  title: string
  memberIds: string[]
}

export interface TeamRoomSummary extends TeamRoomDraft {
  id: string
}

export interface TeamRoom extends TeamRoomSummary {
  leadId: string | null
  messages: TeamMessage[]
  sessions: Record<string, string>
  active: { id: string; waiting: boolean } | null
}

/** 使用职位名展示点名，同名时插入唯一代号。 */
export function mentionLabel(position: Position, positions: readonly Position[]): string {
  return positions.some(item => item.id !== position.id && (item.name === position.name || item.id === position.name))
    ? position.id
    : position.name
}

/** 长名称优先，标点或空白结束一个点名。 */
export function teamMentions(text: string, positions: readonly Position[]) {
  const names = new Map(positions.map(position => [mentionLabel(position, positions), position]))
  for (const position of positions) names.set(position.id, position)
  const tokens = [...names.keys()].sort((a, b) => b.length - a.length)
  return [...text.matchAll(/@/g)].flatMap(({ index }) => {
    const start = index + 1
    const token = tokens.find(label => text.startsWith(label, start) && /[\s@，、。！？：；（）,.:;!?()]|^$/u.test(text.charAt(start + label.length)))
    return token === undefined ? [] : [{ start: index, end: start + token.length, position: names.get(token)! }]
  })
}

/** 成员在回复里另起一行点名并附具体任务，才会叫到下一位。 */
export function memberHandoffs(text: string, positions: readonly Position[]) {
  return text.split(/\r?\n/u).flatMap(line => {
    const [mention] = teamMentions(line.trim(), positions)
    if (!mention || mention.start !== 0) return []
    const task = line.trim().slice(mention.end).replace(/^[ \t:：]+/u, '')
    return task ? [{ position: mention.position, task }] : []
  })
}
