import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Farm } from '../entities/farm.entity';
import { Zone } from '../entities/zone.entity';
import { Device } from '../entities/device.entity';
import { Rule } from '../entities/rule.entity';
import { Alert } from '../entities/alert.entity';
import { Incident } from '../entities/incident.entity';
import { TelemetryReading } from '../entities/telemetry-reading.entity';
import { AnalyticsController } from './analytics.controller';
import { ExportController } from './export.controller';
import { AnalyticsService } from './analytics.service';
import { RecommendationsService } from './recommendations.service';
import { ExportService } from './export.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Farm,
      Zone,
      Device,
      Rule,
      Alert,
      Incident,
      TelemetryReading,
    ]),
  ],
  controllers: [AnalyticsController, ExportController],
  providers: [AnalyticsService, RecommendationsService, ExportService],
})
export class AnalyticsModule {}