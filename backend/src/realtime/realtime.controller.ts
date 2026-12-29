import { Controller, UseGuards } from '@nestjs/common';
import { Sse } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Observable } from 'rxjs';
import { MessageEvent } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthUser } from '../common/interfaces/auth-user.interface';
import { RealtimeService } from './realtime.service';
import { SseAuthGuard } from './sse-auth.guard';

@ApiTags('events')
@Controller('events')
export class RealtimeController {
  constructor(private readonly realtimeService: RealtimeService) {}

  @Sse()
  @UseGuards(SseAuthGuard)
  @ApiOperation({
    summary:
      'Server-Sent Events stream for live monitoring (tenant-scoped; pass ?token=<accessToken> for EventSource clients)',
  })
  stream(@CurrentUser() user: AuthUser): Observable<MessageEvent> {
    return this.realtimeService.streamForOrg(user.organizationId);
  }
}