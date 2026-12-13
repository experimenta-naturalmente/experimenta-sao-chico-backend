import { Router } from 'express';
import {
  requestPasswordReset,
  resetPasswordWithCode,
  verifyResetCode,
} from '../services/passwordReset';

const router = Router();

router.post('/auth/forgot-password', async (req, res, next) => {
  try {
    const result = await requestPasswordReset(String(req.body?.email ?? ''));
    res.json(result);
  } catch (e) {
    next(e);
  }
});

router.post('/auth/verify-reset-code', async (req, res, next) => {
  try {
    const result = await verifyResetCode(
      String(req.body?.email ?? ''),
      String(req.body?.code ?? ''),
    );
    res.json(result);
  } catch (e) {
    next(e);
  }
});

router.post('/auth/reset-password', async (req, res, next) => {
  try {
    const result = await resetPasswordWithCode(
      String(req.body?.email ?? ''),
      String(req.body?.code ?? ''),
      String(req.body?.newPassword ?? ''),
    );
    res.json(result);
  } catch (e) {
    next(e);
  }
});

export default router;
