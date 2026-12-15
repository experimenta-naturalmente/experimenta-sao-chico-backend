import {
  S3Client,
  DeleteObjectCommand,
  GetObjectCommand,
  GetObjectCommandOutput,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { randomBytes } from 'crypto';
import { env } from './env';

// Cliente S3 apontando para o Garage. forcePathStyle é obrigatório no Garage.
export const s3 = new S3Client({
  endpoint: env.minio.endpoint,
  region: env.minio.region,
  forcePathStyle: true,
  credentials: {
    accessKeyId: env.minio.accessKey,
    secretAccessKey: env.minio.secretKey,
  },
});

export const UPLOADS_PREFIX = 'uploads/';

function sanitizeFilename(name: string): string {
  return name
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9_\-.]/g, '');
}

function apiBaseUrl(): string {
  return env.publicApiUrl || `http://localhost:${env.port}`;
}

// Os arquivos são entregues pela própria API (GET /files/<key>), que já tem
// certificado válido; o endpoint web do Garage não é usado pelos clientes.
export function fileUrl(key: string): string {
  return `${apiBaseUrl()}/files/${key}`;
}

// URL gerada antes das imagens passarem pela API (https://minio.../<bucket>/).
export function legacyStoragePrefix(): string {
  return `${env.minio.publicUrl}/${env.minio.bucket}/`;
}

// Fotos de perfil ficam fora de UPLOADS_PREFIX para não serem servidas por /files.
export const PROFILES_PREFIX = 'profiles/';

export async function putObject(
  prefix: string,
  buffer: Buffer,
  originalName: string,
  contentType: string,
): Promise<string> {
  const suffix = randomBytes(4).toString('hex');
  const key = `${prefix}${Date.now()}-${suffix}-${sanitizeFilename(originalName)}`;

  await s3.send(
    new PutObjectCommand({
      Bucket: env.minio.bucket,
      Key: key,
      Body: buffer,
      ContentType: contentType,
    }),
  );

  return key;
}

export async function uploadObject(
  buffer: Buffer,
  originalName: string,
  contentType: string,
): Promise<string> {
  return fileUrl(await putObject(UPLOADS_PREFIX, buffer, originalName, contentType));
}

export async function deleteObject(key: string): Promise<void> {
  await s3.send(new DeleteObjectCommand({ Bucket: env.minio.bucket, Key: key }));
}

export function getObject(key: string, ifNoneMatch?: string): Promise<GetObjectCommandOutput> {
  return s3.send(
    new GetObjectCommand({
      Bucket: env.minio.bucket,
      Key: key,
      IfNoneMatch: ifNoneMatch,
    }),
  );
}
