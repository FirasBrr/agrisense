import { Type } from 'class-transformer';
import {
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateZoneDto {
  @ApiProperty({ example: 'uuid-of-farm' })
  @IsUUID()
  farmId: string;

  @ApiPropertyOptional({ example: 'uuid-of-crop' })
  @IsOptional()
  @IsUUID()
  cropId?: string | null;

  @ApiProperty({ example: 'North Zone A1' })
  @IsString()
  @MaxLength(150)
  name: string;

  @ApiPropertyOptional({ example: 5.0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  areaHectares?: number;
}