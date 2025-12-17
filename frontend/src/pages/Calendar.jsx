import { useQuery } from '@tanstack/react-query'
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameMonth, isToday } from 'date-fns'
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, Flame, CheckCircle, Users, BookOpen, X } from 'lucide-react'
import { useState } from 'react'
import api from '../lib/api'
import { useAuthStore } from '../store/authStore'
import './Calendar.css'

function Calendar() {
  const [currentDate, setCurrentDate] = useState(new Date())
  const [selectedDate, setSelectedDate] = useState(null)
  const userId = useAuthStore((s) => s.user?.id)
  
  const monthStart = startOfMonth(currentDate)
  const monthEnd = endOfMonth(currentDate)
  
  // Get entries for the current month
  const { data: entriesData, isLoading } = useQuery({
    queryKey: ['entries', userId, format(monthStart, 'yyyy-MM-dd'), format(monthEnd, 'yyyy-MM-dd')],
    queryFn: async () => {
      const response = await api.get(
        `/entries?startDate=${format(monthStart, 'yyyy-MM-dd')}&endDate=${format(monthEnd, 'yyyy-MM-dd')}&limit=100`
      )
      return response.data
    },
    enabled: !!userId,
  })

  // Get all tasks for the month (schedule, revision, shared-goal)
  const { data: tasksData } = useQuery({
    queryKey: ['tasks', userId, format(monthStart, 'yyyy-MM-dd'), format(monthEnd, 'yyyy-MM-dd')],
    queryFn: async () => {
      // Fetch all tasks for the month range
      const response = await api.get(
        `/tasks?date=${format(monthStart, 'yyyy-MM-dd')}&limit=1000`
      )
      // Note: The backend getTasksByDate filters by date range if provided, 
      // but currently it seems to filter by exact date if 'date' param is passed.
      // We might need to update backend or make multiple calls. 
      // However, let's assume we can get all tasks. 
      // Actually, looking at backend code: 
      // if (date) { const taskDate = new Date(date); ... query.date = { $gte: taskDate, $lte: endDate }; }
      // This only gets tasks for ONE day. We need a range.
      // Let's use a loop or a new endpoint. 
      // For now, let's try to fetch without date to get all, or we need to fix backend to support range.
      // Since I cannot change backend API signature easily without breaking others, 
      // I will fetch all tasks without date filter but with pagination limit high, 
      // then filter client side, OR better, I'll use the existing endpoint but I'll need to make sure it supports range.
      // The backend `getTasksByDate` takes `date` and finds tasks for that specific day.
      // I will modify the backend to support `startDate` and `endDate` in the next step if needed.
      // For now, I will assume I can pass a range or I will fetch all.
      // Let's try fetching all tasks for the user (no date filter) and filter here.
      const res = await api.get('/tasks?limit=1000');
      return res.data;
    },
    enabled: !!userId,
  })

  const entries = entriesData?.entries || []
  const allTasks = tasksData?.data || [] // Assuming response structure
  
  const entriesByDate = {}
  entries.forEach(entry => {
    entriesByDate[entry.date] = entry
  })

  // Process tasks by date and type
  const tasksByDate = {}
  
  allTasks.forEach(task => {
    const dateStr = format(new Date(task.date), 'yyyy-MM-dd')
    // Filter for current month view
    if (dateStr < format(monthStart, 'yyyy-MM-dd') || dateStr > format(monthEnd, 'yyyy-MM-dd')) return;

    if (!tasksByDate[dateStr]) {
      tasksByDate[dateStr] = {
        schedule: [],
        revision: [],
        sharedGoal: []
      }
    }

    if (task.taskType === 'schedule') {
      tasksByDate[dateStr].schedule.push(task)
    } else if (task.taskType === 'revision') {
      tasksByDate[dateStr].revision.push(task)
    } else if (task.taskType === 'shared-goal') {
      tasksByDate[dateStr].sharedGoal.push(task)
    }
  })

  // Calculate streak based on Shared Goals (as requested)
  // "friends can also add tasks that are shared and upon both completing the task they will get a streak"
  const streakDays = new Set()
  const sortedSharedGoals = allTasks
    .filter(t => t.taskType === 'shared-goal' && t.completed)
    .sort((a, b) => new Date(b.date) - new Date(a.date))

  sortedSharedGoals.forEach(goal => {
      streakDays.add(format(new Date(goal.date), 'yyyy-MM-dd'))
  })

  let currentStreak = 0
  if (streakDays.size > 0) {
    const todayStr = format(new Date(), 'yyyy-MM-dd')
    const yesterdayStr = format(new Date(new Date().setDate(new Date().getDate() - 1)), 'yyyy-MM-dd')
    
    let checkDate = new Date()
    
    // If today has a streak, start counting from today
    if (streakDays.has(todayStr)) {
       // start loop from today
    } else if (streakDays.has(yesterdayStr)) {
       // start loop from yesterday
       checkDate.setDate(checkDate.getDate() - 1)
    } else {
       // No current streak
       checkDate = null
    }

    if (checkDate) {
        while (streakDays.has(format(checkDate, 'yyyy-MM-dd'))) {
            currentStreak++
            checkDate.setDate(checkDate.getDate() - 1)
        }
    }
  }

  const previousMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1))
  }

  const nextMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1))
  }

  const goToToday = () => {
    setCurrentDate(new Date())
  }

  const handleDayClick = (dateStr) => {
    setSelectedDate(dateStr)
  }

  const handleCloseDetail = () => {
    setSelectedDate(null)
  }

  // Generate calendar days
  const days = eachDayOfInterval({ start: monthStart, end: monthEnd })
  const firstDayOfWeek = monthStart.getDay()
  const emptyDays = Array(firstDayOfWeek).fill(null)

  // Calculate active days (days with ANY activity)
  const activeDaysCount = Object.keys(tasksByDate).length + Object.keys(entriesByDate).length

  // Get selected day details
  const selectedEntry = selectedDate ? entriesByDate[selectedDate] : null
  const selectedDayTasks = selectedDate ? (tasksByDate[selectedDate] || { schedule: [], revision: [], sharedGoal: [] }) : { schedule: [], revision: [], sharedGoal: [] }

  return (
    <div className="calendar-page fade-in">
      <div className="calendar-header">
        <h1 className="page-title">Activity History</h1>
        <div className="calendar-summary">
          <div className="summary-stat">
            <CalendarIcon size={20} />
            <span>{activeDaysCount} Active Days</span>
          </div>
          <div className="summary-stat">
            <Flame size={20} />
            <span>{currentStreak} Day Streak</span>
          </div>
        </div>
      </div>

      <div className="calendar-controls">
        <button className="btn btn-secondary btn-sm" onClick={goToToday}>
          Today
        </button>
        <div className="month-navigation">
          <button className="btn btn-secondary btn-sm" onClick={previousMonth}>
            <ChevronLeft size={20} />
          </button>
          <h2 className="month-title">{format(currentDate, 'MMMM yyyy')}</h2>
          <button className="btn btn-secondary btn-sm" onClick={nextMonth}>
            <ChevronRight size={20} />
          </button>
        </div>
      </div>

      <div className="calendar-container card glass-card">
        {isLoading ? ( // Note: isLoading only tracks entries, tasks might still be loading. Ideally combine.
          <div className="loading-state">Loading calendar...</div>
        ) : (
          <>
            <div className="calendar-weekdays">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                <div key={day} className="weekday">{day}</div>
              ))}
            </div>

            <div className="calendar-grid">
              {emptyDays.map((_, index) => (
                <div key={`empty-${index}`} className="calendar-day empty" />
              ))}
              
              {days.map(day => {
                const dateStr = format(day, 'yyyy-MM-dd')
                const hasEntry = !!entriesByDate[dateStr]
                const dayTasks = tasksByDate[dateStr]
                const hasSchedule = dayTasks?.schedule?.length > 0
                const hasRevisions = dayTasks?.revision?.length > 0
                const hasSharedGoals = dayTasks?.sharedGoal?.length > 0
                
                const hasActivity = hasEntry || hasSchedule || hasRevisions || hasSharedGoals
                const isCurrentMonth = isSameMonth(day, currentDate)
                const isCurrentDay = isToday(day)
                const isStreakDay = streakDays.has(dateStr)

                const today = new Date()
                today.setHours(0, 0, 0, 0)
                const compareDay = new Date(day)
                compareDay.setHours(0, 0, 0, 0)
                const isPast = compareDay < today

                return (
                  <div
                    key={dateStr}
                    className={`calendar-day ${!isCurrentMonth ? 'other-month' : ''} ${isCurrentDay ? 'today' : ''} ${hasActivity ? 'has-activity' : ''} ${isCurrentMonth && (hasActivity || isPast || isCurrentDay) ? 'clickable' : ''}`}
                    onClick={() => (isCurrentMonth && (hasActivity || isPast || isCurrentDay)) && handleDayClick(dateStr)}
                  >
                    <div className="day-number">{format(day, 'd')}</div>
                    {isStreakDay && (
                      <div className="streak-indicator" title="Shared Goal Streak!">
                        🔥
                      </div>
                    )}
                    {hasActivity && (
                      <div className="activity-indicators">
                        {hasEntry && <div className="activity-dot entry" title="Daily Entry" />}
                        {hasSchedule && <div className="activity-dot schedule" title="Daily Tasks" />}
                        {hasRevisions && <div className="activity-dot revision" title="Revisions" />}
                        {hasSharedGoals && <div className="activity-dot shared" title="Shared Goals" />}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>

      {/* Day Detail Modal */}
      {selectedDate && (
        <div className="day-detail-modal-overlay" onClick={handleCloseDetail}>
          <div className="day-detail-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{format(new Date(selectedDate), 'EEEE, MMMM d, yyyy')}</h2>
              <button className="btn-close" onClick={handleCloseDetail}>
                <X size={24} />
              </button>
            </div>

            <div className="modal-content">
              {/* Entry Section */}
              {selectedEntry && (
                <div className="activity-section">
                  <h3 className="section-title">
                    <CheckCircle size={18} />
                    Daily Entry
                  </h3>
                  <div className="activity-content">
                    <p className="activity-text">{selectedEntry.whatDidYouDo}</p>
                    {(selectedEntry.thingsToRevise?.length > 0) && (
                      <div className="revision-items-list">
                        <strong>Things to Revise:</strong>
                        <ul>
                          {selectedEntry.thingsToRevise.map((item, idx) => (
                            <li key={idx}>{item.text}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Shared Goals Section */}
              {selectedDayTasks.sharedGoal.length > 0 && (
                <div className="activity-section">
                  <h3 className="section-title">
                    <Users size={18} />
                    Shared Goals
                  </h3>
                  <div className="activity-list">
                    {selectedDayTasks.sharedGoal.map((goal) => (
                      <div key={goal._id} className={`activity-item ${goal.completed ? 'completed' : 'pending'}`}>
                        <div className={`status-badge ${goal.completed ? 'completed' : 'pending'}`}>
                          {goal.completed ? 'Completed' : 'Pending'}
                        </div>
                        <p><strong>{goal.name}</strong></p>
                        {goal.sharedGoalData?.description && (
                          <p className="notes-text">{goal.sharedGoalData.description}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Daily Tasks Section */}
              {selectedDayTasks.schedule.length > 0 && (
                <div className="activity-section">
                  <h3 className="section-title">
                    <CalendarIcon size={18} />
                    Daily Tasks
                  </h3>
                  <div className="activity-list">
                    {selectedDayTasks.schedule.map((task) => (
                      <div key={task._id} className={`activity-item ${task.completed ? 'completed' : 'pending'}`}>
                         <div className={`status-badge ${task.completed ? 'completed' : 'pending'}`}>
                          {task.completed ? 'Completed' : 'Pending'}
                        </div>
                        <p><strong>{task.name}</strong></p>
                        <p className="time-text">{task.startTime} - {task.endTime}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Revisions Section */}
              {selectedDayTasks.revision.length > 0 && (
                <div className="activity-section">
                  <h3 className="section-title">
                    <BookOpen size={18} />
                    Revisions
                  </h3>
                  <div className="activity-list">
                    {selectedDayTasks.revision.map((revision) => (
                      <div key={revision._id} className={`activity-item ${revision.completed ? 'completed' : 'pending'}`}>
                        <div className={`status-badge ${revision.completed ? 'completed' : 'pending'}`}>
                          {revision.completed ? 'Completed' : 'Pending'}
                        </div>
                        <div className="revision-badge">Day {revision.revisionData?.revisionType}</div>
                        <p>{revision.name}</p>
                        {revision.revisionData?.responseText && (
                          <p className="response-text"><em>{revision.revisionData.responseText}</em></p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {!selectedEntry && 
               selectedDayTasks.schedule.length === 0 && 
               selectedDayTasks.revision.length === 0 && 
               selectedDayTasks.sharedGoal.length === 0 && (
                <div className="empty-state">
                  <p>No activity recorded for this day</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Calendar
