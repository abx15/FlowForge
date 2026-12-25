import { BadRequestException } from '@nestjs/common';

const COMMON_PASSWORDS = new Set([
  'password123', 'password1234', 'password12345', 'password123456',
  '1234567890', '12345678901', 'qwerty12345', 'qwerty123456',
  'letmein1234', 'welcome1234', 'admin12345', 'administrator1',
  'flowforge1', 'flowforge123', 'changeme123', 'secret12345',
  'iloveyou123', 'monkey12345', 'dragon12345', 'football123',
  'baseball123', 'sunshine123', 'master12345', 'shadow12345',
  'superman123', 'batman12345', 'trustno1234', 'whatever123',
]);

/**
 * Server-side password policy applied everywhere a password is set.
 * Identifiers (email, name) must not appear inside the password.
 */
export function assertPasswordPolicy(password: string, identifiers: Array<string | null | undefined>) {
  if (password.length < 10 || password.length > 128) {
    throw new BadRequestException('Password must be between 10 and 128 characters.');
  }
  if (COMMON_PASSWORDS.has(password.toLowerCase())) {
    throw new BadRequestException('This password is too common. Choose a less predictable password.');
  }
  const lower = password.toLowerCase();
  for (const identifier of identifiers) {
    const value = identifier?.trim().toLowerCase();
    if (value && value.length >= 3 && lower.includes(value)) {
      throw new BadRequestException('Password must not contain your email address or name.');
    }
  }
}
