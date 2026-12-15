import cors from 'cors';
import express from 'express';
import { env } from './config/env';
import routes from './routes';
import { errorHandler, notFound } from './middlewares/errorHandler';

export function createApp() {
  const app = express();
  app.set('trust proxy', true);

  const allowAll = env.corsOrigins.includes('*');
  app.use(
    cors({
      origin: allowAll ? true : env.corsOrigins,
    }),
  );

  // O painel web envia as imagens das experiências em base64 dentro do JSON;
  // elas são gravadas no Garage antes de ir para o banco.
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.use('/', routes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
