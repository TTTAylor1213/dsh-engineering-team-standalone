import type { CSSProperties } from 'react'
import { BUILTIN_AVATARS, type Position } from '../host/positions.ts'
import atlas from './avatars.png'

const colors = ['#78808f', '#3476ca', '#37a482', '#de5288', '#8f61ba', '#de9d36', '#3297a7', '#795cb4']
type Avatar = Pick<Position, 'id' | 'avatar'>

function avatarIndex(position: Avatar): number {
  const index = BUILTIN_AVATARS.findIndex(name => position.avatar === 'builtin:' + name)
  return index < 0 ? 0 : index
}

export function accentOf(position: Avatar): string {
  return colors[avatarIndex(position)]
}

/** 同一套原画用于工牌、群聊与 @ 候选。 */
export function PositionAvatar({ position, size, round = false }: { position: Avatar; size: number; round?: boolean }) {
  const style: CSSProperties = { width: size, height: size, borderRadius: round ? '50%' : 8, flexShrink: 0 }
  if (!position.avatar.startsWith('builtin:')) {
    return <img className="dset-avatar" src={position.avatar} alt="" style={style} />
  }
  const index = avatarIndex(position)
  return <span className="dset-avatar" aria-hidden="true" style={{
    ...style, backgroundImage: 'url(' + atlas + ')', backgroundSize: '400% 200%',
    backgroundPosition: ((index % 4) * 100 / 3) + '% ' + (index < 4 ? '0%' : '100%'),
  }} />
}
