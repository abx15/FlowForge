import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../database/prisma.module';
import * as argon2 from 'argon2';
import { randomUUID } from 'node:crypto';

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService, private readonly jwt: JwtService) {}

  async register(input: { email: string; password: string; name: string; workspaceName: string }) {
    const email = input.email.trim().toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email } })) throw new ConflictException('An account with this email already exists.');
    const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
    const slugBase = input.workspaceName.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 35) || 'workspace';
    const workspaceSlug = `${slugBase}-${randomUUID().slice(0, 8)}`;
    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({ data: { email, name: input.name.trim(), passwordHash } });
      const workspace = await tx.workspace.create({ data: { name: input.workspaceName.trim(), slug: workspaceSlug, ownerId: created.id } });
      await tx.membership.create({ data: { userId: created.id, workspaceId: workspace.id, role: 'OWNER' } });
      return { ...created, memberships: [{ workspace, role: 'OWNER' }] };
    });
    return this.session(user);
  }

  async login(input: { email: string; password: string }) {
    const user = await this.prisma.user.findUnique({ where: { email: input.email.trim().toLowerCase() }, include: { memberships: { include: { workspace: true }, orderBy: { createdAt: 'asc' } } } });
    if (!user || !(await argon2.verify(user.passwordHash, input.password))) throw new UnauthorizedException('Invalid email or password.');
    return this.session(user);
  }

  async me(userId: string) {\n    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, name: true } });\n    if (!user) throw new UnauthorizedException('Account not found.');\n    return user;\n  }\n\n  private async session(user: { id: string; email: string; name: string | null; memberships: Array<{ workspace: { id: string; name: string; slug: string }; role: string }> }) {
    const payload = { sub: user.id, email: user.email };
    return { accessToken: await this.jwt.signAsync(payload), tokenType: 'Bearer', expiresIn: 900, user: { id: user.id, email: user.email, name: user.name }, workspaces: user.memberships.map((m) => ({ ...m.workspace, role: m.role })) };
  }
}
