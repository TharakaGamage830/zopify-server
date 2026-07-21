import { Global, Module } from '@nestjs/common';
import { MeiliService } from './meili.service.js';

@Global()
@Module({
  providers: [MeiliService],
  exports: [MeiliService],
})
export class SearchModule {}
