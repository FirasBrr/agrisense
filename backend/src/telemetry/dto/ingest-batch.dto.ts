import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  ValidateNested,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { IngestTelemetryDto } from './ingest-telemetry.dto';

export class IngestBatchDto {
  @ApiProperty({ type: [IngestTelemetryDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => IngestTelemetryDto)
  readings: IngestTelemetryDto[];
}