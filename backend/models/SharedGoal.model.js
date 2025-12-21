import mongoose from 'mongoose';

const sharedGoalSchema = new mongoose.Schema({
  goalName: {
    type: String,
    required: [true, 'Goal name is required'],
    trim: true,
    maxlength: [200, 'Goal name cannot exceed 200 characters']
  },
  description: {
    type: String,
    trim: true,
    maxlength: [1000, 'Description cannot exceed 1000 characters']
  },
  category: {
    type: String,
    enum: ['learning', 'fitness', 'productivity', 'health', 'hobby', 'other'],
    default: 'other'
  },
  difficulty: {
    type: String,
    enum: ['easy', 'medium', 'hard'],
    default: 'medium'
  },
  estimatedHours: {
    type: Number,
    min: [0.5, 'Minimum 0.5 hours required'],
    max: [24, 'Cannot exceed 24 hours'],
    default: 1
  },
  targetHours: {
    type: Number
  },
  currentHours: {
    type: Number,
    default: 0
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  participants: [{
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected'],
      default: 'pending'
    },
    acceptedAt: Date
  }],
  startDate: {
    type: Date,
    default: Date.now
  },
  endDate: {
    type: Date
  },
  status: {
    type: String,
    enum: ['pending', 'active', 'completed', 'cancelled'],
    default: 'pending'
  },
  isRecurring: {
    type: Boolean,
    default: false
  },
  recurrencePattern: {
    type: String,
    enum: ['daily', 'weekly', 'custom'],
    default: 'daily'
  },
  tags: [String]
}, {
  timestamps: true
});

// Index for efficient queries
sharedGoalSchema.index({ 'participants.userId': 1, status: 1 });
sharedGoalSchema.index({ createdBy: 1, status: 1 });
sharedGoalSchema.index({ status: 1, startDate: 1 });

const SharedGoal = mongoose.model('SharedGoal', sharedGoalSchema);

export default SharedGoal;
