import dotenv from 'dotenv';

dotenv.config();

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined) {
    throw new Error(`Variável de ambiente obrigatória ausente: ${name}`);
  }
  return value;
}

export const env = {
  port: Number(process.env.PORT ?? 8080),
  // Se vazia, o driver usa PGHOST/PGPORT/PGUSER/PGPASSWORD/PGDATABASE.
  databaseUrl: process.env.DATABASE_URL ?? '',
  firebaseServiceAccount: process.env.FIREBASE_SERVICE_ACCOUNT ?? '',
  googleApplicationCredentials: process.env.GOOGLE_APPLICATION_CREDENTIALS ?? '',
  minio: {
    endpoint: required('MINIO_ENDPOINT', 'http://minio:9000'),
    accessKey: required('MINIO_ACCESS_KEY', 'minioadmin'),
    secretKey: required('MINIO_SECRET_KEY', 'minioadmin'),
    bucket: required('MINIO_BUCKET', 'turismo-rural'),
    region: required('MINIO_REGION', 'us-east-1'),
    publicUrl: required('MINIO_PUBLIC_URL', 'http://localhost:9000').replace(/\/+$/, ''),
  },
  corsOrigins: (process.env.CORS_ORIGINS ?? '*')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  requireAuth: (process.env.REQUIRE_AUTH ?? 'false').toLowerCase() === 'true',
  // URL pública da API (ex.: https://api.experimentasaochico.com.br). Se vazia,
  // é deduzida do request (respeitando X-Forwarded-Proto da reverse proxy).
  publicApiUrl: (process.env.PUBLIC_API_URL ?? '').replace(/\/+$/, ''),
  smtp: {
    host: process.env.SMTP_HOST ?? 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT ?? 465),
    user: process.env.SMTP_USER ?? process.env.SMTP_GMAIL_USER ?? '',
    pass: process.env.SMTP_PASS ?? process.env.SMTP_GMAIL_APP_PASSWORD ?? '',
    fromName: process.env.SMTP_FROM_NAME ?? 'Turismo Rural',
  },
  passwordResetTtlMinutes: Number(process.env.PASSWORD_RESET_TTL_MINUTES ?? 15),
  // Chave com a Places API (New) habilitada. Se vazia, nota e coordenadas
  // das experiências não são retornadas.
  googlePlacesApiKey: process.env.GOOGLE_PLACES_API_KEY ?? '',
};
