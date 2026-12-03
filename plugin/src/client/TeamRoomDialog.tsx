import { X } from './icons.tsx'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Position } from '../host/positions.ts'
import { ROOM_TITLE_LIMIT, type TeamRoomDraft, type TeamRoomSummary } from '../team.ts'
import { PositionAvatar } from './avatars.tsx'
import type { Translate } from './index.ts'
import { modelLabel } from './model-label.ts'

/** 新建或编辑群聊的主题与成员，保存失败时保留草稿。 */
export function TeamRoomDialog({ room, positions, t, onSave, onClose }: {
  room?: TeamRoomSummary; positions: readonly Position[]; t: Translate
  onSave(draft: TeamRoomDraft): Promise<void>; onClose(): void
}) {
  const [title, setTitle] = useState(room ? room.title || t('defaultRoom') : '')
  const [memberIds, setMemberIds] = useState(room?.memberIds ?? [])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const node = dialog.current
    if (node && !node.open) node.showModal()
    return () => { node?.close() }
  }, [])

  /** 提交主题和名册，成功时由父面板切到保存后的群聊。 */
  async function submit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      await onSave({ title, memberIds })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
      setSaving(false)
    }
  }

  return <dialog ref={dialog} className="dset-dialog" aria-labelledby="dset-room-dialog-title" onCancel={event => {
    event.preventDefault()
    if (!saving) onClose()
  }}>
    <form onSubmit={submit}>
      <header className="dset-dialog-head">
        <h2 id="dset-room-dialog-title">{t(room ? 'editRoom' : 'newRoom')}</h2>
        <button type="button" className="dset-icon-button" title={t('close')} aria-label={t('close')} disabled={saving}
          onClick={onClose}><X size={17} /></button>
      </header>
      <div className="dset-dialog-body">
        <div className="dset-fields">
          <label className="dset-full">{t('roomTitle')}<input autoFocus required maxLength={ROOM_TITLE_LIMIT} value={title}
            disabled={saving} onChange={event => setTitle(event.target.value)} /></label>
        </div>
        <fieldset className="dset-room-options">
          <legend>{t('members')}</legend>
          {positions.map(position => <label className="dset-directory-entry" key={position.id}>
            <input type="checkbox" checked={memberIds.includes(position.id)} disabled={saving} onChange={event => {
              const checked = event.target.checked
              setMemberIds(ids => checked ? [...ids, position.id] : ids.filter(id => id !== position.id))
            }} />
            <PositionAvatar position={position} size={29} round />
            <span><strong>{position.name}</strong><small>{modelLabel(position, t)}</small></span>
          </label>)}
        </fieldset>
        {error && <p role="alert" className="dset-error">{error}</p>}
      </div>
      <footer className="dset-dialog-actions">
        <button className="dset-button" type="button" disabled={saving} onClick={onClose}>{t('cancel')}</button>
        <button className="dset-button dset-primary" type="submit" disabled={saving || !title.trim() || !memberIds.length}>
          {t(saving ? 'saving' : 'save')}
        </button>
      </footer>
    </form>
  </dialog>
}
