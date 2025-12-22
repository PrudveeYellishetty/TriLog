import SharedGoal from '../models/SharedGoal.model.js';
import Task from '../models/Task.model.js';
import Friendship from '../models/Friendship.model.js';

import { TASK_TYPES } from '../utils/constants.js';

// @desc    Create a new shared goal
// @route   POST /api/shared-goals
// @access  Private
export const createSharedGoal = async (req, res, next) => {
  try {
    const {
      goalName,
      description,
      category,
      difficulty,
      estimatedHours,
      friendId,
      startDate,
      endDate,
      isRecurring,
      recurrencePattern,
      tags
    } = req.body;

    // Verify friendship exists
    const friendship = await Friendship.findOne({
      $or: [
        { requester: req.user.id, recipient: friendId, status: 'accepted' },
        { requester: friendId, recipient: req.user.id, status: 'accepted' }
      ]
    });

    if (!friendship) {
      return res.status(400).json({
        success: false,
        message: 'You can only create shared goals with your friends'
      });
    }

    // Create shared goal
    const sharedGoal = await SharedGoal.create({
      goalName,
      description,
      category,
      difficulty,
      estimatedHours,
      createdBy: req.user.id,
      participants: [
        { userId: req.user.id, status: 'accepted', acceptedAt: new Date() },
        { userId: friendId, status: 'pending' }
      ],
      startDate: startDate || Date.now(),
      endDate,
      isRecurring,
      recurrencePattern,
      tags
    });

    const populatedGoal = await SharedGoal.findById(sharedGoal._id)
      .populate('createdBy', 'name email')
      .populate('participants.userId', 'name email');

    res.status(201).json({
      success: true,
      data: populatedGoal
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get all shared goals for user
// @route   GET /api/shared-goals
// @access  Private
export const getSharedGoals = async (req, res, next) => {
  try {
    const { status, friendId } = req.query;

    const query = {
      'participants.userId': req.user.id
    };

    if (friendId) {
      query['participants.userId'] = { $all: [req.user.id, friendId] };
    }

    // Fetch all goals for the user first
    const sharedGoals = await SharedGoal.find(query)
      .populate('createdBy', 'name email')
      .populate('participants.userId', 'name email')
      .sort({ createdAt: -1 });

    // Decorate with schedule details so frontend can show status/reschedule
    const goalsWithScheduleFlag = await Promise.all(sharedGoals.map(async (goal) => {
      const task = await Task.findOne({
        userId: req.user.id,
        taskType: TASK_TYPES.SHARED_GOAL,
        'sharedGoalData.goalId': goal._id
      }).sort({ date: -1 }); // Get latest

      const obj = goal.toObject();
      if (task) {
        obj.userHasScheduled = true;
        obj.scheduleDetails = {
          taskId: task._id,
          date: task.date,
          completed: task.completed
        };
      } else {
        obj.userHasScheduled = false;
      }
      return obj;
    }));

    // Filter based on status if provided
    let filteredWithFlag = goalsWithScheduleFlag;
    
    if (status === 'pending') {
      // Pending Tab: User hasn't scheduled yet (regardless of acceptance)
      // OR User hasn't accepted yet
      // Exclude completed/cancelled
      filteredWithFlag = goalsWithScheduleFlag.filter(goal => {
        const userParticipant = goal.participants.find(
          p => p.userId._id.toString() === req.user.id
        );
        
        // If user hasn't accepted, it's pending
        if (userParticipant && userParticipant.status === 'pending') return true;

        // If user accepted but hasn't scheduled, it's pending
        if (userParticipant && userParticipant.status === 'accepted' && !goal.userHasScheduled) return true;
        
        return false;
      });
      
      // Ensure we don't show completed/cancelled in pending
      filteredWithFlag = filteredWithFlag.filter(g => g.status !== 'completed' && g.status !== 'cancelled');

    } else if (status === 'active') {
      // Active Tab: User has accepted AND scheduled
      filteredWithFlag = goalsWithScheduleFlag.filter(goal => {
        const userParticipant = goal.participants.find(
          p => p.userId._id.toString() === req.user.id
        );
        
        // Must be accepted and scheduled by user
        const isActiveForUser = userParticipant && 
                                userParticipant.status === 'accepted' && 
                                goal.userHasScheduled;
                                
        return isActiveForUser && goal.status !== 'completed' && goal.status !== 'cancelled';
      });
    } else if (status === 'completed') {
      // Completed goals
      filteredWithFlag = goalsWithScheduleFlag.filter(goal => goal.status === 'completed');
    }

    res.status(200).json({
      success: true,
      count: filteredWithFlag.length,
      data: filteredWithFlag
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single shared goal
// @route   GET /api/shared-goals/:id
// @access  Private
export const getSharedGoal = async (req, res, next) => {
  try {
    const sharedGoal = await SharedGoal.findById(req.params.id)
      .populate('createdBy', 'name email')
      .populate('participants.userId', 'name email');

    if (!sharedGoal) {
      return res.status(404).json({
        success: false,
        message: 'Shared goal not found'
      });
    }

    // Check if user is a participant
    const isParticipant = sharedGoal.participants.some(
      p => p.userId._id.toString() === req.user.id
    );

    if (!isParticipant) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to view this goal'
      });
    }

    const userHasScheduled = await Task.exists({
      userId: req.user.id,
      taskType: TASK_TYPES.SHARED_GOAL,
      'sharedGoalData.goalId': sharedGoal._id
    });

    const goalObj = sharedGoal.toObject();
    goalObj.userHasScheduled = !!userHasScheduled;

    res.status(200).json({
      success: true,
      data: goalObj
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Accept or reject a shared goal
// @route   PATCH /api/shared-goals/:id/respond
// @access  Private
export const respondToSharedGoal = async (req, res, next) => {
  try {
    const { response } = req.body; // 'accept' or 'reject'

    const sharedGoal = await SharedGoal.findById(req.params.id);

    if (!sharedGoal) {
      return res.status(404).json({
        success: false,
        message: 'Shared goal not found'
      });
    }

    // Find user's participation
    const participantIndex = sharedGoal.participants.findIndex(
      p => p.userId.toString() === req.user.id && p.status === 'pending'
    );

    if (participantIndex === -1) {
      return res.status(400).json({
        success: false,
        message: 'No pending invitation found'
      });
    }

    if (response === 'accept') {
      sharedGoal.participants[participantIndex].status = 'accepted';
      sharedGoal.participants[participantIndex].acceptedAt = new Date();
      
      // Goal remains pending until scheduled by all participants
    } else if (response === 'reject') {
      sharedGoal.participants[participantIndex].status = 'rejected';
      sharedGoal.status = 'cancelled';
    }

    await sharedGoal.save();

    const populatedGoal = await SharedGoal.findById(sharedGoal._id)
      .populate('createdBy', 'name email')
      .populate('participants.userId', 'name email');

    res.status(200).json({
      success: true,
      data: populatedGoal
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Schedule a shared goal for a specific date
// @route   POST /api/shared-goals/:id/schedule
// @access  Private
export const scheduleSharedGoal = async (req, res, next) => {
  try {
    const {
      scheduledDate,
      scheduledStartTime,
      scheduledEndTime,
      hoursAllocated
    } = req.body;

    const sharedGoal = await SharedGoal.findById(req.params.id);

    if (!sharedGoal) {
      return res.status(404).json({
        success: false,
        message: 'Shared goal not found'
      });
    }

    // Verify user is an active participant
    const participant = sharedGoal.participants.find(
      p => p.userId.toString() === req.user.id
    );

    if (!participant) {
      return res.status(403).json({
        success: false,
        message: 'You are not a participant of this goal'
      });
    }

    if (participant.status !== 'accepted') {
      return res.status(400).json({
        success: false,
        message: 'You must accept the goal invitation before scheduling'
      });
    }

    // Allow scheduling if the user has accepted, even if the goal is not yet 'active' (waiting for others)
    // This allows the creator to schedule immediately after creation, or a user to schedule immediately after accepting
    if (sharedGoal.status !== 'active' && sharedGoal.status !== 'pending') {
      return res.status(400).json({
        success: false,
        message: 'Goal is not active or pending.'
      });
    }

    // Check if already scheduled for this date
    const startOfDay = new Date(scheduledDate + 'T00:00:00Z');
    const endOfDay = new Date(startOfDay);
    endOfDay.setDate(endOfDay.getDate() + 1);
    
    // Define taskDate for creation
    const taskDate = startOfDay;

    const existingTask = await Task.findOne({
      userId: req.user.id,
      taskType: TASK_TYPES.SHARED_GOAL,
      'sharedGoalData.goalId': req.params.id,
      date: { $gte: startOfDay, $lt: endOfDay }
    });

    if (existingTask) {
      return res.status(400).json({
        success: false,
        message: 'Already scheduled for this date'
      });
    }

    // Check for time conflicts if scheduled
    if (scheduledStartTime && scheduledEndTime) {
      const conflicts = await Task.find({
        userId: req.user.id,
        date: { $gte: startOfDay, $lt: endOfDay },
        startTime: { $ne: null },
        completed: false,
        $or: [
          { startTime: { $lt: scheduledEndTime }, endTime: { $gt: scheduledStartTime } }
        ]
      });

      if (conflicts.length > 0) {
        return res.status(400).json({
          success: false,
          message: 'Time slot conflicts with existing task'
        });
      }
    }

    // Get other participants
    const otherParticipants = sharedGoal.participants
      .filter(p => p.userId.toString() !== req.user.id && p.status === 'accepted')
      .map(p => p.userId);

    const schedule = await Task.create({
      userId: req.user.id,
      taskType: TASK_TYPES.SHARED_GOAL,
      date: taskDate,
      name: sharedGoal.goalName,
      startTime: scheduledStartTime,
      endTime: scheduledEndTime,
      isScheduled: !!(scheduledStartTime || scheduledEndTime),
      completed: false,
      sharedGoalData: {
        goalId: req.params.id,
        goalName: sharedGoal.goalName,
        description: sharedGoal.description,
        participants: otherParticipants,
        targetHours: hoursAllocated || sharedGoal.estimatedHours,
        deadline: sharedGoal.endDate,
        goalStatus: sharedGoal.status
      }
    });

    // Check if all participants have scheduled a task for this goal
    // If so, mark the goal as active
    const acceptedParticipants = sharedGoal.participants
      .filter(p => p.status === 'accepted')
      .map(p => p.userId.toString());

    // We need to check if every accepted participant has at least one task for this goal
    const participantsWithTasks = await Task.distinct('userId', {
      taskType: TASK_TYPES.SHARED_GOAL,
      'sharedGoalData.goalId': sharedGoal._id,
      userId: { $in: acceptedParticipants }
    });

    // Check if all accepted participants are in the list of those with tasks
    // Note: The current user just created a task, so they are included.
    const allScheduled = acceptedParticipants.every(id => 
      participantsWithTasks.map(String).includes(id)
    );

    if (allScheduled && sharedGoal.status === 'pending') {
      sharedGoal.status = 'active';
      await sharedGoal.save();
    }

    res.status(201).json({
      success: true,
      data: schedule
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Mark a scheduled goal as complete
// @route   PATCH /api/shared-goals/schedule/:scheduleId/complete
// @access  Private
export const markScheduleComplete = async (req, res, next) => {
  try {
    const { notes, hoursSpent } = req.body;

    const schedule = await Task.findOne({
      _id: req.params.scheduleId,
      userId: req.user.id,
      taskType: 'shared-goal'
    }).populate('sharedGoalData.goalId');

    if (!schedule) {
      return res.status(404).json({
        success: false,
        message: 'Shared goal task not found'
      });
    }

    if (schedule.userId.toString() !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to complete this task'
      });
    }

    if (schedule.completed) {
      return res.status(400).json({
        success: false,
        message: 'Already marked as complete'
      });
    }

    schedule.completed = true;
    schedule.completedAt = new Date();
    if (notes) {
      if (!schedule.sharedGoalData) schedule.sharedGoalData = {};
      schedule.sharedGoalData.notes = notes;
    }
    if (hoursSpent) {
      if (!schedule.sharedGoalData) schedule.sharedGoalData = {};
      schedule.sharedGoalData.hoursSpent = hoursSpent;
    }
    await schedule.save();

      // Update shared goal progress
      const sharedGoal = await SharedGoal.findById(schedule.sharedGoalData.goalId);
      
      if (sharedGoal) {
        // Update total hours; completion handled when all accepted participants complete
        sharedGoal.currentHours = (sharedGoal.currentHours || 0) + (hoursSpent || 0);
        await sharedGoal.save();

        const acceptedIds = sharedGoal.participants
          .filter(p => p.status === 'accepted')
          .map(p => p.userId.toString());

        const completedUserIds = await Task.distinct('userId', {
          taskType: TASK_TYPES.SHARED_GOAL,
          'sharedGoalData.goalId': sharedGoal._id,
          completed: true,
          userId: { $in: acceptedIds }
        });

        const allDone = acceptedIds.every(id => completedUserIds.map(String).includes(id));
        if (allDone) {
          sharedGoal.status = 'completed';
          await sharedGoal.save();
        }

      // Update friendship streak for all participants
      const otherParticipants = sharedGoal.participants.filter(
        p => p.userId.toString() !== req.user.id && p.status === 'accepted'
      );

      for (const participant of otherParticipants) {
        // Check if the other participant also completed the task for the same logical day
        const startOfDay = new Date(schedule.date);
        startOfDay.setUTCHours(0, 0, 0, 0);
        const endOfDay = new Date(startOfDay);
        endOfDay.setUTCDate(endOfDay.getUTCDate() + 1);

        const otherCompletion = await Task.findOne({
          userId: participant.userId,
          taskType: TASK_TYPES.SHARED_GOAL,
          'sharedGoalData.goalId': sharedGoal._id,
          completed: true,
          date: { $gte: startOfDay, $lt: endOfDay }
        });

        if (otherCompletion) {
          // Both completed on same day - update streak
          const friendship = await Friendship.findOne({
            $or: [
              { requester: req.user.id, recipient: participant.userId },
              { requester: participant.userId, recipient: req.user.id }
            ],
            status: 'accepted'
          });

          if (friendship) {
            // Use the task's logical date for streak calculation (UTC midnight)
            const currentStreakDate = new Date(startOfDay);
            
            const lastStreakDate = friendship.lastStreakDate ? 
              new Date(friendship.lastStreakDate) : null;
            if (lastStreakDate) lastStreakDate.setUTCHours(0, 0, 0, 0);
            
            // Calculate yesterday relative to the current task date
            const yesterday = new Date(currentStreakDate);
            yesterday.setUTCDate(yesterday.getUTCDate() - 1);

            if (!lastStreakDate || lastStreakDate.getTime() === yesterday.getTime()) {
              // Continue or start streak
              friendship.currentStreak = (friendship.currentStreak || 0) + 1;
              friendship.lastStreakDate = currentStreakDate;
              
              if (friendship.currentStreak > (friendship.longestStreak || 0)) {
                friendship.longestStreak = friendship.currentStreak;
              }
            } else if (lastStreakDate.getTime() !== currentStreakDate.getTime()) {
              // Streak broken, reset to 1
              // But only if the new date is AFTER the last streak date
              if (currentStreakDate > lastStreakDate) {
                friendship.currentStreak = 1;
                friendship.lastStreakDate = currentStreakDate;
              }
            }

            await friendship.save();
          }
        }
      }
    }

    res.status(200).json({
      success: true,
      data: schedule
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get schedules for a shared goal
// @route   GET /api/shared-goals/:id/schedules
// @access  Private
export const getGoalSchedules = async (req, res, next) => {
  try {
    const { date, userId } = req.query;

    const query = { 
      taskType: TASK_TYPES.SHARED_GOAL,
      'sharedGoalData.goalId': req.params.id 
    };

    if (date) {
      const startOfDay = new Date(date + 'T00:00:00Z');
      const endOfDay = new Date(startOfDay);
      endOfDay.setDate(endOfDay.getDate() + 1);
      
      query.date = { $gte: startOfDay, $lt: endOfDay };
    }

    if (userId) {
      query.userId = userId;
    }

    const schedules = await Task.find(query)
      .populate('userId', 'name email')
      .populate('sharedGoalData.goalId', 'goalName category')
      .sort({ date: -1 });

    res.status(200).json({
      success: true,
      count: schedules.length,
      data: schedules
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete/Cancel a shared goal
// @route   DELETE /api/shared-goals/:id
// @access  Private
export const deleteSharedGoal = async (req, res, next) => {
  try {
    const sharedGoal = await SharedGoal.findById(req.params.id);

    if (!sharedGoal) {
      return res.status(404).json({
        success: false,
        message: 'Shared goal not found'
      });
    }

    // Only creator can delete
    if (sharedGoal.createdBy.toString() !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Only the creator can delete this goal'
      });
    }

    sharedGoal.status = 'cancelled';
    await sharedGoal.save();

    // Delete all associated Task entries for this shared goal
    await Task.deleteMany({
      taskType: 'shared-goal',
      'sharedGoalData.goalId': req.params.id
    });
    
    // Also delete any scheduled tasks that were created from this shared goal
    // These are tasks with taskType='schedule' but have sharedGoalData.goalId
    await Task.deleteMany({
      taskType: TASK_TYPES.SCHEDULE,
      'sharedGoalData.goalId': req.params.id
    });

    res.status(200).json({
      success: true,
      message: 'Shared goal cancelled and all schedules removed successfully'
    });
  } catch (error) {
    next(error);
  }
};
