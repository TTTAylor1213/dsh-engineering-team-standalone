import { Trash, Upload, X } from './icons.tsx'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { BUILTIN_AVATARS, MEMBER_HARNESSES, type MemberHarness, type Position } from '../host/positions.ts'
import type { ModelOption, PositionsRemote } from '../remote.ts'
import { PositionAvatar } from './avatars.tsx'
import type { Translate } from './index.ts'
import { unwrap } from './store.ts'

/** 将用户图片裁成 128×128，在浏览器完成压缩后再交给 Host。 */
async function resizeAvatar(file: File, t: Translate): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error(t('imageError'))
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const ctx = canvas.getContext('2d')
    if (ctx === null) throw new Error(t('imageError'))
    const edge = Math.min(bitmap.width, bitmap.height)
    ctx.drawImage(bitmap, (bitmap.width - edge) / 2, (bitmap.height - edge) / 2, edge, edge, 0, 0, 128, 128)
    for (const quality of [0.88, 0.68, 0.48]) {
      const uri = canvas.toDataURL('image/webp', quality)
      if (uri.length <= 43700) return uri
    }
    throw new Error(t('imageSizeError'))
  } finally {
    bitmap.close()
  }
}

/** 区分不同 provider 提供的同名模型。 */
function modelKey(provider: string, model: string): string {
  return JSON.stringify([provider, model])
}

