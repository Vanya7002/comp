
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
