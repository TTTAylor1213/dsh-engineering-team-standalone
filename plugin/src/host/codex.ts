import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { delimiter, isAbsolute, join } from 'node:path'
import { createInterface } from 'node:readline'
import type { ModelOption } from '../remote.ts'
import type { NativeTurn } from './native.ts'
import { POSITION_ACCESS } from './positions.ts'

type RpcId = string | number
type Params = Record<string, unknown>
interface Packet {
  id?: RpcId
  method?: string
  params?: Params
  result?: unknown
  error?: unknown
}
interface App {
  call<T>(method: string, params: Params): Promise<T>
  notice?: (method: string, params: Params) => void
  approve?: (method: string, params: Params) => Promise<unknown>
  interrupt?: () => Promise<unknown>
}

/** 只在宿主 PATH 的绝对目录中查找原生程序，工作区不参与解析。 */
function codexExecutable(): string {
  const name = process.platform === 'win32' ? 'codex.exe' : 'codex'
  for (const entry of (process.env.PATH ?? '').split(delimiter)) {
    const dir = entry.replace(/^"|"$/g, '')
    if (isAbsolute(dir) && existsSync(join(dir, name))) return join(dir, name)
  }
  throw new Error('DSH Desktop 的 PATH 中找不到 ' + name)
}

/** 每次操作使用一个 stdio 连接；原生 Codex 负责保存和恢复 thread。 */
async function withApp<T>(cwd: string | undefined, work: (app: App) => Promise<T>, signal?: AbortSignal): Promise<T> {
  signal?.throwIfAborted()
  const child = spawn(codexExecutable(), ['app-server'], { cwd, stdio: 'pipe', windowsHide: true })
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })
  let stderr = ''
  let nextId = 0
  let fail!: (error: Error) => void
  const failure = new Promise<never>((_, reject) => { fail = reject })
  const pending = new Map<RpcId, (packet: Packet) => void>()
  const send = (packet: Packet) => {
    if (child.stdin.writable) child.stdin.write(JSON.stringify(packet) + '\n')
  }
  const app: App = {
    call<R>(method: string, params: Params) {
      const id = ++nextId
      return new Promise<R>((resolve, reject) => {
        pending.set(id, packet => {
          if (packet.error !== undefined) reject(new Error(method + ' ' + JSON.stringify(packet.error)))
          else resolve(packet.result as R)
        })
        send({ id, method, params })
      })
    },
  }
  const abort = () => {
    if (app.interrupt) void app.interrupt().catch(fail)
    else fail(new Error('Codex 已停止'))
  }
  child.once('error', fail)
  child.stdin.on('error', fail)
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr = (stderr + chunk).slice(-8192) })
  child.once('close', (code, reason) => fail(new Error('Codex app-server 退出 (' + (code ?? reason) + ')' + (stderr ? '\n' + stderr.trim() : ''))))
  lines.on('line', line => {
    try {
      const packet: Packet = JSON.parse(line)
      const { method, id, params = {} } = packet
      if (!method && id !== undefined) {
        pending.get(id)?.(packet)
        pending.delete(id)
      } else if (method && id === undefined) {
        app.notice?.(method, params)
      } else if (method && id !== undefined) {
        if (!app.approve || !APPROVAL_TITLES[method]) {
          send({ id, error: { code: -32601, message: 'DSH 未实现 ' + method } })
          return
        }
        void app.approve(method, params).then(result => send({ id, result }), fail)
      }
    } catch (error) { fail(error as Error) }
  })
  signal?.addEventListener('abort', abort, { once: true })
  try {
    const initialized = async () => {
      await app.call('initialize', {
        clientInfo: { name: 'dsh_engineering_team', title: 'DSH Engineering Team', version: '0.3' },
        capabilities: { experimentalApi: true, requiredHumanApproval: true, requestAttestation: false },
      })
      send({ method: 'initialized', params: {} })
      return work(app)
    }
    return await Promise.race([failure, initialized()])
  } finally {
    signal?.removeEventListener('abort', abort)
    child.stdin.end()
    lines.close()
    pending.clear()
  }
}

interface ModelPage {
  data: { model: string; displayName: string; supportedReasoningEfforts: { reasoningEffort: string }[] }[]
  nextCursor: string | null
}

