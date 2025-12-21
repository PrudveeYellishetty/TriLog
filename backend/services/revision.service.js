import Task from '../models/Task.model.js';
import { TASK_TYPES, REVISION_INTERVALS, REVISION_STATUS } from '../utils/constants.js';
import { fromZonedTime } from 'date-fns-tz';
import { DEFAULT_TIMEZONE } from '../utils/dateUtils.js';

/**
 * Schedule 1-3-7 day revisions for entry items
 * @param {Object} entry - Daily entry document
 * @param {Array} items - Optional specific items to schedule (defaults to all thingsToRevise)
 * @param {String} timezone - User's timezone
 * @returns {Array} Array of created schedule IDs
 */
export const scheduleRevisions = async (entry, items = null, timezone = DEFAULT_TIMEZONE) => {
  const reviseItems = items || entry.thingsToRevise;
  
  if (!reviseItems || reviseItems.length === 0) {
    return [];
  }

  const scheduleIds = [];
  const entryDate = new Date(entry.date + 'T00:00:00Z');
  
  // Revision intervals in days: 1, 3, 7
  const intervals = REVISION_INTERVALS;

  for (const item of reviseItems) {
    for (const interval of intervals) {
      try {
        const targetDate = new Date(entryDate);
        targetDate.setDate(targetDate.getDate() + interval);
        const targetDateStr = targetDate.toISOString().split('T')[0];
        
        // Set to noon in user's timezone
        const scheduledAt = fromZonedTime(`${targetDateStr} 12:00:00`, timezone);

        const idempotencyKey = `${entry._id}_${item.id}_${interval}`;

        // Check if revision task already exists
        const existing = await Task.findOne({
          taskType: TASK_TYPES.REVISION,
          'revisionData.entryId': entry._id,
          'revisionData.revisionItemId': item.id,
          'revisionData.revisionType': interval
        });
        
        if (existing) {
          scheduleIds.push(existing._id);
          continue;
        }

        const revisionTask = await Task.create({
          userId: entry.userId,
          taskType: TASK_TYPES.REVISION,
          date: scheduledAt, // Use the calculated UTC time
          name: `Revision: ${item.text.substring(0, 50)}${item.text.length > 50 ? '...' : ''}`,
          isScheduled: false,
          revisionData: {
            entryId: entry._id,
            revisionItemId: item.id,
            originalText: item.text,
            revisionType: interval,
            scheduledAt,
            status: REVISION_STATUS.PENDING
          }
        });

        scheduleIds.push(revisionTask._id);
      } catch (error) {
        console.error(`Failed to schedule revision for item ${item.id}, interval ${interval}:`, error);
        // Continue with other schedules even if one fails
      }
    }
  }

  return scheduleIds;
};

/**
 * Get due revisions for a user
 * @param {String} userId - User ID
 * @param {Date} beforeDate - Get revisions due before this date
 * @returns {Array} Array of revision tasks
 */
export const getDueRevisions = async (userId, beforeDate = new Date()) => {
  return await Task.find({
    userId,
    taskType: TASK_TYPES.REVISION,
    'revisionData.status': REVISION_STATUS.PENDING,
    'revisionData.scheduledAt': { $lte: beforeDate }
  })
    .sort({ 'revisionData.scheduledAt': 1 })
    .populate('revisionData.entryId', 'date whatDidYouDo');
};

/**
 * Mark revision as missed and optionally reschedule
 * @param {String} scheduleId - Schedule ID
 * @param {Boolean} reschedule - Whether to reschedule
 * @returns {Object} Updated schedule
 */
export const markRevisionMissed = async (scheduleId, reschedule = false) => {
  const schedule = await Task.findById(scheduleId);
  
  if (!schedule) {
    throw new Error('Schedule not found');
  }

  schedule.revisionData.status = REVISION_STATUS.MISSED;
  // schedule.attempts += 1; // Task model doesn't have attempts at root, it's in revisionData? No, let's check model.
  // Checking model... revisionData has attempts? No, it has status. 
  // Wait, previous read of Task.model.js showed revisionData having status, notifiedAt, responseText, confidence.
  // It did NOT show attempts. Let me check Task.model.js again.
  
  await schedule.save();

  if (reschedule) {
    // Reschedule for next day
    const newScheduledAt = new Date();
    newScheduledAt.setDate(newScheduledAt.getDate() + 1);
    newScheduledAt.setUTCHours(12, 0, 0, 0);

    const newSchedule = await Task.create({
      userId: schedule.userId,
      taskType: TASK_TYPES.REVISION,
      date: newScheduledAt,
      name: schedule.name,
      isScheduled: false,
      revisionData: {
        entryId: schedule.revisionData.entryId,
        revisionItemId: schedule.revisionData.revisionItemId,
        originalText: schedule.revisionData.originalText,
        revisionType: schedule.revisionData.revisionType,
        scheduledAt: newScheduledAt,
        status: REVISION_STATUS.PENDING
      }
    });

    return newSchedule;
  }

  return schedule;
};
