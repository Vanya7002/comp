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

  it('GET /api returns API info and available endpoints', async () => {
    const res = await app.inject({ method: 'GET', url: '/api' })
    assert.equal(res.statusCode, 200)
    const body = res.json() as { ok: boolean; endpoints: string[] }
    assert.equal(body.ok, true)
    assert.ok(body.endpoints.includes('/api/health'))
    assert.ok(body.endpoints.includes('/api/computers'))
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

  it('GET /api/me and POST /api/me/topup persist balance changes and validate amount', async () => {
    const beforeMe = await app.inject({ method: 'GET', url: '/api/me' })
    assert.equal(beforeMe.statusCode, 200)
    const initial = beforeMe.json() as { id: string; email: string; name: string; balance: number }
    assert.equal(initial.email, 'ivan@example.com')
    assert.equal(typeof initial.balance, 'number')

    const badSmall = await app.inject({
      method: 'POST',
      url: '/api/me/topup',
      payload: { amount: 50 },
    })
    assert.equal(badSmall.statusCode, 400)

    const badNeg = await app.inject({
      method: 'POST',
      url: '/api/me/topup',
      payload: { amount: -100 },
    })
    assert.equal(badNeg.statusCode, 400)

    const topup = await app.inject({
      method: 'POST',
      url: '/api/me/topup',
      payload: { amount: 500 },
    })
    assert.equal(topup.statusCode, 200)
    const updated = topup.json() as { balance: number }
    assert.equal(updated.balance, initial.balance + 500)

    const afterMe = await app.inject({ method: 'GET', url: '/api/me' })
    assert.equal((afterMe.json() as { balance: number }).balance, initial.balance + 500)

    // Restore initial balance for test isolation
    await app.prisma.user.update({ where: { id: initial.id }, data: { balance: initial.balance } })
  })

  it('POST /api/sessions books an available PC, deducts balance, blocks double-booking, and finishes cleanly', async () => {
    const meBefore = (await app.inject({ method: 'GET', url: '/api/me' })).json() as {
      id: string
      balance: number
    }

    // Book PC01 (id=1, Обычный, 100 ₽/h) for 2 hours => cost 200
    const created = await app.inject({
      method: 'POST',
      url: '/api/sessions',
      payload: { computerId: 1, durationHours: 2 },
    })
    assert.equal(created.statusCode, 201)
    const createBody = created.json() as {
      session: { id: number; status: string; durationHours: number; cost: number; computer: { id: number; number: string } }
      balance: number
    }
    assert.equal(createBody.session.status, 'active')
    assert.equal(createBody.session.durationHours, 2)
    assert.equal(createBody.session.cost, 200)
    assert.equal(createBody.session.computer.number, 'PC01')
    assert.equal(createBody.balance, meBefore.balance - 200)

    // Computer must now be occupied
    const pcsAfterBook = (await app.inject({ method: 'GET', url: '/api/computers?page=1' })).json() as {
      items: Array<{ id: number; status: string }>
    }
    assert.equal(pcsAfterBook.items.find((c) => c.id === 1)?.status, 'occupied')

    // Double-booking the same PC must fail with 409
    const doubleBook = await app.inject({
      method: 'POST',
      url: '/api/sessions',
      payload: { computerId: 1, durationHours: 1 },
    })
    assert.equal(doubleBook.statusCode, 409)

    // Active sessions list contains our session
    const activeList = (await app.inject({ method: 'GET', url: '/api/sessions?status=active' })).json() as {
      items: Array<{ id: number; status: string }>
    }
    assert.ok(activeList.items.some((s) => s.id === createBody.session.id))

    // Finish session frees PC01
    const finished = await app.inject({
      method: 'POST',
      url: `/api/sessions/${createBody.session.id}/finish`,
    })
    assert.equal(finished.statusCode, 200)
    assert.equal((finished.json() as { session: { status: string } }).session.status, 'completed')

    const pcsAfterFinish = (await app.inject({ method: 'GET', url: '/api/computers?page=1' })).json() as {
      items: Array<{ id: number; status: string }>
    }
    assert.equal(pcsAfterFinish.items.find((c) => c.id === 1)?.status, 'available')

    // Finishing twice fails with 409
    const finishAgain = await app.inject({
      method: 'POST',
      url: `/api/sessions/${createBody.session.id}/finish`,
    })
    assert.equal(finishAgain.statusCode, 409)

    // Cleanup test session and restore balance
    await app.prisma.session.delete({ where: { id: createBody.session.id } })
    await app.prisma.user.update({ where: { id: meBefore.id }, data: { balance: meBefore.balance } })
  })

  it('POST /api/sessions rejects booking when balance is insufficient without locking PC', async () => {
    const me = (await app.inject({ method: 'GET', url: '/api/me' })).json() as {
      id: string
      balance: number
    }
    await app.prisma.user.update({ where: { id: me.id }, data: { balance: 50 } })

    try {
      const res = await app.inject({
        method: 'POST',
        url: '/api/sessions',
        payload: { computerId: 3, durationHours: 2 },
      })
      assert.equal(res.statusCode, 400)

      // PC03 must remain available
      const pcs = (await app.inject({ method: 'GET', url: '/api/computers?page=1' })).json() as {
        items: Array<{ id: number; status: string }>
      }
      assert.equal(pcs.items.find((c) => c.id === 3)?.status, 'available')
    } finally {
      await app.prisma.user.update({ where: { id: me.id }, data: { balance: me.balance } })
    }
  })

  it('POST /api/computers creates a PC, rejects duplicates, and PATCH /api/computers/:id updates it', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/computers',
      payload: { number: 'PC99', typeId: 2, status: 'available' },
    })
    assert.equal(created.statusCode, 201)
    const pc = created.json() as { id: number; number: string; typeId: number; status: string }
    assert.equal(pc.number, 'PC99')
    assert.equal(pc.typeId, 2)
    assert.equal(pc.status, 'available')

    try {
      // Duplicate number must return 409
      const dup = await app.inject({
        method: 'POST',
        url: '/api/computers',
        payload: { number: 'PC99', typeId: 1 },
      })
      assert.equal(dup.statusCode, 409)

      // Invalid typeId must return 400
      const badType = await app.inject({
        method: 'POST',
        url: '/api/computers',
        payload: { number: 'PC98', typeId: 9999 },
      })
      assert.equal(badType.statusCode, 400)

      // PATCH updates number, typeId, and status
      const updated = await app.inject({
        method: 'PATCH',
        url: `/api/computers/${pc.id}`,
        payload: { number: 'PC99-VIP', typeId: 1, status: 'maintenance' },
      })
      assert.equal(updated.statusCode, 200)
      const edited = updated.json() as { id: number; number: string; typeId: number; status: string }
      assert.equal(edited.id, pc.id)
      assert.equal(edited.number, 'PC99-VIP')
      assert.equal(edited.typeId, 1)
      assert.equal(edited.status, 'maintenance')

      // PATCH non-existent id returns 404
      const missing = await app.inject({
        method: 'PATCH',
        url: '/api/computers/999999',
        payload: { status: 'available' },
      })
      assert.equal(missing.statusCode, 404)
    } finally {
      await app.prisma.computer.delete({ where: { id: pc.id } })
    }
  })

  it('GET /api/statistics returns real computer counts, utilization, and revenue', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/statistics' })
    assert.equal(res.statusCode, 200)
    const stats = res.json() as {
      totalComputers: number
      availableComputers: number
      occupiedComputers: number
      maintenanceComputers: number
      activeSessions: number
      totalSessions: number
      todaySessions: number
      todayRevenue: number
      totalRevenue: number
      utilization: {
        overallPercent: number
        byType: Array<{ typeId: number; name: string; total: number; occupied: number; available: number; percent: number }>
      }
    }
    assert.equal(stats.totalComputers, 15)
    assert.equal(stats.availableComputers, 9)
    assert.equal(stats.occupiedComputers, 4)
    assert.equal(stats.maintenanceComputers, 2)
    assert.equal(stats.utilization.overallPercent, Math.round((4 / 15) * 100))
    assert.equal(stats.utilization.byType.length, 2)
    const regular = stats.utilization.byType.find((t) => t.name === 'Обычный')
    const vip = stats.utilization.byType.find((t) => t.name === 'VIP')
    assert.ok(regular && vip)
    assert.equal(regular.total, 9)
    assert.equal(regular.occupied, 3)
    assert.equal(vip.total, 6)
    assert.equal(vip.occupied, 1)

    // Book a session and confirm live stats reflect it
    const meBefore = (await app.inject({ method: 'GET', url: '/api/me' })).json() as {
      id: string
      balance: number
    }
    const created = (
      await app.inject({
        method: 'POST',
        url: '/api/sessions',
        payload: { computerId: 1, durationHours: 2 },
      })
    ).json() as { session: { id: number } }

    try {
      const after = (await app.inject({ method: 'GET', url: '/api/statistics' })).json() as typeof stats
      assert.equal(after.occupiedComputers, stats.occupiedComputers + 1)
      assert.equal(after.availableComputers, stats.availableComputers - 1)
      assert.equal(after.activeSessions, stats.activeSessions + 1)
      assert.equal(after.todaySessions, stats.todaySessions + 1)
      assert.equal(after.todayRevenue, stats.todayRevenue + 200)
      assert.equal(after.totalRevenue, stats.totalRevenue + 200)
    } finally {
      await app.inject({ method: 'POST', url: `/api/sessions/${created.session.id}/finish` })
      await app.prisma.session.delete({ where: { id: created.session.id } })
      await app.prisma.user.update({ where: { id: meBefore.id }, data: { balance: meBefore.balance } })
    }
  })
})
