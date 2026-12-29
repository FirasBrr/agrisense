import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DeviceType } from '../../entities/device.entity';
import {
  AlertSeverity,
  RuleCondition,
  RuleScopeType,
} from '../../entities/rule.entity';

export class CreateRuleDto {
  @ApiProperty({ example: 'Low Soil Moisture' })
  @IsString()
  @MaxLength(150)
  name: string;

  @ApiProperty({ enum: DeviceType })
  @IsEnum(DeviceType)
  deviceType: DeviceType;

  @ApiProperty({ enum: RuleCondition })
  @IsEnum(RuleCondition)
  condition: RuleCondition;

  @ApiPropertyOptional({
    example: 30,
    description: 'Required for BELOW/ABOVE/EQUAL; must be null for MISSING',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  threshold?: number | null;

  @ApiPropertyOptional({
    example: 180,
    description: 'Required for MISSING; no reading for N seconds',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(10)
  windowSeconds?: number | null;

  @ApiProperty({ enum: AlertSeverity })
  @IsEnum(AlertSeverity)
  severity: AlertSeverity;

  @ApiPropertyOptional({ default: 300 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  cooldownSeconds?: number;

  @ApiPropertyOptional({
    example: 15,
    description: 'Minutes before severity escalates on persistent condition',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  escalationMinutes?: number | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiProperty({ enum: RuleScopeType })
  @IsEnum(RuleScopeType)
  scopeType: RuleScopeType;

  @ApiProperty({
    description: 'DEVICE id, ZONE id, FARM id, or organization id for ORG scope',
  })
  @IsUUID()
  scopeId: string;
}