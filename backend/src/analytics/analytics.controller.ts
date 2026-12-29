import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthUser } from '../common/interfaces/auth-user.interface';
import { AnalyticsService } from './analytics.service';
import { RecommendationsService } from './recommendations.service';
import {
  TrendsQueryDto,
  WaterUsageQueryDto,
} from './dto/analytics-query.dto';

@ApiTags('analytics')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class AnalyticsController {
  constructor(
    private readonly analyticsService: AnalyticsService,
    private readonly recommendationsService: RecommendationsService,
  ) {}

  @Get('analytics/summary')
  @ApiOperation({ summary: 'Org-level counters for dashboard' })
  summary(@CurrentUser() user: AuthUser) {
    return this.analyticsService.summary(user);
  }

  @Get('analytics/trends')
  @ApiOperation({ summary: 'Time-bucketed min/avg/max/count of readings' })
  trends(@CurrentUser() user: AuthUser, @Query() query: TrendsQueryDto) {
    return this.analyticsService.trends(user, query);
  }

  @Get('analytics/water-usage')
  @ApiOperation({
    summary:
      'Water consumption and efficiency over a period (formula and assumptions included)',
  })
  waterUsage(@CurrentUser() user: AuthUser, @Query() query: WaterUsageQueryDto) {
    return this.analyticsService.waterUsage(user, query);
  }

  @Get('zones/:id/recommendations')
  @ApiOperation({
    summary: 'Explainable advisory irrigation recommendations for a zone',
  })
  zoneRecommendations(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.recommendationsService.forZone(id, user);
  }

  @Get('recommendations')
  @ApiOperation({
    summary: 'Org-wide advisory irrigation recommendations',
  })
  orgRecommendations(@CurrentUser() user: AuthUser) {
    return this.recommendationsService.forOrganization(user);
  }
}