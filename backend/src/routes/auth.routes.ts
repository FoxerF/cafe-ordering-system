import { Router } from "express";

import {
  login,
  me,
} from "../controllers/auth.controller.js";

import {
  authenticate,
} from "../middleware/auth.middleware.js";

import {
  loginLimiter,
} from "../middleware/rate-limit.middleware.js";

const router = Router();

router.post("/login", loginLimiter, login);
router.post("/logins", loginLimiter, login);
router.get("/me", authenticate, me);

export default router;