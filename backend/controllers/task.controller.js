import { validationResult } from 'express-validator';
import Task from '../models/Task.model.js';
import DailyEntry from '../models/DailyEntry.model.js';
import SharedGoal from '../models/SharedGoal.model.js';
import Friendship from '../models/Friendship.model.js';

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
      const taskDate = new Date(date);
      taskDate.setHours(0, 0, 0, 0);
      const endDate = new Date(taskDate);
      endDate.setHours(23, 59, 59, 999);
      query.date = { $gte: taskDate, $lte: endDate };
    }

    // Type filtering
    if (type) {
      query.taskType = type;
    }

    // Status filtering for revisions
    if (status && type === 'revision') {
      if (status === 'completed') {
        query.completed = true;
      } else if (status === 'pending') {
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
      .filter(t => t.taskType === 'schedule' && t.completed)
      .reduce((total, task) => total + (task.duration || 0), 0) / 60;

    res.json({
      success: true,
      data: date ? {
        tasks,
        productiveHours: Math.round(productiveHours * 10) / 10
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

    const taskDate = new Date(date);
    taskDate.setHours(0, 0, 0, 0);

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

    const { startTime, endTime, ...updates } = req.body;

    // Check for time conflicts if time is being updated
    if (startTime && endTime) {
      const conflicts = await Task.find({
        _id: { $ne: task._id },
        userId: req.user._id,
        date: task.date,
        isScheduled: true,
        completed: false,
        $or: [
          { startTime: { $lt: endTime }, endTime: { $gt: startTime } }
        ]
      });

      if (conflicts.length > 0) {
        return res.status(400).json({
          success: false,
          message: 'Time slot conflicts with existing task'
        });
      }

      task.startTime = startTime;
      task.endTime = endTime;
      task.isScheduled = true;
    }

    Object.assign(task, updates);
    await task.save();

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
    if (task.taskType === 'revision' && task.revisionData) {
      task.revisionData.status = task.completed ? 'completed' : 'pending';
    }

    // Handle shared goal completion
    if (task.taskType === 'shared-goal' && task.sharedGoalData?.goalId) {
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
            // Check if the other participant also completed today
            const completionDate = new Date(task.completedAt);
            completionDate.setHours(0, 0, 0, 0);
            const endOfDay = new Date(completionDate);
            endOfDay.setHours(23, 59, 59, 999);

            const otherCompletion = await Task.findOne({
              userId: participant.userId,
              taskType: 'shared-goal',
              'sharedGoalData.goalId': sharedGoal._id,
              completed: true,
              completedAt: { $gte: completionDate, $lte: endOfDay }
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
                const today = new Date();
                today.setHours(0, 0, 0, 0);
                
                const lastStreakDate = friendship.lastStreakDate ? 
                  new Date(friendship.lastStreakDate) : null;
                
                if (lastStreakDate) {
                  lastStreakDate.setHours(0, 0, 0, 0);
                }
                
                const yesterday = new Date(today);
                yesterday.setDate(yesterday.getDate() - 1);

                if (!lastStreakDate || lastStreakDate.getTime() === yesterday.getTime()) {
                  friendship.currentStreak = (friendship.currentStreak || 0) + 1;
                  friendship.lastStreakDate = today;
                  
                  if (friendship.currentStreak > (friendship.longestStreak || 0)) {
                    friendship.longestStreak = friendship.currentStreak;
                  }
                } else if (lastStreakDate.getTime() !== today.getTime()) {
                  friendship.currentStreak = 1;
                  friendship.lastStreakDate = today;
                }

                await friendship.save();
              }
            }
          }
        }
      }
    }

    await task.save();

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

    await task.deleteOne();

    res.json({
      success: true,
      message: 'Task deleted successfully'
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

    const taskDate = new Date(date);
    taskDate.setHours(0, 0, 0, 0);
    const endDate = new Date(taskDate);
    endDate.setHours(23, 59, 59, 999);

    const revisions = await Task.find({
      userId,
      taskType: 'revision',
      date: { $gte: taskDate, $lte: endDate },
      'revisionData.status': { $in: ['pending', 'notified'] }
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
      taskType: 'revision'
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
      const taskDate = new Date(task.date);
      taskDate.setHours(0, 0, 0, 0);

      const conflicts = await Task.find({
        userId,
        date: taskDate,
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
      taskType: 'revision'
    });

    if (!task) {
      return res.status(404).json({
        success: false,
        message: 'Revision task not found'
      });
    }

    task.completed = true;
    task.completedAt = new Date();
    task.revisionData.status = 'completed';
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

export default {
  getTasksByDate,
  createTask,
  updateTask,
  toggleTaskCompletion,
  deleteTask,
  getPendingRevisions,
  allocateTimeToRevision,
  completeRevision
};
