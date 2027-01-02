import 'dotenv/config';
import * as argon2 from 'argon2';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, Language, ProviderStatus, ProviderType, Role, ServicePricing } from '../src/generated/prisma/client';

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

async function upsertUser(name: string, phone: string, role: Role, password: string, provider?: { type: ProviderType; displayName: string; status?: ProviderStatus }) {
  const user = await prisma.user.upsert({
    where: { phone },
    update: { name, passwordHash: await argon2.hash(password), phoneVerifiedAt: new Date(), status: 'ACTIVE', activeRole: role },
    create: { name, phone, passwordHash: await argon2.hash(password), preferredLanguage: Language.EN, phoneVerifiedAt: new Date(), activeRole: role, roles: { create: { role } } },
  });
  await prisma.userRole.upsert({ where: { userId_role: { userId: user.id, role } }, update: {}, create: { userId: user.id, role } });
  if (provider) {
    await prisma.provider.upsert({ where: { userId: user.id }, update: { type: provider.type, status: provider.status ?? ProviderStatus.APPROVED, displayName: provider.displayName }, create: { userId: user.id, type: provider.type, status: provider.status ?? ProviderStatus.APPROVED, displayName: provider.displayName } });
  }
  return user;
}

async function main() {
  await upsertUser('Seed Administrator', '+251911000001', Role.ADMIN, passwords.ADMIN!);
  await upsertUser('Aster Customer', '+251911000002', Role.CUSTOMER, passwords.CUSTOMER!);
  const individual = await upsertUser('Dawit Home Care', '+251911000003', Role.INDIVIDUAL_PROVIDER, passwords.INDIVIDUAL_PROVIDER!, { type: ProviderType.INDIVIDUAL, displayName: 'Dawit Home Care' });
  const company = await upsertUser('Addis Family Services PLC', '+251911000004', Role.COMPANY_OWNER, passwords.COMPANY_OWNER!, { type: ProviderType.COMPANY, displayName: 'Addis Family Services PLC' });
  await upsertUser('Mekdes Pending Provider', '+251911000005', Role.INDIVIDUAL_PROVIDER, passwords.INDIVIDUAL_PROVIDER!, { type: ProviderType.INDIVIDUAL, displayName: 'Mekdes Pending Provider', status: ProviderStatus.PENDING });
  const categoryRows = [];
  for (const [name, slug, sortOrder] of [['Cleaning', 'cleaning', 1], ['Plumbing', 'plumbing', 2], ['Electrical', 'electrical', 3], ['Appliance Repair', 'appliance-repair', 4]] as const) {
    categoryRows.push(await prisma.category.upsert({ where: { slug }, update: { name, isActive: true, sortOrder }, create: { name, slug, sortOrder } }));
  }
  const individualProvider = await prisma.provider.findUniqueOrThrow({ where: { userId: individual.id } });
  const companyProvider = await prisma.provider.findUniqueOrThrow({ where: { userId: company.id } });
  await prisma.providerServiceArea.createMany({ data: [
    { providerId: individualProvider.id, city: 'Addis Ababa', subCity: 'Bole' },
    { providerId: companyProvider.id, city: 'Addis Ababa', subCity: 'Kirkos' },
  ], skipDuplicates: true });
  const sampleServices = [
    { id: '00000000-0000-4000-8000-000000000101', providerId: individualProvider.id, categoryId: categoryRows[0].id, title: 'Home deep cleaning', description: 'Detailed room-by-room cleaning for apartments and houses.', pricing: ServicePricing.FIXED, priceSantim: 250000, scope: 'One standard home visit' },
    { id: '00000000-0000-4000-8000-000000000102', providerId: companyProvider.id, categoryId: categoryRows[1].id, title: 'Residential plumbing repair', description: 'Inspection and repair of common household plumbing issues.', pricing: ServicePricing.STARTING_FROM, priceSantim: 180000, scope: 'Final scope confirmed after inspection' },
  ];
  for (const sample of sampleServices) await prisma.service.upsert({ where: { id: sample.id }, update: { ...sample, isActive: true, photos: [] }, create: { ...sample, isActive: true, photos: [] } });
}

main().catch((error: unknown) => {
  console.error('Seed failed:', error);
  process.exitCode = 1;
}).finally(async () => prisma.$disconnect());
