import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { sharedGoalsAPI } from '../lib/api';
import api from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { Plus, Clock, CheckCircle, XCircle, Calendar, TrendingUp, Users, Target, UserPlus, Search, Mail, Trophy } from 'lucide-react';
import './SharedGoals.css';

function SharedGoals() {
  const [selectedTab, setSelectedTab] = useState('goals');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [selectedGoal, setSelectedGoal] = useState(null);
  const [selectedFriendForGoal, setSelectedFriendForGoal] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const queryClient = useQueryClient();

  // Fetch today's tasks to check scheduling status
  const { data: todaysTasksData } = useQuery({
    queryKey: ['todays-tasks'],
    queryFn: async () => {
      const today = new Date().toISOString().split('T')[0];
      const response = await api.get(`/tasks?date=${today}`);
      // Backend returns { tasks: [], productiveHours: ... } when date is provided
      return response.data.data?.tasks || response.data.data || [];
    }
  });
  
  const todaysTasks = todaysTasksData || [];

  // Fetch shared goals
  const { data: goalsData, isLoading } = useQuery({
    queryKey: ['shared-goals', selectedTab],
    queryFn: () => {
      const statusMap = {
        goals: 'active',
        pending: 'pending',
        completed: 'completed'
      };
      return sharedGoalsAPI.getAll({ status: statusMap[selectedTab] || 'active' });
    },
    enabled: ['goals', 'pending', 'completed'].includes(selectedTab)
  });

  // Fetch friends
  const { data: friendsData, isLoading: loadingFriends } = useQuery({
    queryKey: ['friends'],
    queryFn: async () => {
      const response = await api.get('/friends');
      return response.data.data;
    }
  });

  // Fetch friend requests
  const { data: requestsData, isLoading: loadingRequests } = useQuery({
    queryKey: ['friend-requests'],
    queryFn: async () => {
      const response = await api.get('/friends/requests');
      return response.data.data;
    },
    enabled: selectedTab === 'requests'
  });

  // Search users
  const { data: searchResults = [], isLoading: searching } = useQuery({
    queryKey: ['search-users', searchQuery],
    queryFn: async () => {
      const trimmedQuery = searchQuery.trim();
      if (!trimmedQuery || trimmedQuery.length < 2) return [];
      const response = await api.get(`/friends/search?q=${encodeURIComponent(trimmedQuery)}`);
      return response.data.data;
    },
    enabled: searchQuery.trim().length >= 2 && selectedTab === 'add'
  });

  // Friend mutations
  const sendRequestMutation = useMutation({
    mutationFn: async (userId) => {
      await api.post(`/friends/request/${userId}`);
    },
    onSuccess: () => {
      toast.success('Friend request sent!');
      queryClient.invalidateQueries({ queryKey: ['search-users'] });
      queryClient.invalidateQueries({ queryKey: ['friends'] });
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || 'Failed to send request');
    }
  });

  const acceptRequestMutation = useMutation({
    mutationFn: async (friendshipId) => {
      await api.put(`/friends/accept/${friendshipId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['friend-requests']);
      queryClient.invalidateQueries(['friends']);
    }
  });

  const rejectRequestMutation = useMutation({
    mutationFn: async (friendshipId) => {
      await api.put(`/friends/reject/${friendshipId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['friend-requests']);
    }
  });

  const unfriendMutation = useMutation({
    mutationFn: async (friendshipId) => {
      await api.delete(`/friends/${friendshipId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['friends']);
    }
  });

  const inviteMutation = useMutation({
    mutationFn: async (email) => {
      const response = await api.post('/friends/invite', { email });
      return response.data;
    },
    onSuccess: () => {
      setInviteEmail('');
      toast.success('Invitation sent successfully!');
      queryClient.invalidateQueries(['friends']);
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || 'Failed to send invitation');
    }
  });

  const goals = goalsData?.data?.data || [];
  const friends = friendsData || [];
  const requests = requestsData || [];

  // Handle schedule creation
  const handleSchedule = (goal) => {
    setSelectedGoal(goal);
    setShowScheduleModal(true);
  };

  // Handle view history
  const handleViewHistory = (goalId) => {
    window.location.href = `/shared-goals/${goalId}/history`;
  };

  const renderContent = () => {
    if (['goals', 'pending', 'completed'].includes(selectedTab)) {
      if (isLoading) {
        return (
          <div className="loading-state">
            <div className="loading-spinner" />
            <p>Loading shared goals...</p>
          </div>
        );
      }

      if (goals.length === 0) {
        return (
          <div className="empty-state">
            <Target size={64} className="empty-icon" />
            <h3>No {selectedTab === 'pending' ? 'pending' : selectedTab === 'completed' ? 'completed' : 'active'} goals</h3>
            <p>
              {selectedTab === 'goals'
                ? 'Create a shared goal to get started with your accountability partner!'
                : selectedTab === 'pending'
                  ? 'No pending goal invitations'
                  : 'Finished goals will appear here after both participants complete them.'}
            </p>
            {selectedTab === 'goals' && (
              <button className="btn btn-primary" onClick={() => setShowCreateModal(true)}>
                <Plus size={20} />
                Create Your First Goal
              </button>
            )}
          </div>
        );
      }

      return (
        <div className="goals-grid">
          {goals.map((goal) => (
            <GoalCard
              key={goal._id}
              goal={goal}
              todaysTasks={todaysTasks}
              onSchedule={handleSchedule}
              onViewHistory={handleViewHistory}
              onTabChange={setSelectedTab}
              isCompletedView={selectedTab === 'completed'}
            />
          ))}
        </div>
      );
    }

    if (selectedTab === 'friends') {
      if (loadingFriends) {
        return (
          <div className="loading-state">
            <div className="loading-spinner" />
            <p>Loading friends...</p>
          </div>
        );
      }

      if (friends.length === 0) {
        return (
          <div className="empty-state">
            <Users size={64} className="empty-icon" />
            <h3>No friends yet</h3>
            <p>Add friends to create shared goals together!</p>
          </div>
        );
      }

      return (
        <div className="friends-grid">
          {friends.map((friend) => {
            return (
              <div key={friend.friendshipId} className="friend-card">
                <div className="friend-avatar">
                  {friend.name.charAt(0).toUpperCase()}
                </div>
                <div className="friend-info">
                  <div className="friend-name-row">
                    <h3>{friend.name}</h3>
                    {friend.currentStreak > 0 && (
                      <span className="friend-streak">
                        🔥 {friend.currentStreak}
                      </span>
                    )}
                  </div>
                <p>{friend.email}</p>
                {friend.longestStreak > 0 && (
                  <p className="friend-longest-streak">
                    Longest: {friend.longestStreak} {friend.longestStreak === 1 ? 'day' : 'days'}
                  </p>
                )}
              </div>
              <div className="friend-actions">
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    setSelectedFriendForGoal(friend.friendId);
                    setShowCreateModal(true);
                  }}
                >
                  <Plus size={16} />
                  Create Goal
                </button>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    if (confirm('Are you sure you want to unfriend this user?')) {
                      unfriendMutation.mutate(friend.friendshipId);
                    }
                  }}
                >
                  <XCircle size={16} />
                  Unfriend
                </button>
              </div>
            </div>
          );
          })}
        </div>
      );
    }

    if (selectedTab === 'requests') {
      if (loadingRequests) {
        return (
          <div className="loading-state">
            <div className="loading-spinner" />
            <p>Loading requests...</p>
          </div>
        );
      }

      if (requests.length === 0) {
        return (
          <div className="empty-state">
            <UserPlus size={64} className="empty-icon" />
            <h3>No pending requests</h3>
            <p>When someone sends you a friend request, it will appear here</p>
          </div>
        );
      }

      return (
        <div className="requests-grid">
          {requests.map((request) => (
            <div key={request._id} className="request-card">
              <div className="friend-avatar">
                {request.requester.name.charAt(0).toUpperCase()}
              </div>
              <div className="request-info">
                <h3>{request.requester.name}</h3>
                <p>{request.requester.email}</p>
              </div>
              <div className="request-actions">
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => acceptRequestMutation.mutate(request._id)}
                  disabled={acceptRequestMutation.isPending}
                >
                  <CheckCircle size={16} />
                  Accept
                </button>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => rejectRequestMutation.mutate(request._id)}
                  disabled={rejectRequestMutation.isPending}
                >
                  <XCircle size={16} />
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (selectedTab === 'add') {
      return (
        <div className="add-friends-section">
          <div className="search-box">
            <Search size={20} />
            <input
              type="text"
              placeholder="Search by name or email..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          {searching && (
            <div className="loading-state">
              <div className="loading-spinner" />
              <p>Searching...</p>
            </div>
          )}

          {searchQuery.trim() && !searching && (
            <div className="search-results">
              {searchResults.length === 0 ? (
                <div className="empty-state">
                  <Search size={64} className="empty-icon" />
                  <h3>No users found</h3>
                  <p>Try searching with a different name or email</p>
                </div>
              ) : (
                <div className="friends-grid">
                  {searchResults.map((user) => (
                    <div key={user._id} className="friend-card">
                      <div className="friend-avatar">
                        {user.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="friend-info">
                        <h3>{user.name}</h3>
                        <p>{user.email}</p>
                      </div>
                      <div className="friend-actions">
                        {user.friendshipStatus === 'none' && (
                          <button
                            className="btn btn-primary btn-sm"
                            onClick={() => sendRequestMutation.mutate(user._id)}
                            disabled={sendRequestMutation.isPending}
                            style={{ opacity: sendRequestMutation.isPending ? 0.7 : 1, cursor: sendRequestMutation.isPending ? 'wait' : 'pointer' }}
                          >
                            <UserPlus size={16} />
                            {sendRequestMutation.isPending ? 'Sending...' : 'Add Friend'}
                          </button>
                        )}
                        {user.friendshipStatus === 'pending' && (
                          user.isRequester ? (
                            <button className="btn btn-secondary btn-sm" disabled>
                              <Clock size={16} /> Request Sent
                            </button>
                          ) : (
                            <button
                              className="btn btn-primary btn-sm"
                              onClick={() => acceptRequestMutation.mutate(user.friendshipId)}
                              disabled={acceptRequestMutation.isPending}
                            >
                              <CheckCircle size={16} /> Accept
                            </button>
                          )
                        )}
                        {user.friendshipStatus === 'accepted' && (
                          <button className="btn btn-secondary btn-sm" disabled>
                            <CheckCircle size={16} /> Friends
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="invite-section">
            <h3>
              <Mail size={20} />
              Invite by Email
            </h3>
            <p>Know someone who should join? Send them an invitation!</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (inviteEmail.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteEmail)) {
                  inviteMutation.mutate(inviteEmail);
                }
              }}
              className="invite-form"
            >
              <input
                type="email"
                className="input"
                placeholder="friend@example.com"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={inviteMutation.isPending}
              >
                {inviteMutation.isPending ? 'Sending...' : 'Send Invite'}
              </button>
            </form>
          </div>
        </div>
      );
    }
  };

  return (
    <div className="shared-goals-page">
      <div className="page-header">
        <div>
          <h1>Shared Goals & Friends</h1>
          <p>Collaborate with friends and achieve more together</p>
        </div>
        {selectedTab === 'goals' && (
          <button className="btn btn-primary" onClick={() => setShowCreateModal(true)}>
            <Plus size={20} />
            Create Shared Goal
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="shared-goals-tabs">
        <button
          className={`tab ${selectedTab === 'goals' ? 'active' : ''}`}
          onClick={() => setSelectedTab('goals')}
        >
          <Target size={18} />
          Active Goals
        </button>
        <button
          className={`tab ${selectedTab === 'pending' ? 'active' : ''}`}
          onClick={() => setSelectedTab('pending')}
        >
          <Clock size={18} />
          Pending Goals
        </button>
        <button
          className={`tab ${selectedTab === 'completed' ? 'active' : ''}`}
          onClick={() => setSelectedTab('completed')}
        >
          <CheckCircle size={18} />
          Completed Goals
        </button>
        <button
          className={`tab ${selectedTab === 'friends' ? 'active' : ''}`}
          onClick={() => setSelectedTab('friends')}
        >
          <Users size={18} />
          Friends
        </button>
        <button
          className={`tab ${selectedTab === 'requests' ? 'active' : ''}`}
          onClick={() => setSelectedTab('requests')}
        >
          <UserPlus size={18} />
          Requests
        </button>
        <button
          className={`tab ${selectedTab === 'add' ? 'active' : ''}`}
          onClick={() => setSelectedTab('add')}
        >
          <Search size={18} />
          Add Friends
        </button>
      </div>

      {/* Content */}
      {renderContent()}

      {/* Modals */}
      {showCreateModal && (
        <CreateGoalModal 
          onClose={() => {
            setShowCreateModal(false);
            setSelectedFriendForGoal(null);
          }} 
          friends={friends} 
          initialFriendId={selectedFriendForGoal}
        />
      )}

      {showScheduleModal && selectedGoal && (
        <ScheduleGoalModal
          goal={selectedGoal}
          onClose={() => {
            setShowScheduleModal(false);
            setSelectedGoal(null);
          }}
        />
      )}
    </div>
  );
}

function GoalCard({ goal, todaysTasks = [], onSchedule, onViewHistory, onTabChange, isCompletedView = false }) {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const isActive = goal.status === 'active';
  const isPending = goal.status === 'pending';
  const isCompleted = goal.status === 'completed' || isCompletedView;
  
  // Get user ID - could be user.id, user._id, or user.userId depending on backend response
  const currentUserId = user?._id || user?.id || user?.userId;
  
  // Check if current user has accepted
  const userParticipant = goal.participants?.find(p => {
    const participantId = p.userId?._id || p.userId?.id || p.userId;
    return participantId === currentUserId;
  });
  const hasUserAccepted = userParticipant?.status === 'accepted';
  const isCreator = (goal.createdBy?._id || goal.createdBy?.id || goal.createdBy) === currentUserId;
  const isUserPending = userParticipant?.status === 'pending';
  const alreadyScheduled = !!goal.userHasScheduled;

  // Check if missed
  const scheduleDate = goal.scheduleDetails?.date ? new Date(goal.scheduleDetails.date) : null;
  const now = new Date();
  const todayUTC = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  
  const isMissed = alreadyScheduled && 
                   !goal.scheduleDetails?.completed && 
                   scheduleDate && 
                   scheduleDate < todayUTC;

  // Check if already scheduled today
  const isScheduledToday = todaysTasks.some(task => 
    task.sharedGoalData?.goalId === goal._id
  );

  // Accept/Reject mutation
  const respondMutation = useMutation({
    mutationFn: ({ response }) => sharedGoalsAPI.respond(goal._id, response),
    onSuccess: (data, variables) => {
      queryClient.invalidateQueries(['shared-goals']);
      // Open schedule modal immediately after accepting
      if (variables.response === 'accept') {
        if (onTabChange) onTabChange('goals');
        setTimeout(() => onSchedule(goal), 500);
      }
    }
  });

  const getCategoryColor = (category) => {
    const colors = {
      learning: '#3b82f6',
      fitness: '#ef4444',
      productivity: '#8b5cf6',
      health: '#10b981',
      hobby: '#f59e0b',
      other: '#6b7280'
    };
    return colors[category] || colors.other;
  };

  return (
    <div className="goal-card">
      <div className="goal-header">
        <div className="goal-title-section">
          <h3>{goal.goalName}</h3>
          <span className="goal-category" style={{ backgroundColor: `${getCategoryColor(goal.category)}20`, color: getCategoryColor(goal.category) }}>
            {goal.category}
          </span>
          {isCompleted && (
            <span className="goal-status-chip completed">Completed</span>
          )}
        </div>
      </div>

      <p className="goal-description">{goal.description}</p>

      <div className="goal-meta">
        <div className="meta-item">
          <Clock size={16} />
          <span>{goal.estimatedHours}h estimated</span>
        </div>
        <div className="meta-item">
          <Users size={16} />
          <span>{goal.participants.length} participants</span>
        </div>
      </div>

      <div className="goal-participants">
        {goal.participants.map((participant) => (
          <div key={participant.userId._id} className="participant-chip">
            <div className="participant-avatar">
              {participant.userId.name.charAt(0).toUpperCase()}
            </div>
            <span>{participant.userId.name}</span>
            {participant.status === 'accepted' && <CheckCircle size={14} className="status-icon accepted" />}
            {participant.status === 'pending' && <Clock size={14} className="status-icon pending" />}
          </div>
        ))}
      </div>

      <div className="goal-actions">
        
        {/* Show accept/reject only for non-creator when their status is pending */}
        {!isCreator && isUserPending && !isCompleted && (
          <>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => respondMutation.mutate({ response: 'accept' })}
              disabled={respondMutation.isLoading}
            >
              <CheckCircle size={16} />
              Accept & Schedule
            </button>
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => respondMutation.mutate({ response: 'reject' })}
              disabled={respondMutation.isLoading}
            >
              <XCircle size={16} />
              Decline
            </button>
          </>
        )}
        
        {/* Show schedule button for anyone who has accepted, but only if all participants have accepted */}
        {hasUserAccepted && !isCompleted && !goal.participants.some(p => p.status === 'pending') && (
          isMissed ? (
            <button 
              className="btn btn-primary btn-sm" 
              onClick={() => onSchedule(goal)}
              style={{ backgroundColor: '#f59e0b', borderColor: '#f59e0b' }}
            >
              <Clock size={16} />
              Reschedule
            </button>
          ) : (
            isScheduledToday || alreadyScheduled ? (
              <button className="btn btn-secondary btn-sm" disabled style={{ opacity: 0.7, cursor: 'default' }}>
                <CheckCircle size={16} />
                {isScheduledToday ? 'Scheduled Today' : 'Scheduled'}
              </button>
            ) : (
              <button className="btn btn-primary btn-sm" onClick={() => onSchedule(goal)}>
                <Calendar size={16} />
                Add to Schedule
              </button>
            )
          )
        )}
        
        {/* Status messages for creator waiting on friend */}
        {isCreator && isUserPending && !isCompleted && (
          <div className="goal-status-message">
            You haven't scheduled this yet. Add it to your schedule!
          </div>
        )}
        {isCreator && !isUserPending && goal.participants.some(p => p.status === 'pending') && !isCompleted && (
          <div className="goal-status-message">
            Waiting for {goal.participants.find(p => p.status === 'pending')?.userId.name} to accept
          </div>
        )}
        {isCompleted && (
          <div className="goal-status-message">
            Completed by all participants.
          </div>
        )}
      </div>
    </div>
  );
}

function CreateGoalModal({ onClose, friends, initialFriendId }) {
  const [formData, setFormData] = useState({
    goalName: '',
    description: '',
    category: 'learning',
    difficulty: 'medium',
    estimatedHours: 1,
    friendId: initialFriendId || '',
    isRecurring: true
  });
  const [error, setError] = useState('');

  const queryClient = useQueryClient();

  const createMutation = useMutation({
    mutationFn: (data) => sharedGoalsAPI.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries(['shared-goals']);
      onClose();
    },
    onError: (err) => {
      const message = err?.response?.data?.message || 'Failed to create goal';
      setError(message);
    }
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');
    
    if (!formData.friendId) {
      setError('Please select a friend');
      return;
    }
    
    if (!formData.goalName.trim()) {
      setError('Please enter a goal name');
      return;
    }
    
    createMutation.mutate(formData);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Create Shared Goal</h2>
          <button className="icon-btn" onClick={onClose}>×</button>
        </div>

        <form onSubmit={handleSubmit} className="goal-form">
          {error && (
            <div className="error-message">
              {error}
            </div>
          )}
          
          <div className="form-group">
            <label>Goal Name *</label>
            <input
              type="text"
              className="input"
              value={formData.goalName}
              onChange={(e) => setFormData({ ...formData, goalName: e.target.value })}
              placeholder="e.g., Learn Sorting Algorithms"
              required
            />
          </div>

          <div className="form-group">
            <label>Description</label>
            <textarea
              className="textarea"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Describe what you both will work on..."
              rows={3}
            />
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Category</label>
              <select
                className="input"
                value={formData.category}
                onChange={(e) => setFormData({ ...formData, category: e.target.value })}
              >
                <option value="learning">Learning</option>
                <option value="fitness">Fitness</option>
                <option value="productivity">Productivity</option>
                <option value="health">Health</option>
                <option value="hobby">Hobby</option>
                <option value="other">Other</option>
              </select>
            </div>

            <div className="form-group">
              <label>Difficulty</label>
              <select
                className="input"
                value={formData.difficulty}
                onChange={(e) => setFormData({ ...formData, difficulty: e.target.value })}
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>

            <div className="form-group">
              <label>Estimated Hours</label>
              <input
                type="number"
                className="input"
                value={formData.estimatedHours}
                onChange={(e) => setFormData({ ...formData, estimatedHours: parseFloat(e.target.value) })}
                min="0.5"
                max="24"
                step="0.5"
              />
            </div>
          </div>

          <div className="form-group">
            <label>Select Friend *</label>
            <select
              className="input"
              value={formData.friendId}
              onChange={(e) => setFormData({ ...formData, friendId: e.target.value })}
              required
            >
              <option value="">Choose a friend...</option>
              {!friends || friends.length === 0 ? (
                <option value="" disabled>No friends available. Add friends first!</option>
              ) : (
                friends.map((friend) => (
                  <option key={friend.friendId} value={friend.friendId}>
                    {friend.name} ({friend.email})
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={createMutation.isLoading}>
              {createMutation.isLoading ? 'Creating...' : 'Create Goal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ScheduleGoalModal({ goal, onClose }) {
  const isReschedule = goal.userHasScheduled && goal.scheduleDetails && !goal.scheduleDetails.completed;
  
  const [formData, setFormData] = useState({
    scheduledDate: new Date().toISOString().split('T')[0],
    scheduledStartTime: '09:00',
    scheduledEndTime: '10:00',
    hoursAllocated: goal.estimatedHours
  });
  const [error, setError] = useState('');

  const queryClient = useQueryClient();

  // Create shared goal schedule OR update existing one
  const scheduleMutation = useMutation({
    mutationFn: async (data) => {
      if (isReschedule) {
        // Update existing task
        const taskId = goal.scheduleDetails.taskId;
        const updateData = {
          date: data.scheduledDate,
          startTime: data.scheduledStartTime,
          endTime: data.scheduledEndTime,
          // Preserve other fields
        };
        const response = await api.put(`/tasks/${taskId}`, updateData);
        return response.data.data;
      } else {
        // First create the shared goal schedule
        const sharedScheduleResponse = await sharedGoalsAPI.schedule(goal._id, data);
        const sharedSchedule = sharedScheduleResponse.data.data;

        // Update the created task with schedule metadata (priority, color, notes)
        const updateData = {
          scheduleData: {
            priority: goal.difficulty === 'hard' ? 'high' : goal.difficulty === 'easy' ? 'low' : 'medium',
            color: getCategoryColor(goal.category),
            notes: goal.description || ''
          }
        };

        try {
          await api.put(`/tasks/${sharedSchedule._id}`, updateData);
        } catch (err) {
          // Roll back the shared-goal schedule task so duplicates don't remain when conflicts occur
          await api.delete(`/tasks/${sharedSchedule._id}`).catch(() => {});
          throw err;
        }

        return sharedSchedule;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['shared-goals']);
      queryClient.invalidateQueries(['tasks']);
      queryClient.invalidateQueries(['tasks', 'schedule']);
      queryClient.invalidateQueries(['todays-tasks']);
      toast.success(isReschedule ? 'Goal rescheduled successfully!' : 'Goal scheduled successfully!');
      onClose();
    },
    onError: (err) => {
      const message = err?.response?.data?.message || 'Failed to schedule goal';
      setError(message);
    }
  });

  const getCategoryColor = (category) => {
    const colors = {
      learning: '#3b82f6',
      fitness: '#ef4444',
      productivity: '#8b5cf6',
      health: '#10b981',
      hobby: '#f59e0b',
      other: '#6b7280'
    };
    return colors[category] || colors.other;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');
    scheduleMutation.mutate(formData);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{isReschedule ? 'Reschedule' : 'Schedule'}: {goal.goalName}</h2>
          <button className="icon-btn" onClick={onClose}>×</button>
        </div>

        <form onSubmit={handleSubmit} className="goal-form">
          {error && (
            <div className="error-message">
              {error}
            </div>
          )}
          
          <div className="form-group">
            <label>Date</label>
            <input
              type="date"
              className="input"
              value={formData.scheduledDate}
              onChange={(e) => setFormData({ ...formData, scheduledDate: e.target.value })}
              required
            />
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Start Time</label>
              <input
                type="time"
                className="input"
                value={formData.scheduledStartTime}
                onChange={(e) => setFormData({ ...formData, scheduledStartTime: e.target.value })}
                required
              />
            </div>

            <div className="form-group">
              <label>End Time</label>
              <input
                type="time"
                className="input"
                value={formData.scheduledEndTime}
                onChange={(e) => setFormData({ ...formData, scheduledEndTime: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="form-group">
            <label>Hours to Allocate</label>
            <input
              type="number"
              className="input"
              value={formData.hoursAllocated}
              onChange={(e) => setFormData({ ...formData, hoursAllocated: parseFloat(e.target.value) })}
              min="0.5"
              max="24"
              step="0.5"
            />
          </div>

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={scheduleMutation.isLoading}>
              {scheduleMutation.isLoading ? 'Scheduling...' : 'Schedule'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default SharedGoals;
