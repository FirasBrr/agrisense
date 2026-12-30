import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ClassSerializerInterceptor } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';
import * as fs from 'fs';
import * as path from 'path';

import { HealthController } from './health.controller';
import { AuthModule } from './auth/auth.module';
import { FarmModule } from './farm/farm.module';
import { DevicesModule } from './devices/devices.module';
import { TelemetryModule } from './telemetry/telemetry.module';
import { AlertsModule } from './alerts/alerts.module';
import { AuditModule } from './audit/audit.module';
import { IncidentsModule } from './incidents/incidents.module';
import { RealtimeModule } from './realtime/realtime.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { UsersModule } from './users/users.module';

/**
 * Builds the MySQL SSL options from env.
 *  - MYSQL_SSL=true enables TLS (required by Aiven).
 *  - MYSQL_SSL_CA_PATH points to the CA certificate file. Relative paths are
 *    resolved against process.cwd() (backend/ locally, /app in the container).
 *  - If the CA file is missing, falls back to { rejectUnauthorized: false }
 *    so the demo still connects (documented in DEPLOYMENT.md / LIMITATIONS.md).
 */
function buildMysqlSsl(config: ConfigService) {
  const enabled = (config.get<string>('MYSQL_SSL') ?? '').toLowerCase() === 'true';
  if (!enabled) return undefined;

  const caEnv = config.get<string>('MYSQL_SSL_CA_PATH');
  const caPath = caEnv
    ? path.isAbsolute(caEnv)
      ? caEnv
      : path.resolve(process.cwd(), caEnv)
    : undefined;

  if (caPath && fs.existsSync(caPath)) {
    return {
      rejectUnauthorized: true,
      ca: fs.readFileSync(caPath),
    };
  }
  return { rejectUnauthorized: false };
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['../.env', '.env'],
    }),

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const ssl = buildMysqlSsl(config);
        return {
          type: 'mysql',
          host: config.get<string>('MYSQL_HOST', '127.0.0.1'),
          port: Number(config.get<string>('MYSQL_PORT', '3306')),
          username: config.get<string>('MYSQL_USER'),
          password: config.get<string>('MYSQL_PASSWORD'),
          database: config.get<string>('MYSQL_DATABASE'),

          // UTC everywhere — application-set Dates and MySQL CURRENT_TIMESTAMP
          // defaults agree. Guards the cooldown/escalation tests.
          timezone: 'Z',

          autoLoadEntities: true,
          entities: [__dirname + '/entities/*.entity{.ts,.js}'],
          migrations: [__dirname + '/database/migrations/*{.ts,.js}'],
          migrationsRun: false,
          synchronize: false,

          extra: {
            allowPublicKeyRetrieval: true,
            connectionLimit: Number(
              config.get<string>('MYSQL_CONNECTION_LIMIT', '10'),
            ),
            ...(ssl ? { ssl } : {}),
          },
        };
      },
    }),

    ScheduleModule.forRoot(),

    AuthModule,
    FarmModule,
    DevicesModule,
    TelemetryModule,
    AlertsModule,
    IncidentsModule,
    AuditModule,
    RealtimeModule,
    AnalyticsModule,
    UsersModule,
  ],
  controllers: [HealthController],
  providers: [
   
    {
      provide: APP_INTERCEPTOR,
      useClass: ClassSerializerInterceptor,
    },
  ],
})
export class AppModule {}