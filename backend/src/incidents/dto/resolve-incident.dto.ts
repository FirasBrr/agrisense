import { IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class ResolveIncidentDto {
  @ApiPropertyOptional({ example: 'Replaced faulty sensor and verified reading' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  resolutionNote?: string;
}