import { Module } from '@nestjs/common'
import { ApiKeysController, ApiKeysService } from './api-keys.controller'
import { ExternalContentService, ExternalController } from './external.controller'

@Module({ controllers: [ApiKeysController, ExternalController], providers: [ApiKeysService, ExternalContentService] })
export class ExternalModule {}
