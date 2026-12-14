import { NextFunction, Request, Response } from 'express';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function notFound(_req: Request, res: Response): void {
  res.status(404).json({ error: 'Recurso não encontrado.' });
}

// Códigos do Postgres que indicam dado inválido enviado pelo cliente.
const PG_CLIENT_ERRORS: Record<string, string> = {
  '23503': 'Referência inválida (ex.: categoria inexistente).',
  '22P02': 'Valor em formato inválido.',
};

function resolveError(err: unknown): { status: number; message: string } {
  if (err instanceof HttpError) {
    return { status: err.status, message: err.message };
  }
  const e = (err ?? {}) as { status?: unknown; statusCode?: unknown; code?: unknown; type?: unknown };
  if (e.type === 'entity.too.large') {
    return { status: 413, message: 'Conteúdo grande demais. Reduza a quantidade/tamanho das imagens.' };
  }
  const status = Number(e.status ?? e.statusCode);
  if (status >= 400 && status < 500) {
    return { status, message: err instanceof Error ? err.message : 'Requisição inválida.' };
  }
  if (typeof e.code === 'string' && PG_CLIENT_ERRORS[e.code]) {
    return { status: 400, message: PG_CLIENT_ERRORS[e.code] };
  }
  return {
    status: 500,
    message: err instanceof Error ? err.message : 'Erro interno do servidor.',
  };
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const { status, message } = resolveError(err);
  if (status >= 500) {
    console.error(err);
  }
  res.status(status).json({ error: message });
}
