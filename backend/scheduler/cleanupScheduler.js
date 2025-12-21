import cron from 'node-cron';
import Task from '../models/Task.model.js';
import SharedGoal from '../models/SharedGoal.model.js';

/**
 * Start the cleanup scheduler
 * Runs daily at midnight to remove completed items older than 2 weeks
 */
export const startCleanupScheduler = () => {
  // Run every day at 00:00 (midnight)
  cron.schedule('0 0 * * *', async () => {
    console.log('🧹 Running daily cleanup job...');
    
    try {
      const twoWeeksAgo = new Date();
      twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14);
      
      // 1. Delete completed tasks older than 2 weeks
      // We check completedAt first, falling back to updatedAt if completedAt is missing
      const taskResult = await Task.deleteMany({
        completed: true,
        $or: [
          { completedAt: { $lt: twoWeeksAgo } },
          { completedAt: null, updatedAt: { $lt: twoWeeksAgo } }
        ]
      });
      
      if (taskResult.deletedCount > 0) {
        console.log(`✅ Cleaned up ${taskResult.deletedCount} old completed tasks`);
      }

      // 2. Delete completed shared goals older than 2 weeks
      // Shared goals don't have completedAt, so we rely on updatedAt (which updates when status changes to completed)
      const goalResult = await SharedGoal.deleteMany({
        status: 'completed',
        updatedAt: { $lt: twoWeeksAgo }
      });

      if (goalResult.deletedCount > 0) {
        console.log(`✅ Cleaned up ${goalResult.deletedCount} old completed shared goals`);
      }

    } catch (error) {
      console.error('❌ Cleanup job failed:', error);
    }
  });

  console.log('🕰️  Cleanup scheduler started (runs daily at 00:00)');
};
