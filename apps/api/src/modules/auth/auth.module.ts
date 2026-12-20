import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AccessTokenGuard } from './access-token.guard';
import { PrismaModule } from '../database/prisma.module';

const jwtSecret = process.env.JWT_ACCESS_SECRET ?? (process.env.NODE_ENV === 'production' ? undefined : 'local-only-change-me');
if (!jwtSecret) throw new Error('JWT_ACCESS_SECRET must be configured in production.');

@Module({
  imports: [PrismaModule, JwtModule.register({ secret: jwtSecret, signOptions: { expiresIn: '15m' } })],
  controllers: [AuthController], providers: [AuthService, AccessTokenGuard], exports: [AccessTokenGuard, JwtModule],
})
export class AuthModule { }
