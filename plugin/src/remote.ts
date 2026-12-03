import type { InvocationDescriptor, RemoteResult, TypertRemoteContribution } from '@deepseek-ai/dsh-typert-protocol/types'
import { z } from 'zod'
import type { MemberHarness, Position } from './host/positions.ts'
import type { TeamRoom, TeamRoomDraft, TeamRoomSummary, TeamWorkspace } from './team.ts'

export const SERVICE = 'engineeringTeamPositions'
export interface ModelOption {
  id: string
  name: string
  provider: string
  efforts?: readonly { id: string; name: string }[]
}
export interface SaveRequest { position: Position; create: boolean }
export interface PositionsRemote {
  list(): Promise<RemoteResult<Position[]>>
  save(request: SaveRequest): Promise<RemoteResult<Position[]>>
  removePosition(id: string): Promise<RemoteResult<Position[]>>
  models(harness: MemberHarness): Promise<RemoteResult<ModelOption[]>>
  workspaces(): Promise<RemoteResult<TeamWorkspace[]>>
  rooms(workspaceId: string): Promise<RemoteResult<TeamRoomSummary[]>>
  room(workspaceId: string, roomId: string): Promise<RemoteResult<TeamRoom>>
  saveRoom(workspaceId: string, roomId: string | null, draft: TeamRoomDraft): Promise<RemoteResult<TeamRoomSummary>>
  assignLead(workspaceId: string, roomId: string, leadId: string | null): Promise<RemoteResult<TeamRoom>>
  sendTeam(workspaceId: string, roomId: string, text: string): Promise<RemoteResult<TeamRoom>>
  stopTeam(workspaceId: string, roomId: string): Promise<RemoteResult<TeamRoom>>
}

const roomAddress = { workspaceId: z.string(), roomId: z.string() }

/** Client 按 rc.5 的严格参数约定发送，Host 再校验职位业务规则。 */
function descriptor(method: keyof PositionsRemote, inputs: Record<string, z.ZodType>): InvocationDescriptor {
  return {
    id: '@local/dsh-engineering-team#' + SERVICE + '/' + method,
    service: SERVICE, namespace: SERVICE, method, invocation: { kind: 'direct' },
    parameters: Object.entries(inputs).map(([name, schema]) => ({
      name, wire: name, source: 'json',
      codec: { mode: 'strict', typeSymbol: SERVICE + '/' + method + '/' + name, create: () => schema },
    })),
    result: { mode: 'src-json' },
  }
}

export const contribution: TypertRemoteContribution = {
  package: '@local/dsh-engineering-team',
  descriptors: [
    descriptor('list', {}),
    descriptor('save', { request: z.strictObject({ create: z.boolean(), position: z.record(z.string(), z.json()) }) }),
    descriptor('removePosition', { id: z.string() }),
    descriptor('models', { harness: z.enum(['dsh', 'codex', 'claude-code']) }),
    descriptor('workspaces', {}),
    descriptor('rooms', { workspaceId: z.string() }),
    descriptor('room', roomAddress),
    descriptor('saveRoom', {
      ...roomAddress, roomId: z.string().nullable(),
      draft: z.strictObject({ title: z.string(), memberIds: z.array(z.string()) }),
    }),
    descriptor('assignLead', { ...roomAddress, leadId: z.string().nullable() }),
    descriptor('sendTeam', { ...roomAddress, text: z.string() }),
    descriptor('stopTeam', roomAddress),
  ],
}
