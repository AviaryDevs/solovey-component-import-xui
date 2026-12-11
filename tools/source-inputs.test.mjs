import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { sdkCheckout, verifyClosure, verifyProjection } from './source-inputs.mjs'

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const projection = read('../.github/solovey-sources.json')
const references = verifyProjection(projection)
const pin = read('../HOST_UI_PIN.json')
const backend = references['backend.module']
const own = references['component-import-xui.module']
const host = references['host.module']
const lock = { Module: { Path: own }, Require: [{ Path: backend }] }

test('changing the checkout address leaves the historical SDK pin intact', () => {
  const gitOwner = 'NewOwner'
  const repository = `${gitOwner}/${pin.repository.split('/')[1]}`
  const checkout = sdkCheckout({ ...references, 'frontend.repository': repository }, pin)
  assert.deepEqual(checkout, { repository, commit: pin.sourceCommit })
  assert.notEqual(pin.repository, checkout.repository)
  assert.throws(() => sdkCheckout(references, { ...pin, sourceCommit: 'main' }), /Invalid Frontend SDK commit/)
})

test('rejects a modified source projection with the old digest', () => {
  const changed = structuredClone(projection)
  changed.references['frontend.repository'] = 'WrongOwner/' + pin.repository.split('/')[1]
  assert.throws(() => verifyProjection(changed), /digest drift/)
})

test('admits Backend model and SQLite identity packages, not its destination owner', () => {
  verifyClosure(references, lock, [own, backend, host], [`${own}/source`, `${backend}/storage/model`, `${backend}/storage/entityidentity`, `${backend}/storage/sqliteident`])
  assert.throws(() => verifyClosure(references, lock, [own, backend], [`${backend}/storage/sqlite`]), /destination database owner/)
  assert.throws(() => verifyClosure(references, lock, [own, backend, host], [`${host}/coreruntime`]), /Panel runtime/)
  const oldBackend = backend.replace(/\/[^/]+\//, '/PreviousOwner/')
  assert.throws(() => verifyClosure(references, lock, [own, backend, oldBackend], []), /Unexpected first-party module/)
  assert.throws(() => verifyClosure(references, lock, [own, `${backend} => ../backend`], []), /Module replacement/)
})