/** 创建或编辑一张职位卡，Host 确认保存之后才关闭。 */
export function PositionDialog({ position, remote, t, onClose, onChange }: {
  position?: Position; remote: PositionsRemote; t: Translate
  onClose(): void; onChange(positions: readonly Position[]): void
}) {
  const [draft, setDraft] = useState<Position>(() => position ?? {
    id: '', name: '', duty: '', avatar: 'builtin:document', harness: 'dsh', access: 'read',
  })
  const [options, setOptions] = useState<ModelOption[] | undefined>()
  const [unavailable, setUnavailable] = useState<Partial<Record<MemberHarness, boolean>>>({})
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const harness = draft.harness

  useEffect(() => {
    const node = dialog.current
    if (node && !node.open) node.showModal()
    return () => { node?.close() }
  }, [])

  useEffect(() => {
    let active = true
    setOptions(undefined)
    setLoading(true)
    void remote.models(harness).then(result => {
      const models = unwrap(result)
      if (active) {
        setOptions(models)
        setUnavailable(values => ({ ...values, [harness]: models.length === 0 }))
      }
    }).catch(cause => { if (active) setError(String(cause.message ?? cause)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [harness, remote])

  /** 将局部字段写入草稿。 */
  const update = (values: Partial<Position>) => setDraft(current => ({ ...current, ...values }))

  /** 选中一个已加载的模型或恢复该 Harness 的默认模型。 */
  function selectModel(value: string): void {
    const selected = options?.find(model => modelKey(model.provider, model.id) === value)
    update({ model: selected?.id, provider: harness === 'dsh' ? selected?.provider : undefined, reasoningEffort: undefined })
  }

  /** 保存或删除后，把 Host 返回的新职位列表交回页面。 */
  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    setError('')
    setSaving(true)
    try {
      const { provider, model, reasoningEffort, ...body } = draft
      const updated = deleting
        ? unwrap(await remote.removePosition(draft.id))
        : unwrap(await remote.save({
          create: position === undefined,
          position: {
            ...body, ...(provider ? { provider } : {}), ...(model ? { model } : {}),
            ...(reasoningEffort ? { reasoningEffort } : {}),
          },
        }))
      onChange(updated)
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setSaving(false)
    }
  }

  const selectedProvider = harness === 'dsh' ? draft.provider ?? '' : 'codingns-cli-' + harness
  const chosenModel = draft.model ? modelKey(selectedProvider, draft.model) : ''
  const catalogModel = options?.find(model => modelKey(model.provider, model.id) === chosenModel)
  const efforts = catalogModel?.efforts ?? []
  const savedEffort = draft.reasoningEffort

  return (
    <dialog ref={dialog} className="dset-dialog" aria-labelledby="dset-dialog-title" onCancel={event => {
      event.preventDefault()
      if (!saving) onClose()
    }}>
      <form onSubmit={submit}>
        <header className="dset-dialog-head">
          <h2 id="dset-dialog-title">{t(position ? 'edit' : 'create')}</h2>
          <button type="button" className="dset-icon-button" title={t('close')} aria-label={t('close')} disabled={saving} onClick={onClose}><X size={17} /></button>
        </header>
        <div className="dset-dialog-body">
          {deleting ? <p>{t('deletePrompt').replace('{name}', draft.name)}</p> : <>
            <div className="dset-avatars" aria-label={t('chooseAvatar')}>
              {BUILTIN_AVATARS.map(avatar => <button type="button" key={avatar} className="dset-avatar-button"
                title={avatar} aria-label={avatar} aria-pressed={draft.avatar === 'builtin:' + avatar}
                onClick={() => update({ avatar: 'builtin:' + avatar })}>
                <PositionAvatar position={{ id: draft.id, avatar: 'builtin:' + avatar }} size={33} />
              </button>)}
              <label className="dset-button dset-upload" title={t('upload')}>
                <Upload size={16} />{t('upload')}
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={event => {
                  const file = event.currentTarget.files?.[0]
                  event.currentTarget.value = ''
                  if (file === undefined) return
                  setError('')
                  void resizeAvatar(file, t).then(avatar => update({ avatar }))
                    .catch(cause => setError(cause instanceof Error ? cause.message : t('imageError')))
                }} />
              </label>
              {!draft.avatar.startsWith('builtin:') && <PositionAvatar position={draft} size={42} />}
            </div>
            <div className="dset-fields">
              <label>{t('name')}<input value={draft.name} required maxLength={12} autoFocus onChange={e => update({ name: e.target.value })} /></label>
              <label>{t('id')}<input value={draft.id} required readOnly={position !== undefined}
                maxLength={32} pattern="[a-z][a-z0-9\-]{0,31}" onChange={e => update({ id: e.target.value })} /></label>
              <label className="dset-full">{t('duty')}<textarea rows={4} value={draft.duty} maxLength={2000} onChange={e => update({ duty: e.target.value })} /></label>
                <label>{t('harness')}<select value={harness} onChange={e => {
                  setError('')
                  update({ harness: e.target.value as MemberHarness, model: undefined, provider: undefined, reasoningEffort: undefined })
                }}>
                  {MEMBER_HARNESSES.map(item => <option key={item} value={item}>
                    {t(item) + (unavailable[item] ? ' · ' + t('unavailable') : '')}
                  </option>)}
                </select></label>
                <label>{t('model')}<select value={chosenModel} disabled={loading} onChange={e => selectModel(e.target.value)}>
                  <option value="">{t(loading ? 'modelsLoading' : 'defaultModel')}</option>
                  {chosenModel && !catalogModel && <option value={chosenModel}>{draft.model}</option>}
                  {options?.map(model => <option key={modelKey(model.provider, model.id)} value={modelKey(model.provider, model.id)}>
                    {harness === 'dsh' ? model.name + ' · ' + model.provider : model.name}
                  </option>)}
                </select></label>
                <label>{t('reasoningEffort')}<select value={savedEffort ?? ''} disabled={loading || (!efforts.length && !savedEffort)}
                  onChange={e => update({ reasoningEffort: e.target.value || undefined })}>
                  <option value="">{t('defaultEffort')}</option>
                  {savedEffort && !efforts.some(effort => effort.id === savedEffort) && <option value={savedEffort}>{savedEffort}</option>}
                  {efforts.map(effort => <option key={effort.id} value={effort.id}>{effort.name}</option>)}
                </select></label>
                <label>{t('access')}<select value={draft.access} onChange={e => update({ access: e.target.value as Position['access'] })}>
                  <option value="read">{t('readOnly')}</option>
                  <option value="write">{t('writable')}</option>
                  <option value="full">{t('fullAccess')}</option>
                </select></label>
                <label>{t('approval')}<select value={draft.approval ?? 'never'}
                  onChange={e => update({ approval: e.target.value as Position['approval'] })}>
                  <option value="never">{t('neverApprove')}</option>
                  <option value="ask">{t('askApproval')}</option>
                </select></label>
            </div>
          </>}
          {error && <p role="alert" className="dset-error">{error}</p>}
        </div>
        <footer className="dset-dialog-actions">
          {position && !deleting && <button className="dset-button dset-delete" type="button" disabled={saving}
            onClick={() => { setError(''); setDeleting(true) }}><Trash size={15} />{t('delete')}</button>}
          <button className="dset-button" type="button" disabled={saving} onClick={() => deleting ? setDeleting(false) : onClose()}>{t('cancel')}</button>
          <button className="dset-button dset-primary" type="submit" disabled={saving}>
            {t(saving ? 'saving' : deleting ? 'confirmDelete' : 'save')}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
