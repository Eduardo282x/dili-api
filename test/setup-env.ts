process.env.NODE_ENV ??= 'test';
process.env.DATABASE_URL ??=
  'postgresql://postgres:postgres@localhost:5432/dili_test';
process.env.CORS_ORIGINS ??= 'http://localhost:5173,https://app.example.com';
process.env.JWT_ACCESS_SECRET ??=
  'test-jwt-access-secret-with-at-least-32-characters';
process.env.GOOGLE_CLIENT_IDS ??= 'test-google-client-id';
process.env.APPLE_CLIENT_IDS ??= 'test-apple-client-id';
process.env.BCRYPT_ROUNDS ??= '10';
