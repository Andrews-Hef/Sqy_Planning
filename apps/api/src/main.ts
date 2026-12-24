import 'dotenv/config'
import 'reflect-metadata'
import { Logger } from '@nestjs/common'
import { HttpAdapterHost, NestFactory } from '@nestjs/core'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import { json, type NextFunction, type Request, type Response } from 'express'
import { AppModule } from './app.module'
import { ApiExceptionFilter } from './common/api-exception.filter'
import { checkEnv } from './common/env'
import { PrismaExceptionFilter } from './common/prisma-exception.filter'
import { createValidationPipe } from './common/validation.pipe'

async function bootstrap() {
  checkEnv()
  const app = await NestFactory.create<NestExpressApplication>(AppModule)
  // Behind Caddy (private Docker network): read the client IP from X-Forwarded-For.
  app.set('trust proxy', 'loopback, linklocal, uniquelocal')
  app.setGlobalPrefix('api')
  // A CSV import (1 MB, 1 000 rows) travels as base64 in JSON: above the default 100 KB limit.
  // Same for an import of up to 100 songs with their lyrics.
  // Wrapped: Nest skips its global JSON parser if it finds a middleware named "jsonParser".
  const importJson = json({ limit: '2mb' })
  app.use(['/api/people/import', '/api/songs/import'], function importBodyParser(req: Request, res: Response, next: NextFunction) {
    importJson(req, res, next)
  })
  app.useGlobalPipes(createValidationPipe())
  const { httpAdapter } = app.get(HttpAdapterHost)
  // Nest tries the last filter first: the catch-all one comes first.
  app.useGlobalFilters(new ApiExceptionFilter(httpAdapter), new PrismaExceptionFilter(httpAdapter))
  app.enableShutdownHooks()

  // Only needed when the front is served from another origin than the API.
  if (process.env.CORS_ORIGIN) app.enableCors({ origin: process.env.CORS_ORIGIN.split(','), credentials: true })

  if (process.env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder().setTitle('Rassemble API').setVersion('1.0').addBearerAuth().build()
    SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, config))
  }

  const port = Number(process.env.PORT ?? 3000)
  await app.listen(port)
  Logger.log(`API prête sur http://localhost:${port}/api`, 'Bootstrap')
}

void bootstrap()
