/** Redémarrage pendant l'affluence : les demandes déjà reçues vont au bout avant que la base soit quittée. */
import { Controller, Get, type INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { afterEach, expect, it, vi } from 'vitest'
import { PrismaModule, PrismaService } from '../prisma/prisma.service'

const steps: string[] = []

@Controller()
class SlowController {
  @Get('slow')
  async slow() {
    steps.push('reçue')
    await new Promise((resolve) => setTimeout(resolve, 200))
    steps.push('terminée')
    return {}
  }
}

afterEach(() => vi.unstubAllEnvs())

it('la base reste ouverte tant qu’une demande est en cours', async () => {
  vi.stubEnv('DATABASE_URL', 'postgresql://localhost:1/jamais-ouverte')
  const module = await Test.createTestingModule({ imports: [PrismaModule], controllers: [SlowController] }).compile()
  const app: INestApplication = module.createNestApplication({ logger: false })
  await app.listen(0, '127.0.0.1')
  const prisma = app.get(PrismaService)
  const disconnect = prisma.$disconnect.bind(prisma)
  vi.spyOn(prisma, '$disconnect').mockImplementation(() => (steps.push('base quittée'), disconnect()))

  const answer = fetch(`${await app.getUrl()}/slow`)
  await vi.waitFor(() => expect(steps).toEqual(['reçue']))
  await app.close()
  expect((await answer).status).toBe(200)
  expect(steps).toEqual(['reçue', 'terminée', 'base quittée'])
})
