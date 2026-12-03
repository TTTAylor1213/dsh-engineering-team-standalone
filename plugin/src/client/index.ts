import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-gateway/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { createElement } from 'react'
import en from '../../locale/en.json'
import zh from '../../locale/zh.json'
import { contribution, SERVICE, type PositionsRemote } from '../remote.ts'
import { matchPositionText } from '../host/positions.ts'
import { Messages, UsersGroup } from './icons.tsx'
import { PositionsPage } from './PositionsPage.tsx'
import { createDirectory } from './store.ts'
import { TeamPage } from './TeamPage.tsx'

export const inject = ['remote', 'locale', 'uiConversation', 'slots']
export const LOCALE = 'engineeringTeamPositions'
export type Translate = (key: keyof typeof en.positions) => string

/** 职位和团队各有独立侧栏入口。普通输入框只保留旧消息的显示兼容。 */
export async function apply(ctx: Context): Promise<void> {
  await ctx.remote.$mount(contribution)
  ctx.effect(() => ctx.locale.register(LOCALE, { zh: zh.positions, en: en.positions }))
  const remote = ctx.get('remote.' + SERVICE) as PositionsRemote
  const directory = createDirectory(remote)
  const translate: Translate = ctx.locale.bind(LOCALE)
  ctx.uiConversation.userText.register({ id: 'engineering-position', order: 20, match: matchPositionText })
  for (const [key, label, Icon, Panel] of [
    ['positions', 'title', UsersGroup, PositionsPage],
    ['team', 'teamTitle', Messages, TeamPage],
  ] as const) {
    const id = 'dsh-engineering-team.' + key
    ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: id },
      () => createElement(Panel, { directory, remote, t: translate })))
    ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
      name: 'sidebar.panellist', id, order: key === 'team' ? 6 : 5, label: () => translate(label),
    }, Icon))
  }
}
