import cron from 'node-cron';
import Task from '../models/Task.model.js';
import User from '../models/User.model.js';
import { getEmailConfigStatus, sendRevisionEmailNotification } from '../services/notification.service.js';
import { sendDailyTaskSummary } from '../services/email.service.js';
import { TASK_TYPES } from '../utils/constants.js';

const parseHHMM = (value, fallback) => {
  const input = (value || fallback || '').trim();
  const match = input.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return { hours, minutes };
};

const getLocalTimeParts = (date, timeZone) => {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timeZone || 'UTC',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  });

  const parts = formatter.formatToParts(date);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value);
  const minute = Number(parts.find((p) => p.type === 'minute')?.value);
  return { hour, minute };
};

const isWithinDnd = ({ now, dndWindow, timeZone }) => {
  if (!dndWindow?.enabled) return false;

  const start = parseHHMM(dndWindow.start, process.env.DND_DEFAULT_START || '22:00');
  const end = parseHHMM(dndWindow.end, process.env.DND_DEFAULT_END || '08:00');
  if (!start || !end) return false;

  const { hour, minute } = getLocalTimeParts(now, timeZone);
  const currentMinutes = hour * 60 + minute;
  const startMinutes = start.hours * 60 + start.minutes;
  const endMinutes = end.hours * 60 + end.minutes;

  // If start == end, treat as no DND (or always DND). We'll choose no DND.
  if (startMinutes === endMinutes) return false;

  // Handles wrap-around windows (e.g., 22:00 -> 08:00)
  if (startMinutes < endMinutes) {
    return currentMinutes >= startMinutes && currentMinutes < endMinutes;
  }
  return currentMinutes >= startMinutes || currentMinutes < endMinutes;
};

const getMaxEmailsPerDay = () => {
  const parsed = Number(process.env.MAX_EMAILS_PER_DAY || 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 10;
};

const countEmailsSentTodayUtc = async (userId) => {
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);

  return await Task.countDocuments({
    userId,
    taskType: 'revision',
    'revisionData.notifiedAt': { $gte: start, $lt: end },
  });
};

export const startNotificationScheduler = () => {
  const status = getEmailConfigStatus();
  if (!status.enabled) {
    console.log('ℹ️  Email notifications disabled (EMAIL_ENABLED=false)');
    return null;
  }
  if (!status.ok) {
    console.log(`⚠️  Email notifications enabled but SMTP config incomplete (${(status.missing || []).join(', ')})`);
    console.log('ℹ️  Set SMTP vars in backend/.env or set EMAIL_ENABLED=false');
    return null;
  }

  const batchSize = Number(process.env.NOTIFICATION_BATCH_SIZE || 50);

  // Every 5 minutes. Keeps it simple and reliable.
  const task = cron.schedule('*/5 * * * *', async () => {
    const now = new Date();

    try {
      const due = await Task.find({
        taskType: 'revision',
        'revisionData.status': 'pending',
        date: { $lte: now },
      })
        .sort({ date: 1 })
        .limit(batchSize)
        .lean();

      if (due.length === 0) return;

      for (const revision of due) {
        try {
          const user = await User.findById(revision.userId).lean();
          if (!user || user.status !== 'active') continue;

          const emailOptIn = user?.preferences?.notificationChannels?.email === true;
          if (!emailOptIn) continue;

          const inDnd = isWithinDnd({
            now,
            dndWindow: user?.preferences?.dndWindow,
            timeZone: user?.timezone || 'UTC',
          });
          if (inDnd) continue;

          const maxPerDay = getMaxEmailsPerDay();
          const sentToday = await countEmailsSentTodayUtc(user._id);
          if (sentToday >= maxPerDay) continue;

          const sendResult = await sendRevisionEmailNotification({ user, revision });
          if (sendResult?.skipped) continue;

          await Task.updateOne(
            { _id: revision._id, 'revisionData.status': 'pending' },
            { 
              $set: { 
                'revisionData.status': 'notified', 
                'revisionData.notifiedAt': new Date() 
              } 
            }
          );
        } catch (innerError) {
          console.error('NotificationScheduler: Failed processing revision:', revision?._id, innerError);
        }
      }
    } catch (error) {
      console.error('NotificationScheduler: Tick failed:', error);
    }
  });

  // Daily Summary Scheduler (Runs every hour)
  cron.schedule('0 * * * *', async () => {
    console.log('Running daily summary check...');
    try {
      // Find users with email notifications enabled
      const users = await User.find({ 
        'preferences.notificationChannels.email': true
      });

      for (const user of users) {
        // Skip inactive users if status field exists
        if (user.status && user.status !== 'active') continue;

        try {
          const timezone = user.timezone || 'UTC';
          const now = new Date();
          const { hour } = getLocalTimeParts(now, timezone);

          // Send at 7 AM local time
          if (hour === 7) {
            // Get "today" in YYYY-MM-DD format for the user's timezone
            // Note: toLocaleDateString with 'en-CA' gives YYYY-MM-DD
            const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: timezone });
            
            // Create UTC range for this date
            const startOfDay = new Date(todayStr + 'T00:00:00Z');
            const endOfDay = new Date(startOfDay);
            endOfDay.setDate(endOfDay.getDate() + 1);

            // 1. Today's Scheduled Tasks & Shared Goals
            const todayTasks = await Task.find({
              userId: user._id,
              date: { $gte: startOfDay, $lt: endOfDay },
              completed: false,
              taskType: { $in: [TASK_TYPES.SCHEDULE, TASK_TYPES.SHARED_GOAL] }
            }).lean();

            // 2. Today's Revisions
            const pendingRevisions = await Task.find({
              userId: user._id,
              taskType: TASK_TYPES.REVISION,
              date: { $gte: startOfDay, $lt: endOfDay },
              completed: false
            }).lean();

            // 3. Missed Tasks (Past due, scheduled, not completed)
            const missedTasks = await Task.find({
              userId: user._id,
              taskType: { $in: [TASK_TYPES.SCHEDULE, TASK_TYPES.SHARED_GOAL] },
              date: { $lt: startOfDay },
              completed: false,
              isScheduled: true
            }).lean();

            if (todayTasks.length > 0 || pendingRevisions.length > 0 || missedTasks.length > 0) {
              await sendDailyTaskSummary(user, { todayTasks, missedTasks, pendingRevisions });
            }
          }
        } catch (err) {
          console.error(`Failed to process daily summary for user ${user._id}:`, err);
        }
      }
    } catch (error) {
      console.error('Daily summary scheduler failed:', error);
    }
  });

  console.log('✅ Notification scheduler started (email)');
  return task;
};
