import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Req, UseGuards } from '@nestjs/common';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import { Request } from 'express';
import { AuthService } from './auth.service';
import { AccessTokenGuard, AuthenticatedRequest } from './access-token.guard';

class RegisterDto {
  @IsEmail() email!: string;
  @IsString() @MinLength(10) @MaxLength(128) password!: string;
  @IsString() @MinLength(2) @MaxLength(80) name!: string;
  @IsString() @MinLength(2) @MaxLength(80) workspaceName!: string;
}
class LoginDto { @IsEmail() email!: string; @IsString() @MinLength(1) @MaxLength(128) password!: string; }
class RefreshDto { @IsString() @MinLength(20) refreshToken!: string; }
class TokenDto { @IsString() @MinLength(20) token!: string; }
class EmailDto { @IsEmail() email!: string; }
class ResetPasswordDto extends TokenDto { @IsString() @MinLength(10) @MaxLength(128) password!: string; }

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}
  private meta(req: Request) {
    return { userAgent: req.headers['user-agent'], ipAddress: req.ip };
  }

  @Post('register') register(@Body() body: RegisterDto, @Req() req: Request) { return this.auth.register(body, this.meta(req)); }
  @Post('login') @HttpCode(HttpStatus.OK) login(@Body() body: LoginDto, @Req() req: Request) { return this.auth.login(body, this.meta(req)); }
  @Post('refresh') @HttpCode(HttpStatus.OK) refresh(@Body() body: RefreshDto, @Req() req: Request) { return this.auth.refresh(body.refreshToken, this.meta(req)); }
  @Post('logout') @UseGuards(AccessTokenGuard) @HttpCode(HttpStatus.OK) logout(@Req() req: AuthenticatedRequest) { return this.auth.logout(req.user?.sid); }
  @Post('logout-all') @UseGuards(AccessTokenGuard) @HttpCode(HttpStatus.OK) logoutAll(@Req() req: AuthenticatedRequest) { return this.auth.logoutAll(req.user.sub); }
  @Post('verify-email') verifyEmail(@Body() body: TokenDto) { return this.auth.verifyEmail(body.token); }
  @Post('resend-verification') resendVerification(@Body() body: EmailDto) { return this.auth.requestEmailVerification(body.email); }
  @Post('forgot-password') forgotPassword(@Body() body: EmailDto) { return this.auth.requestPasswordReset(body.email); }
  @Post('reset-password') resetPassword(@Body() body: ResetPasswordDto) { return this.auth.resetPassword(body.token, body.password); }

  @Get('me') @UseGuards(AccessTokenGuard) me(@Req() req: AuthenticatedRequest) { return this.auth.me(req.user.sub); }
  @Get('sessions') @UseGuards(AccessTokenGuard) sessions(@Req() req: AuthenticatedRequest) { return this.auth.listSessions(req.user.sub, req.user.sid); }
  @Delete('sessions/:id') @UseGuards(AccessTokenGuard) @HttpCode(HttpStatus.OK) revokeSession(@Req() req: AuthenticatedRequest, @Param('id') id: string) { return this.auth.revokeSession(req.user.sub, id); }\n  @Post('sessions/revoke-all') @UseGuards(AccessTokenGuard) @HttpCode(HttpStatus.OK) revokeAll(@Req() req: AuthenticatedRequest) { return this.auth.logoutAll(req.user.sub); }
}
