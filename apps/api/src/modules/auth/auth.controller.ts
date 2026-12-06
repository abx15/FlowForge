import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import { AuthService } from './auth.service';
import { AccessTokenGuard, AuthenticatedRequest } from './access-token.guard';

class RegisterDto {
  @IsEmail() email!: string;
  @IsString() @MinLength(10) @MaxLength(128) password!: string;
  @IsString() @MinLength(2) @MaxLength(80) name!: string;
  @IsString() @MinLength(2) @MaxLength(80) workspaceName!: string;
}
class LoginDto { @IsEmail() email!: string; @IsString() @MinLength(1) @MaxLength(128) password!: string; }

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}
  @Post('register') register(@Body() body: RegisterDto) { return this.auth.register(body); }
  @Post('login') @HttpCode(HttpStatus.OK) login(@Body() body: LoginDto) { return this.auth.login(body); }
  @Get('me') @UseGuards(AccessTokenGuard) me(@Req() req: AuthenticatedRequest) { return this.auth.me(req.user.sub); }
}
