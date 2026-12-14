import { Router } from 'express';
import { listTags } from '../db/content';
import { toTag } from '../mappers';
import { requestContext } from './context';

const router = Router();

router.get('/tag', async (req, res, next) => {
  try {
    const [ctx, tags] = await Promise.all([requestContext(req), listTags()]);
    res.json(tags.map((t) => toTag(t, ctx)));
  } catch (e) {
    next(e);
  }
});

export default router;
