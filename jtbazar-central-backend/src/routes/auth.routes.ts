import { Router, type Request } from 'express';
import { z } from 'zod';
import { prisma } from '../config/database';
import { requireAuth, requireAal2, requireMfaVerified } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  createMfaChallengeForUser,
  currentUser,
  disableMfa,
  enableMfa,
  getAuthMethod,
  logoutSession,
  refreshSession,
  registerCustomer,
  requestPasswordRecovery,
  resetPassword,
  sendEmailOtp,
  setupMfa,
  startGoogleLogin,
  startPasswordLogin,
  updatePassword,
  verifyEmailOtp,
  verifyMfaChallenge,
  verifyOtpChallenge,
  verifyPasswordOnly,
} from '../modules/auth/service';
import googleRoutes from './google.routes';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

router.use('/google', googleRoutes);

const registerSchema = z.object({
  body: z.object({
    email: z.email(),
    password: z.string().min(12).max(128),
    fullName: z.string().min(2).max(150).optional(),
  }),
});

const passwordLoginSchema = z.object({
  body: z.object({
    email: z.email(),
    password: z.string().min(1).max(128),
  }),
});

const challengeSchema = z.object({
  body: z.object({
    challengeToken: z.string().min(20).max(512),
    code: z.string().regex(/^\d{6}$/),
  }),
});

const emailSchema = z.object({
  body: z.object({ email: z.email() }),
});

const emailOtpSendSchema = z.object({
  body: z.object({
    email: z.email(),
    purpose: z.enum(['login', 'signup', 'recovery']),
  }),
});

const emailOtpVerifySchema = z.object({
  body: z.object({
    email: z.email(),
    token: z.string().regex(/^\d{6}$/),
    purpose: z.enum(['login', 'signup', 'recovery']),
  }),
});

const passwordUpdateSchema = z.object({
  body: z.object({
    currentPassword: z.string().min(1).max(128),
    password: z.string().min(12).max(128),
  }),
});

const passwordResetSchema = z.object({
  body: z.object({
    resetToken: z.string().min(20).max(512),
    password: z.string().min(12).max(128),
    totpCode: z.string().regex(/^\d{6}$/).optional(),
    recoveryCode: z.string().min(8).max(64).optional(),
  }),
});

const mfaDisableSchema = z.object({
  body: z.object({
    password: z.string().min(1).max(128),
    code: z.string().regex(/^\d{6}$/),
  }),
});

const googleSchema = z.object({
  body: z.object({ idToken: z.string().min(10) }),
});

const enableMfaSchema = z.object({
  body: z.object({ code: z.string().regex(/^\d{6}$/) }),
});

const refreshSchema = z.object({
  body: z.object({ refreshToken: z.string().min(20).max(512) }),
});

function requestContext(req: Request) {
  const agent = req.headers['user-agent'];
  return {
    ip: req.ip,
    device: Array.isArray(agent) ? agent[0] : agent,
  };
}

router.post(
  '/register',
  validate(registerSchema),
  asyncHandler(async (req, res) => {
    const body = (req.parsed as { body: z.infer<typeof registerSchema>['body'] }).body;
    const user = await registerCustomer({ ...body, context: requestContext(req) });
    res.status(201).json({ user });
  }),
);

router.post(
  '/password/verify',
  validate(passwordLoginSchema),
  asyncHandler(async (req, res) => {
    const body = (req.parsed as { body: z.infer<typeof passwordLoginSchema>['body'] }).body;
    res.json(await verifyPasswordOnly(body));
  }),
);

router.post(
  '/auth-method',
  validate(emailSchema),
  asyncHandler(async (req, res) => {
    const body = (req.parsed as { body: z.infer<typeof emailSchema>['body'] }).body;
    res.json(await getAuthMethod(body.email));
  }),
);

router.post(
  '/otp/send',
  validate(emailOtpSendSchema),
  asyncHandler(async (req, res) => {
    const body = (req.parsed as { body: z.infer<typeof emailOtpSendSchema>['body'] }).body;
    res.json(await sendEmailOtp(body, requestContext(req)));
  }),
);

router.post(
  '/otp/verify-email',
  validate(emailOtpVerifySchema),
  asyncHandler(async (req, res) => {
    const body = (req.parsed as { body: z.infer<typeof emailOtpVerifySchema>['body'] }).body;
    res.json(await verifyEmailOtp(body, requestContext(req)));
  }),
);

