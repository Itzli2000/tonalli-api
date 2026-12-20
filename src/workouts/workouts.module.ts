import { Module } from '@nestjs/common';
import { WorkoutsRepository } from './workouts.repository';

@Module({
  providers: [WorkoutsRepository],
  exports: [WorkoutsRepository],
})
export class WorkoutsModule {}
