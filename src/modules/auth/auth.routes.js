import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware.js';
import * as authController from './auth.controller.js';

const router = Router();

router.post('/login', authController.login);
router.post('/forgot-password', authController.forgotPassword);
router.post('/reset-password', authController.resetPassword);

router.get('/me', authenticate, authController.getProfile);
router.put('/me', authenticate, authController.updateProfile);
router.patch('/me', authenticate, authController.updateProfile);
router.put('/change-password', authenticate, authController.changePassword);
router.patch('/me/password', authenticate, authController.changePassword);

export default router;
