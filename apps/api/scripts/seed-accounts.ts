import { readFileSync } from 'node:fs';
import { PrismaClient } from '@flowforge/database';
import * as argon2 from 'argon2';
import { randomUUID } from 'node:crypto';

// Load DATABASE_URL/DIRECT_URL from .env.production, overriding the localhost .env
// that @prisma/client auto-loads at import time.
for (const line of readFileSync(new URL('../.env.production', import.meta.url), 'utf8').split(/\r?\n/)) {
  const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (match) process.env[match[1]] = match[2];
}

console.log('DB host:', new URL(process.env.DATABASE_URL!).host);
const prisma = new PrismaClient();

const accounts = [
  { role: 'PLATFORM_ADMIN' as const, email: 'arunkumarwork15@gmail.com', name: 'Arun Kumar', password: 'Admin@FlowForge#2026', workspace: 'Arun Admin' },
  { role: 'SUPERADMIN' as const, email: 'arun.builds.tech@gmail.com', name: 'Arun Builds', password: 'Super@FlowForge#2026', workspace: 'Arun SuperAdmin' },
  { role: 'ANALYST' as const, email: 'arunkumarbind150720@gmail.com', name: 'Arun Analyst', password: 'Analyst@FlowForge#2026', workspace: 'Arun Analytics' },
  { role: 'SUPPORT_AGENT' as const, email: 'support.trifusiondynamics@gmail.com', name: 'Trifusion Support', password: 'Support@FlowForge#2026', workspace: 'Trifusion Support' },
  { role: 'USER' as const, email: 'developerarunwork@gmail.com', name: 'Arun Developer', password: 'Dev@FlowForge#2026', workspace: 'Arun Dev Workspace' },
];

async function main() {
  for (const account of accounts) {
    const email = account.email.toLowerCase();
    const passwordHash = await argon2.hash(account.password, { type: argon2.argon2id });
    const user = await prisma.user.upsert({
      where: { email },
      update: { platformRole: account.role, passwordHash, emailVerifiedAt: new Date(), suspendedAt: null },
      create: { email, name: account.name, passwordHash, platformRole: account.role, emailVerifiedAt: new Date() },
    });
    const existingMembership = await prisma.membership.findFirst({ where: { userId: user.id }, select: { id: true } });
    if (!existingMembership) {
      const slugBase = account.workspace.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 35);
      const workspace = await prisma.workspace.create({
        data: { name: account.workspace, slug: `${slugBase}-${randomUUID().slice(0, 8)}`, ownerId: user.id },
      });
      await prisma.membership.create({ data: { userId: user.id, workspaceId: workspace.id, role: 'OWNER' } });
    }
    console.log(`OK ${account.role.padEnd(15)} ${email}`);
  }
}

main().finally(() => prisma.$disconnect());
