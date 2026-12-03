import { Plus } from './icons.tsx'
import { useEffect, useState } from 'react'
import type { Position } from '../host/positions.ts'
import type { PositionsRemote } from '../remote.ts'
import { PositionAvatar } from './avatars.tsx'
import { PositionCard } from './PositionCard.tsx'
import { PositionDialog } from './PositionDialog.tsx'
import type { Translate } from './index.ts'
import type { PositionsDirectory } from './store.ts'
import styles from './styles.css'

/** 显示职位名册并向编辑框传递当前职位。 */
export function PositionsPage({ directory, remote, t }: { directory: PositionsDirectory; remote: PositionsRemote; t: Translate }) {
  const [positions, setPositions] = useState(directory.current)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [editing, setEditing] = useState<Position | 'new'>()

  useEffect(() => {
    let active = true
    setError('')
    void directory.list().then(list => { if (active) setPositions(list) })
      .catch(cause => { if (active) setError(String(cause.message ?? cause)) })
    return () => { active = false }
  }, [directory, attempt])

  return (
    <section className="dset-positions">
      <style>{styles}</style>
      <header className="dset-header">
        <h1>{t('title')}</h1>
        {positions && <span>{t('count').replace('{count}', String(positions.length))}</span>}
        <button type="button" className="dset-button dset-new" disabled={!positions} onClick={() => setEditing('new')}><Plus size={16} />{t('create')}</button>
      </header>
      {error && <div className="dset-status" role="alert">{error} <button className="dset-button" onClick={() => setAttempt(current => current + 1)}>{t('retry')}</button></div>}
      {!positions && !error && <p className="dset-status" role="status">{t('loading')}</p>}
      {positions && <div className="dset-directory">
        <aside className="dset-directory-list" aria-label={t('title')}>
          {positions.map(position => <button type="button" key={position.id} className="dset-directory-entry"
            onClick={() => setEditing(position)}>
            <PositionAvatar position={position} size={30} round />
            <span><strong>{position.name}</strong><small>{position.duty}</small></span>
          </button>)}
        </aside>
        <div className="dset-grid">
          {positions.map(position => <PositionCard key={position.id} position={position} t={t} onEdit={() => setEditing(position)} />)}
        </div>
      </div>}
      {editing && <PositionDialog
        position={editing === 'new' ? undefined : editing}
        remote={remote}
        t={t}
        onClose={() => setEditing(undefined)}
        onChange={list => { directory.accept(list); setPositions(list) }}
      />}
    </section>
  )
}
