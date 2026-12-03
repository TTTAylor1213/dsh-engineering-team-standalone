import { ArrowUp, AtSign, Folder, Messages, Pencil, Plus, Star, Stop } from './icons.tsx'
import { Fragment, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import type { Position } from '../host/positions.ts'
import type { PositionsRemote } from '../remote.ts'
import { mentionLabel, teamMentions, type TeamMessage, type TeamRoom, type TeamRoomSummary, type TeamWorkspace } from '../team.ts'
import { PositionAvatar } from './avatars.tsx'
import type { Translate } from './index.ts'
import { modelLabel } from './model-label.ts'
import { unwrap, type PositionsDirectory } from './store.ts'
import { TeamRoomDialog } from './TeamRoomDialog.tsx'
import styles from './styles.css'

type TeamProps = { directory: PositionsDirectory; remote: PositionsRemote; t: Translate }
type WorkspaceProps = Omit<TeamProps, 'directory'> & { workspace: TeamWorkspace; positions: readonly Position[] }
let lastWorkspace = ''
const lastRoom = new Map<string, string>()

/** 在独立面板里先选择 DSH 工作区，再选择项目中的群聊。 */
export function TeamPage({ directory, remote, t }: TeamProps) {
  const [data, setData] = useState<{ positions: readonly Position[]; workspaces: TeamWorkspace[] }>()
  const [selected, setSelected] = useState(lastWorkspace)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let mounted = true
    setError('')
    void Promise.all([directory.list(), remote.workspaces()]).then(([positions, result]) => {
      if (mounted) setData({ positions, workspaces: unwrap(result) })
    }).catch(error => { if (mounted) setError(String(error.message ?? error)) })
    return () => { mounted = false }
  }, [directory, remote, reload])

  const workspace = data?.workspaces.find(item => item.id === selected) ?? data?.workspaces[0]

  return <section className="dset-team">
    <style>{styles}</style>
    <header className="dset-header">
      <Messages size={18} />
      <h1>{t('teamTitle')}</h1>
      {workspace && <label className="dset-workspace" title={workspace.path}>
        <Folder size={15} />
        <select aria-label={t('workspace')} value={workspace.id} onChange={event => {
          lastWorkspace = event.target.value
          setSelected(lastWorkspace)
        }}>
          {data?.workspaces.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
      </label>}
    </header>
    {error && <p className="dset-status" role="alert">{error} <button className="dset-button" onClick={() => setReload(i => i + 1)}>{t('retry')}</button></p>}
    {!data && !error && <p className="dset-status" role="status">{t('loadingTeam')}</p>}
    {data && !workspace && <p className="dset-status">{t('noWorkspace')}</p>}
    {data && workspace && <WorkspaceRooms key={workspace.id} workspace={workspace} positions={data.positions} remote={remote} t={t} />}
  </section>
}

/** 群聊切换只保留本工作区的选择，编辑成员后刷新当前群。 */
function WorkspaceRooms({ workspace, positions, remote, t }: WorkspaceProps) {
  const [rooms, setRooms] = useState<TeamRoomSummary[]>()
  const [selected, setSelected] = useState(lastRoom.get(workspace.id))
  const [editing, setEditing] = useState<TeamRoomSummary | 'new'>()
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    let mounted = true
    void remote.rooms(workspace.id).then(result => {
      if (mounted) setRooms(unwrap(result))
    }).catch(cause => { if (mounted) setError(cause instanceof Error ? cause.message : String(cause)) })
    return () => { mounted = false }
  }, [workspace.id, remote, reload])

  /** 记住最近查看的群，切回该工作区时可以继续。 */
  function selectRoom(id: string) {
    lastRoom.set(workspace.id, id)
    setSelected(id)
  }

  if (error) return <p className="dset-status" role="alert">{error} <button className="dset-button" onClick={() => {
    setError('')
    setReload(i => i + 1)
  }}>{t('retry')}</button></p>
  const room = rooms?.find(item => item.id === selected) ?? rooms?.[0]
  if (!room) return <p className="dset-status" role="status">{t('loadingTeam')}</p>

  return <>
    <div className="dset-room-toolbar">
      <label className="dset-workspace">
        <span>{t('room')}</span>
        <select aria-label={t('room')} value={room.id} onChange={event => selectRoom(event.target.value)}>
          {rooms?.map(item => <option key={item.id} value={item.id}>{item.title || t('defaultRoom')}</option>)}
        </select>
      </label>
      <button type="button" className="dset-icon-button" title={t('editRoom')} aria-label={t('editRoom')}
        onClick={() => setEditing(room)}><Pencil size={16} /></button>
      <button type="button" className="dset-button dset-new-room" onClick={() => setEditing('new')}>
        <Plus size={16} />{t('newRoom')}
      </button>
    </div>
    <TeamConversation key={room.id + '/' + revision} workspace={workspace} roomId={room.id} directory={positions} remote={remote} t={t} />
    {editing && <TeamRoomDialog room={editing === 'new' ? undefined : editing} positions={positions} t={t}
      onClose={() => setEditing(undefined)} onSave={async draft => {
        const edited = unwrap(await remote.saveRoom(workspace.id, editing === 'new' ? null : editing.id, draft))
        setRooms(items => editing === 'new' ? [...items ?? [], edited] : items?.map(item => item.id === edited.id ? edited : item))
        selectRoom(edited.id)
        if (editing !== 'new') setRevision(value => value + 1)
        setEditing(undefined)
      }} />}
  </>
}

