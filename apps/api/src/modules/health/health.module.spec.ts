import { Test } from '@nestjs/testing';
import { HealthModule } from './health.module';

describe('HealthModule', () => {
  it('compiles the health module', async () => {
    const module = await Test.createTestingModule({ imports: [HealthModule] }).compile();
    expect(module).toBeDefined();
  });
});
