import Task from '../models/Task.model.js';

/**
 * Schedule 1-3-7 day revisions for entry items
 * @param {Object} entry - Daily entry document
 * @param {Array} items - Optional specific items to schedule (defaults to all thingsToRevise)
 * @returns {Array} Array of created schedule IDs
 */
export const scheduleRevisions = async (entry, items = null) => {
  const reviseItems = items || entry.thingsToRevise;
  
  if (!reviseItems || reviseItems.length === 0) {
    return [];
  }

  const scheduleIds = [];
  const entryDate = new Date(entry.date + 'T00:00:00Z');
  
  // Revision intervals in days: 1, 3, 7
  const intervals = [1, 3, 7];

  for (const item of reviseItems) {
    for (const interval of intervals) {
      try {
        const scheduledAt = new Date(entryDate);
        scheduledAt.setDate(scheduledAt.getDate() + interval);
        
        // Set to noon UTC to avoid timezone issues
        scheduledAt.setUTCHours(12, 0, 0, 0);

        const idempotencyKey = `${entry._id}_${item.id}_${interval}`;

        // Check if revision task already exists
        const existing = await Task.findOne({
          taskType: 'revision',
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
          taskType: 'revision',
          date: scheduledAt,
          name: `Revision: ${item.text.substring(0, 50)}${item.text.length > 50 ? '...' : ''}`,
          isScheduled: false,
          revisionData: {
            entryId: entry._id,
            revisionItemId: item.id,
            originalText: item.text,
            revisionType: interval,
            scheduledAt,
            status: 'pending'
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
    taskType: 'revision',
    'revisionData.status': 'pending',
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
  const schedule = await RevisionSchedule.findById(scheduleId);
  
  if (!schedule) {
    throw new Error('Schedule not found');
  }

  schedule.status = 'missed';
  schedule.attempts += 1;
  await schedule.save();

  if (reschedule && schedule.attempts < 3) {
    // Reschedule for next day
    const newScheduledAt = new Date();
    newScheduledAt.setDate(newScheduledAt.getDate() + 1);
    newScheduledAt.setUTCHours(12, 0, 0, 0);

    const newSchedule = await RevisionSchedule.create({
      userId: schedule.userId,
      entryId: schedule.entryId,
      revisionItemId: schedule.revisionItemId,
      originalText: schedule.originalText,
      revisionType: schedule.revisionType,
      scheduledAt: newScheduledAt,
      status: 'pending',
      attempts: schedule.attempts,
      priorityScore: schedule.priorityScore * 1.2 // Increase priority
    });

    return newSchedule;
  }

  return schedule;
};
