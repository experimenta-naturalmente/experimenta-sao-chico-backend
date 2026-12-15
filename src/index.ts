import { createApp } from './app';
import { env } from './config/env';
import { migrateStoredImages } from './db/content';
import { ensureSchema } from './db/schema';
import { migrateProfileImages } from './db/users';

// Backfill idempotente: o que ainda estiver no Postgres vai para o Garage.
async function migrateImages(): Promise<void> {
  const { experiences, routes } = await migrateStoredImages();
  const profiles = await migrateProfileImages();
  if (experiences || routes || profiles) {
    console.log(
      `Imagens migradas para o Garage: ${experiences} experiência(s), ${routes} rota(s), ${profiles} foto(s) de perfil`,
    );
  }
}

async function main(): Promise<void> {
  await ensureSchema();
  const app = createApp();
  app.listen(env.port, () => {
    console.log(`API rodando na porta ${env.port}`);
  });

  migrateImages().catch((e) => console.error('Falha ao migrar imagens para o Garage', e));
}

main().catch((e) => {
  console.error('Falha ao iniciar a API', e);
  process.exit(1);
});
