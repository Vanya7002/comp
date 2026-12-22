import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../src/app.js'

type AppInstance = Awaited<ReturnType<typeof buildApp>>

describe('Computer Club Backend API', () => {
  let app: AppInstance

  before(async () => {
    app = await buildApp()
    await app.ready()
  })

  after(async () => {
    await app?.close()
  })

  it('GET /api/health returns ok: true when DB is reachable', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' })
    assert.equal(res.statusCode, 200)
    assert.deepEqual(res.json(), { ok: true })
  })

  it('GET /api/computer-types returns seeded types', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/computer-types?page=1' })
    assert.equal(res.statusCode, 200)
    const body = res.json() as {
      items: Array<{ id: number; name: string; pricePerHour: number }>
      page: number
      total: number
    }
    assert.equal(body.page, 1)
    assert.equal(body.total, 2)
    assert.equal(body.items.length, 2)
    assert.deepEqual(
      body.items.map((t) => ({ name: t.name, pricePerHour: t.pricePerHour })),
      [
        { name: 'Обычный', pricePerHour: 100 },
        { name: 'VIP', pricePerHour: 180 },
      ],
    )
  })

  it('GET /api/computers returns all 15 seeded computers', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/computers?page=1' })
    assert.equal(res.statusCode, 200)
    const body = res.json() as {
      items: Array<{ id: number; number: string; typeId: number; status: string }>
      page: number
      total: number
    }
    assert.equal(body.page, 1)
    assert.equal(body.total, 15)
    assert.equal(body.items.length, 15)
    assert.equal(body.items[0].number, 'PC01')
  })

  it('GET /api/computers filters by status and typeId', async () => {
    const byStatus = await app.inject({ method: 'GET', url: '/api/computers?status=available' })
    assert.equal(byStatus.statusCode, 200)
    const statusBody = byStatus.json() as { items: Array<{ status: string }>; total: number }
    assert.equal(statusBody.total, 9)
    assert.ok(statusBody.items.every((c) => c.status === 'available'))

    const byType = await app.inject({ method: 'GET', url: '/api/computers?typeId=2' })
    assert.equal(byType.statusCode, 200)
    const typeBody = byType.json() as { items: Array<{ typeId: number }>; total: number }
    assert.equal(typeBody.total, 6)
    assert.ok(typeBody.items.every((c) => c.typeId === 2))
  })

  it('GET /api/computers ignores blank typeId query param', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/computers?typeId=%20' })
    assert.equal(res.statusCode, 200)
    const body = res.json() as { total: number }
    assert.equal(body.total, 15)
  })

  it('GET /api/users returns an array', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/users' })
    assert.equal(res.statusCode, 200)
    assert.ok(Array.isArray(res.json()))
  })

  it('GET /openapi.json returns OpenAPI spec with computers and health paths', async () => {
    const res = await app.inject({ method: 'GET', url: '/openapi.json' })
    assert.equal(res.statusCode, 200)
    const spec = res.json() as { openapi: string; paths: Record<string, unknown> }
    assert.equal(spec.openapi, '3.1.0')
    assert.ok('/api/health' in spec.paths)
    assert.ok('/api/users' in spec.paths)
    assert.ok('/api/computers' in spec.paths)
    assert.ok('/api/computer-types' in spec.paths)
  })

  it('returns RFC 9457 Problem Details on unknown route', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/nonexistent' })
    assert.equal(res.statusCode, 404)
    assert.match(String(res.headers['content-type']), /application\/problem\+json/)
    const body = res.json() as { status: number; title: string }
    assert.equal(body.status, 404)
    assert.equal(body.title, 'Not Found')
  })

  it('sets CORS headers for allowed origins', async () => {
    for (const origin of ['http://localhost:5173', 'https://vanya7002.github.io']) {
      const res = await app.inject({
        method: 'GET',
        url: '/api/health',
        headers: { origin },
      })
      assert.equal(res.headers['access-control-allow-origin'], origin)
    }
  })
})
