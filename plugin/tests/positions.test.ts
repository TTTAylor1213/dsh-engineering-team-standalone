import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULT_POSITIONS, matchPositionText, removePosition, savePosition, validatePosition } from '../src/host/positions.ts'
import { memberHandoffs, mentionLabel, teamMentions } from '../src/team.ts'

test('默认职位保留各自 Harness 和预期权限', () => {
  const positions = DEFAULT_POSITIONS.map(validatePosition)
  assert.deepEqual(positions.map(({ id, harness, access }) => [id, harness, access]), [
    ['lead', 'dsh', 'read'], ['dev', 'codex', 'write'], ['review', 'claude-code', 'write'],
  ])
})

test('身份与头像格式及大小在写入前校验', () => {
  const dev = DEFAULT_POSITIONS[1]
  assert.throws(() => validatePosition({ ...dev, id: 'DEV' }), /代号/)
  assert.throws(() => validatePosition({ ...dev, harness: 'lead' }), /Harness/)
  assert.throws(() => validatePosition({ ...dev, avatar: 'data:image/svg+xml;base64,AAAA' }), /头像/)
  assert.throws(() => validatePosition({ ...dev, avatar: 'data:image/png;base64,' + 'A'.repeat(44000) }), /头像/)
  const avatar = 'data:image/png;base64,AAAA'
  assert.equal(validatePosition({ ...dev, avatar }).avatar, avatar)
})

test('新建处理代号冲突，编辑保留顺序，允许删除旧的负责人职位', () => {
  const dev = DEFAULT_POSITIONS[1]
  assert.throws(() => savePosition(DEFAULT_POSITIONS, dev, true), /已存在/)
  assert.throws(() => savePosition(DEFAULT_POSITIONS, { ...dev, id: 'missing' }, false), /不存在/)
  assert.equal(savePosition(DEFAULT_POSITIONS, { ...dev, name: '开发二' }, false)[1].name, '开发二')
  assert.deepEqual(removePosition(DEFAULT_POSITIONS, 'lead').map(item => item.id), ['dev', 'review'])
  assert.deepEqual(removePosition(DEFAULT_POSITIONS, 'dev').map(item => item.id), ['lead', 'review'])
})

test('V0.1 负责人迁移为可配置的 DSH 职位', () => {
  assert.deepEqual(validatePosition({ ...DEFAULT_POSITIONS[0], harness: 'lead' }), DEFAULT_POSITIONS[0])
})

test('群聊点名支持连续多个成员，不会把长名字投递给同前缀职位', () => {
  const positions = [...DEFAULT_POSITIONS, { ...DEFAULT_POSITIONS[1], id: 'dev2', name: '开发二' }]
  const ids = teamMentions('请@开发二，和@review 完成，@devops 忽略。', positions).map(item => item.position.id)
  assert.deepEqual(ids, ['dev2', 'review'])
  assert.equal(mentionLabel(positions[1], [...positions, { ...positions[1], id: 'other' }]), 'dev')
})

test('成员只投递独立点名行上的任务', () => {
  const handoffs = memberHandoffs('已做完，感谢 @lead。\n@dev 检查结果\n@review：独立复核\n@lead', DEFAULT_POSITIONS)
  assert.deepEqual(handoffs.map(item => [item.position.id, item.task]), [['dev', '检查结果'], ['review', '独立复核']])
})

test('旧会话回放折叠元数据，保留两条引用和原始内容', () => {
  const first = '@开发\n<position id="dev">\n派活参数\n</position>\n<position-roster>\n旧名册\n</position-roster>\n'
  const second = '@审查\n<position id="review">\n派活参数\n</position>\n'
  const draft = '先请 ' + first + ' 再请 ' + second + '。'
  const firstNode = matchPositionText(draft, 0)
  assert.deepEqual(firstNode?.data, { text: first, display: '@开发' })
  assert.equal(firstNode?.start, 3)
  assert.equal(matchPositionText(draft, firstNode?.end ?? 0)?.data.display, '@审查')
  assert.equal(matchPositionText('@开发 讨论一下', 0), undefined)
})
