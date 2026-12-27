import { Body, Controller, INestApplication, Post } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { IsString, MinLength } from 'class-validator';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { Public } from '../src/auth/decorators/public.decorator';
import { PrismaService } from '../src/prisma/prisma.service';

class ValidationProbeDto {
  @IsString()
  @MinLength(2)
  name!: string;
}

@Public()
@Controller('validation-probe')
class ValidationProbeController {
  @Post()
  create(@Body() body: ValidationProbeDto): ValidationProbeDto {
    return body;
  }
}

describe('Dili API (e2e)', () => {
  let app: INestApplication<App>;
  let baseUrl: string;
  let socket: Socket | undefined;

  const prismaMock = {
    $queryRaw: jest.fn<
      Promise<unknown>,
      [TemplateStringsArray, ...unknown[]]
    >(),
    $connect: jest.fn(),
    $disconnect: jest.fn(),
  };

  beforeEach(async () => {
    prismaMock.$queryRaw.mockReset();
    prismaMock.$queryRaw.mockResolvedValue([{ '?column?': 1 }]);

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ValidationProbeController],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();

    app = moduleFixture.createNestApplication();
    await configureApp(app, app.get(ConfigService));
    await app.listen(0, '127.0.0.1');

    const address = app.getHttpServer().address();
    if (!address || typeof address === 'string') {
      throw new Error('The test HTTP server did not expose a TCP port');
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterEach(async () => {
    socket?.disconnect();
    socket = undefined;
    await app.close();
  });

  it('serves the health check under /api', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/health')
      .expect(200);

    expect(response.body).toEqual({
      success: true,
      message: 'OK',
      statusCode: 200,
      data: { status: 'ok', database: 'up' },
    });
  });

  it('returns a JSON 503 when the database is unavailable', async () => {
    prismaMock.$queryRaw.mockRejectedValueOnce(new Error('connection refused'));

    const response = await request(app.getHttpServer())
      .get('/api/health')
      .expect(503);

    expect(response.headers['content-type']).toMatch(/application\/json/);
    expect(response.body).toEqual({
      success: false,
      message: 'Service Unavailable',
      statusCode: 503,
      data: { status: 'error', database: 'down' },
    });
  });

  it('keeps routes without the /api prefix out of the API', async () => {
    const response = await request(app.getHttpServer())
      .get('/health')
      .expect(404);

    expect(response.headers['content-type']).toMatch(/application\/json/);
    expect(response.body).toEqual({
      success: false,
      message: 'Cannot GET /health',
      statusCode: 404,
      data: {},
    });
  });

  it('returns JSON for unknown routes under /api', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/does-not-exist')
      .expect(404);

    expect(response.headers['content-type']).toMatch(/application\/json/);
    expect(response.body).toEqual({
      success: false,
      message: 'Cannot GET /api/does-not-exist',
      statusCode: 404,
      data: {},
    });
  });

  it('allows CORS requests from configured origins', async () => {
    await request(app.getHttpServer())
      .options('/api/health')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'GET')
      .expect(204)
      .expect('Access-Control-Allow-Origin', 'http://localhost:5173');
  });

  it('does not grant CORS access to unconfigured origins', async () => {
    const response = await request(app.getHttpServer())
      .options('/api/health')
      .set('Origin', 'https://not-allowed.example')
      .set('Access-Control-Request-Method', 'GET');

    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('validates request bodies with class-validator under /api', async () => {
    await request(app.getHttpServer())
      .post('/api/validation-probe')
      .send({ name: 'Dili' })
      .expect(201)
      .expect({
        success: true,
        message: 'Created',
        statusCode: 201,
        data: { name: 'Dili' },
      });
  });

  it('rejects unknown and invalid body properties with JSON errors', async () => {
    const unknownProperty = await request(app.getHttpServer())
      .post('/api/validation-probe')
      .send({ name: 'Dili', unexpected: true })
      .expect(400);

    expect(unknownProperty.headers['content-type']).toMatch(
      /application\/json/,
    );
    expect(unknownProperty.body).toEqual({
      success: false,
      message: 'Validation failed',
      statusCode: 400,
      data: {
        errors: expect.arrayContaining([
          'property unexpected should not exist',
        ]),
      },
    });

    const invalidProperty = await request(app.getHttpServer())
      .post('/api/validation-probe')
      .send({ name: 'D' })
      .expect(400);

    expect(invalidProperty.body).toMatchObject({
      success: false,
      message: 'Validation failed',
      statusCode: 400,
    });
    expect(invalidProperty.body.data.errors).toContain(
      'name must be longer than or equal to 2 characters',
    );
  });

  it('accepts Socket.IO connections on the HTTP server', async () => {
    socket = io(baseUrl, {
      transports: ['websocket'],
      reconnection: false,
      timeout: 3000,
    });

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error('Socket.IO connection timed out')),
        3000,
      );

      socket?.once('connect', () => {
        clearTimeout(timeout);
        resolve();
      });
      socket?.once('connect_error', (error) => {
        clearTimeout(timeout);
        reject(error);
      });
    });

    expect(socket.connected).toBe(true);
  });
});
