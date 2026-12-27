process.env.NODE_ENV ??= 'test';
process.env.DATABASE_URL ??=
  'postgresql://postgres:postgres@localhost:5432/dili_test';
process.env.CORS_ORIGINS ??= 'http://localhost:5173,https://app.example.com';
