import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ReadingQuality } from '../../entities/telemetry-reading.entity';

export class IngestTelemetryDto {
  @ApiProperty({ example: 'uuid-of-device' })
  @IsUUID()
  deviceId: string;

  @ApiProperty({
    example: '2026-12-29T10:15:00.000Z',
    description: 'Device clock timestamp (ISO 8601); may arrive out of order',
  })
  @IsDateString()
  recordedAt: string;

  @ApiProperty({ example: 45.2 })
  @Type(() => Number)
  @IsNumber()
  value: number;

  @ApiPropertyOptional({ example: '%' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  unit?: string;

  @ApiPropertyOptional({
    enum: ReadingQuality,
    default: ReadingQuality.GOOD,
  })
  @IsOptional()
  @IsEnum(ReadingQuality)
  quality?: ReadingQuality;
}