import { Router } from 'express';
import { HttpError } from '../middlewares/errorHandler';
import { toUser } from '../mappers';
import { COLLECTIONS, findByNumericId } from '../store';

const router = Router();

router.get('/users/:id', async (req, res, next) => {
  try {
    const user = await findByNumericId(COLLECTIONS.users, Number(req.params.id));
    if (!user) {
      throw new HttpError(404, 'Usuário não encontrado.');
    }
    res.json(toUser(user));
  } catch (e) {
    next(e);
  }
});

export default router;
