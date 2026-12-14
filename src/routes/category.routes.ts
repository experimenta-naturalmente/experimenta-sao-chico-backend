import { Router } from 'express';
import { listTags } from '../db/content';
import { toCategory, toTag } from '../mappers';
import { requestContext } from './context';

const router = Router();

router.get('/category', async (req, res, next) => {
  try {
    const ctx = await requestContext(req);
    res.json([...ctx.categories.values()].map(toCategory));
  } catch (e) {
    next(e);
  }
});

router.get('/category/:id/tags', async (req, res, next) => {
  try {
    const categoryId = Number(req.params.id);
    const [ctx, tags] = await Promise.all([requestContext(req), listTags()]);
    res.json(
      tags
        .map((t) => toTag(t, ctx))
        .filter((t) => t.categories.some((c) => c.categoryId === categoryId)),
    );
  } catch (e) {
    next(e);
  }
});

export default router;
