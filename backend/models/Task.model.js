import mongoose from 'mongoose';
import { TASK_TYPES, REVISION_STATUS, REVISION_INTERVALS } from '../utils/constants.js';

const taskSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  taskType: {
    type: String,
    enum: Object.values(TASK_TYPES),
    required: true,
    index: true
  },
  date: {
    type: Date,
    required: true,
    index: true
  },
  
  // Common fields for all task types
  name: {
    type: String,
    required: true,
    maxlength: 500
  },
  startTime: {
    type: String, // HH:mm format
    required: function() {
      return this.isScheduled;
    }
  },
  endTime: {
    type: String, // HH:mm format
    required: function() {
      return this.isScheduled;
    }
  },
  duration: {
    type: Number, // in minutes
    default: 0
  },
  completed: {
    type: Boolean,
    default: false,
    index: true
  },
  completedAt: {
    type: Date,
    default: null
  },
  isScheduled: {
    type: Boolean,
    default: false
  },
  
  // Schedule-specific fields (taskType: 'schedule')
  scheduleData: {
    priority: {
      type: String,
      enum: ['low', 'medium', 'high'],
      default: 'medium'
    },
    color: {
      type: String,
      default: '#3b82f6'
    },
    notes: {
      type: String,
      maxlength: 1000
    },
    wakeTime: String,
    bedTime: String
  },
  
  // Revision-specific fields (taskType: 'revision')
  revisionData: {
    entryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DailyEntry'
    },
    revisionItemId: String,
    originalText: String,
    revisionType: {
      type: Number,
      enum: REVISION_INTERVALS
    },
    scheduledAt: Date,
    status: {
      type: String,
      enum: Object.values(REVISION_STATUS),
      default: REVISION_STATUS.PENDING
    },
    notifiedAt: Date,
    responseText: String,
    confidence: {
      type: Number,
      min: 0,
      max: 5
    },
    attempts: {
      type: Number,
      default: 0
    },
    priorityScore: {
      type: Number,
      default: 1.0
    }
  },
  
  // Shared goal specific fields (taskType: 'shared-goal')
  sharedGoalData: {
    goalId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SharedGoal'
    },
    goalName: String,
    description: String,
    participants: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    }],
    targetHours: Number,
    currentHours: {
      type: Number,
      default: 0
    },
    deadline: Date,
    goalStatus: {
      type: String,
      enum: ['pending', 'active', 'completed', 'abandoned', 'cancelled'],
      default: 'active'
    },
    hoursSpent: Number,
    sharedGoalScheduleId: mongoose.Schema.Types.ObjectId
  },
  
  // Metadata
  tags: [{
    type: String,
    trim: true,
    maxlength: 50
  }],
  meta: {
    deviceInfo: String,
    editHistory: [{
      editedAt: Date,
      field: String
    }]
  }
}, {
  timestamps: true
});

// Compound indexes for efficient querying
taskSchema.index({ userId: 1, date: 1, taskType: 1 });
taskSchema.index({ userId: 1, taskType: 1, completed: 1 });
taskSchema.index({ 'revisionData.entryId': 1, 'revisionData.revisionItemId': 1 });
taskSchema.index({ 'sharedGoalData.goalId': 1 });

// Pre-save hook to calculate duration
taskSchema.pre('save', function(next) {
  if (this.startTime && this.endTime) {
    const [startHour, startMin] = this.startTime.split(':').map(Number);
    const [endHour, endMin] = this.endTime.split(':').map(Number);
    this.duration = (endHour * 60 + endMin) - (startHour * 60 + startMin);
  }
  next();
});

const Task = mongoose.model('Task', taskSchema);

export default Task;
