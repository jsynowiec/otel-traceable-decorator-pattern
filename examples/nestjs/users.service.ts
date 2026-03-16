// ABOUTME: Example NestJS service demonstrating @Traceable on async service methods.
// ABOUTME: Shows custom attributes, nested span hierarchy, and automatic error recording.

import { Injectable, NotFoundException } from '@nestjs/common';
import { context, trace } from '@opentelemetry/api';
import { Traceable } from '../../src/trace.decorator';

@Injectable()
export class UsersService {
  @Traceable()
  async findOne(userId: string): Promise<{ id: string; name: string }> {
    const span = trace.getSpan(context.active());
    span?.setAttribute('user.id', userId);

    const user = await this.fetchFromDb(userId);

    if (!user) {
      throw new NotFoundException(`User ${userId} not found`);
    }

    span?.setAttribute('user.found', true);
    return user;
  }

  @Traceable({ spanName: 'db.users.fetch' })
  private async fetchFromDb(userId: string): Promise<{ id: string; name: string } | null> {
    await new Promise(r => setTimeout(r, 5));
    return userId === '1' ? { id: '1', name: 'Alice' } : null;
  }
}
