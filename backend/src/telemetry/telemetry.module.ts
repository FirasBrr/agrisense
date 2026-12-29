import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TelemetryReading } from '../entities/telemetry-reading.entity';
import { Device } from '../entities/device.entity';
import { TelemetryController } from './telemetry.controller';
import { TelemetryService } from './telemetry.service';
import { AlertsModule } from '../alerts/alerts.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([TelemetryReading, Device]),
    AlertsModule,
  ],
  controllers: [TelemetryController],
  providers: [TelemetryService],
  exports: [TelemetryService],
})
export class TelemetryModule {}