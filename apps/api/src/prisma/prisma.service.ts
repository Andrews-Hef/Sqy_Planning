import { Global, Injectable, Module, type OnModuleDestroy } from '@nestjs/common'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../generated/prisma/client'

/**
 * How long a transaction may wait for a free connection. Every signed-in request starts with one (JwtAuthGuard):
 * with Prisma's default of 2 s, a whole hall reloading at once had its reads and check-ins refused.
 */
const MAX_WAIT_MS = 10_000

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    super({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }), transactionOptions: { maxWait: MAX_WAIT_MS } })
  }

  async onModuleDestroy() {
    await this.$disconnect()
  }
}

@Global()
@Module({ providers: [PrismaService], exports: [PrismaService] })
export class PrismaModule {}
