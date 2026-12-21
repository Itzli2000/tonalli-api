import { ApiProperty } from '@nestjs/swagger';
import { STAGE_KINDS, type Stage } from './stage';

/** A stage of the process, with a name of the user's choice. */
export class StageDto implements Stage {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ minLength: 1, maxLength: 60 })
  name!: string;

  @ApiProperty({ enum: STAGE_KINDS })
  kind!: Stage['kind'];

  @ApiProperty({ format: 'date', description: 'First day of the stage.' })
  startsOn!: string;

  @ApiProperty({ type: String, format: 'date', nullable: true, description: 'Last day of the stage; null while it is open.' })
  endsOn!: string | null;

  @ApiProperty({ type: String, nullable: true, maxLength: 500 })
  note!: string | null;
}

export class StagesDto {
  @ApiProperty({ type: [StageDto], description: 'Newest first.' })
  stages!: StageDto[];
}
