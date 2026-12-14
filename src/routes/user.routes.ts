import { Router } from 'express';
import { getUserByNumericId } from '../db/users';
import { HttpError } from '../middlewares/errorHandler';
import { toUser } from '../mappers';

const router = Router();

router.get('/users/:id', async (req, res, next) => {
  try {
    const user = await getUserByNumericId(Number(req.params.id));
    if (!user) {
      throw new HttpError(404, 'Usuário não encontrado.');
    }
    res.json(toUser(user));
  } catch (e) {
    next(e);
  }
});

export default router;
