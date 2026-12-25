import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import { Request } from 'express';
import { Throttle } from '@nestjs/throttler';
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
class ChangePasswordDto {
  @IsString() @MinLength(1) @MaxLength(128) currentPassword!: string;
  @IsString() @MinLength(10) @MaxLength(128) newPassword!: string;
}
class UpdateProfileDto { @IsString() @MinLength(2) @MaxLength(80) name!: string; }
class DeleteAccountDto { @IsString() @MinLength(1) @MaxLength(128) password!: string; }
class ResetPasswordDto extends TokenDto { @IsString() @MinLength(10) @MaxLength(128) password!: string; }
class EmailCodeDto { @IsEmail() email!: string; @IsString() @MinLength(6) @MaxLength(6) code!: string; }
class ResetPasswordCodeDto extends EmailCodeDto { @IsString() @MinLength(10) @MaxLength(128) password!: string; }

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) { }
  private meta(req: Request) {
    return { userAgent: req.headers['user-agent'], ipAddress: req.ip };
  }

  @Post('register') @Throttle({ default: { limit: 5, ttl: 60_000 } }) register(@Body() body: RegisterDto, @Req() req: Request) { return this.auth.register(body, this.meta(req)); }
  @Post('login') @Throttle({ default: { limit: 10, ttl: 60_000 } }) @HttpCode(HttpStatus.OK) login(@Body() body: LoginDto, @Req() req: Request) { return this.auth.login(body, this.meta(req)); }
  @Post('refresh') @Throttle({ default: { limit: 20, ttl: 60_000 } }) @HttpCode(HttpStatus.OK) refresh(@Body() body: RefreshDto, @Req() req: Request) { return this.auth.refresh(body.refreshToken, this.meta(req)); }
  @Post('logout') @HttpCode(HttpStatus.OK) logout(@Body() body: RefreshDto) { return this.auth.logoutWithRefreshToken(body.refreshToken); }
  @Post('logout-all') @UseGuards(AccessTokenGuard) @HttpCode(HttpStatus.OK) logoutAll(@Req() req: AuthenticatedRequest) { return this.auth.logoutAll(req.user.sub); }
  @Post('verify-email') verifyEmail(@Body() body: TokenDto) { return this.auth.verifyEmail(body.token); }
  @Post('verify-email/code') @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(HttpStatus.OK) verifyEmailCode(@Body() body: EmailCodeDto) { return this.auth.verifyEmailWithCode(body.email, body.code); }
  @Post('resend-verification') @Throttle({ default: { limit: 3, ttl: 60_000 } }) resendVerification(@Body() body: EmailDto) { return this.auth.requestEmailVerification(body.email); }
  @Post('forgot-password') @Throttle({ default: { limit: 3, ttl: 60_000 } }) forgotPassword(@Body() body: EmailDto) { return this.auth.requestPasswordReset(body.email); }
  @Post('reset-password') @Throttle({ default: { limit: 5, ttl: 60_000 } }) resetPassword(@Body() body: ResetPasswordDto) { return this.auth.resetPassword(body.token, body.password); }
  @Post('reset-password/code') @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(HttpStatus.OK) resetPasswordCode(@Body() body: ResetPasswordCodeDto) { return this.auth.resetPasswordWithCode(body.email, body.code, body.password); }

  @Get('me') @UseGuards(AccessTokenGuard) me(@Req() req: AuthenticatedRequest) { return this.auth.me(req.user.sub); }
  @Patch('me') @UseGuards(AccessTokenGuard) updateProfile(@Req() req: AuthenticatedRequest, @Body() body: UpdateProfileDto) { return this.auth.updateProfile(req.user.sub, body); }
  @Get('me/export') @UseGuards(AccessTokenGuard) exportData(@Req() req: AuthenticatedRequest) { return this.auth.exportData(req.user.sub); }
  @Delete('me') @UseGuards(AccessTokenGuard) @Throttle({ default: { limit: 5, ttl: 60_000 } }) deleteAccount(@Req() req: AuthenticatedRequest, @Body() body: DeleteAccountDto) { return this.auth.deleteAccount(req.user.sub, body.password); }
  @Post('change-email/request') @UseGuards(AccessTokenGuard) @Throttle({ default: { limit: 3, ttl: 60_000 } }) @HttpCode(HttpStatus.OK) requestEmailChange(@Req() req: AuthenticatedRequest, @Body() body: EmailDto) { return this.auth.requestEmailChange(req.user.sub, body.email); }
  @Post('change-email/confirm') @UseGuards(AccessTokenGuard) @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(HttpStatus.OK) confirmEmailChange(@Req() req: AuthenticatedRequest, @Body() body: EmailCodeDto) { return this.auth.confirmEmailChange(req.user.sub, body.email, body.code); }
  @Post('change-password') @UseGuards(AccessTokenGuard) @Throttle({ default: { limit: 5, ttl: 60_000 } }) @HttpCode(HttpStatus.OK)
  changePassword(@Req() req: AuthenticatedRequest, @Body() body: ChangePasswordDto) { return this.auth.changePassword(req.user.sub, req.user.sid, body.currentPassword, body.newPassword); }
  @Get('sessions') @UseGuards(AccessTokenGuard) sessions(@Req() req: AuthenticatedRequest) { return this.auth.listSessions(req.user.sub, req.user.sid); }
  @Delete('sessions/:id') @UseGuards(AccessTokenGuard) @HttpCode(HttpStatus.OK) revokeSession(@Req() req: AuthenticatedRequest, @Param('id') id: string) { return this.auth.revokeSession(req.user.sub, id); }
  @Post('sessions/revoke-all') @UseGuards(AccessTokenGuard) @HttpCode(HttpStatus.OK) revokeAll(@Req() req: AuthenticatedRequest) { return this.auth.logoutAll(req.user.sub); }
}
