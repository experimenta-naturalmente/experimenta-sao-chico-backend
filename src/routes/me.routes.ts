import { Readable } from 'stream';
import express, { Router } from 'express';
import { getObject } from '../config/storage';
import { listExperiencesByOwner } from '../db/content';
import {
  addFavorite,
  getProfileImage,
  getUser,
  removeFavorite,
  setLastLocation,
  setProfileImage,
  upsertUserProfile,
  UserProfilePatch,
} from '../db/users';
import { AuthedRequest, requireUser } from '../middlewares/auth';
import { HttpError } from '../middlewares/errorHandler';
import { toProfile } from '../mappers';
import { AnyMap } from '../store';
import { toRawDoc } from './manage.routes';

const router = Router();

router.use('/me', requireUser);

function optionalString(v: unknown): string | undefined {
  return typeof v === 'string' ? v.trim() : undefined;
}

function parseExperienceId(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, 'ID de experiência inválido.');
  }
  return id;
}

router.get('/me', async (req: AuthedRequest, res, next) => {
  try {
    const uid = req.uid!;
    // Primeiro acesso de um usuário que ainda não tem registro: cria a partir do token.
    const user =
      (await getUser(uid)) ??
      (await upsertUserProfile(uid, { email: req.userEmail, name: req.userName }));
    res.json(toProfile(user));
  } catch (e) {
    next(e);
  }
});

router.put('/me', async (req: AuthedRequest, res, next) => {
  try {
    const body = (req.body ?? {}) as AnyMap;
    const patch: UserProfilePatch = {
      name: optionalString(body.name),
      email: optionalString(body.email),
      cpf: optionalString(body.cpf),
      phone: optionalString(body.phone),
    };
    res.json(toProfile(await upsertUserProfile(req.uid!, patch)));
  } catch (e) {
    next(e);
  }
});

router.get('/me/profile-image', async (req: AuthedRequest, res, next) => {
  try {
    const found = await getProfileImage(req.uid!);
    if (!found) {
      throw new HttpError(404, 'Usuário sem foto de perfil.');
    }
    res.set('Content-Type', found.type);
    res.set('Cache-Control', 'private, no-cache');
    if ('image' in found) {
      res.send(found.image);
      return;
    }
    const obj = await getObject(found.key);
    if (obj.ContentLength !== undefined) res.set('Content-Length', String(obj.ContentLength));
    (obj.Body as Readable).on('error', next).pipe(res);
  } catch (e) {
    next(e);
  }
});

router.put(
  '/me/profile-image',
  express.raw({ type: 'image/*', limit: '2mb' }),
  async (req: AuthedRequest, res, next) => {
    try {
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        throw new HttpError(400, 'Envie a imagem no corpo (Content-Type: image/*).');
      }
      await setProfileImage(req.uid!, req.body, req.get('Content-Type') ?? 'image/jpeg');
      res.status(204).end();
    } catch (e) {
      next(e);
    }
  },
);

// Experiências do usuário logado, no formato de documento usado pelo painel web.
router.get('/me/experiences', async (req: AuthedRequest, res, next) => {
  try {
    res.json((await listExperiencesByOwner(req.uid!)).map(toRawDoc));
  } catch (e) {
    next(e);
  }
});

router.get('/me/favorites', async (req: AuthedRequest, res, next) => {
  try {
    const user = await getUser(req.uid!);
    res.json(user?.favorite_experience_ids ?? []);
  } catch (e) {
    next(e);
  }
});

router.put('/me/favorites/:experienceId', async (req: AuthedRequest, res, next) => {
  try {
    res.json(await addFavorite(req.uid!, parseExperienceId(req.params.experienceId)));
  } catch (e) {
    next(e);
  }
});

router.delete('/me/favorites/:experienceId', async (req: AuthedRequest, res, next) => {
  try {
    res.json(await removeFavorite(req.uid!, parseExperienceId(req.params.experienceId)));
  } catch (e) {
    next(e);
  }
});

router.get('/me/location', async (req: AuthedRequest, res, next) => {
  try {
    const user = await getUser(req.uid!);
    if (!user?.last_location) {
      res.status(204).end();
      return;
    }
    res.json(user.last_location);
  } catch (e) {
    next(e);
  }
});

router.put('/me/location', async (req: AuthedRequest, res, next) => {
  try {
    const body = (req.body ?? {}) as AnyMap;
    const latitude = Number(body.latitude);
    const longitude = Number(body.longitude);
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 ||
      Math.abs(longitude) > 180
    ) {
      throw new HttpError(400, 'Latitude/longitude inválidas.');
    }
    res.json(await setLastLocation(req.uid!, latitude, longitude));
  } catch (e) {
    next(e);
  }
});

export default router;
