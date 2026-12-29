import { IsDateString, IsOptional, IsUUID } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

export class TelemetryQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Filter by device UUID' })
  @IsOptional()
  @IsUUID()
  deviceId?: string;

  @ApiPropertyOptional({ description: 'Filter by zone UUID' })
  @IsOptional()
  @IsUUID()
  zoneId?: string;

  @ApiPropertyOptional({
    description: 'ISO 8601 start of recorded_at window (inclusive)',
    example: '2026-12-29T00:00:00.000Z',
  })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({
    description: 'ISO 8601 end of recorded_at window (inclusive)',
    example: '2026-12-30T00:00:00.000Z',
  })
  @IsOptional()
  @IsDateString()
  to?: string;
}