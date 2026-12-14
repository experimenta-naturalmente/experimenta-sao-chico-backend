import { Router } from 'express';
import authRoutes from './auth.routes';
import categoryRoutes from './category.routes';
import tagRoutes from './tag.routes';
import spotRoutes from './spot.routes';
import eventRoutes from './event.routes';
import routeRoutes from './route.routes';
import userRoutes from './user.routes';
import uploadRoutes from './upload.routes';
import imageRoutes from './image.routes';
import meRoutes from './me.routes';
import manageRoutes from './manage.routes';

const router = Router();

router.get('/health', (_req, res) => res.json({ status: 'ok' }));

router.use(authRoutes);
router.use(categoryRoutes);
router.use(tagRoutes);
router.use(spotRoutes);
router.use(eventRoutes);
router.use(routeRoutes);
router.use(userRoutes);
router.use(meRoutes);
router.use(manageRoutes);
router.use(uploadRoutes);
router.use(imageRoutes);

export default router;
