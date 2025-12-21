import { validationResult } from 'express-validator';
import Task from '../models/Task.model.js';
import DaySchedule from '../models/DaySchedule.model.js';
import DailyEntry from '../models/DailyEntry.model.js';
import SharedGoal from '../models/SharedGoal.model.js';
import Friendship from '../models/Friendship.model.js';
import { TASK_TYPES, REVISION_STATUS } from '../utils/constants.js';

// @desc    Get all tasks for a date (schedule, revisions, shared goals)
// @route   GET /api/tasks?date=YYYY-MM-DD&type=schedule|revision|shared-goal&status=pending&limit=10&page=1
// @access  Private
export const getTasksByDate = async (req, res, next) => {
  try {
    const { date, type, status, limit = 100, page = 1 } = req.query;
    const userId = req.user._id;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    let query = { userId };

    // Date filtering (optional)
    if (date) {
      // Use UTC date range to avoid timezone issues
      const startOfDay = new Date(date + 'T00:00:00Z');
      const endOfDay = new Date(startOfDay);
      endOfDay.setDate(endOfDay.getDate() + 1);
      
      query.date = { $gte: startOfDay, $lt: endOfDay };
    }

    // Type filtering
    if (type) {
      query.taskType = type;
    }

    // Status filtering for revisions
    if (status && type === TASK_TYPES.REVISION) {
      if (status === REVISION_STATUS.COMPLETED) {
        query.completed = true;
      } else if (status === REVISION_STATUS.PENDING) {
        query.completed = false;
      }
    }

    const tasks = await Task.find(query)
      .sort({ date: -1, startTime: 1, createdAt: 1 })
      .limit(parseInt(limit))
      .skip(skip)
      .populate('revisionData.entryId', 'date whatDidYouDo')
      .populate('sharedGoalData.participants', 'name email')
      .populate('sharedGoalData.goalId', 'name status');

    const total = await Task.countDocuments(query);

    // Calculate productive hours from completed schedule tasks
    const productiveHours = tasks
      .filter(t => t.taskType === TASK_TYPES.SCHEDULE && t.completed)
      .reduce((total, task) => total + (task.duration || 0), 0) / 60;

    // Resolve wake/bed times: priority DaySchedule override, then first schedule task, then defaults
    let wakeTime = '06:00';
    let bedTime = '22:00';

    if (date) {
      const startOfDay = new Date(date + 'T00:00:00Z');
      const endOfDay = new Date(startOfDay);
      endOfDay.setUTCDate(endOfDay.getUTCDate() + 1);

      const daySchedule = await DaySchedule.findOne({
        userId,
        date: { $gte: startOfDay, $lt: endOfDay }
      });

      if (daySchedule?.wakeTime) wakeTime = daySchedule.wakeTime;
      if (daySchedule?.bedTime) bedTime = daySchedule.bedTime;

      if (!daySchedule) {
        const firstScheduleTask = tasks.find(t => t.taskType === TASK_TYPES.SCHEDULE && t.scheduleData);
        if (firstScheduleTask?.scheduleData?.wakeTime) wakeTime = firstScheduleTask.scheduleData.wakeTime;
        if (firstScheduleTask?.scheduleData?.bedTime) bedTime = firstScheduleTask.scheduleData.bedTime;
      }
    }

    res.json({
      success: true,
      data: date ? {
        tasks,
        productiveHours: Math.round(productiveHours * 10) / 10,
        wakeTime,
        bedTime
      } : tasks,
      pagination: {
        total,
        page: parseInt(page),
        pages: Math.ceil(total / parseInt(limit))
      }
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create a new task
// @route   POST /api/tasks
// @access  Private
export const createTask = async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        details: errors.array()
      });
    }

    const { taskType, date, name, startTime, endTime, ...rest } = req.body;
    const userId = req.user._id;

    // Use UTC date to avoid timezone issues
    const taskDate = new Date(date + 'T00:00:00Z');

    // Ensure time format is HH:mm with leading zeros
    const formatTime = (time) => {
      if (!time) return time;
      const [h, m] = time.split(':').map(Number);
      return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
    };

    const formattedStartTime = formatTime(startTime);
    const formattedEndTime = formatTime(endTime);

    // Check for time conflicts if scheduled
    if (formattedStartTime && formattedEndTime) {
      const conflicts = await Task.find({
        userId,
        date: taskDate,
        isScheduled: true,
        completed: false,
        $or: [
          { startTime: { $lt: formattedEndTime }, endTime: { $gt: formattedStartTime } }
        ]
      });

      if (conflicts.length > 0) {
        return res.status(400).json({
          success: false,
          message: `Time slot (${formattedStartTime}-${formattedEndTime}) conflicts with an existing task`
        });
      }
    }

    const newTask = new Task({
      userId,
      taskType,
      date: taskDate,
      name,
      startTime: formattedStartTime,
      endTime: formattedEndTime,
      isScheduled: !!(formattedStartTime && formattedEndTime),
      ...rest
    });

    await newTask.save();

    res.status(201).json({
      success: true,
      data: newTask
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update a task
// @route   PUT /api/tasks/:id
// @access  Private
export const updateTask = async (req, res, next) => {
  try {
    const task = await Task.findOne({
      _id: req.params.id,
      userId: req.user._id
    });

    if (!task) {
      return res.status(404).json({
        success: false,
        message: 'Task not found'
      });
    }

    const { startTime, endTime, date, ...updates } = req.body;

    // Determine the date to check for conflicts (new date or existing task date)
    const targetDate = date ? new Date(date + 'T00:00:00Z') : task.date;

    // Check for time conflicts if time is being updated or date is changed
    if ((startTime && endTime) || (date && task.startTime && task.endTime)) {
      const checkStartTime = startTime || task.startTime;
      const checkEndTime = endTime || task.endTime;

      const conflicts = await Task.find({
        _id: { $ne: task._id },
        userId: req.user._id,
        date: targetDate,
        isScheduled: true,
        completed: false,
        $or: [
          { startTime: { $lt: checkEndTime }, endTime: { $gt: checkStartTime } }
        ]
      });

      if (conflicts.length > 0) {
        return res.status(400).json({
          success: false,
          message: 'Time slot conflicts with existing task'
        });
      }

      if (startTime) task.startTime = startTime;
      if (endTime) task.endTime = endTime;
      task.isScheduled = true;
    }

    if (date) task.date = targetDate;
    Object.assign(task, updates);
    await task.save();

    // If this is a schedule task with linked shared-goal task, sync the update
    if (task.taskType === TASK_TYPES.SCHEDULE && 
        task.sharedGoalData?.sharedGoalScheduleId) {
      const linkedSharedGoalTask = await Task.findOne({
        _id: task.sharedGoalData.sharedGoalScheduleId,
        userId: req.user._id,
        taskType: TASK_TYPES.SHARED_GOAL
      });

      if (linkedSharedGoalTask) {
        // Sync time updates
        if (startTime) linkedSharedGoalTask.startTime = startTime;
        if (endTime) linkedSharedGoalTask.endTime = endTime;
        if (startTime && endTime) linkedSharedGoalTask.isScheduled = true;
        
        // Sync name if updated
        if (updates.name) linkedSharedGoalTask.name = updates.name;
        
        // Sync completion status if updated
        if (updates.completed !== undefined) {
          linkedSharedGoalTask.completed = updates.completed;
          linkedSharedGoalTask.completedAt = updates.completed ? new Date() : null;
        }

        await linkedSharedGoalTask.save();
      }
    }

    res.json({
      success: true,
      data: task
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Toggle task completion
// @route   PATCH /api/tasks/:id/toggle
// @access  Private
export const toggleTaskCompletion = async (req, res, next) => {
  try {
    const task = await Task.findOne({
      _id: req.params.id,
      userId: req.user._id
    });

    if (!task) {
      return res.status(404).json({
        success: false,
        message: 'Task not found'
      });
    }

    task.completed = !task.completed;
    task.completedAt = task.completed ? new Date() : null;

    // Update revision status if it's a revision task
    if (task.taskType === TASK_TYPES.REVISION && task.revisionData) {
      task.revisionData.status = task.completed ? REVISION_STATUS.COMPLETED : REVISION_STATUS.PENDING;
    }

    // Handle shared goal completion
    if (task.taskType === TASK_TYPES.SHARED_GOAL && task.sharedGoalData?.goalId) {
      const sharedGoal = await SharedGoal.findById(task.sharedGoalData.goalId);
      
      if (sharedGoal) {
        // Update total hours
        const hoursSpent = task.duration ? task.duration / 60 : (task.sharedGoalData.targetHours || 0);
        
        if (task.completed) {
          // Add hours
          sharedGoal.currentHours = (sharedGoal.currentHours || 0) + hoursSpent;
          if (!task.sharedGoalData.hoursSpent) {
            task.sharedGoalData.hoursSpent = hoursSpent;
          }
        } else {
          // Subtract hours if un-completing
          sharedGoal.currentHours = Math.max(0, (sharedGoal.currentHours || 0) - hoursSpent);
          task.sharedGoalData.hoursSpent = 0;
        }
        
        await sharedGoal.save();

        // Update friendship streak for all participants ONLY if completing
        if (task.completed) {
          const otherParticipants = sharedGoal.participants.filter(
            p => p.userId.toString() !== req.user._id.toString() && p.status === 'accepted'
          );

          for (const participant of otherParticipants) {
            // Check if the other participant also completed the task for the same logical day
            const startOfDay = new Date(task.date);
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
                  { requester: req.user._id, recipient: participant.userId },
                  { requester: participant.userId, recipient: req.user._id }
                ],
                status: 'accepted'
              });

              if (friendship) {
                // Use the task's logical date for streak calculation
                const currentStreakDate = new Date(startOfDay);
                
                const lastStreakDate = friendship.lastStreakDate ? 
                  new Date(friendship.lastStreakDate) : null;
                if (lastStreakDate) lastStreakDate.setUTCHours(0, 0, 0, 0);
                
                // Calculate yesterday relative to the current task date
                const yesterday = new Date(currentStreakDate);
                yesterday.setUTCDate(yesterday.getUTCDate() - 1);

                if (!lastStreakDate || lastStreakDate.getTime() === yesterday.getTime()) {
                  friendship.currentStreak = (friendship.currentStreak || 0) + 1;
                  friendship.lastStreakDate = currentStreakDate;
                  
                  if (friendship.currentStreak > (friendship.longestStreak || 0)) {
                    friendship.longestStreak = friendship.currentStreak;
                  }
                } else if (lastStreakDate.getTime() !== currentStreakDate.getTime()) {
                  // If not today and not yesterday, reset streak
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
          // Mark goal completed if hours target reached
          // If every accepted participant has completed at least one shared-goal task, mark goal completed
          const acceptedIds = sharedGoal.participants
            .filter(p => p.status === 'accepted')
            .map(p => (p.userId._id || p.userId).toString()); // Handle both populated and unpopulated

          // Use find() instead of distinct() for more reliable results with ObjectIds
          // Ensure we match the goalId correctly, handling both String and ObjectId
          const completedTasks = await Task.find({
            taskType: TASK_TYPES.SHARED_GOAL,
            'sharedGoalData.goalId': sharedGoal._id,
            completed: true
          }).select('userId');

          // Filter completed tasks to only include those from accepted participants
          // This avoids issues if a user was removed but their task remains
          const completedUserIds = [...new Set(
            completedTasks
              .map(t => t.userId.toString())
              .filter(id => acceptedIds.includes(id))
          )];
          
          // Check if the number of unique completed participants matches the number of accepted participants
          const allDone = acceptedIds.length > 0 && acceptedIds.length === completedUserIds.length;
          
          if (allDone) {
            sharedGoal.status = 'completed';
            await sharedGoal.save();
          }
        } else {
          // If un-completing a task, revert goal status to active if it was completed
          if (sharedGoal.status === 'completed') {
            sharedGoal.status = 'active';
            await sharedGoal.save();
          }
        }
      }
    }

    await task.save();

    // If this is a schedule task with linked shared-goal task, sync the completion
    if (task.taskType === TASK_TYPES.SCHEDULE && 
        task.sharedGoalData?.sharedGoalScheduleId) {
      const linkedSharedGoalTask = await Task.findOne({
        _id: task.sharedGoalData.sharedGoalScheduleId,
        userId: req.user._id,
        taskType: TASK_TYPES.SHARED_GOAL
      });

      if (linkedSharedGoalTask) {
        linkedSharedGoalTask.completed = task.completed;
        linkedSharedGoalTask.completedAt = task.completedAt;
        await linkedSharedGoalTask.save();
      }
    }

    res.json({
      success: true,
      data: task
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete a task
// @route   DELETE /api/tasks/:id
// @access  Private
export const deleteTask = async (req, res, next) => {
  try {
    const task = await Task.findOne({
      _id: req.params.id,
      userId: req.user._id
    });

    if (!task) {
      return res.status(404).json({
        success: false,
        message: 'Task not found'
      });
    }

    // If this is a schedule task with linked shared-goal task, also delete the linked task
    if (task.taskType === TASK_TYPES.SCHEDULE && 
        task.sharedGoalData?.sharedGoalScheduleId) {
      await Task.findOneAndDelete({
        _id: task.sharedGoalData.sharedGoalScheduleId,
        userId: req.user._id,
        taskType: TASK_TYPES.SHARED_GOAL
      });
    }

    await task.deleteOne();

    res.json({
      success: true,
      message: 'Task deleted successfully'
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get missed tasks (past due and incomplete)
// @route   GET /api/tasks/missed
// @access  Private
export const getMissedTasks = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const missedTasks = await Task.find({
      userId,
      taskType: TASK_TYPES.SCHEDULE,
      completed: false,
      date: { $lt: today },
      isScheduled: true
    }).sort({ date: 1, startTime: 1 });

    res.json({
      success: true,
      count: missedTasks.length,
      data: missedTasks
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get pending revisions for a date
// @route   GET /api/tasks/revisions/pending?date=YYYY-MM-DD
// @access  Private
export const getPendingRevisions = async (req, res, next) => {
  try {
    const { date } = req.query;
    const userId = req.user._id;

    // Use UTC date range
    const startOfDay = new Date(date + 'T00:00:00Z');
    const endOfDay = new Date(startOfDay);
    endOfDay.setDate(endOfDay.getDate() + 1);

    const revisions = await Task.find({
      userId,
      taskType: TASK_TYPES.REVISION,
      date: { $gte: startOfDay, $lt: endOfDay },
      completed: false,
      'revisionData.status': { $in: [REVISION_STATUS.PENDING, REVISION_STATUS.NOTIFIED] }
    })
      .sort({ 'revisionData.scheduledAt': 1 })
      .populate('revisionData.entryId', 'date whatDidYouDo');

    res.json({
      success: true,
      revisions
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Allocate time to a revision
// @route   POST /api/tasks/:id/allocate-time
// @access  Private
export const allocateTimeToRevision = async (req, res, next) => {
  try {
    const { startTime, endTime } = req.body;
    const userId = req.user._id;
    
    const task = await Task.findOne({
      _id: req.params.id,
      userId: userId,
      taskType: TASK_TYPES.REVISION
    });

    if (!task) {
      return res.status(404).json({
        success: false,
        message: 'Revision task not found'
      });
    }

    // Ensure time format is HH:mm with leading zeros
    const formatTime = (time) => {
      if (!time) return time;
      const [h, m] = time.split(':').map(Number);
      return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
    };

    const formattedStartTime = formatTime(startTime);
    const formattedEndTime = formatTime(endTime);

    // Check for time conflicts
    if (formattedStartTime && formattedEndTime) {
      const startOfDay = new Date(task.date);
      startOfDay.setUTCHours(0, 0, 0, 0);
      const endOfDay = new Date(startOfDay);
      endOfDay.setUTCDate(endOfDay.getUTCDate() + 1);

      const conflicts = await Task.find({
        userId,
        date: { $gte: startOfDay, $lt: endOfDay },
        isScheduled: true,
        completed: false,
        _id: { $ne: task._id }, // Exclude current task
        $or: [
          { startTime: { $lt: formattedEndTime }, endTime: { $gt: formattedStartTime } }
        ]
      });

      if (conflicts.length > 0) {
        return res.status(400).json({
          success: false,
          message: `Time slot (${formattedStartTime}-${formattedEndTime}) conflicts with an existing task`
        });
      }
    }

    task.startTime = formattedStartTime;
    task.endTime = formattedEndTime;
    task.isScheduled = true;
    await task.save();

    res.json({
      success: true,
      message: 'Time allocated successfully',
      data: task
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Complete a revision with response
// @route   POST /api/tasks/:id/complete-revision
// @access  Private
export const completeRevision = async (req, res, next) => {
  try {
    const { responseText, confidence } = req.body;
    const task = await Task.findOne({
      _id: req.params.id,
      userId: req.user._id,
      taskType: TASK_TYPES.REVISION
    });

    if (!task) {
      return res.status(404).json({
        success: false,
        message: 'Revision task not found'
      });
    }

    task.completed = true;
    task.completedAt = new Date();
    task.revisionData.status = REVISION_STATUS.COMPLETED;
    task.revisionData.responseText = responseText;
    task.revisionData.confidence = confidence;
    task.revisionData.attempts += 1;

    await task.save();

    res.json({
      success: true,
      message: 'Revision completed successfully',
      data: task
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Complete revision and enqueue another revision instance
// @route   POST /api/tasks/:id/repeat-revision
// @access  Private
export const repeatRevision = async (req, res, next) => {
  try {
    const { responseText, confidence } = req.body;
    const task = await Task.findOne({
      _id: req.params.id,
      userId: req.user._id,
      taskType: TASK_TYPES.REVISION
    });

    if (!task) {
      return res.status(404).json({
        success: false,
        message: 'Revision task not found'
      });
    }

    // Mark current as completed
    task.completed = true;
    task.completedAt = new Date();
    task.revisionData.status = REVISION_STATUS.COMPLETED;
    task.revisionData.responseText = responseText;
    task.revisionData.confidence = confidence;
    task.revisionData.attempts += 1;
    await task.save();

    // Create a follow-up revision for the next day (unscheduled)
    const followUpDate = new Date(task.date);
    followUpDate.setUTCDate(followUpDate.getUTCDate() + 1);
    followUpDate.setUTCHours(0, 0, 0, 0);

    const newRevision = await Task.create({
      userId: task.userId,
      taskType: TASK_TYPES.REVISION,
      date: followUpDate,
      name: task.name,
      isScheduled: false,
      revisionData: {
        entryId: task.revisionData.entryId,
        revisionItemId: task.revisionData.revisionItemId,
        originalText: task.revisionData.originalText,
        revisionType: task.revisionData.revisionType,
        scheduledAt: followUpDate,
        status: REVISION_STATUS.PENDING,
        priorityScore: task.revisionData.priorityScore || 1.0
      }
    });

    res.json({
      success: true,
      message: 'Revision completed and follow-up scheduled',
      data: {
        completed: task,
        followUp: newRevision
      }
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update wake and bed times for all tasks on a specific date
// @route   PUT /api/tasks/schedule/times
// @access  Private
export const updateScheduleTimes = async (req, res, next) => {
  try {
    const { date, wakeTime, bedTime } = req.body;
    const userId = req.user._id;

    // Use UTC date range
    const startOfDay = new Date(date + 'T00:00:00Z');
    const endOfDay = new Date(startOfDay);
    endOfDay.setDate(endOfDay.getDate() + 1);

    await Task.updateMany(
      {
        userId,
        date: { $gte: startOfDay, $lt: endOfDay },
        taskType: TASK_TYPES.SCHEDULE
      },
      {
        $set: {
          'scheduleData.wakeTime': wakeTime,
          'scheduleData.bedTime': bedTime
        }
      }
    );

    // Persist day-level times even if there are no schedule tasks
    await DaySchedule.findOneAndUpdate(
      { userId, date: startOfDay },
      { wakeTime, bedTime, date: startOfDay },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    res.json({
      success: true,
      message: 'Schedule times updated successfully',
      data: { wakeTime, bedTime }
    });
  } catch (error) {
    next(error);
  }
};

export default {
  getTasksByDate,
  createTask,
  updateTask,
  toggleTaskCompletion,
  deleteTask,
  getPendingRevisions,
  allocateTimeToRevision,
  completeRevision,
  repeatRevision,
  updateScheduleTimes
};
