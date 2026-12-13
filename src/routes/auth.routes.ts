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
    console.error('[auth/forgot-password] Erro', {
      email: req.body?.email,
      error: e instanceof Error ? e.message : e,
      stack: e instanceof Error ? e.stack : undefined,
    });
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
    console.error('[auth/verify-reset-code] Erro', {
      email: req.body?.email,
      error: e instanceof Error ? e.message : e,
      stack: e instanceof Error ? e.stack : undefined,
    });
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
    console.error('[auth/reset-password] Erro', {
      email: req.body?.email,
      error: e instanceof Error ? e.message : e,
      stack: e instanceof Error ? e.stack : undefined,
    });
    next(e);
  }
});

export default router;
