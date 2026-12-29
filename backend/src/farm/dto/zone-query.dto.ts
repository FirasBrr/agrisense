import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { ZoneStatus } from '../../entities/zone.entity';

export class ZoneQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Filter zones by farm UUID' })
  @IsOptional()
  @IsUUID()
  farmId?: string;

  @ApiPropertyOptional({ enum: ZoneStatus })
  @IsOptional()
  @IsEnum(ZoneStatus)
  status?: ZoneStatus;
}