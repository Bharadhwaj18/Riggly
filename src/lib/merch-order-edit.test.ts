import { expect, it } from 'vitest'
import { changesFrom, changesProblem, pickChanges } from './merch-order-edit'

it('sends only what changed, including a detail that was cleared', () => {
  expect(changesFrom({ customer_name: 'Asha', phone: '000', city: null }, { customer_name: 'Asha ', phone: '', city: '', notes: ' Gift ' })).toEqual({ phone: '', notes: 'Gift' })
})
it('never lets anything but details through', () => {
  expect(pickChanges({ city: 'Testville', total: '1', lines: 'x' } as never)).toEqual({ city: 'Testville' })
})
it('needs a name and a real email, when those change', () => {
  expect(changesProblem({ customer_name: ' ' })).toMatch(/name/)
  expect(changesProblem({ email: 'asha@example' })).toMatch(/email/)
  expect(changesProblem({ email: '' })).toBeNull()
  expect(changesProblem({ city: 'Testville' })).toBeNull()
})
