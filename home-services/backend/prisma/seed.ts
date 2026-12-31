import 'dotenv/config';
import * as argon2 from 'argon2';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, Language, ProviderStatus, ProviderType, Role } from '../src/generated/prisma/client';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required to seed the database');
const passwords: Record<string, string | undefined> = {
  ADMIN: process.env.SEED_ADMIN_PASSWORD,
  CUSTOMER: process.env.SEED_CUSTOMER_PASSWORD,
  INDIVIDUAL_PROVIDER: process.env.SEED_PROVIDER_PASSWORD,
  COMPANY_OWNER: process.env.SEED_COMPANY_PASSWORD,
};
for (const [role, password] of Object.entries(passwords)) {
  if (!password) throw new Error(`SEED password missing for ${role}; set the corresponding SEED_*_PASSWORD variable`);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });

async function upsertUser(name: string, phone: string, role: Role, password: string, provider?: { type: ProviderType; displayName: string }) {
  const user = await prisma.user.upsert({
    where: { phone },
    update: { name, passwordHash: await argon2.hash(password), phoneVerifiedAt: new Date(), status: 'ACTIVE', activeRole: role },
    create: { name, phone, passwordHash: await argon2.hash(password), preferredLanguage: Language.EN, phoneVerifiedAt: new Date(), activeRole: role, roles: { create: { role } } },
  });
  await prisma.userRole.upsert({ where: { userId_role: { userId: user.id, role } }, update: {}, create: { userId: user.id, role } });
  if (provider) {
    await prisma.provider.upsert({ where: { userId: user.id }, update: { type: provider.type, status: ProviderStatus.APPROVED, displayName: provider.displayName }, create: { userId: user.id, type: provider.type, status: ProviderStatus.APPROVED, displayName: provider.displayName } });
  }
}

async function main() {
  await upsertUser('Seed Administrator', '+251911000001', Role.ADMIN, passwords.ADMIN!);
  await upsertUser('Aster Customer', '+251911000002', Role.CUSTOMER, passwords.CUSTOMER!);
  await upsertUser('Dawit Home Care', '+251911000003', Role.INDIVIDUAL_PROVIDER, passwords.INDIVIDUAL_PROVIDER!, { type: ProviderType.INDIVIDUAL, displayName: 'Dawit Home Care' });
  await upsertUser('Addis Family Services PLC', '+251911000004', Role.COMPANY_OWNER, passwords.COMPANY_OWNER!, { type: ProviderType.COMPANY, displayName: 'Addis Family Services PLC' });
  for (const [name, slug, sortOrder] of [['Cleaning', 'cleaning', 1], ['Plumbing', 'plumbing', 2], ['Electrical', 'electrical', 3], ['Appliance Repair', 'appliance-repair', 4]] as const) {
    await prisma.category.upsert({ where: { slug }, update: { name, isActive: true, sortOrder }, create: { name, slug, sortOrder } });
  }
}

main().finally(async () => prisma.$disconnect());
