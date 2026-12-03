import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol/types'
import type { Position } from '../host/positions.ts'
import type { PositionsRemote } from '../remote.ts'

/** 让 Desktop 显示 Host 的具体失败原因。 */
export function unwrap<T>(result: RemoteResult<T>): T {
  if (!result.ok) throw new Error(result.error.message)
  return result.value
}

/** 输入框和职位页共用列表，保存成功后直接使用 Host 返回的新快照。 */
export function createDirectory(remote: PositionsRemote) {
  let positions: readonly Position[] | undefined
  let loading: Promise<readonly Position[]> | undefined
  return {
    get current() { return positions },
    accept(list: readonly Position[]) { positions = list },
    list(): Promise<readonly Position[]> {
      if (positions !== undefined) return Promise.resolve(positions)
      loading ??= remote.list().then(result => positions = unwrap(result)).finally(() => { loading = undefined })
      return loading
    },
  }
}

export type PositionsDirectory = ReturnType<typeof createDirectory>
