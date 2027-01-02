import { Module } from '@nestjs/common'
import { APP_GUARD } from '@nestjs/core'
import { JwtModule } from '@nestjs/jwt'
import { ThrottlerModule, type ThrottlerModuleOptions } from '@nestjs/throttler'
import type { Request } from 'express'
import { AuthController } from './auth.controller'
import { AuthService } from './auth.service'
import { JwtAuthGuard, RolesGuard } from './guards'

/** The e-mail of a sign-in or of a request for an account, before validation: no other limited route has one. */
const emailOf = (req: Request) => {
  const email: unknown = req.body?.email
  return typeof email === 'string' ? email.trim().toLowerCase() : undefined
}

export const THROTTLING: ThrottlerModuleOptions = {
  throttlers: [
    { ttl: 60_000, limit: 60 },
    // Attempts on one account from one address, however many people share that address.
    { name: 'account', ttl: 60_000, limit: 10, skipIf: (ctx) => !emailOf(ctx.switchToHttp().getRequest()), getTracker: (req) => `${req.ip} ${emailOf(req as Request)}` },
  ],
  errorMessage: 'Trop de tentatives. Réessayez dans une minute.',
}

@Module({
  imports: [JwtModule.register({ global: true }), ThrottlerModule.forRoot(THROTTLING)],
  controllers: [AuthController],
  providers: [
    AuthService,
    // Order matters: authenticate first, then check roles.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AuthModule {}
