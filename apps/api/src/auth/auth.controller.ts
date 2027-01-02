import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common'
import { Throttle, ThrottlerGuard } from '@nestjs/throttler'
import type { AuthUser } from '@rassemble/shared'
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator'
import { AuthService } from './auth.service'
import { CurrentUser, Public } from './decorators'
import { MIN_PASSWORD_LENGTH } from './tokens'

class LoginDto {
  @IsEmail({}, { message: 'Adresse e-mail invalide' })
  email: string

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  password: string
}

class RefreshDto {
  @IsString()
  refreshToken: string
}

export class NewPasswordDto {
  @IsString()
  @MinLength(MIN_PASSWORD_LENGTH, { message: `Le mot de passe doit faire au moins ${MIN_PASSWORD_LENGTH} caractères` })
  @MaxLength(200)
  password: string
}

class ChangePasswordDto extends NewPasswordDto {
  @IsString()
  @MaxLength(200)
  currentPassword: string
}

const MINUTE = 60_000
/** Everyone in the hall comes out with the same IP address: 300 people arriving together must fit in these limits. */
const HALL = { limit: 400, ttl: MINUTE }

/**
 * Rate-limited per client IP. Password guessing is held back by a second, stricter limit on each
 * account (`account`, see auth.module.ts); a session or a link cannot be guessed.
 */
@UseGuards(ThrottlerGuard)
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle({ default: HALL })
  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto.email, dto.password)
  }

  @Public()
  @Throttle({ default: { limit: 600, ttl: MINUTE } })
  @Post('refresh')
  @HttpCode(200)
  refresh(@Body() dto: RefreshDto) {
    return this.auth.refresh(dto.refreshToken)
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return user
  }

  @Throttle({ default: { limit: 10, ttl: MINUTE } })
  @Post('password')
  @HttpCode(200)
  changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    return this.auth.changePassword(user.id, dto.currentPassword, dto.password)
  }

  @Public()
  @Throttle({ default: HALL })
  @Get('links/:token')
  linkInfo(@Param('token') token: string) {
    return this.auth.linkInfo(token)
  }

  @Public()
  @Throttle({ default: HALL })
  @Post('links/:token')
  @HttpCode(200)
  acceptLink(@Param('token') token: string, @Body() dto: NewPasswordDto) {
    return this.auth.acceptLink(token, dto.password)
  }
}
