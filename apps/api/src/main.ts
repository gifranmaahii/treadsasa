import { NestFactory } from '@nestjs/core'
import { ValidationPipe, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import helmet from 'helmet'
import { AppModule } from './app.module'

async function bootstrap() {
  const app = await NestFactory.create(AppModule)
  const logger = new Logger('Bootstrap')

  const configService = app.get(ConfigService)
  const port = configService.get<number>('PORT', 4000)

  // ── Security ──
  app.use(helmet())

  // ── CORS ──
  const corsOrigins = (configService.get<string>('CORS_ORIGIN', 'http://localhost:3000'))
    .split(',')
    .map(s => s.trim())
  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })

  // ── Global Prefix ──
  app.setGlobalPrefix('api/v1')

  // ── Global Validation Pipe ──
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,           // Strip unknown properties
      forbidNonWhitelisted: true, // Throw error on unknown props
      transform: true,           // Auto-transform types
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  )

  await app.listen(port)
  logger.log(`🚀 ThreadSage API running on http://localhost:${port}/api/v1`)
  logger.log(`📋 Health check: http://localhost:${port}/api/v1/health`)
}

bootstrap()
