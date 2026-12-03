import type { CSSProperties } from 'react'
import type { Position } from '../host/positions.ts'
import { accentOf, PositionAvatar } from './avatars.tsx'
import type { Translate } from './index.ts'
import { modelLabel } from './model-label.ts'

/** 职位卡也是进入编辑框的按钮。 */
export function PositionCard({ position, t, onEdit }: { position: Position; t: Translate; onEdit(): void }) {
  return (
    <button type="button" className="dset-card" onClick={onEdit} style={{ '--dset-accent': accentOf(position) } as CSSProperties}>
      <span className="dset-lanyard" aria-hidden="true" />
      <PositionAvatar position={position} size={120} />
      <span className="dset-card-name">
        <strong>{position.name}</strong>
        {position.access !== 'write' && <small>{t(position.access === 'read' ? 'readOnly' : 'fullAccess')}</small>}
      </span>
      <span className="dset-card-duty" title={position.duty}>{position.duty}</span>
      <span className="dset-card-route" title={modelLabel(position, t)}>{modelLabel(position, t)}</span>
    </button>
  )
}
