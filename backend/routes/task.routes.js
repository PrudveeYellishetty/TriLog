import express from 'express';
import { body, query } from 'express-validator';
import {
  getTasksByDate,
  createTask,
  updateTask,
  toggleTaskCompletion,
  deleteTask,
  getPendingRevisions,
  allocateTimeToRevision,
  completeRevision,
  repeatRevision,
  updateScheduleTimes,
  getMissedTasks
} from '../controllers/task.controller.js';
import { protect } from '../middleware/auth.js';
import { TASK_TYPES } from '../utils/constants.js';

const router = express.Router();

// All routes are protected
router.use(protect);

// Validation rules
const createTaskValidation = [
  body('taskType').isIn(Object.values(TASK_TYPES)).withMessage('Invalid task type'),
  body('date').matches(/^\d{4}-\d{2}-\d{2}$/).withMessage('Date must be in YYYY-MM-DD format'),
  body('name').trim().notEmpty().withMessage('Task name is required').isLength({ max: 500 }),
  body('startTime').optional().matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/).withMessage('Invalid start time format'),
  body('endTime').optional().matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/).withMessage('Invalid end time format')
];

const updateTaskValidation = [
  body('startTime').optional().matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/).withMessage('Invalid start time format'),
  body('endTime').optional().matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/).withMessage('Invalid end time format'),
  body('name').optional().trim().isLength({ max: 500 })
];

const allocateTimeValidation = [
  body('startTime').matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/).withMessage('Invalid start time format'),
  body('endTime').matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/).withMessage('Invalid end time format')
];

const completeRevisionValidation = [
  body('responseText').optional().isLength({ max: 1000 }),
  body('confidence').optional().isInt({ min: 0, max: 5 })
];

// Routes
router.get('/missed', getMissedTasks);
router.get('/', query('date').notEmpty(), getTasksByDate);
router.post('/', createTaskValidation, createTask);
router.put('/schedule/times', [
  body('date').matches(/^\d{4}-\d{2}-\d{2}$/).withMessage('Date must be in YYYY-MM-DD format'),
  body('wakeTime').matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/).withMessage('Invalid wake time format'),
  body('bedTime').matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/).withMessage('Invalid bed time format')
], updateScheduleTimes);
router.put('/:id', updateTaskValidation, updateTask);
router.patch('/:id/toggle', toggleTaskCompletion);
router.delete('/:id', deleteTask);

// Revision-specific routes
router.get('/revisions/pending', query('date').notEmpty(), getPendingRevisions);
router.post('/:id/allocate-time', allocateTimeValidation, allocateTimeToRevision);
router.post('/:id/complete-revision', completeRevisionValidation, completeRevision);
router.post('/:id/repeat-revision', completeRevisionValidation, repeatRevision);

export default router;
