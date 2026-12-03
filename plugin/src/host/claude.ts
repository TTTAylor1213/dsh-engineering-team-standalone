import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, isAbsolute, join } from 'node:path'
import { createInterface } from 'node:readline'
import type { ModelOption } from '../remote.ts'
import type { NativeTurn } from './native.ts'

interface CliModel {
  value: string
  displayName: string
  supportedEffortLevels?: string[]
}

interface Block {
  type: string
  id: string
  name: string
  input: unknown
  tool_use_id: string
  content: unknown
  is_error?: boolean
}

interface CliMessage {
  type: string
  subtype?: string
  session_id?: string
  is_error?: boolean
  errors?: string[]
  result?: string
  request_id?: string
  request?: { subtype: string; tool_name: string; input: unknown; title?: string }
  response?: { subtype: string; request_id: string; error?: string; response?: { models: CliModel[] } }
  message?: { content: Block[] | string }
}

/** 只从绝对 PATH 目录及 Claude 官方安装入口查找，避免运行工作区中的同名程序。 */
function executable(): string {
  const name = process.platform === 'win32' ? 'claude.exe' : 'claude'
  const dirs = (process.env.PATH ?? '').split(delimiter).filter(dir => isAbsolute(dir))
  dirs.push(join(homedir(), '.local', 'bin'))
  const path = dirs.map(dir => join(dir, name)).find(file => existsSync(file))
  if (!path) throw new Error('未找到 Claude Code，请将原生 claude 程序所在目录加入 DSH Desktop 的 PATH。')
  return path
}

type Send = (message: unknown) => void

/** 与单个 CLI 进程交换原生 JSON 行；收到结果后关闭输入，等 CLI 完成会话持久化。 */
async function exchange<T>(cwd: string | undefined, args: string[], signal: AbortSignal | undefined,
  receive: (message: CliMessage, send: Send) => Promise<T | undefined>): Promise<T> {
  signal?.throwIfAborted()
  const child = spawn(executable(), ['-p', '--verbose', '--input-format', 'stream-json',
    '--output-format', 'stream-json', ...args], { cwd, windowsHide: true, stdio: 'pipe' })
  let stderr = ''
  let failure: Error | undefined
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => { stderr += chunk })
  child.stdin.on('error', (error: Error) => { failure = error })
  child.once('error', error => { failure = error })
  const closed = new Promise<number | null>(resolve => child.once('close', resolve))
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })
  const send: Send = message => {
    if (child.stdin.writable) child.stdin.write(JSON.stringify(message) + '\n')
  }
  const stop = () => {
    send({ type: 'control_request', request_id: 'stop', request: { subtype: 'interrupt' } })
    child.stdin.end()
  }
  signal?.addEventListener('abort', stop, { once: true })
  let value: T | undefined
  try {
    send({ type: 'control_request', request_id: 'init', request: { subtype: 'initialize' } })
    for await (const line of lines) {
      if (!line.trim() || signal?.aborted || value !== undefined) continue
      const message: CliMessage = JSON.parse(line)
      if (message.type === 'control_response' && message.response?.subtype === 'error') {
        throw new Error(message.response.error)
      }
      if (message.type === 'result' && (message.is_error || message.subtype !== 'success')) {
        throw new Error(message.errors?.join('\n') || message.result || stderr.trim() || message.subtype)
      }
      value = await receive(message, send)
      if (value !== undefined) child.stdin.end()
    }
    const code = await closed
    signal?.throwIfAborted()
    if (code !== 0 || value === undefined) {
      throw new Error(stderr.trim() || failure?.message || `Claude Code 未返回结果（退出码 ${code}）`)
    }
    return value
  } finally {
    signal?.removeEventListener('abort', stop)
    if (child.exitCode === null && child.signalCode === null) child.kill()
    await closed
  }
}

