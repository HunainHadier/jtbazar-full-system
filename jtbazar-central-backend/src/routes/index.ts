import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';
import { openApiDocument } from '../docs/openapi';
import accountRoutes from './account.routes';
import adminRoutes from './admin.routes';
import authRoutes from './auth.routes';
import catalogRoutes from './catalog.routes';
import customerRoutes from './customer.routes';
import driverRoutes from './driver.routes';
import healthRoutes from './health.routes';
import ordersRoutes from './orders.routes';
import publicSupportRoutes from './publicSupport.routes';
import reviewsRoutes from './reviews.routes';
import vendorRoutes from './vendor.routes';
import realtimeRoutes from './realtime.routes';

const router = Router();

router.use('/account', accountRoutes);
router.use('/admin', adminRoutes);
router.use('/auth', authRoutes);
router.use('/catalog', catalogRoutes);
router.use('/customer', customerRoutes);
router.use('/driver', driverRoutes);
router.use('/health', healthRoutes);
router.use('/orders', ordersRoutes);
router.use('/public', publicSupportRoutes);
router.use('/reviews', reviewsRoutes);
router.use('/vendor', vendorRoutes);
router.use('/realtime', realtimeRoutes);
router.get('/openapi.json', (_req, res) => res.json(openApiDocument));
router.use(
  '/docs',
  swaggerUi.serve,
  swaggerUi.setup(openApiDocument, { customSiteTitle: 'JTBazar Central API' }),
);

export default router;
