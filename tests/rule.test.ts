// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import RuleEditor from '../src/components/RuleEditor.vue'

it('emits an immutable rule when setting a mode and a numeric retention rule', async () => {
  const original = {}
  const editor = mount(RuleEditor, { props: { modelValue: original } })
  await editor.find('select').setValue('FULL_MASK')
  expect(editor.emitted('update:modelValue')?.at(-1)?.[0]).toEqual({ mode: 'FULL_MASK' })
  await editor.setProps({ modelValue: { mode: 'FULL_MASK' } })
  await editor.find('input[type=number]').setValue('2')
  expect(editor.emitted('update:modelValue')?.at(-1)?.[0]).toEqual({ mode: 'FULL_MASK', start: 2 })
  expect(original).toEqual({})
})