router.post(
  '/recovery/request',
  validate(emailSchema),
  asyncHandler(async (req, res) => {
    const body = (req.parsed as { body: z.infer<typeof emailSchema>['body'] }).body;
    res.json(await requestPasswordRecovery(body, requestContext(req)));
  }),
);

router.post(
  '/password/reset',
  validate(passwordResetSchema),
  asyncHandler(async (req, res) => {
    const body = (req.parsed as { body: z.infer<typeof passwordResetSchema>['body'] }).body;
    res.json(await resetPassword(body));
  }),
);

router.post(
  '/password/update',
  requireAuth,
  validate(passwordUpdateSchema),
  asyncHandler(async (req, res) => {
    const body = (req.parsed as { body: z.infer<typeof passwordUpdateSchema>['body'] }).body;
    res.json(await updatePassword(req.auth!.userId, body.currentPassword, body.password));
  }),
);

router.post(
  '/mfa/challenge',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json(await createMfaChallengeForUser(req.auth!.userId, requestContext(req)));
  }),
);

router.post(
  '/login/password',
  validate(passwordLoginSchema),
  asyncHandler(async (req, res) => {
    const body = (req.parsed as { body: z.infer<typeof passwordLoginSchema>['body'] }).body;
    const result = await startPasswordLogin(body, requestContext(req));
    res.json(result);
  }),
);

router.post(
  '/otp/verify',
  validate(challengeSchema),
  asyncHandler(async (req, res) => {
    const body = (req.parsed as { body: z.infer<typeof challengeSchema>['body'] }).body;
    const result = await verifyOtpChallenge(body, requestContext(req));
    res.json(result);
  }),
);

router.post(
  '/mfa/verify',
  validate(challengeSchema),
  asyncHandler(async (req, res) => {
    const body = (req.parsed as { body: z.infer<typeof challengeSchema>['body'] }).body;
    const result = await verifyMfaChallenge(body);
    res.json(result);
  }),
);

router.post(
  '/google',
  validate(googleSchema),
  asyncHandler(async (req, res) => {
    const body = (req.parsed as { body: z.infer<typeof googleSchema>['body'] }).body;
    const result = await startGoogleLogin(body.idToken, requestContext(req));
    res.json(result);
  }),
);

router.post(
  '/refresh',
  validate(refreshSchema),
  asyncHandler(async (req, res) => {
    const body = (req.parsed as { body: z.infer<typeof refreshSchema>['body'] }).body;
    const result = await refreshSession(body.refreshToken);
    res.json(result);
  }),
);

router.post(
  '/logout',
  validate(refreshSchema),
  asyncHandler(async (req, res) => {
    const body = (req.parsed as { body: z.infer<typeof refreshSchema>['body'] }).body;
    await logoutSession(body.refreshToken);
    res.status(204).send();
  }),
);

router.get(
  '/mfa/status',
  requireAuth,
  asyncHandler(async (req, res) => {
    const factor = await prisma.mfaFactor.findUnique({
      where: { userId_type: { userId: req.auth!.userId, type: 'TOTP' } },
      select: { id: true, enabled: true },
    });
    res.json({
      isAdmin: req.auth!.roles.includes('ADMIN'),
      aal: req.auth!.aal,
      factorId: factor?.id ?? null,
      mfaEnabled: factor?.enabled === true,
    });
  }),
);

router.post(
  '/mfa/setup',
  requireAuth,
  requireAal2,
  asyncHandler(async (req, res) => {
    const result = await setupMfa(req.auth!.userId);
    res.json(result);
  }),
);

router.post(
  '/mfa/enable',
  requireAuth,
  requireAal2,
  validate(enableMfaSchema),
  asyncHandler(async (req, res) => {
    const body = (req.parsed as { body: z.infer<typeof enableMfaSchema>['body'] }).body;
    const result = await enableMfa(req.auth!.userId, body.code);
    res.json(result);
  }),
);

router.post(
  '/mfa/disable',
  requireAuth,
  requireAal2,
  requireMfaVerified,
  validate(mfaDisableSchema),
  asyncHandler(async (req, res) => {
    const body = (req.parsed as { body: z.infer<typeof mfaDisableSchema>['body'] }).body;
    res.json(await disableMfa(req.auth!.userId, body.password, body.code));
  }),
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await currentUser(req.auth!.userId);
    res.json({ user });
  }),
);

export default router;
