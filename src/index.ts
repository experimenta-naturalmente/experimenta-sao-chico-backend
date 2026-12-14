import { createApp } from './app';
import { env } from './config/env';
import { ensureSchema } from './db/schema';

async function main(): Promise<void> {
  await ensureSchema();
  const app = createApp();
  app.listen(env.port, () => {
    console.log(`API rodando na porta ${env.port}`);
  });
}

main().catch((e) => {
  console.error('Falha ao iniciar a API', e);
  process.exit(1);
});
