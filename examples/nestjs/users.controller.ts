// ABOUTME: Example NestJS controller demonstrating @Traceable on HTTP handler methods.
// ABOUTME: Shows controller → service span hierarchy with request-scoped attributes.

import { Controller, Get, Param } from '@nestjs/common';
import { context, trace } from '@opentelemetry/api';
import { Traceable } from '../../src/trace.decorator';
import { UsersService } from './users.service';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Traceable({ spanName: 'http.get-user' })
  @Get(':id')
  async getUser(@Param('id') id: string) {
    const span = trace.getSpan(context.active());
    span?.setAttribute('http.user_id', id);

    return this.usersService.findOne(id);
  }
}
