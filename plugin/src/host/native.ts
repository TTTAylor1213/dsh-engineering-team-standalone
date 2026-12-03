import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { createAssistantMessage, createToolResultMessage, createUserMessage, ToolCallId } from '@deepseek-ai/dsh-llm'
import type { TurnEndReason } from '@deepseek-ai/dsh-session'
import type { Position } from './positions.ts'
import { codexModels, runCodex } from './codex.ts'
import { claudeModels, runClaude } from './claude.ts'

export interface NativeTurn {
  cwd: string
  sessionId?: string
  prompt: string
  position: Position
  model: string
  signal: AbortSignal
  onSession(id: string): Promise<void>
  approve(title: string, detail: string): Promise<boolean>
  onTool(id: string, name: string, args: string, result: string, failed: boolean): void
}

/** 另一端提供真实目录；不向 DSH 的公共模型列表注册 provider。 */
export function nativeModels(harness: 'codex' | 'claude-code', cwd?: string) {
  return harness === 'codex' ? codexModels(cwd) : claudeModels(cwd)
}

/** 群成员有自己的 DSH 记录，原生 CLI 负责执行，审批归属于该成员的开放回合。 */
export async function nativeReply(ctx: Context, agent: Agent, input: Omit<NativeTurn, 'onTool' | 'approve'>,
  waiting: (value: boolean) => void): Promise<string> {
  const { session } = agent
  const turn = ctx.agents.turnBoundaryOf(session).lastTurn + 1
  const step = 1
  const source = { provider: input.position.harness, model: input.model }
  session.append('turn/start', { turn })
  session.append('step/start', { turn, step })
  session.append('user/message', createUserMessage({ content: [{ type: 'text', text: input.prompt }], source: { kind: 'user' } }), { surfaceOp: 'append' })
  let reason: TurnEndReason = { kind: 'completed' }
  try {
    const run = input.position.harness === 'codex' ? runCodex : runClaude
    const text = await run({
      ...input,
      async approve(toolName, detail) {
        waiting(true)
        try {
          return await ctx.approval.request({ agent, toolName, reason: detail, signal: input.signal }) === 'allowed-once'
        } finally { waiting(false) }
      },
      onTool(id, name, args, result, failed) {
        const callId = ToolCallId(id)
        // DSH 冷启动按同一 ID 和参数核对声明、调用、结果。
        session.append([
          ['assistant/message', { turn, step, stream: [], message: createAssistantMessage({ source,
            content: [{ type: 'tool-call', id: callId, name, arguments: args }] }) }, { surfaceOp: 'append' }],
          ['tool/call', { turn, step, callId, name, arguments: args }],
          ['tool/result', { turn, step, message: createToolResultMessage({
            callId, content: [{ type: 'text', text: result }], isError: failed,
          }) }, { surfaceOp: 'append' }],
        ])
      },
    })
    input.signal.throwIfAborted()
    session.append('assistant/message', { turn, step, stream: [],
      message: createAssistantMessage({ source, content: [{ type: 'text', text }] }) }, { surfaceOp: 'append' })
    return text
  } catch (error) {
    reason = input.signal.aborted ? { kind: 'aborted', reason: { kind: 'user' } }
      : { kind: 'error', error: { code: 'UNKNOWN', message: error instanceof Error ? error.message : String(error) } }
    throw error
  } finally {
    session.append('step/end', { turn, step })
    session.append('turn/end', { turn, reason })
  }
}
