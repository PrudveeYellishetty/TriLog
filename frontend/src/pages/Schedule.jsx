import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { Clock, Plus, Trash2, Edit2, Check, X, ChevronLeft, ChevronRight, Users } from 'lucide-react'
import api from '../lib/api'
import './Schedule.css'

function Schedule() {
  const queryClient = useQueryClient()
  const [selectedDate, setSelectedDate] = useState(new Date())
  const [wakeTime, setWakeTime] = useState('06:00')
  const [bedTime, setBedTime] = useState('22:00')
  const [showTaskModal, setShowTaskModal] = useState(false)
  const [editingTask, setEditingTask] = useState(null)
  const [newTask, setNewTask] = useState({
    taskName: '',
    startHour: '',
    startMinute: '',
    startPeriod: 'AM',
    endHour: '',
    endMinute: '',
    endPeriod: 'AM',
    priority: 'medium',
    notes: '',
    revisionId: null
  })
  const [revisionModal, setRevisionModal] = useState({ open: false, task: null })
  const [revisionNotes, setRevisionNotes] = useState('')
  const [revisionConfidence, setRevisionConfidence] = useState(3)

  const dateStr = selectedDate.toISOString().split('T')[0]

  // Fetch schedule tasks for selected date
  const { data: scheduleData, isLoading } = useQuery({
    queryKey: ['tasks', 'schedule', dateStr],
    queryFn: async () => {
      // Fetch all tasks for the date (schedule, revision, shared-goal)
      const response = await api.get(`/tasks?date=${dateStr}`)
      return response.data.data || { tasks: [], productiveHours: 0 }
    }
  })

  // Create schedule object structure for compatibility
  const scheduleTasks = scheduleData?.tasks || []
  const schedule = {
    tasks: scheduleTasks,
    wakeTime: scheduleData?.wakeTime || '06:00',
    bedTime: scheduleData?.bedTime || '22:00',
    productiveHours: scheduleData?.productiveHours || 0
  }

  // Fetch pending revisions for the date
  const { data: pendingRevisionsData } = useQuery({
    queryKey: ['pending-revisions', dateStr],
    queryFn: async () => {
      const response = await api.get(`/tasks/revisions/pending?date=${dateStr}`)
      return response.data
    }
  })

  const pendingRevisions = pendingRevisionsData?.revisions || []

  // Fetch missed tasks
  const { data: missedTasksData } = useQuery({
    queryKey: ['missed-tasks'],
    queryFn: async () => {
      const response = await api.get('/tasks/missed')
      return response.data
    }
  })

  const missedTasks = missedTasksData?.data || []

  // Initialize wake/bed times from API response (or tasks) only when data changes
  useEffect(() => {
    if (scheduleData?.wakeTime) {
      setWakeTime(scheduleData.wakeTime)
    } else {
      const firstWithTimes = scheduleData?.tasks?.find(
        (task) => task.scheduleData?.wakeTime || task.scheduleData?.bedTime
      )
      if (firstWithTimes?.scheduleData?.wakeTime) {
        setWakeTime(firstWithTimes.scheduleData.wakeTime)
      }
      if (firstWithTimes?.scheduleData?.bedTime) {
        setBedTime(firstWithTimes.scheduleData.bedTime)
      }
    }
  }, [dateStr, scheduleData?.wakeTime, scheduleData?.bedTime, scheduleData?.tasks])

  // Save wake/bed times by updating all schedule tasks for the date
  const saveScheduleMutation = useMutation({
    mutationFn: async ({ wakeTime, bedTime }) => {
      // Update all schedule tasks with new wake/bed times
      const response = await api.put('/tasks/schedule/times', {
        date: dateStr,
        wakeTime,
        bedTime
      })
      return response.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['tasks', 'schedule', dateStr])
      toast.success('Times updated!')
    },
    onError: () => {
      toast.error('Failed to update times')
    }
  })

  // Add task mutation
  const addTaskMutation = useMutation({
    mutationFn: async (task) => {
      const response = await api.post('/tasks', {
        taskType: 'schedule',
        date: dateStr,
        name: task.taskName,
        startTime: task.startTime,
        endTime: task.endTime,
        scheduleData: {
          priority: task.priority,
          notes: task.notes,
          wakeTime,
          bedTime
        }
      })
      return response.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['tasks', 'schedule', dateStr])
      toast.success('Task added!')
      setShowTaskModal(false)
      resetTaskForm()
    },
    onError: () => {
      toast.error('Failed to add task')
    }
  })

  // Update task mutation
  const updateTaskMutation = useMutation({
    mutationFn: async ({ taskId, updates }) => {
      const response = await api.put(`/tasks/${taskId}`, {
        date: dateStr, // Ensure task is moved to current selected date if it was from another date
        name: updates.taskName,
        startTime: updates.startTime,
        endTime: updates.endTime,
        scheduleData: {
          priority: updates.priority,
          notes: updates.notes,
          wakeTime,
          bedTime
        }
      })
      return response.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['tasks', 'schedule', dateStr])
      queryClient.invalidateQueries(['missed-tasks']) // Invalidate missed tasks
      toast.success('Task updated!')
      setEditingTask(null)
      setShowTaskModal(false)
    },
    onError: () => {
      toast.error('Failed to update task')
    }
  })

  // Delete task mutation
  const deleteTaskMutation = useMutation({
    mutationFn: async (taskId) => {
      const response = await api.delete(`/tasks/${taskId}`)
      return response.data.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['tasks', 'schedule', dateStr])
      toast.success('Task deleted!')
    },
    onError: () => {
      toast.error('Failed to delete task')
    }
  })

  // Toggle task completion
  const toggleTaskMutation = useMutation({
    mutationFn: async (taskId) => {
      console.log('Toggling task:', taskId);
      const response = await api.patch(`/tasks/${taskId}/toggle`);
      console.log('Toggle response:', response.data);
      return response.data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['tasks', 'schedule', dateStr]);
      queryClient.invalidateQueries(['shared-goals']); // Invalidate in case it's a shared goal
      queryClient.invalidateQueries(['pending-revisions', dateStr]); // Invalidate pending revisions
      queryClient.invalidateQueries(['tasks', 'revision']);
      toast.success('Task updated!');
    },
    onError: (error) => {
      console.error('Toggle error:', error);
      toast.error('Failed to update task');
    }
  });

  // Complete revision
  const completeRevisionMutation = useMutation({
    mutationFn: async ({ taskId, responseText, confidence }) => {
      const response = await api.post(`/tasks/${taskId}/complete-revision`, { responseText, confidence })
      return response.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['tasks', 'schedule', dateStr]);
      queryClient.invalidateQueries(['pending-revisions', dateStr]);
      queryClient.invalidateQueries(['tasks', 'revision']);
      toast.success('Revision completed')
    },
    onError: () => toast.error('Failed to complete revision')
  })

  // Complete + repeat revision
  const repeatRevisionMutation = useMutation({
    mutationFn: async ({ taskId, responseText, confidence }) => {
      const response = await api.post(`/tasks/${taskId}/repeat-revision`, { responseText, confidence })
      return response.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['tasks', 'schedule', dateStr]);
      queryClient.invalidateQueries(['pending-revisions', dateStr]);
      queryClient.invalidateQueries(['tasks', 'revision']);
      toast.success('Revision completed; new revision scheduled')
    },
    onError: () => toast.error('Failed to repeat revision')
  })

  const handleSaveTimes = () => {
    saveScheduleMutation.mutate({ wakeTime, bedTime })
  }

  const resetTaskForm = () => {
    setNewTask({
      taskName: '',
      startHour: '',
      startMinute: '',
      startPeriod: 'AM',
      endHour: '',
      endMinute: '',
      endPeriod: 'AM',
      priority: 'medium',
      notes: '',
      revisionId: null
    })
    setRevisionNotes('')
    setRevisionConfidence(3)
  }

  // Convert 12-hour to 24-hour format
  const convertTo24Hour = (hour, minute, period) => {
    if (!hour || !minute) return ''
    let hours24 = parseInt(hour)
    const mins = parseInt(minute)
    
    if (period === 'PM' && hours24 !== 12) {
      hours24 += 12
    } else if (period === 'AM' && hours24 === 12) {
      hours24 = 0
    }
    
    return `${hours24.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`
  }

  // Validate and format hour input (1-12)
  const handleHourChange = (value, field) => {
    const digits = value.replace(/\D/g, '').slice(0, 2)
    const num = parseInt(digits) || 0
    if (num >= 1 && num <= 12) {
      setNewTask({ ...newTask, [field]: digits })
    } else if (digits === '' || digits === '0') {
      setNewTask({ ...newTask, [field]: '' })
    }
  }

  // Validate and format minute input (0-59)
  const handleMinuteChange = (value, field) => {
    const digits = value.replace(/\D/g, '').slice(0, 2)
    const num = parseInt(digits)
    if (num >= 0 && num <= 59) {
      setNewTask({ ...newTask, [field]: digits })
    } else if (digits === '') {
      setNewTask({ ...newTask, [field]: '' })
    }
  }

  // Allocate time to revision
  const allocateRevisionTime = async (revisionId, startTime, endTime) => {
    try {
      await api.post(`/tasks/${revisionId}/allocate-time`, {
        startTime,
        endTime
      })
      queryClient.invalidateQueries({ queryKey: ['pending-revisions', dateStr] })
      queryClient.invalidateQueries(['tasks', 'schedule', dateStr])
      toast.success('Revision time allocated successfully!')
    } catch (error) {
      console.error('Allocate revision error:', error)
      const message = error.response?.data?.message || 'Failed to allocate revision time'
      toast.error(message)
    }
  }

  // Convert 24-hour to 12-hour format
  const convertTo12Hour = (time24) => {
    if (!time24) return ''
    const [hours, minutes] = time24.split(':')
    let hours12 = parseInt(hours)
    const period = hours12 >= 12 ? 'PM' : 'AM'
    
    if (hours12 > 12) {
      hours12 -= 12
    } else if (hours12 === 0) {
      hours12 = 12
    }
    
    return {
      time: `${hours12.toString().padStart(2, '0')}:${minutes}`,
      period
    }
  }

  const handleAddTask = async () => {
    if (!newTask.taskName || !newTask.startHour || !newTask.startMinute || !newTask.endHour || !newTask.endMinute) {
      toast.error('Please fill in all required fields')
      return
    }

    // Validate hour and minute ranges
    const startHour = parseInt(newTask.startHour)
    const startMin = parseInt(newTask.startMinute)
    const endHour = parseInt(newTask.endHour)
    const endMin = parseInt(newTask.endMinute)

    if (startHour < 1 || startHour > 12 || endHour < 1 || endHour > 12) {
      toast.error('Hour must be between 1 and 12')
      return
    }
    if (startMin < 0 || startMin > 59 || endMin < 0 || endMin > 59) {
      toast.error('Minutes must be between 0 and 59')
      return
    }

    // Convert times to 24-hour format before sending to backend
    const startTime24 = convertTo24Hour(newTask.startHour, newTask.startMinute, newTask.startPeriod)
    const endTime24 = convertTo24Hour(newTask.endHour, newTask.endMinute, newTask.endPeriod)

    const taskData = {
      taskName: newTask.taskName,
      startTime: startTime24,
      endTime: endTime24,
      priority: newTask.priority,
      notes: newTask.notes
    }

    // If this task is for a revision, allocate time to it
    if (newTask.revisionId) {
      try {
        await allocateRevisionTime(newTask.revisionId, startTime24, endTime24)
        setShowTaskModal(false)
        resetTaskForm()
      } catch (error) {
        // allocateRevisionTime already handles toast/error
      }
      return
    }

    if (editingTask) {
      updateTaskMutation.mutate({
        taskId: editingTask._id,
        updates: taskData
      })
    } else {
      addTaskMutation.mutate(taskData)
    }
  }

  const handleEditTask = (task) => {
    setEditingTask(task)
    const startConverted = convertTo12Hour(task.startTime)
    const endConverted = convertTo12Hour(task.endTime)
    
    // Split time into hour and minute
    const [startHour, startMinute] = startConverted.time.split(':')
    const [endHour, endMinute] = endConverted.time.split(':')
    
    setNewTask({
      taskName: task.name,
      startHour,
      startMinute,
      startPeriod: startConverted.period,
      endHour,
      endMinute,
      endPeriod: endConverted.period,
      priority: task.scheduleData?.priority || 'medium',
      notes: task.scheduleData?.notes || '',
      revisionId: null
    })
    setShowTaskModal(true)
  }

  const calculateTimelineHours = () => {
    const [wakeHour] = wakeTime.split(':').map(Number)
    const [bedHour] = bedTime.split(':').map(Number)
    const hours = []
    for (let hour = wakeHour; hour <= bedHour; hour++) {
      hours.push(hour)
    }
    return hours
  }

  const getTaskPosition = (task) => {
    if (!task.startTime || !task.endTime) {
      return { top: 0, height: 0 }
    }
    const [wakeHour] = wakeTime.split(':').map(Number)
    const [taskStartHour, taskStartMin] = task.startTime.split(':').map(Number)
    const [taskEndHour, taskEndMin] = task.endTime.split(':').map(Number)

    const wakeMinutes = wakeHour * 60
    const taskStartMinutes = taskStartHour * 60 + taskStartMin
    const taskEndMinutes = taskEndHour * 60 + taskEndMin

    const top = ((taskStartMinutes - wakeMinutes) / 60) * 80 // 80px per hour
    const height = ((taskEndMinutes - taskStartMinutes) / 60) * 80

    return { top, height }
  }

  const getPriorityColor = (priority) => {
    switch (priority) {
      case 'high':
        return '#dc2626' // red
      case 'medium':
        return '#f59e0b' // orange
      case 'low':
        return '#2F6D2F' // green
      default:
        return '#2F6D2F'
    }
  }

  const changeDate = (days) => {
    const newDate = new Date(selectedDate)
    newDate.setDate(newDate.getDate() + days)
    setSelectedDate(newDate)
  }

  const timelineHours = calculateTimelineHours()

  if (isLoading) {
    return <div className="schedule-page"><div className="loading">Loading schedule...</div></div>
  }

  return (
    <div className="schedule-page">
      <div className="schedule-header">
        <div className="header-top">
          <h1>Daily Schedule</h1>
          <div className="date-nav">
            <button onClick={() => changeDate(-1)} className="date-btn">
              <ChevronLeft size={20} />
            </button>
            <input
              type="date"
              value={dateStr}
              onChange={(e) => setSelectedDate(new Date(e.target.value))}
              className="date-input"
            />
            <button onClick={() => changeDate(1)} className="date-btn">
              <ChevronRight size={20} />
            </button>
          </div>
        </div>

        <div className="time-settings">
          <div className="time-group">
            <label>
              <Clock size={18} />
              Wake Time
            </label>
            <input
              type="time"
              value={wakeTime}
              onChange={(e) => setWakeTime(e.target.value)}
            />
          </div>
          <div className="time-group">
            <label>
              <Clock size={18} />
              Bed Time
            </label>
            <input
              type="time"
              value={bedTime}
              onChange={(e) => setBedTime(e.target.value)}
            />
          </div>
          <button
            onClick={handleSaveTimes}
            className="save-times-btn"
            disabled={saveScheduleMutation.isPending}
          >
            Save Times
          </button>
          <button
            onClick={() => {
              resetTaskForm()
              setEditingTask(null)
              setShowTaskModal(true)
            }}
            className="add-task-btn"
          >
            <Plus size={18} />
            Add Task
          </button>
        </div>

        {schedule?.productiveHours > 0 && (
          <div className="productive-hours">
            Productive Hours: <strong>{schedule.productiveHours.toFixed(1)}h</strong>
          </div>
        )}

        {/* Missed Tasks */}
        {missedTasks.length > 0 && (
          <div className="pending-revisions-section" style={{ borderColor: '#ef4444', marginBottom: '1rem' }}>
            <h3 className="section-title" style={{ color: '#ef4444' }}>
              ⚠️ Missed Tasks ({missedTasks.length})
            </h3>
            <p className="section-subtitle">These tasks were scheduled but not completed. Reschedule them?</p>
            <div className="pending-revisions-list">
              {missedTasks.map((task) => (
                <div key={task._id} className="pending-revision-card">
                  <div className="revision-info">
                    <div className="revision-badge" style={{ backgroundColor: '#ef4444' }}>
                      {new Date(task.date).toLocaleDateString()}
                    </div>
                    <div className="revision-text">{task.name}</div>
                  </div>
                  <button 
                    className="allocate-btn"
                    onClick={() => {
                      setEditingTask(task);
                      const startConverted = convertTo12Hour(task.startTime);
                      const endConverted = convertTo12Hour(task.endTime);
                      const [startHour, startMinute] = startConverted.time.split(':');
                      const [endHour, endMinute] = endConverted.time.split(':');
                      
                      setNewTask({
                        taskName: task.name,
                        startHour,
                        startMinute,
                        startPeriod: startConverted.period,
                        endHour,
                        endMinute,
                        endPeriod: endConverted.period,
                        priority: task.scheduleData?.priority || 'medium',
                        notes: task.scheduleData?.notes || '',
                        revisionId: null
                      });
                      setShowTaskModal(true);
                    }}
                  >
                    Reschedule
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Pending Revisions */}
        {pendingRevisions.length > 0 && (
          <div className="pending-revisions-section">
            <h3 className="section-title">
              📝 Pending Revisions ({pendingRevisions.length})
            </h3>
            <p className="section-subtitle">These revision tasks need time allocation in your schedule</p>
            <div className="pending-revisions-list">
              {pendingRevisions.map((revision) => {
                const originalText = revision.revisionData?.originalText || revision.name || 'Revision task'
                const revisionType = revision.revisionData?.revisionType || 1
                const isScheduled = revision.startTime && revision.endTime
                
                return (
                <div key={revision._id} className={`pending-revision-card ${isScheduled ? 'scheduled' : ''}`}>
                  <div className="revision-info">
                    <div className="revision-badge">Day {revisionType}</div>
                    <div className="revision-text">{originalText}</div>
                    {isScheduled && (
                      <div className="allocated-time">
                        ⏰ {revision.startTime} - {revision.endTime}
                      </div>
                    )}
                  </div>
                  {!isScheduled && (
                    <button 
                      className="allocate-btn"
                      onClick={() => {
                        // Add revision as a task
                        setNewTask({
                          taskName: `Revision: ${originalText.substring(0, 50)}${originalText.length > 50 ? '...' : ''}`,
                          startHour: '',
                          startMinute: '',
                          startPeriod: 'AM',
                          endHour: '',
                          endMinute: '',
                          endPeriod: 'AM',
                          priority: 'high',
                          notes: `Day ${revisionType} revision`,
                          revisionId: revision._id
                        })
                        setShowTaskModal(true)
                      }}
                    >
                      Allocate Time
                    </button>
                  )}
                </div>
              )})}
            </div>
          </div>
        )}
      </div>

      <div className="timeline-container">
        <div className="timeline">
          <div className="hours-column">
            {timelineHours.map((hour) => (
              <div key={hour} className="hour-slot">
                <span className="hour-label">
                  {hour.toString().padStart(2, '0')}:00
                </span>
              </div>
            ))}
          </div>

          <div className="tasks-column">
            <div className="timeline-grid">
              {timelineHours.map((hour) => (
                <div key={hour} className="hour-line" />
              ))}
            </div>

            <div className="tasks-overlay">
              {(schedule?.tasks || [])
                .filter((task) =>
                  task.startTime &&
                  task.endTime &&
                  (task.taskType === 'schedule' ||
                   task.taskType === 'shared-goal' ||
                   task.taskType === 'revision')
                )
                .map((task) => {
                const { top, height } = getTaskPosition(task)
                const isSharedGoal = task.taskType === 'shared-goal'
                const isRevision = task.taskType === 'revision'
                const priority = task.scheduleData?.priority || 'medium'
                const notes = task.scheduleData?.notes || task.revisionData?.notes || task.sharedGoalData?.notes
                return (
                  <div
                    key={task._id}
                    className={`task-block ${task.completed ? 'completed' : ''}`}
                    style={{
                      top: `${top}px`,
                      height: `${height}px`,
                      backgroundColor: getPriorityColor(priority),
                      opacity: task.completed ? 0.8 : 1
                    }}
                  >
                    <div className="task-content">
                      <div className="task-header">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isRevision) {
                              setRevisionModal({ open: true, task });
                              setRevisionNotes('');
                              setRevisionConfidence(3);
                              return;
                            }
                            toggleTaskMutation.mutate(task._id);
                          }}
                          className={`task-checkbox ${task.completed ? 'checked' : ''}`}
                          title={task.completed ? 'Mark incomplete' : 'Mark complete'}
                        >
                          {task.completed && <Check size={16} />}
                        </button>
                        <span className="task-time">
                          {task.startTime} - {task.endTime}
                        </span>
                        {isSharedGoal && (
                          <span className="shared-goal-badge" title="Shared Goal">
                            <Users size={14} /> Shared
                          </span>
                        )}
                        {isRevision && (
                          <span className="shared-goal-badge" title="Revision" style={{ background: 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)' }}>
                            <Clock size={14} /> Revision
                          </span>
                        )}
                        <div className="task-actions">
                          {!isSharedGoal && (
                            <button
                              onClick={() => handleEditTask(task)}
                              className="icon-btn"
                            >
                              <Edit2 size={14} />
                            </button>
                          )}
                          <button
                            onClick={() => {
                              if (window.confirm(isSharedGoal ? 'Remove this shared goal from schedule?' : 'Delete this task?')) {
                                deleteTaskMutation.mutate(task._id)
                              }
                            }}
                            className="icon-btn"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                      <div className="task-name">{task.name}</div>
                      {notes && <div className="task-notes">{notes}</div>}
                      <div className="task-duration">{(task.duration / 60).toFixed(1)}h</div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>

      {showTaskModal && (
        <div className="modal-overlay" onClick={() => setShowTaskModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{editingTask ? 'Edit Task' : 'Add New Task'}</h2>
              <button
                onClick={() => {
                  setShowTaskModal(false)
                  setEditingTask(null)
                  resetTaskForm()
                }}
                className="close-btn"
              >
                <X size={20} />
              </button>
            </div>

            <div className="modal-body">
              <div className="form-group">
                <label>Task Name *</label>
                <input
                  type="text"
                  value={newTask.taskName}
                  onChange={(e) => setNewTask({ ...newTask, taskName: e.target.value })}
                  placeholder="Enter task name"
                />
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Start Time *</label>
                  <div className="time-input-group">
                    <input
                      type="text"
                      value={newTask.startHour}
                      onChange={(e) => handleHourChange(e.target.value, 'startHour')}
                      placeholder="HH"
                      maxLength="2"
                      className="hour-input"
                    />
                    <span className="time-separator">:</span>
                    <input
                      type="text"
                      value={newTask.startMinute}
                      onChange={(e) => handleMinuteChange(e.target.value, 'startMinute')}
                      placeholder="MM"
                      maxLength="2"
                      className="minute-input"
                    />
                    <select
                      value={newTask.startPeriod}
                      onChange={(e) => setNewTask({ ...newTask, startPeriod: e.target.value })}
                      className="period-select"
                    >
                      <option value="AM">AM</option>
                      <option value="PM">PM</option>
                    </select>
                  </div>
                </div>
                <div className="form-group">
                  <label>End Time *</label>
                  <div className="time-input-group">
                    <input
                      type="text"
                      value={newTask.endHour}
                      onChange={(e) => handleHourChange(e.target.value, 'endHour')}
                      placeholder="HH"
                      maxLength="2"
                      className="hour-input"
                    />
                    <span className="time-separator">:</span>
                    <input
                      type="text"
                      value={newTask.endMinute}
                      onChange={(e) => handleMinuteChange(e.target.value, 'endMinute')}
                      placeholder="MM"
                      maxLength="2"
                      className="minute-input"
                    />
                    <select
                      value={newTask.endPeriod}
                      onChange={(e) => setNewTask({ ...newTask, endPeriod: e.target.value })}
                      className="period-select"
                    >
                      <option value="AM">AM</option>
                      <option value="PM">PM</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="form-group">
                <label>Priority</label>
                <div className="priority-buttons">
                  <button
                    type="button"
                    className={`priority-btn ${newTask.priority === 'low' ? 'active' : ''}`}
                    onClick={() => setNewTask({ ...newTask, priority: 'low' })}
                  >
                    Low
                  </button>
                  <button
                    type="button"
                    className={`priority-btn ${newTask.priority === 'medium' ? 'active' : ''}`}
                    onClick={() => setNewTask({ ...newTask, priority: 'medium' })}
                  >
                    Medium
                  </button>
                  <button
                    type="button"
                    className={`priority-btn ${newTask.priority === 'high' ? 'active' : ''}`}
                    onClick={() => setNewTask({ ...newTask, priority: 'high' })}
                  >
                    High
                  </button>
                </div>
              </div>

              <div className="form-group">
                <label>Notes</label>
                <textarea
                  value={newTask.notes}
                  onChange={(e) => setNewTask({ ...newTask, notes: e.target.value })}
                  placeholder="Add notes (optional)"
                  rows={3}
                />
              </div>
            </div>

            <div className="modal-footer">
              <button
                onClick={() => {
                  setShowTaskModal(false)
                  setEditingTask(null)
                  resetTaskForm()
                }}
                className="cancel-btn"
              >
                Cancel
              </button>
              <button
                onClick={handleAddTask}
                className="submit-btn"
                disabled={addTaskMutation.isPending || updateTaskMutation.isPending}
              >
                {editingTask ? 'Update Task' : 'Add Task'}
              </button>
            </div>
          </div>
        </div>
      )}

      {revisionModal.open && revisionModal.task && (
        <div className="modal-overlay" onClick={() => setRevisionModal({ open: false, task: null })}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Complete Revision</h2>
              <button
                onClick={() => setRevisionModal({ open: false, task: null })}
                className="close-btn"
              >
                <X size={20} />
              </button>
            </div>

            <div className="modal-body">
              <p style={{ marginBottom: '1rem', fontWeight: 600 }}>{revisionModal.task.name}</p>
              <div className="form-group">
                <label>Notes (optional)</label>
                <textarea
                  value={revisionNotes}
                  onChange={(e) => setRevisionNotes(e.target.value)}
                  placeholder="Reflection / notes"
                  rows={3}
                />
              </div>
              <div className="form-group">
                <label>Confidence: {revisionConfidence}/5</label>
                <input
                  type="range"
                  min="1"
                  max="5"
                  value={revisionConfidence}
                  onChange={(e) => setRevisionConfidence(parseInt(e.target.value))}
                  style={{ width: '100%' }}
                />
              </div>
            </div>

            <div className="modal-footer" style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                className="btn btn-secondary"
                onClick={() => setRevisionModal({ open: false, task: null })}
              >
                Cancel
              </button>
              <button
                className="btn btn-primary"
                onClick={() => {
                  const taskId = revisionModal.task._id;
                  completeRevisionMutation.mutate({
                    taskId,
                    responseText: revisionNotes,
                    confidence: revisionConfidence
                  });
                  setRevisionModal({ open: false, task: null });
                }}
                disabled={completeRevisionMutation.isPending || repeatRevisionMutation.isPending}
              >
                Mark Complete
              </button>
              <button
                className="btn btn-primary"
                onClick={() => {
                  const taskId = revisionModal.task._id;
                  repeatRevisionMutation.mutate({
                    taskId,
                    responseText: revisionNotes,
                    confidence: revisionConfidence
                  });
                  setRevisionModal({ open: false, task: null });
                }}
                disabled={completeRevisionMutation.isPending || repeatRevisionMutation.isPending}
              >
                Complete + Add Another
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Schedule
