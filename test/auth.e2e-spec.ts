import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcrypt';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { OAuthVerifierService } from '../src/auth/oauth/oauth-verifier.service';
import { PrismaService } from '../src/prisma/prisma.service';

jest.setTimeout(30_000);

const ADMIN_EMAIL = 'admin@dili.test';
const ADMIN_PASSWORD = 'AdminPass123!';
const ADMIN_DEVICE = {
  deviceId: 'admin-device-a',
  platform: 'web',
  deviceName: 'Admin Browser',
};

interface StoredCredential {
  id: string;
  userId: string;
  passwordHash: string;
  passwordUpdatedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

interface StoredUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  nationalId: string;
  phone: string;
  role: string;
  status: string;
  emailVerifiedAt: Date | null;
  phoneVerifiedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
  credential?: StoredCredential | null;
}

interface StoredOAuthAccount {
  id: string;
  userId: string;
  provider: string;
  providerAccountId: string;
  email: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface StoredSession {
  id: string;
  userId: string;
  deviceId: string;
  platform: string;
  deviceName: string | null;
  userAgent: string | null;
  ipAddress: string | null;
  refreshTokenHash: string | null;
  lastSeenAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface AuthTestStore {
  prisma: any;
  users: StoredUser[];
  oauthAccounts: StoredOAuthAccount[];
  sessions: StoredSession[];
}

function createAuthTestStore(): AuthTestStore {
  const users: StoredUser[] = [];
  const oauthAccounts: StoredOAuthAccount[] = [];
  const sessions: StoredSession[] = [];

  const findUser = (where: any): StoredUser | null => {
    return (
      users.find((user) => {
        if (where.id !== undefined) {
          return user.id === where.id;
        }
        if (where.email !== undefined) {
          return user.email === where.email;
        }
        if (where.nationalId !== undefined) {
          return user.nationalId === where.nationalId;
        }
        return false;
      }) ?? null
    );
  };

  const prisma: any = {
    $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    $connect: jest.fn().mockResolvedValue(undefined),
    $disconnect: jest.fn().mockResolvedValue(undefined),
    $transaction: jest.fn(async (arg: any) => {
      if (typeof arg === 'function') {
        return arg(prisma);
      }
      if (Array.isArray(arg)) {
        return Promise.all(arg);
      }
      throw new Error('Unsupported transaction in test mock');
    }),
    user: {
      findUnique: jest.fn(async ({ where, include }: any) => {
        const user = findUser(where);
        if (!user) {
          return null;
        }
        const result: any = { ...user };
        if (include?.credential) {
          result.credential = user.credential ?? null;
        }
        return result;
      }),
      create: jest.fn(async ({ data }: any) => {
        if (
          users.some(
            (user) =>
              user.email === data.email || user.nationalId === data.nationalId,
          )
        ) {
          throw { code: 'P2002' };
        }
        const now = new Date();
        const user: StoredUser = {
          id: randomUUID(),
          email: data.email,
          firstName: data.firstName,
          lastName: data.lastName,
          nationalId: data.nationalId,
          phone: data.phone,
          role: data.role,
          status: data.status,
          emailVerifiedAt: data.emailVerifiedAt ?? null,
          phoneVerifiedAt: null,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          credential: null,
        };
        users.push(user);
        return { ...user };
      }),
    },
    oAuthAccount: {
      findUnique: jest.fn(async ({ where, include }: any) => {
        const key = where.provider_providerAccountId;
        const account =
          oauthAccounts.find(
            (candidate) =>
              candidate.provider === key.provider &&
              candidate.providerAccountId === key.providerAccountId,
          ) ?? null;
        if (!account) {
          return null;
        }
        if (include?.user) {
          const user = users.find(
            (candidate) => candidate.id === account.userId,
          );
          return user ? { ...account, user: { ...user } } : null;
        }
        return { ...account };
      }),
      create: jest.fn(async ({ data }: any) => {
        if (
          oauthAccounts.some(
            (account) =>
              account.provider === data.provider &&
              account.providerAccountId === data.providerAccountId,
          )
        ) {
          throw { code: 'P2002' };
        }
        const now = new Date();
        const account: StoredOAuthAccount = {
          id: randomUUID(),
          userId: data.userId,
          provider: data.provider,
          providerAccountId: data.providerAccountId,
          email: data.email ?? null,
          createdAt: now,
          updatedAt: now,
        };
        oauthAccounts.push(account);
        return { ...account };
      }),
    },
    userSession: {
      findUnique: jest.fn(async ({ where, include }: any) => {
        const session =
          sessions.find((candidate) => candidate.id === where.id) ?? null;
        if (!session) {
          return null;
        }
        if (include?.user) {
          const user = users.find(
            (candidate) => candidate.id === session.userId,
          );
          return user
            ? {
                ...session,
                user: { ...user, credential: user.credential ?? null },
              }
            : null;
        }
        return { ...session };
      }),
      deleteMany: jest.fn(async ({ where }: any) => {
        let count = 0;
        for (let index = sessions.length - 1; index >= 0; index -= 1) {
          if (sessions[index].userId === where.userId) {
            sessions.splice(index, 1);
            count += 1;
          }
        }
        return { count };
      }),
      create: jest.fn(async ({ data }: any) => {
        const now = new Date();
        const session: StoredSession = {
          id: data.id,
          userId: data.userId,
          deviceId: data.deviceId,
          platform: data.platform,
          deviceName: data.deviceName ?? null,
          userAgent: data.userAgent ?? null,
          ipAddress: data.ipAddress ?? null,
          refreshTokenHash: data.refreshTokenHash ?? null,
          lastSeenAt: now,
          expiresAt: data.expiresAt,
          revokedAt: null,
          createdAt: now,
          updatedAt: now,
        };
        sessions.push(session);
        return { ...session };
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const session of sessions) {
          if (
            (where.id === undefined || session.id === where.id) &&
            (where.refreshTokenHash === undefined ||
              session.refreshTokenHash === where.refreshTokenHash) &&
            (where.revokedAt === undefined ||
              session.revokedAt === where.revokedAt)
          ) {
            Object.assign(session, data, { updatedAt: new Date() });
            count += 1;
          }
        }
        return { count };
      }),
    },
  };

  return { prisma, users, oauthAccounts, sessions };
}

describe('Auth (e2e)', () => {
  let app: INestApplication<App>;
  let store: AuthTestStore;
  let adminPasswordHash: string;

  const oauthVerifierMock = {
    verifyGoogleIdToken: jest.fn(),
    verifyAppleIdentityToken: jest.fn(),
  };

  beforeAll(async () => {
    adminPasswordHash = await hash(ADMIN_PASSWORD, 10);
  });

  beforeEach(async () => {
    store = createAuthTestStore();
    addUser(store, {
      email: ADMIN_EMAIL,
      firstName: 'Admin',
      lastName: 'Dili',
      nationalId: 'V00000001',
      phone: '04140000001',
      role: 'admin',
      passwordHash: adminPasswordHash,
    });
    oauthVerifierMock.verifyGoogleIdToken.mockReset();
    oauthVerifierMock.verifyAppleIdentityToken.mockReset();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(store.prisma)
      .overrideProvider(OAuthVerifierService)
      .useValue(oauthVerifierMock)
      .compile();

    app = moduleFixture.createNestApplication();
    await configureApp(app, app.get(ConfigService));
    await app.listen(0, '127.0.0.1');
  });

  afterEach(async () => {
    await app.close();
  });

  it('requires authentication on /auth/me and wraps the error', async () => {
    await request(app.getHttpServer()).get('/api/auth/me').expect(401).expect({
      success: false,
      message: 'Authentication required',
      statusCode: 401,
      data: {},
    });
  });

  it('logs in an active admin and returns user, tokens and session', async () => {
    const response = await loginAdmin(ADMIN_DEVICE).expect(200);
    const admin = store.users[0];

    expect(response.body).toMatchObject({
      success: true,
      message: 'Login successful',
      statusCode: 200,
      data: {
        user: {
          id: admin.id,
          email: ADMIN_EMAIL,
          firstName: 'Admin',
          lastName: 'Dili',
          nationalId: 'V00000001',
          phone: '04140000001',
          role: 'admin',
          status: 'active',
        },
        tokenType: 'Bearer',
        expiresIn: 900,
        session: {
          deviceId: ADMIN_DEVICE.deviceId,
          platform: 'web',
          deviceName: ADMIN_DEVICE.deviceName,
        },
      },
    });
    expect(typeof response.body.data.accessToken).toBe('string');
    expect(typeof response.body.data.refreshToken).toBe('string');
    expect(response.body.data.user).not.toHaveProperty('credential');
    expect(response.body.data.user).not.toHaveProperty('passwordHash');

    expect(store.sessions).toHaveLength(1);
    expect(store.sessions[0].userId).toBe(admin.id);
    expect(store.sessions[0].refreshTokenHash).toMatch(/^[a-f0-9]{64}$/);
    const refreshSecret = String(response.body.data.refreshToken).split('.')[1];
    expect(store.sessions[0].refreshTokenHash).not.toBe(refreshSecret);
  });

  it('rejects wrong passwords, unknown emails and non-admin accounts', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({
        email: ADMIN_EMAIL,
        password: 'WrongPass123!',
        device: ADMIN_DEVICE,
      })
      .expect(401)
      .expect({
        success: false,
        message: 'Invalid email or password',
        statusCode: 401,
        data: {},
      });

    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({
        email: 'nobody@dili.test',
        password: 'WrongPass123!',
        device: ADMIN_DEVICE,
      })
      .expect(401);

    addUser(store, {
      email: 'passenger@dili.test',
      nationalId: 'V00000002',
      role: 'passenger',
      passwordHash: adminPasswordHash,
    });

    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({
        email: 'passenger@dili.test',
        password: ADMIN_PASSWORD,
        device: ADMIN_DEVICE,
      })
      .expect(401);
  });

  it('rejects an admin with valid credentials when the account is suspended', async () => {
    store.users[0].status = 'suspended';

    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({
        email: ADMIN_EMAIL,
        password: ADMIN_PASSWORD,
        device: ADMIN_DEVICE,
      })
      .expect(403)
      .expect({
        success: false,
        message: 'Account is not active',
        statusCode: 403,
        data: {},
      });
  });

  it('returns the current user and session from /auth/me', async () => {
    const login = await loginAdmin(ADMIN_DEVICE).expect(200);
    const response = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${login.body.data.accessToken}`)
      .expect(200);

    expect(response.body).toMatchObject({
      success: true,
      message: 'Current session retrieved',
      statusCode: 200,
      data: {
        user: {
          email: ADMIN_EMAIL,
          firstName: 'Admin',
          lastName: 'Dili',
          role: 'admin',
        },
        session: {
          deviceId: ADMIN_DEVICE.deviceId,
          platform: 'web',
        },
      },
    });
  });

  it('allows only one active session and invalidates the previous device', async () => {
    const first = await loginAdmin(ADMIN_DEVICE).expect(200);
    const second = await loginAdmin({
      deviceId: 'admin-device-b',
      platform: 'web',
      deviceName: 'Second Browser',
    }).expect(200);

    expect(second.body.data.session.id).not.toBe(first.body.data.session.id);
    expect(store.sessions).toHaveLength(1);

    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${first.body.data.accessToken}`)
      .expect(401)
      .expect({
        success: false,
        message: 'Session is invalid or expired',
        statusCode: 401,
        data: {},
      });

    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken: first.body.data.refreshToken })
      .expect(401)
      .expect({
        success: false,
        message: 'Invalid or expired refresh token',
        statusCode: 401,
        data: {},
      });

    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${second.body.data.accessToken}`)
      .expect(200);
  });

  it('rotates the refresh token and rejects reuse of the previous one', async () => {
    const login = await loginAdmin(ADMIN_DEVICE).expect(200);
    const previousRefreshToken = login.body.data.refreshToken;

    const refreshed = await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken: previousRefreshToken })
      .expect(200);

    expect(refreshed.body).toMatchObject({
      success: true,
      message: 'Token refreshed successfully',
      statusCode: 200,
      data: {
        tokenType: 'Bearer',
        expiresIn: 900,
      },
    });
    expect(refreshed.body.data.refreshToken).not.toBe(previousRefreshToken);

    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${refreshed.body.data.accessToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken: previousRefreshToken })
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken: 'not-a-valid-token' })
      .expect(401);
  });

  it('logs out the current session and invalidates its tokens', async () => {
    const login = await loginAdmin(ADMIN_DEVICE).expect(200);
    const accessToken = login.body.data.accessToken;
    const refreshToken = login.body.data.refreshToken;

    await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200)
      .expect({
        success: true,
        message: 'Logged out successfully',
        statusCode: 200,
        data: {},
      });

    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken })
      .expect(401);

    await request(app.getHttpServer()).post('/api/auth/logout').expect(401);
  });

  it('requires social registration for a new Google user and completes it', async () => {
    oauthVerifierMock.verifyGoogleIdToken.mockResolvedValueOnce({
      provider: 'google',
      providerAccountId: 'google-sub-new',
      email: 'new.passenger@example.com',
      emailVerified: true,
      givenName: 'Ana',
      familyName: 'Perez',
    });
    const iosDevice = {
      deviceId: 'passenger-ios-device',
      platform: 'ios',
      deviceName: 'iPhone',
    };

    const social = await request(app.getHttpServer())
      .post('/api/auth/google')
      .send({ idToken: 'google-id-token', device: iosDevice })
      .expect(200);

    expect(social.body).toMatchObject({
      success: true,
      message: 'Authentication successful',
      statusCode: 200,
      data: {
        registrationRequired: true,
        expiresIn: 600,
      },
    });
    expect(store.users).toHaveLength(1);

    const completed = await request(app.getHttpServer())
      .post('/api/auth/social/complete')
      .send({
        registrationToken: social.body.data.registrationToken,
        firstName: 'Ana',
        lastName: 'Pérez',
        nationalId: 'V12345678',
        phone: '04141112233',
        role: 'passenger',
        device: iosDevice,
      })
      .expect(201);

    expect(completed.body).toMatchObject({
      success: true,
      message: 'Registration completed successfully',
      statusCode: 201,
      data: {
        user: {
          email: 'new.passenger@example.com',
          firstName: 'Ana',
          lastName: 'Pérez',
          nationalId: 'V12345678',
          phone: '04141112233',
          role: 'passenger',
          status: 'active',
        },
        tokenType: 'Bearer',
        session: {
          deviceId: iosDevice.deviceId,
          platform: 'ios',
        },
      },
    });
    expect(completed.body.data).not.toHaveProperty('registrationRequired');
    expect(store.users).toHaveLength(2);
    expect(store.users[1].emailVerifiedAt).toBeInstanceOf(Date);
    expect(store.oauthAccounts).toHaveLength(1);
    expect(store.oauthAccounts[0]).toMatchObject({
      provider: 'google',
      providerAccountId: 'google-sub-new',
    });

    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${completed.body.data.accessToken}`)
      .expect(200);
  });

  it('logs in an existing Apple account even when the token has no email', async () => {
    const user = addUser(store, {
      email: 'apple.user@example.com',
      nationalId: 'V12345679',
      role: 'driver',
    });
    store.oauthAccounts.push({
      id: randomUUID(),
      userId: user.id,
      provider: 'apple',
      providerAccountId: 'apple-sub-existing',
      email: user.email,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    oauthVerifierMock.verifyAppleIdentityToken.mockResolvedValueOnce({
      provider: 'apple',
      providerAccountId: 'apple-sub-existing',
      emailVerified: false,
    });

    const response = await request(app.getHttpServer())
      .post('/api/auth/apple')
      .send({
        idToken: 'apple-identity-token',
        device: { deviceId: 'driver-ios', platform: 'ios' },
      })
      .expect(200);

    expect(response.body).toMatchObject({
      success: true,
      message: 'Authentication successful',
      statusCode: 200,
      data: {
        registrationRequired: false,
        user: {
          id: user.id,
          email: 'apple.user@example.com',
          role: 'driver',
        },
        tokenType: 'Bearer',
      },
    });
    expect(response.body.data).not.toHaveProperty('registrationToken');
  });

  it('links a verified Google email to an existing non-admin account', async () => {
    const user = addUser(store, {
      email: 'linked@example.com',
      nationalId: 'V12345670',
      role: 'passenger',
    });
    oauthVerifierMock.verifyGoogleIdToken.mockResolvedValueOnce({
      provider: 'google',
      providerAccountId: 'google-sub-linked',
      email: user.email,
      emailVerified: true,
    });

    const response = await request(app.getHttpServer())
      .post('/api/auth/google')
      .send({
        idToken: 'google-id-token',
        device: { deviceId: 'web-linked', platform: 'web' },
      })
      .expect(200);

    expect(response.body.data).toMatchObject({
      registrationRequired: false,
      user: { id: user.id, role: 'passenger' },
    });
    expect(store.oauthAccounts).toHaveLength(1);
    expect(store.oauthAccounts[0].userId).toBe(user.id);
    expect(store.users).toHaveLength(2);
  });

  it('never lets an admin sign in with Google', async () => {
    oauthVerifierMock.verifyGoogleIdToken.mockResolvedValueOnce({
      provider: 'google',
      providerAccountId: 'google-admin',
      email: ADMIN_EMAIL,
      emailVerified: true,
    });

    await request(app.getHttpServer())
      .post('/api/auth/google')
      .send({
        idToken: 'google-id-token',
        device: ADMIN_DEVICE,
      })
      .expect(403)
      .expect({
        success: false,
        message: 'Admin accounts must sign in with email and password',
        statusCode: 403,
        data: {},
      });
  });

  it('does not auto-link a social account to an unverified email', async () => {
    const user = addUser(store, {
      email: 'unverified@example.com',
      nationalId: 'V12345671',
      role: 'passenger',
      emailVerified: false,
    });
    oauthVerifierMock.verifyGoogleIdToken.mockResolvedValueOnce({
      provider: 'google',
      providerAccountId: 'google-sub-unverified',
      email: user.email,
      emailVerified: true,
    });

    await request(app.getHttpServer())
      .post('/api/auth/google')
      .send({
        idToken: 'google-id-token',
        device: { deviceId: 'web-unverified', platform: 'web' },
      })
      .expect(409)
      .expect({
        success: false,
        message:
          'An account with this email already exists. Sign in with your original method',
        statusCode: 409,
        data: {},
      });
  });

  it('rejects admin role or unknown fields when completing social registration', async () => {
    oauthVerifierMock.verifyGoogleIdToken.mockResolvedValueOnce({
      provider: 'google',
      providerAccountId: 'google-sub-validation',
      email: 'validation@example.com',
      emailVerified: true,
    });
    const social = await request(app.getHttpServer())
      .post('/api/auth/google')
      .send({
        idToken: 'google-id-token',
        device: { deviceId: 'web-validation', platform: 'web' },
      })
      .expect(200);

    const response = await request(app.getHttpServer())
      .post('/api/auth/social/complete')
      .send({
        registrationToken: social.body.data.registrationToken,
        firstName: 'Ana',
        lastName: 'Pérez',
        nationalId: 'V12345672',
        phone: '04141112233',
        role: 'admin',
        device: { deviceId: 'web-validation', platform: 'web' },
      })
      .expect(400);

    expect(response.body).toMatchObject({
      success: false,
      message: 'Validation failed',
      statusCode: 400,
    });
    expect(response.body.data.errors).toContain(
      'role must be passenger or driver',
    );
  });

  function loginAdmin(device: Record<string, unknown>) {
    return request(app.getHttpServer()).post('/api/auth/login').send({
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
      device,
    });
  }
});

function addUser(
  store: AuthTestStore,
  overrides: {
    email: string;
    firstName?: string;
    lastName?: string;
    nationalId: string;
    phone?: string;
    role: string;
    status?: string;
    emailVerified?: boolean;
    passwordHash?: string;
  },
): StoredUser {
  const now = new Date();
  const id = randomUUID();
  const user: StoredUser = {
    id,
    email: overrides.email,
    firstName: overrides.firstName ?? 'Test',
    lastName: overrides.lastName ?? 'User',
    nationalId: overrides.nationalId,
    phone: overrides.phone ?? '04140000000',
    role: overrides.role,
    status: overrides.status ?? 'active',
    emailVerifiedAt: overrides.emailVerified === false ? null : now,
    phoneVerifiedAt: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    credential: overrides.passwordHash
      ? {
          id: randomUUID(),
          userId: id,
          passwordHash: overrides.passwordHash,
          passwordUpdatedAt: now,
          createdAt: now,
          updatedAt: now,
        }
      : null,
  };

  store.users.push(user);
  return user;
}
