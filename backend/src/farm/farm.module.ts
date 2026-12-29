import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Farm } from '../entities/farm.entity';
import { Zone } from '../entities/zone.entity';
import { Crop } from '../entities/crop.entity';
import { FarmsController } from './farms.controller';
import { FarmsService } from './farms.service';
import { ZonesController } from './zones.controller';
import { ZonesService } from './zones.service';
import { CropsController } from './crops.controller';
import { CropsService } from './crops.service';

@Module({
  imports: [TypeOrmModule.forFeature([Farm, Zone, Crop])],
  controllers: [FarmsController, ZonesController, CropsController],
  providers: [FarmsService, ZonesService, CropsService],
  exports: [FarmsService, ZonesService, CropsService],
})
export class FarmModule {}