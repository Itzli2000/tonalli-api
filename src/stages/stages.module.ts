import { Module } from '@nestjs/common';
import { StagesController } from './stages.controller';
import { StagesRepository } from './stages.repository';

@Module({
  controllers: [StagesController],
  providers: [StagesRepository],
  exports: [StagesRepository],
})
export class StagesModule {}