/** 初始化本机 Claude Code 读取原生选择器，不发送模型回合。 */
export function claudeModels(cwd?: string): Promise<ModelOption[]> {
  return exchange(cwd, ['--no-session-persistence', '--strict-mcp-config', '--tools', '',
    '--settings', '{"disableAllHooks":true}'], undefined, async message => {
    if (message.response?.request_id !== 'init') return
    const models = message.response.response?.models
    if (!Array.isArray(models)) throw new Error('Claude Code 初始化回包缺少 models')
    return models.map(model => ({
      id: model.value, name: model.displayName, provider: 'claude-code',
      efforts: model.supportedEffortLevels?.map(id => ({ id, name: id })),
    }))
  })
}

/** 按职位开放原生工具。Windows 没有可用于任意 shell 命令的 Claude 文件沙箱。 */
function turnArgs({ position, model, sessionId }: NativeTurn): string[] {
  const args: string[] = []
  if (model) args.push('--model', model)
  if (sessionId) args.push('--resume', sessionId)
  if (position.reasoningEffort) args.push('--effort', position.reasoningEffort)
  if (position.access !== 'full') {
    const tools = position.access === 'write' ? 'Read,Glob,Grep,Edit,Write' : 'Read,Glob,Grep'
    args.push('--restricted', '--strict-mcp-config', '--disallowedTools', 'mcp__*',
      '--disable-slash-commands', '--tools', tools)
  }
  if (position.approval === 'ask') {
    args.push('--permission-mode', 'default', '--permission-prompt-tool', 'stdio')
  } else {
    const modes = { read: 'dontAsk', write: 'acceptEdits', full: 'bypassPermissions' } as const
    args.push('--permission-mode', modes[position.access], '--permission-prompts', 'none')
  }
  return args
}

/** 启动或继续原生会话，将实际工具请求交给 DSH，并按调用 ID 关联结果。 */
export function runClaude(input: NativeTurn): Promise<string> {
  const calls = new Map<string, { name: string; args: string }>()
  return exchange(input.cwd, turnArgs(input), input.signal, async (message, send) => {
    if (message.response?.request_id === 'init') {
      send({ type: 'user', session_id: input.sessionId ?? '', parent_tool_use_id: null,
        message: { role: 'user', content: input.prompt } })
    } else if (message.type === 'system' && message.subtype === 'init' && message.session_id) {
      await input.onSession(message.session_id)
    } else if (message.type === 'control_request') {
      const request = message.request
      const respond = (response: unknown) => send({ type: 'control_response', response: {
        subtype: 'success', request_id: message.request_id, response,
      } })
      if (request?.subtype === 'can_use_tool') {
        const deny = (reason: string) => respond({ behavior: 'deny', message: reason })
        if (input.position.approval !== 'ask') deny('职位不允许审批')
        else {
          // 审批期间继续读取输出，停止操作可以立即发给 CLI。
          void input.approve(request.title || request.tool_name, JSON.stringify(request.input)).then(allow => {
            if (allow && !input.signal.aborted) respond({ behavior: 'allow', updatedInput: request.input })
            else deny('已拒绝本次工具操作')
          }).catch(error => deny(String(error)))
        }
      } else {
        send({ type: 'control_response', response: { subtype: 'error', request_id: message.request_id,
          error: `不支持 Claude Code 控制请求 ${request?.subtype}` } })
      }
    } else if (Array.isArray(message.message?.content)) {
      for (const block of message.message.content) {
        if (message.type === 'assistant' && block.type === 'tool_use') {
          calls.set(block.id, { name: block.name, args: JSON.stringify(block.input) })
        } else if (message.type === 'user' && block.type === 'tool_result') {
          const call = calls.get(block.tool_use_id)
          if (call) {
            const result = typeof block.content === 'string' ? block.content : JSON.stringify(block.content)
            input.onTool(block.tool_use_id, call.name, call.args, result, !!block.is_error)
            calls.delete(block.tool_use_id)
          }
        }
      }
    } else if (message.type === 'result') {
      if (typeof message.result !== 'string') throw new Error('Claude Code 结果缺少 result 文本')
      return message.result
    }
  })
}
