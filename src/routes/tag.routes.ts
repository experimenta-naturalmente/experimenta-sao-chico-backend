import { Router } from 'express';
import { toTag } from '../mappers';
import { COLLECTIONS, listDocs } from '../store';
import { requestContext } from './context';

const router = Router();

router.get('/tag', async (req, res, next) => {
  try {
    const ctx = await requestContext(req);
    const tags = await listDocs(COLLECTIONS.tags);
    res.json(tags.map((t) => toTag(t, ctx)));
  } catch (e) {
    next(e);
  }
});

export default router;