/** 群聊仅展示用户消息、成员回报和当前运行状态。 */
function TeamConversation({ workspace, roomId, directory, remote, t }: {
  workspace: TeamWorkspace; roomId: string; directory: readonly Position[]; remote: PositionsRemote; t: Translate
}) {
  const [room, setRoom] = useState<TeamRoom>()
  const [draft, setDraft] = useState('')
  const [caret, setCaret] = useState(0)
  const [dismissed, setDismissed] = useState(false)
  const [selected, setSelected] = useState(0)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [reload, setReload] = useState(0)
  const composer = useRef<HTMLTextAreaElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const running = Boolean(room?.active)
  const positions = directory.filter(position => room?.memberIds.includes(position.id))
  const trigger = draft.slice(0, caret).lastIndexOf('@')
  const query = trigger < 0 ? '' : draft.slice(trigger + 1, caret).toLowerCase()
  const candidates = dismissed || trigger < 0 || /[\r\n，、。！？,!?]/u.test(query) ? [] : positions.filter(position =>
    position.name.toLowerCase().includes(query) || position.id.includes(query))

  useEffect(() => {
    if (room && !running) return
    let mounted = true
    let timer: ReturnType<typeof setTimeout>
    async function refresh() {
      try {
        const next = unwrap(await remote.room(workspace.id, roomId))
        if (mounted) {
          setRoom(next)
          if (next.active) timer = setTimeout(refresh, 650)
        }
      } catch (error) {
        if (mounted) setError(String(error instanceof Error ? error.message : error))
      }
    }
    void refresh()
    return () => { mounted = false; clearTimeout(timer) }
  }, [workspace.id, roomId, remote, running, reload])

  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight
  }, [room?.messages.length])

  function insert(text: string, start: number, end: number) {
    setDraft(value => value.slice(0, start) + text + value.slice(end))
    const next = start + text.length
    setCaret(next)
    setSelected(0)
    requestAnimationFrame(() => {
      composer.current?.focus()
      composer.current?.setSelectionRange(next, next)
    })
  }

  function pick(position: Position) {
    const start = candidates.length ? trigger : composer.current?.selectionStart ?? draft.length
    const end = candidates.length ? caret : composer.current?.selectionEnd ?? draft.length
    insert('@' + mentionLabel(position, positions) + ' ', start, end)
    setDismissed(true)
  }

  async function update(call: () => ReturnType<PositionsRemote['room']>) {
    setSaving(true)
    setError('')
    try {
      setRoom(unwrap(await call()))
      return true
    } catch (error) {
      setError(String(error instanceof Error ? error.message : error))
      return false
    } finally {
      setSaving(false)
    }
  }

  async function send(event?: FormEvent) {
    event?.preventDefault()
    if (!room || running || saving || !draft.trim()) return
    if (await update(() => remote.sendTeam(workspace.id, roomId, draft))) {
      setDraft('')
      setCaret(0)
      composer.current?.focus()
    }
  }

  function keys(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing) return
    if (candidates.length && ['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(event.key)) {
      event.preventDefault()
      if (event.key === 'Escape') setDismissed(true)
      else if (event.key === 'Enter') pick(candidates[selected % candidates.length])
      else setSelected(i => (i + (event.key === 'ArrowDown' ? 1 : candidates.length - 1)) % candidates.length)
    } else if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void send()
    }
  }

  const active = positions.find(position => position.id === room?.active?.id)

  return <div className="dset-team-layout">
    <div className="dset-chat">
      <div className="dset-messages" ref={scroll} role="log" aria-label={t('teamTitle')}>
        {room && room.messages.length === 0 && <div className="dset-empty"><Messages size={30} /><span>{t('emptyTeam')}</span></div>}
        <div className="dset-timeline">
          {room?.messages.map(message => <Message key={message.id} message={message} positions={positions} t={t} />)}
          {active && <div className="dset-activity" role="status">
            <PositionAvatar position={active} size={30} round />
            <span>{active.name} · {t(room?.active?.waiting ? 'waitingMember' : 'runningMember')}</span>
          </div>}
        </div>
      </div>
      <div className="dset-compose">
        {error && <p className="dset-error" role="alert">{error}
          {(!room || running) && <button type="button" className="dset-button" onClick={() => {
            setError('')
            setReload(i => i + 1)
          }}>{t('retry')}</button>}
        </p>}
        <form className="dset-compose-form" onSubmit={send}>
          {candidates.length > 0 && <div className="dset-candidates" role="listbox" aria-label={t('mention')}>
            {candidates.map((position, index) => <button type="button" key={position.id} role="option"
              aria-selected={index === selected % candidates.length} onMouseDown={event => event.preventDefault()} onClick={() => pick(position)}>
              <PositionAvatar position={position} size={26} round />
              <strong>{position.name}</strong><small>{modelLabel(position, t)}</small>
            </button>)}
          </div>}
          <button type="button" className="dset-icon-button" title={t('mention')} aria-label={t('mention')}
            disabled={!room || saving} onClick={() => {
              insert('@', composer.current?.selectionStart ?? draft.length, composer.current?.selectionEnd ?? draft.length)
              setDismissed(false)
            }}><AtSign size={17} /></button>
          <textarea ref={composer} rows={2} maxLength={12000} aria-label={t('teamMessage')} placeholder={t('teamMessage')}
            value={draft} disabled={!room || saving} onKeyDown={keys} onChange={event => {
              setDraft(event.target.value)
              setCaret(event.target.selectionStart)
              setDismissed(false)
              setSelected(0)
            }} onSelect={event => setCaret(event.currentTarget.selectionStart)} />
          {running
            ? <button type="button" className="dset-icon-button dset-primary" title={t('stop')} aria-label={t('stop')} disabled={saving}
              onClick={() => void update(() => remote.stopTeam(workspace.id, roomId))}><Stop size={15} /></button>
            : <button type="submit" className="dset-icon-button dset-primary" title={t('send')} aria-label={t('send')}
              disabled={saving || !room || !draft.trim()}><ArrowUp size={18} /></button>}
        </form>
      </div>
    </div>
    <aside className="dset-members" aria-label={t('members')}>
      <label className="dset-lead-picker">
        <span><Star size={15} />{t('teamLead')}</span>
        <select aria-label={t('teamLead')} value={room?.leadId ?? ''} disabled={!room || running || saving}
          onChange={event => {
            const lead = event.target.value || null
            void update(() => remote.assignLead(workspace.id, roomId, lead))
          }}>
          <option value="">{t('noLead')}</option>
          {positions.map(position => <option key={position.id} value={position.id}>{position.name}</option>)}
        </select>
      </label>
      <h2>{t('members')} <small>{positions.length}</small></h2>
      {positions.map(position => <button className="dset-directory-entry" type="button" key={position.id}
        disabled={!room || saving} title={'@' + position.name} onClick={() => pick(position)}>
        <PositionAvatar position={position} size={31} round />
        <span><strong>{position.name}{room?.leadId === position.id && <Star size={12} />}</strong>
          <small>{modelLabel(position, t)}</small></span>
      </button>)}
    </aside>
  </div>
}

function Message({ message, positions, t }: { message: TeamMessage; positions: readonly Position[]; t: Translate }) {
  if (message.kind === 'notice') return <p className="dset-note">{message.text}</p>
  const position = positions.find(position => position.id === message.author?.id)
  const mentions = teamMentions(message.text, positions)
  let from = 0
  return <article className={'dset-message dset-message-' + message.kind}>
    {message.kind === 'member' && <PositionAvatar position={position ?? { id: '', avatar: 'builtin:compass' }} size={34} round />}
    <div className="dset-message-body">
      <header>
        <strong>{message.author?.name ?? t('you')}</strong>
        <time dateTime={new Date(message.time).toISOString()}>{new Date(message.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
      </header>
      <p>{mentions.map(mention => {
        const prefix = message.text.slice(from, mention.start)
        from = mention.end
        return <Fragment key={mention.start}>{prefix}<span className="dset-at">@{mention.position.name}</span></Fragment>
      })}{message.text.slice(from)}</p>
    </div>
  </article>
}
