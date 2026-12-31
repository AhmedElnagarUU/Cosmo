import { Router } from 'express';
import type { AiStatus } from '@cosmo/shared';
import { aiState } from '../../core/ai';
import { auth } from '../../core/context';
import { customerOr } from '../../core/permissions';

// Whether AI can help now (C-95)
export function aiRoutes(): Router {
  const r = Router();

  // For the people whose screens can use AI. Only yes or no and why, never the cost.
  r.get('/ai/status', customerOr('ai.use'), async (req, res) => {
    const { reason } = await aiState(res.locals.db, res.locals.ai, auth(req).wholesalerId);
    // Ordering by voice needs both services (C-121)
    const voice = res.locals.speech && res.locals.ai ? reason : 'not_configured';
    const out: AiStatus = { available: reason === null, reason, voice: { available: voice === null, reason: voice } };
    res.json(out);
  });

  return r;
}
