import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HealthController } from './health.controller';
import { AuthModule} from './auth/auth.module';
import { FarmModule } from './farm/farm.module';
import { DevicesModule } from './devices/devices.module';
import { TelemetryModule } from './telemetry/telemetry.module';
import { AlertsModule } from './alerts/alerts.module';
import { ScheduleModule } from '@nestjs/schedule';
import { AuditModule } from './audit/audit.module';
import { IncidentsModule } from './incidents/incidents.module';
import { RealtimeModule } from './realtime/realtime.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { UsersModule } from './users/users.module';
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['../.env', '.env'],
    }),
    TypeOrmModule.forRootAsync({
  inject: [ConfigService],
  useFactory: (config: ConfigService) => ({
    type: 'mysql',
    host: config.get<string>('MYSQL_HOST', '127.0.0.1'),
    port: Number(config.get<string>('MYSQL_PORT', '3306')),
    username: config.get<string>('MYSQL_USER'),
    password: config.get<string>('MYSQL_PASSWORD'),
    database: config.get<string>('MYSQL_DATABASE'),
    autoLoadEntities: true,
    entities: [__dirname + '/entities/*.entity{.ts,.js}'],
    synchronize: false,
    extra: {
      allowPublicKeyRetrieval: true,
    },
  }),
}),
    AuthModule,
    FarmModule,
    DevicesModule,
    TelemetryModule,
    AlertsModule,
    ScheduleModule.forRoot(),
    IncidentsModule,
    AuditModule,
    RealtimeModule,
    AnalyticsModule,
    UsersModule 

  ],
  controllers: [HealthController],
})
export class AppModule {}