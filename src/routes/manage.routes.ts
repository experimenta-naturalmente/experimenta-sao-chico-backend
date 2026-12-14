// Rotas do painel web. Trabalham com os documentos no formato original do
// Firestore: `id` é o ID de documento (texto) e os campos mantêm os mesmos nomes.
// Admin gerencia tudo; o dono gerencia só as próprias experiências.

import { NextFunction, Response, Router } from 'express';
import {
  createExperienceDoc,
  createRouteDoc,
  deleteExperienceDoc,
  deleteRouteDoc,
  getExperience,
  listCategories,
  listExperiences,
  listRoutes,
  listTags,
  updateExperienceDoc,
  updateRouteDoc,
} from '../db/content';
import { getUser } from '../db/users';
import { AuthedRequest, requireUser } from '../middlewares/auth';
import { HttpError } from '../middlewares/errorHandler';
import { AnyMap, Doc } from '../store';

const router = Router();

export function toRawDoc(doc: Doc) {
  return { id: doc.docId, ...doc.data };
}

function body(req: AuthedRequest): AnyMap {
  const b = req.body;
  if (!b || typeof b !== 'object' || Array.isArray(b)) {
    throw new HttpError(400, 'Corpo da requisição deve ser um objeto JSON.');
  }
  return b as AnyMap;
}

async function isAdmin(req: AuthedRequest): Promise<boolean> {
  const user = await getUser(req.uid!);
  return user?.is_admin ?? false;
}

async function requireAdmin(req: AuthedRequest, _res: Response, next: NextFunction) {
  try {
    if (!(await isAdmin(req))) {
      throw new HttpError(403, 'Apenas administradores.');
    }
    next();
  } catch (e) {
    next(e);
  }
}

// Experiência existente que o usuário pode alterar (admin ou dono).
async function loadManagedExperience(req: AuthedRequest): Promise<{ doc: Doc; admin: boolean }> {
  const [doc, admin] = await Promise.all([getExperience(req.params.id), isAdmin(req)]);
  if (!doc) {
    throw new HttpError(404, 'Experiência não encontrada.');
  }
  if (!admin && doc.data.ownerId !== req.uid) {
    throw new HttpError(403, 'Você não pode alterar esta experiência.');
  }
  return { doc, admin };
}

router.get('/manage/categories', async (_req, res, next) => {
  try {
    const categories = await listCategories();
    res.json(categories.map((c) => ({ id: c.docId, name: c.name })));
  } catch (e) {
    next(e);
  }
});

router.get('/manage/tags', async (_req, res, next) => {
  try {
    res.json((await listTags()).map(toRawDoc));
  } catch (e) {
    next(e);
  }
});

router.use('/manage/experiences', requireUser);

router.get('/manage/experiences', requireAdmin, async (_req, res, next) => {
  try {
    res.json((await listExperiences()).map(toRawDoc));
  } catch (e) {
    next(e);
  }
});

router.get('/manage/experiences/:id', async (req: AuthedRequest, res, next) => {
  try {
    const { doc } = await loadManagedExperience(req);
    res.json(toRawDoc(doc));
  } catch (e) {
    next(e);
  }
});

router.post('/manage/experiences', async (req: AuthedRequest, res, next) => {
  try {
    const fields = body(req);
    const admin = await isAdmin(req);
    const ownerId = admin && typeof fields.ownerId === 'string' ? fields.ownerId : req.uid;
    const doc = await createExperienceDoc({ ...fields, ownerId });
    res.status(201).json(toRawDoc(doc));
  } catch (e) {
    next(e);
  }
});

router.patch('/manage/experiences/:id', async (req: AuthedRequest, res, next) => {
  try {
    const fields = body(req);
    const { admin } = await loadManagedExperience(req);
    if (!admin) {
      delete fields.ownerId;
    }
    const doc = await updateExperienceDoc(req.params.id, fields);
    res.json(toRawDoc(doc!));
  } catch (e) {
    next(e);
  }
});

router.delete('/manage/experiences/:id', async (req: AuthedRequest, res, next) => {
  try {
    await loadManagedExperience(req);
    await deleteExperienceDoc(req.params.id);
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});

router.use('/manage/routes', requireUser, requireAdmin);

router.get('/manage/routes', async (_req, res, next) => {
  try {
    res.json((await listRoutes()).map(toRawDoc));
  } catch (e) {
    next(e);
  }
});

router.post('/manage/routes', async (req: AuthedRequest, res, next) => {
  try {
    const doc = await createRouteDoc({ ...body(req), ownerId: req.uid });
    res.status(201).json(toRawDoc(doc));
  } catch (e) {
    next(e);
  }
});

router.patch('/manage/routes/:id', async (req: AuthedRequest, res, next) => {
  try {
    const doc = await updateRouteDoc(req.params.id, body(req));
    if (!doc) {
      throw new HttpError(404, 'Rota não encontrada.');
    }
    res.json(toRawDoc(doc));
  } catch (e) {
    next(e);
  }
});

router.delete('/manage/routes/:id', async (req: AuthedRequest, res, next) => {
  try {
    if (!(await deleteRouteDoc(req.params.id))) {
      throw new HttpError(404, 'Rota não encontrada.');
    }
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});

export default router;
