import { IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ConnectivityStatus, DeviceType } from '../../entities/device.entity';

export class CreateDeviceDto {
  @ApiProperty({ example: 'uuid-of-zone' })
  @IsUUID()
  zoneId: string;

  @ApiProperty({ example: 'North Zone A1 Soil Moisture' })
  @IsString()
  @MaxLength(150)
  name: string;

  @ApiProperty({ enum: DeviceType, example: DeviceType.SOIL_MOISTURE })
  @IsEnum(DeviceType)
  deviceType: DeviceType;

  @ApiProperty({ example: 'SN-1-SM' })
  @IsString()
  @MaxLength(100)
  serialNumber: string;

  @ApiPropertyOptional({
    enum: ConnectivityStatus,
    default: ConnectivityStatus.UNKNOWN,
  })
  @IsOptional()
  @IsEnum(ConnectivityStatus)
  connectivityStatus?: ConnectivityStatus;
}