/** 从当前 Codex 提供商逐页读取可选模型及其推理强度。 */
export function codexModels(cwd?: string): Promise<ModelOption[]> {
  return withApp(cwd, async app => {
    const models: ModelOption[] = []
    let cursor: string | null = null
    do {
      const page: ModelPage = await app.call('model/list', { cursor })
      for (const item of page.data) models.push({
        id: item.model, name: item.displayName, provider: 'codex',
        efforts: item.supportedReasoningEfforts.map(({ reasoningEffort }) => ({ id: reasoningEffort, name: reasoningEffort })),
      })
      cursor = page.nextCursor
    } while (cursor)
    return models
  })
}

const APPROVAL_TITLES: Record<string, string> = {
  'item/commandExecution/requestApproval': 'Codex 请求执行命令',
  'item/fileChange/requestApproval': 'Codex 请求修改文件',
  'item/permissions/requestApproval': 'Codex 请求额外权限',
}
type Turn = { id: string; status: string; error?: unknown }
type Item =
  | { type: 'agentMessage'; phase?: string | null; text: string }
  | { type: 'commandExecution'; id: string; command: string; cwd: string; status: string; aggregatedOutput: string | null; exitCode: number | null }
  | { type: 'fileChange'; id: string; changes: unknown[]; status: string }

/** 在职位的沙箱和审批设置下执行一回合；先登记线程，再开始模型调用。 */
export function runCodex(input: NativeTurn): Promise<string> {
  return withApp(input.cwd, async app => {
    const { position, signal } = input
    const ask = position.approval === 'ask'
    const settings = {
      cwd: input.cwd, model: input.model || undefined, sandbox: POSITION_ACCESS[position.access],
      approvalPolicy: ask ? 'on-request' : 'never', approvalsReviewer: 'user',
    }
    const { thread } = await app.call<{ thread: { id: string } }>(
      input.sessionId ? 'thread/resume' : 'thread/start', { ...settings, threadId: input.sessionId },
    )
    const threadId = thread.id
    await input.onSession(threadId)
    signal.throwIfAborted()
    let turnId: string | undefined
    let text = ''
    let complete!: (turn: Turn) => void
    const completed = new Promise<Turn>(resolve => { complete = resolve })
    const patches = new Map<string, unknown[]>()
    app.approve = async (method, params) => {
      const changes = patches.get(String(params.itemId))
      const detail = JSON.stringify(changes ? { ...params, changes } : params, null, 2)
      const accepted = ask && params.threadId === threadId && !signal.aborted &&
        await input.approve(APPROVAL_TITLES[method], detail) && !signal.aborted
      if (method === 'item/permissions/requestApproval') return { permissions: accepted ? params.permissions : {}, scope: 'turn' }
      return { decision: accepted ? 'accept' : 'decline' }
    }
    app.notice = (method, params) => {
      if (params.threadId !== threadId) return
      const item = params.item as Item | undefined
      if (method === 'item/started' && item?.type === 'fileChange') patches.set(item.id, item.changes)
      if (method === 'item/completed' && item) {
        if (item.type === 'agentMessage' && item.phase !== 'commentary') text = item.text
        if (item.type === 'commandExecution') {
          input.onTool(item.id, item.type, JSON.stringify({ command: item.command, cwd: item.cwd }),
            JSON.stringify({ output: item.aggregatedOutput, exitCode: item.exitCode, status: item.status }), item.status !== 'completed')
        }
        if (item.type === 'fileChange') {
          patches.delete(item.id)
          input.onTool(item.id, item.type, JSON.stringify(item.changes), item.status, item.status !== 'completed')
        }
      }
      if (method === 'turn/completed') complete(params.turn as Turn)
    }
    // 停止若恰好落在 turn/start 往返期间，取得原生 turnId 后再中断。
    app.interrupt = async () => {
      if (turnId) await app.call('turn/interrupt', { threadId, turnId })
    }
    const started = await app.call<{ turn: Turn }>('turn/start', {
      threadId, input: [{ type: 'text', text: input.prompt, text_elements: [] }], effort: position.reasoningEffort,
    })
    turnId = started.turn.id
    if (signal.aborted) await app.interrupt()
    const turn = await completed
    if (turn.status !== 'completed') throw new Error(turn.error ? JSON.stringify(turn.error) : 'Codex ' + turn.status)
    return text
  }, input.signal)
}
