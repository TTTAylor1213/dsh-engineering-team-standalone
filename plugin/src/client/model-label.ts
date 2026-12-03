import type { Position } from '../host/positions.ts'
import type { Translate } from './index.ts'

/** 在职位卡、群聊名册和点名列表共用模型说明。 */
export function modelLabel(position: Position, t: Translate): string {
  return [position.model ?? t('defaultModel'), position.reasoningEffort, t(position.harness)].filter(Boolean).join(' · ')
}
