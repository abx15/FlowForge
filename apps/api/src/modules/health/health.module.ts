import { Controller, Get, Module } from '@nestjs/common';

@Controller('')
class HealthController {
  @Get('/health')
  health() {
    return { status: 'ok', service: 'flowforge-api', timestamp: new Date().toISOString() };
  }
}

@Module({ controllers: [HealthController] })
export class HealthModule {}
