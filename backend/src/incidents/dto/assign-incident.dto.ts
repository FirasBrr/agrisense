import { IsUUID } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class AssignIncidentDto {
  @ApiProperty({ description: 'User UUID to assign the incident to' })
  @IsUUID()
  assignedTo: string;
}