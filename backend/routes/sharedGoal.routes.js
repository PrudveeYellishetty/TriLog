import express from 'express';
import {
  createSharedGoal,
  getSharedGoals,
  getSharedGoal,
  respondToSharedGoal,
  scheduleSharedGoal,
  markScheduleComplete,
  getGoalSchedules,
  deleteSharedGoal
} from '../controllers/sharedGoal.controller.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

// Protect all routes
router.use(protect);

// Shared goal routes
router.route('/')
  .get(getSharedGoals)
  .post(createSharedGoal);

router.route('/:id')
  .get(getSharedGoal)
  .delete(deleteSharedGoal);

router.patch('/:id/respond', respondToSharedGoal);

// Scheduling routes
router.post('/:id/schedule', scheduleSharedGoal);
router.get('/:id/schedules', getGoalSchedules);
router.patch('/schedule/:scheduleId/complete', markScheduleComplete);

export default router;
