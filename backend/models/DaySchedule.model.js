import mongoose from 'mongoose';

const dayScheduleSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  date: {
    type: Date,
    required: true,
    index: true
  },
  wakeTime: {
    type: String, // HH:mm
    default: '06:00'
  },
  bedTime: {
    type: String, // HH:mm
    default: '22:00'
  }
}, {
  timestamps: true
});

dayScheduleSchema.index({ userId: 1, date: 1 }, { unique: true });

const DaySchedule = mongoose.model('DaySchedule', dayScheduleSchema);
export default DaySchedule;
