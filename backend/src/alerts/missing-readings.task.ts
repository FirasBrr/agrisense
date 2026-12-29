import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { AlertEvaluationService } from './alert-evaluation.service';

@Injectable()
export class MissingReadingsTask {
  private readonly logger = new Logger(MissingReadingsTask.name);
  private isRunning = false;

  constructor(
    private readonly evaluationService: AlertEvaluationService,
  ) {}

  @Interval(30_000)
  async handleInterval(): Promise<void> {
    if (this.isRunning) return;
    this.isRunning = true;
    try {
      await this.evaluationService.evaluateMissingReadings();
    } catch (err) {
      this.logger.error('Missing-readings evaluation failed', err as Error);
    } finally {
      this.isRunning = false;
    }
  }
}