import { ApiProperty, ApiPropertyOptional, IntersectionType, OmitType, PartialType, PickType } from '@nestjs/swagger';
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

/** A stage without its note, as the screens and the report show it. */
export class StageSummaryDto extends OmitType(StageDto, ['note']) {}

/** Body of PATCH /stages/:id: any subset of the fields. */
export class PatchStageDto extends PartialType(OmitType(StageDto, ['id'])) {}

/** Body of POST /stages. Without endsOn the stage is open. */
export class PostStageDto extends IntersectionType(
  PickType(StageDto, ['name', 'kind', 'startsOn']),
  PartialType(PickType(StageDto, ['endsOn', 'note'])),
) {
  @ApiPropertyOptional({ format: 'uuid', description: 'The open stage to end the day before this one starts, in the same step.' })
  closeStageId?: string;
}

export class StagesDto {
  @ApiProperty({ type: [StageDto], description: 'Newest first.' })
  stages!: StageDto[];
}
