import 'dotenv/config';
import { hash } from 'bcrypt';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { UserRole, UserStatus } from '../src/generated/prisma/enums';

const MAX_PASSWORD_BYTES = 72;
const MIN_PASSWORD_LENGTH = 8;

async function main(): Promise<void> {
  const config = readSeedConfig();
  const adapter = new PrismaPg({ connectionString: config.databaseUrl });
  const prisma = new PrismaClient({ adapter });

  try {
    const passwordHash = await hash(config.password, config.bcryptRounds);
    const now = new Date();
    const existingByEmail = await prisma.user.findUnique({
      where: { email: config.email },
    });
    const existingByNationalId = await prisma.user.findUnique({
      where: { nationalId: config.nationalId },
    });

    if (
      existingByNationalId &&
      existingByNationalId.id !== existingByEmail?.id
    ) {
      throw new Error(
        `National ID ${config.nationalId} already belongs to another user`,
      );
    }

    if (existingByEmail && existingByEmail.role !== UserRole.admin) {
      throw new Error(
        `Email ${config.email} already belongs to a non-admin user`,
      );
    }

    const user = await prisma.$transaction(async (tx) => {
      const admin = existingByEmail
        ? await tx.user.update({
            where: { id: existingByEmail.id },
            data: {
              firstName: config.firstName,
              lastName: config.lastName,
              nationalId: config.nationalId,
              phone: config.phone,
              role: UserRole.admin,
              status: UserStatus.active,
              emailVerifiedAt: existingByEmail.emailVerifiedAt ?? now,
              deletedAt: null,
            },
          })
        : await tx.user.create({
            data: {
              email: config.email,
              firstName: config.firstName,
              lastName: config.lastName,
              nationalId: config.nationalId,
              phone: config.phone,
              role: UserRole.admin,
              status: UserStatus.active,
              emailVerifiedAt: now,
            },
          });

      await tx.userCredential.upsert({
        where: { userId: admin.id },
        create: {
          userId: admin.id,
          passwordHash,
          passwordUpdatedAt: now,
        },
        update: {
          passwordHash,
          passwordUpdatedAt: now,
        },
      });

      return admin;
    });

    console.log(`Admin ready: ${user.email} (${user.id})`);
  } finally {
    await prisma.$disconnect();
  }
}

function readSeedConfig(): {
  databaseUrl: string;
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  nationalId: string;
  phone: string;
  bcryptRounds: number;
} {
  const requiredNames = [
    'DATABASE_URL',
    'ADMIN_EMAIL',
    'ADMIN_PASSWORD',
    'ADMIN_FIRST_NAME',
    'ADMIN_LAST_NAME',
    'ADMIN_NATIONAL_ID',
    'ADMIN_PHONE',
  ] as const;
  const missing = requiredNames.filter((name) => !process.env[name]?.trim());

  if (missing.length > 0) {
    throw new Error(
      `Missing environment variables for seed: ${missing.join(', ')}`,
    );
  }

  const password = process.env.ADMIN_PASSWORD as string;

  if (
    password.length < MIN_PASSWORD_LENGTH ||
    Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES
  ) {
    throw new Error(
      `ADMIN_PASSWORD must be between ${MIN_PASSWORD_LENGTH} characters and ${MAX_PASSWORD_BYTES} bytes`,
    );
  }

  const bcryptRounds = Number(process.env.BCRYPT_ROUNDS ?? '12');

  if (
    !Number.isInteger(bcryptRounds) ||
    bcryptRounds < 10 ||
    bcryptRounds > 15
  ) {
    throw new Error('BCRYPT_ROUNDS must be an integer between 10 and 15');
  }

  return {
    databaseUrl: process.env.DATABASE_URL as string,
    email: (process.env.ADMIN_EMAIL as string).trim().toLowerCase(),
    password,
    firstName: (process.env.ADMIN_FIRST_NAME as string).trim(),
    lastName: (process.env.ADMIN_LAST_NAME as string).trim(),
    nationalId: (process.env.ADMIN_NATIONAL_ID as string).trim().toUpperCase(),
    phone: (process.env.ADMIN_PHONE as string).trim(),
    bcryptRounds,
  };
}

void main().catch((error: unknown) => {
  console.error(
    `Seed failed: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
});
