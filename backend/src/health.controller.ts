import { Controller, Get } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Controller('health')
export class HealthController {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  @Get()
  async health() {
    try {
      await this.dataSource.query('SELECT 1');
      return { status: 'ok', db: 'up', timestamp: new Date().toISOString() };
    } catch {
      return { status: 'degraded', db: 'down', timestamp: new Date().toISOString() };
    }
  }
}