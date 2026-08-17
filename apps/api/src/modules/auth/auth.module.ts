import { Module } from '@nestjs/common'
import { BullModule, getQueueToken } from '@nestjs/bullmq'
import { JwtModule } from '@nestjs/jwt'
import { PassportModule } from '@nestjs/passport'
import { ConfigService } from '@nestjs/config'
import { Logger } from '@nestjs/common'
import { AuthController } from './auth.controller'
import { AuthService } from './auth.service'
import { AppRegistryPort } from './app-registry.port'
import { RedisAppRegistryAdapter } from './adapters/redis-app-registry.adapter'
import { InMemoryAppRegistryAdapter } from './adapters/in-memory-app-registry.adapter'
import { parseAppConfig } from './app-config'
import { EncryptionService } from './encryption.service'
import { JwtStrategy } from './strategies/jwt.strategy'

@Module({
  imports: [
    BullModule.registerQueue({ name: 'ai-automation' }),
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('NEXTAUTH_SECRET'),
        signOptions: { expiresIn: '30d' },
      }),
    }),
    BullModule.registerQueue({ name: 'analytics-fetch' }),
  ],
  controllers: [AuthController],
  providers: [
    {
      provide: AppRegistryPort,
      useFactory: (config: ConfigService, queue: import('bullmq').Queue) => {
        const parsed = parseAppConfig({
          THREADS_CLIENT_ID: config.get<string>('THREADS_CLIENT_ID'),
          THREADS_CLIENT_SECRET: config.get<string>('THREADS_CLIENT_SECRET'),
          THREADS_CLIENT_IDS: config.get<string>('THREADS_CLIENT_IDS'),
          THREADS_CLIENT_SECRETS: config.get<string>('THREADS_CLIENT_SECRETS'),
        })
        const backend = config.get<string>('APP_REGISTRY_BACKEND', 'redis')
        return backend === 'memory'
          ? new InMemoryAppRegistryAdapter(parsed)
          : new RedisAppRegistryAdapter(parsed, queue)
      },
      inject: [ConfigService, getQueueToken('ai-automation')],
    },
AuthService, EncryptionService, JwtStrategy],
  exports: [AuthService, EncryptionService, JwtStrategy, AppRegistryPort],
})
export class AuthModule {}
