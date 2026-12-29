import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Rule } from '../entities/rule.entity';
import { Alert } from '../entities/alert.entity';
import { Device } from '../entities/device.entity';
import { Zone } from '../entities/zone.entity';
import { Farm } from '../entities/farm.entity';
import { TelemetryReading } from '../entities/telemetry-reading.entity';
import { Incident } from '../entities/incident.entity';
import { IncidentEvent } from '../entities/incident-event.entity';
import { RulesController } from './rules.controller';
import { RulesService } from './rules.service';
import { AlertsController } from './alerts.controller';
import { AlertsService } from './alerts.service';
import { AlertEvaluationService } from './alert-evaluation.service';
import { MissingReadingsTask } from './missing-readings.task';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Rule,
      Alert,
      Device,
      Zone,
      Farm,
      TelemetryReading,
      Incident,
      IncidentEvent,
    ]),
  ],
  controllers: [RulesController, AlertsController],
  providers: [RulesService, AlertsService, AlertEvaluationService, MissingReadingsTask],
  exports: [AlertEvaluationService, AlertsService, RulesService],
})
export class AlertsModule {}