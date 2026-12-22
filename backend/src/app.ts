
import Fastify, { type FastifyError } from 'fastify'
import helmet from '@fastify/helmet'
import cors from '@fastify/cors'
import rateLimit from '@fastify/rate-limit'
import swagger from '@fastify/swagger'
import { STATUS_CODES } from 'node:http'
import { Type as T } from '@sinclair/typebox'
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox'
import { ValidationProblem, ProblemDetails, User, Health } from './types.js'
import prismaPlugin from './plugins/prisma.js'

const DEFAULT_USER_EMAIL = 'ivan@example.com'

function httpError(statusCode: number, message: string): FastifyError {
  const err = new Error(message) as FastifyError
  err.statusCode = statusCode
  return err
}

function isPrismaUniqueError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && err.code === 'P2002'
}

const ComputerStatusSchema = T.Union([
  T.Literal('available'),
  T.Literal('occupied'),
  T.Literal('maintenance'),
])

export async function buildApp() {
  const app = Fastify({
    logger: true,
    trustProxy: true,
    schemaErrorFormatter(errors, dataVar) {
      const msg =
        errors.map((e) => e.message).filter(Boolean).join('; ') ||
        'Validation failed'

      return new ValidationProblem(msg, errors, dataVar)
    },
  }).withTypeProvider<TypeBoxTypeProvider>()

  // Подключаем Prisma до регистрации маршрутов
  await app.register(prismaPlugin)

  // Инфраструктурные плагины
  await app.register(helmet)

  // CORS для локального и prod frontend
  await app.register(cors, {
    origin: [
      'https://vanya7002.github.io',
      /^http:\/\/(localhost|127\.0\.0\.1):\d+$/,
    ],
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: false,
  })

  await app.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
    enableDraftSpec: true,
    addHeaders: {
      'x-ratelimit-limit': true,
      'x-ratelimit-remaining': true,
      'x-ratelimit-reset': true,
      'retry-after': true,
    },
    errorResponseBuilder(request, ctx) {
      const seconds = Math.ceil(ctx.ttl / 1000)

      return {
        type: 'about:blank',
        title: 'Too Many Requests',
        status: 429,
        detail: `Rate limit exceeded. Retry in ${seconds} seconds.`,
        instance: request.url,
      } satisfies ProblemDetails
    },
  })

  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'Rooms API',
        version: '1.0.0',
        description: 'HTTP-API, совместимый с RFC 9457 (Problem Details).',
      },
      servers: [{ url: 'http://localhost:3000' }],
      tags: [
        {
          name: 'Computers',
          description: 'Каталог компьютеров и тарифов',
        },
        {
          name: 'Users',
          description: 'Маршруты для управления пользователями',
        },
        {
          name: 'System',
          description: 'Служебные эндпоинты',
        },
      ],
    },
  })

  // Глобальный обработчик ошибок
  app.setErrorHandler<FastifyError | ValidationProblem>(
    (err, req, reply) => {
      const status =
        typeof err.statusCode === 'number' ? err.statusCode : 500

      const isValidation = err instanceof ValidationProblem

      const problem = {
        type: 'about:blank',
        title: STATUS_CODES[status] ?? 'Error',
        status,
        detail: err.message || 'Unexpected error',
        instance: req.url,
        ...(isValidation ? { errorsText: err.message } : {}),
      }

      reply.code(status).type('application/problem+json').send(problem)
    },
  )

  // Обработчик несуществующих маршрутов
  app.setNotFoundHandler((request, reply) => {
    reply.code(404).type('application/problem+json').send({
      type: 'about:blank',
      title: 'Not Found',
      status: 404,
      detail: `Route ${request.method} ${request.url} not found`,
      instance: request.url,
    } satisfies ProblemDetails)
  })

  // Справка по доступным маршрутам API
  app.get('/api', async () => ({
    ok: true,
    endpoints: [
      '/api/health',
      '/api/me',
      '/api/me/topup',
      '/api/computers',
      '/api/computer-types',
      '/api/sessions',
      '/api/statistics',
      '/api/users',
      '/openapi.json',
    ],
  }))

  const getOrCreateDefaultUser = () =>
    app.prisma.user.upsert({
      where: { email: DEFAULT_USER_EMAIL },
      update: {},
      create: { email: DEFAULT_USER_EMAIL, name: 'Иван Петров', balance: 1500 },
      select: { id: true, email: true, name: true, balance: true },
    })

  // Профиль и баланс текущего пользователя
  app.get(
    '/api/me',
    {
      schema: {
        operationId: 'getMe',
        tags: ['Users'],
        summary: 'Возвращает профиль и баланс текущего пользователя',
      },
    },
    async () => getOrCreateDefaultUser(),
  )

  // Пополнение баланса
  app.post(
    '/api/me/topup',
    {
      schema: {
        operationId: 'topupBalance',
        tags: ['Users'],
        summary: 'Пополняет баланс пользователя',
        body: T.Object({
          amount: T.Integer({ minimum: 100, maximum: 50000 }),
        }),
      },
    },
    async (request) => {
      const { amount } = request.body
      const user = await getOrCreateDefaultUser()
      return app.prisma.user.update({
        where: { id: user.id },
        data: { balance: { increment: amount } },
        select: { id: true, email: true, name: true, balance: true },
      })
    },
  )

  // Список игровых сессий (бронирований)
  app.get(
    '/api/sessions',
    {
      schema: {
        operationId: 'listSessions',
        tags: ['Computers'],
        summary: 'Возвращает список сессий бронирования',
      },
    },
    async (request) => {
      const query = request.query as { status?: string }
      const where =
        query.status === 'active' || query.status === 'completed'
          ? { status: query.status as 'active' | 'completed' }
          : {}
      const [items, total] = await Promise.all([
        app.prisma.session.findMany({
          where,
          orderBy: { startedAt: 'desc' },
          include: {
            computer: {
              select: {
                id: true,
                number: true,
                status: true,
                type: { select: { id: true, name: true, pricePerHour: true } },
              },
            },
            user: { select: { id: true, name: true, email: true } },
          },
        }),
        app.prisma.session.count({ where }),
      ])
      return { items, total }
    },
  )

  // Бронирование компьютера (атомарное списание баланса и блокировка ПК)
  app.post(
    '/api/sessions',
    {
      schema: {
        operationId: 'createSession',
        tags: ['Computers'],
        summary: 'Бронирует свободный компьютер и списывает стоимость с баланса',
        body: T.Object({
          computerId: T.Integer({ minimum: 1 }),
          durationHours: T.Integer({ minimum: 1, maximum: 12 }),
        }),
      },
    },
    async (request, reply) => {
      const { computerId, durationHours } = request.body
      const result = await app.prisma.$transaction(async (tx) => {
        const user = await tx.user.upsert({
          where: { email: DEFAULT_USER_EMAIL },
          update: {},
          create: { email: DEFAULT_USER_EMAIL, name: 'Иван Петров', balance: 1500 },
        })
        const computer = await tx.computer.findUnique({
          where: { id: computerId },
          include: { type: true },
        })
        if (!computer) {
          throw httpError(404, 'Компьютер не найден')
        }
        const reserved = await tx.computer.updateMany({
          where: { id: computerId, status: 'available' },
          data: { status: 'occupied' },
        })
        if (reserved.count === 0) {
          throw httpError(409, 'Компьютер уже занят или находится на обслуживании')
        }
        const cost = computer.type.pricePerHour * durationHours
        const charged = await tx.user.updateMany({
          where: { id: user.id, balance: { gte: cost } },
          data: { balance: { decrement: cost } },
        })
        if (charged.count === 0) {
          throw httpError(400, `Недостаточно средств на балансе. Требуется ${cost} ₽`)
        }
        const startedAt = new Date()
        const endsAt = new Date(startedAt.getTime() + durationHours * 3_600_000)
        const session = await tx.session.create({
          data: {
            userId: user.id,
            computerId,
            durationHours,
            cost,
            status: 'active',
            startedAt,
            endsAt,
          },
          include: {
            computer: {
              select: {
                id: true,
                number: true,
                status: true,
                type: { select: { id: true, name: true, pricePerHour: true } },
              },
            },
            user: { select: { id: true, name: true, email: true } },
          },
        })
        const updatedUser = await tx.user.findUniqueOrThrow({
          where: { id: user.id },
          select: { balance: true },
        })
        return { session, balance: updatedUser.balance }
      })
      return reply.code(201).send(result)
    },
  )

  // Завершение активной сессии и освобождение компьютера
  app.post(
    '/api/sessions/:id/finish',
    {
      schema: {
        operationId: 'finishSession',
        tags: ['Computers'],
        summary: 'Завершает активную сессию и освобождает компьютер',
        params: T.Object({
          id: T.Integer({ minimum: 1 }),
        }),
      },
    },
    async (request) => {
      const { id } = request.params
      return app.prisma.$transaction(async (tx) => {
        const existing = await tx.session.findUnique({ where: { id } })
        if (!existing) {
          throw httpError(404, 'Сессия не найдена')
        }
        const closed = await tx.session.updateMany({
          where: { id, status: 'active' },
          data: { status: 'completed', finishedAt: new Date() },
        })
        if (closed.count === 0) {
          throw httpError(409, 'Сессия уже завершена')
        }
        await tx.computer.updateMany({
          where: { id: existing.computerId, status: 'occupied' },
          data: { status: 'available' },
        })
        const session = await tx.session.findUniqueOrThrow({
          where: { id },
          include: {
            computer: {
              select: {
                id: true,
                number: true,
                status: true,
                type: { select: { id: true, name: true, pricePerHour: true } },
              },
            },
            user: { select: { id: true, name: true, email: true } },
          },
        })
        return { session }
      })
    },
  )

  // Сводная статистика клуба
  app.get(
    '/api/statistics',
    {
      schema: {
        operationId: 'getStatistics',
        tags: ['Computers'],
        summary: 'Возвращает сводную статистику по парку ПК, сессиям и выручке',
      },
    },
    async () => {
      const startOfToday = new Date()
      startOfToday.setHours(0, 0, 0, 0)

      const [types, computers, activeSessions, totalSessions, todayAgg, totalAgg] =
        await Promise.all([
          app.prisma.computerType.findMany({
            orderBy: { id: 'asc' },
            select: { id: true, name: true },
          }),
          app.prisma.computer.findMany({
            select: { status: true, typeId: true },
          }),
          app.prisma.session.count({ where: { status: 'active' } }),
          app.prisma.session.count(),
          app.prisma.session.aggregate({
            where: { startedAt: { gte: startOfToday } },
            _count: { _all: true },
            _sum: { cost: true },
          }),
          app.prisma.session.aggregate({
            _sum: { cost: true },
          }),
        ])

      const totalComputers = computers.length
      let availableComputers = 0
      let occupiedComputers = 0
      let maintenanceComputers = 0
      for (const pc of computers) {
        if (pc.status === 'available') availableComputers++
        else if (pc.status === 'occupied') occupiedComputers++
        else if (pc.status === 'maintenance') maintenanceComputers++
      }

      const byType = types.map((t) => {
        const list = computers.filter((c) => c.typeId === t.id)
        const occupied = list.filter((c) => c.status === 'occupied').length
        const available = list.filter((c) => c.status === 'available').length
        return {
          typeId: t.id,
          name: t.name,
          total: list.length,
          occupied,
          available,
          percent: list.length > 0 ? Math.round((occupied / list.length) * 100) : 0,
        }
      })

      return {
        totalComputers,
        availableComputers,
        occupiedComputers,
        maintenanceComputers,
        activeSessions,
        totalSessions,
        todaySessions: todayAgg._count._all,
        todayRevenue: todayAgg._sum.cost ?? 0,
        totalRevenue: totalAgg._sum.cost ?? 0,
        utilization: {
          overallPercent:
            totalComputers > 0 ? Math.round((occupiedComputers / totalComputers) * 100) : 0,
          byType,
        },
      }
    },
  )

  // Каталог типов компьютеров
  app.get(
    '/api/computer-types',
    {
      schema: {
        operationId: 'listComputerTypes',
        tags: ['Computers'],
        summary: 'Возвращает список типов компьютеров',
      },
    },
    async (request) => {
      const query = request.query as { page?: string }
      const page = Math.max(1, Number(query.page ?? 1) || 1)
      const pageSize = 50
      const [items, total] = await Promise.all([
        app.prisma.computerType.findMany({
          orderBy: { id: 'asc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
          select: { id: true, name: true, pricePerHour: true },
        }),
        app.prisma.computerType.count(),
      ])
      return { items, page, total }
    },
  )

  // Список компьютеров
  app.get(
    '/api/computers',
    {
      schema: {
        operationId: 'listComputers',
        tags: ['Computers'],
        summary: 'Возвращает список компьютеров',
      },
    },
    async (request) => {
      const query = request.query as { page?: string; status?: string; typeId?: string }
      const page = Math.max(1, Number(query.page ?? 1) || 1)
      const pageSize = 50
      const rawTypeId = query.typeId?.trim()
      const parsedTypeId = rawTypeId ? Number(rawTypeId) : Number.NaN
      const where = {
        ...(query.status && ['available', 'occupied', 'maintenance'].includes(query.status)
          ? { status: query.status as 'available' | 'occupied' | 'maintenance' }
          : {}),
        ...(Number.isInteger(parsedTypeId) ? { typeId: parsedTypeId } : {}),
      }
      const [items, total] = await Promise.all([
        app.prisma.computer.findMany({
          where,
          orderBy: { id: 'asc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
          select: { id: true, number: true, typeId: true, status: true },
        }),
        app.prisma.computer.count({ where }),
      ])
      return { items, page, total }
    },
  )

  // Добавление нового компьютера
  app.post(
    '/api/computers',
    {
      schema: {
        operationId: 'createComputer',
        tags: ['Computers'],
        summary: 'Добавляет новый компьютер',
        body: T.Object({
          number: T.String({ minLength: 1, maxLength: 32 }),
          typeId: T.Integer({ minimum: 1 }),
          status: T.Optional(ComputerStatusSchema),
        }),
      },
    },
    async (request, reply) => {
      const number = request.body.number.trim()
      if (!number) throw httpError(400, 'Укажите номер компьютера')
      const computerType = await app.prisma.computerType.findUnique({
        where: { id: request.body.typeId },
        select: { id: true },
      })
      if (!computerType) throw httpError(400, 'Указанный тип компьютера не найден')
      try {
        const created = await app.prisma.computer.create({
          data: {
            number,
            typeId: request.body.typeId,
            status: request.body.status ?? 'available',
          },
          select: { id: true, number: true, typeId: true, status: true },
        })
        return reply.code(201).send(created)
      } catch (err) {
        if (isPrismaUniqueError(err)) {
          throw httpError(409, `Компьютер «${number}» уже существует`)
        }
        throw err
      }
    },
  )

  // Редактирование компьютера
  app.patch(
    '/api/computers/:id',
    {
      schema: {
        operationId: 'updateComputer',
        tags: ['Computers'],
        summary: 'Обновляет параметры компьютера',
        params: T.Object({
          id: T.Integer({ minimum: 1 }),
        }),
        body: T.Object({
          number: T.Optional(T.String({ minLength: 1, maxLength: 32 })),
          typeId: T.Optional(T.Integer({ minimum: 1 })),
          status: T.Optional(ComputerStatusSchema),
        }),
      },
    },
    async (request) => {
      const { id } = request.params
      const existing = await app.prisma.computer.findUnique({ where: { id } })
      if (!existing) throw httpError(404, 'Компьютер не найден')

      const data: { number?: string; typeId?: number; status?: 'available' | 'occupied' | 'maintenance' } = {}
      if (request.body.number !== undefined) {
        const trimmed = request.body.number.trim()
        if (!trimmed) throw httpError(400, 'Укажите номер компьютера')
        data.number = trimmed
      }
      if (request.body.typeId !== undefined) {
        const computerType = await app.prisma.computerType.findUnique({
          where: { id: request.body.typeId },
          select: { id: true },
        })
        if (!computerType) throw httpError(400, 'Указанный тип компьютера не найден')
        data.typeId = request.body.typeId
      }
      if (request.body.status !== undefined) {
        data.status = request.body.status
      }

      try {
        return await app.prisma.$transaction(async (tx) => {
          if (data.status === 'available' || data.status === 'maintenance') {
            await tx.session.updateMany({
              where: { computerId: id, status: 'active' },
              data: { status: 'completed', finishedAt: new Date() },
            })
          }
          return tx.computer.update({
            where: { id },
            data,
            select: { id: true, number: true, typeId: true, status: true },
          })
        })
      } catch (err) {
        if (isPrismaUniqueError(err)) {
          throw httpError(409, `Компьютер «${data.number}» уже существует`)
        }
        throw err
      }
    },
  )

  // Получение списка пользователей
  app.get(
    '/api/users',
    {
      schema: {
        operationId: 'listUsers',
        tags: ['Users'],
        summary: 'Возвращает список пользователей',
        response: {
          200: {
            description: 'Список пользователей',
            content: {
              'application/json': {
                schema: T.Array(User),
              },
            },
          },
          429: {
            description: 'Too Many Requests',
            content: {
              'application/problem+json': {
                schema: ProblemDetails,
              },
            },
          },
          500: {
            description: 'Internal Server Error',
            content: {
              'application/problem+json': {
                schema: ProblemDetails,
              },
            },
          },
        },
      },
    },
    async () =>
      app.prisma.user.findMany({
        select: {
          id: true,
          email: true,
        },
      }),
  )

  // Проверка работоспособности сервера и базы данных
  app.get(
    '/api/health',
    {
      schema: {
        operationId: 'health',
        tags: ['System'],
        summary: 'Health/Readiness',
        description: 'Проверяет, что процесс жив и база данных отвечает.',
        response: {
          200: {
            description: 'Ready',
            content: {
              'application/json': {
                schema: Health,
              },
            },
          },
          503: {
            description: 'Temporarily unavailable',
            content: {
              'application/problem+json': {
                schema: ProblemDetails,
              },
            },
          },
        },
      },
    },
    async (_req, reply) => {
      try {
        await app.prisma.$queryRaw`SELECT 1`

        return { ok: true } as Health
      } catch (error) {
        app.log.error({ err: error }, 'Health check failed')

        return reply.code(503).type('application/problem+json').send({
          type: 'https://example.com/problems/dependency-unavailable',
          title: 'Service Unavailable',
          status: 503,
          detail: 'Database ping failed',
          instance: '/api/health',
        } satisfies ProblemDetails)
      }
    },
  )

  // OpenAPI JSON
  app.get(
    '/openapi.json',
    {
      schema: {
        hide: true,
      },
    },
    async (_req, reply) => {
      return reply.type('application/json').send(app.swagger())
    },
  )

  return app
}
