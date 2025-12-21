import Friendship from '../models/Friendship.model.js';
import User from '../models/User.model.js';
import DailyEntry from '../models/DailyEntry.model.js';
import Task from '../models/Task.model.js';
import { randomBytes } from 'crypto';
import { TASK_TYPES } from '../utils/constants.js';import { getCurrentDateInTimezone, DEFAULT_TIMEZONE } from '../utils/dateUtils.js';
// @desc    Send friend request
// @route   POST /api/friends/request/:userId
// @access  Private
const sendFriendRequest = async (req, res, next) => {
  try {
    const recipientId = req.params.userId;
    const requesterId = req.user._id;

    if (recipientId === requesterId.toString()) {
      return res.status(400).json({
        success: false,
        message: 'You cannot send a friend request to yourself'
      });
    }

    // Check if recipient exists
    const recipient = await User.findById(recipientId);
    if (!recipient) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Check for existing friendship
    const existing = await Friendship.findOne({
      $or: [
        { requester: requesterId, recipient: recipientId },
        { requester: recipientId, recipient: requesterId }
      ]
    });

    if (existing) {
      if (existing.status === 'accepted') {
        return res.status(400).json({
          success: false,
          message: 'You are already friends'
        });
      } else if (existing.status === 'pending') {
        return res.status(400).json({
          success: false,
          message: 'Friend request already sent'
        });
      } else if (existing.status === 'blocked') {
        return res.status(400).json({
          success: false,
          message: 'Cannot send friend request'
        });
      }
    }

    const friendship = await Friendship.create({
      requester: requesterId,
      recipient: recipientId,
      status: 'pending'
    });

    res.status(201).json({
      success: true,
      data: friendship
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Accept friend request
// @route   PUT /api/friends/accept/:friendshipId
// @access  Private
const acceptFriendRequest = async (req, res, next) => {
  try {
    const friendship = await Friendship.findById(req.params.friendshipId);

    if (!friendship) {
      return res.status(404).json({
        success: false,
        message: 'Friend request not found'
      });
    }

    if (friendship.recipient.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized'
      });
    }

    if (friendship.status !== 'pending') {
      return res.status(400).json({
        success: false,
        message: 'Friend request already responded to'
      });
    }

    friendship.status = 'accepted';
    friendship.respondedAt = Date.now();
    await friendship.save();

    res.status(200).json({
      success: true,
      data: friendship
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Reject friend request
// @route   PUT /api/friends/reject/:friendshipId
// @access  Private
const rejectFriendRequest = async (req, res, next) => {
  try {
    const friendship = await Friendship.findById(req.params.friendshipId);

    if (!friendship) {
      return res.status(404).json({
        success: false,
        message: 'Friend request not found'
      });
    }

    if (friendship.recipient.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized'
      });
    }

    await friendship.deleteOne();

    res.status(200).json({
      success: true,
      message: 'Friend request rejected'
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Unfriend a user
// @route   DELETE /api/friends/:friendshipId
// @access  Private
const unfriend = async (req, res, next) => {
  try {
    const friendship = await Friendship.findById(req.params.friendshipId);

    if (!friendship) {
      return res.status(404).json({
        success: false,
        message: 'Friendship not found'
      });
    }

    const userId = req.user._id.toString();
    if (friendship.requester.toString() !== userId && friendship.recipient.toString() !== userId) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized'
      });
    }

    await friendship.deleteOne();

    res.status(200).json({
      success: true,
      message: 'Friend removed'
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get friends list
// @route   GET /api/friends
// @access  Private
const getFriends = async (req, res, next) => {
  try {
    const friends = await Friendship.getFriendsList(req.user._id);

    res.status(200).json({
      success: true,
      data: friends
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get pending friend requests
// @route   GET /api/friends/requests
// @access  Private
const getFriendRequests = async (req, res, next) => {
  try {
    const requests = await Friendship.find({
      recipient: req.user._id,
      status: 'pending'
    }).populate('requester', 'name email').sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      data: requests
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Search users by name or email
// @route   GET /api/friends/search?q=query
// @access  Private
const searchUsers = async (req, res, next) => {
  try {
    const { q } = req.query;
    console.log(`[Search] Query: "${q}", Length: ${q?.length}`);

    if (!q || q.trim().length < 2) {
      console.log('[Search] Query too short, returning 400');
      return res.status(400).json({
        success: false,
        message: 'Search query must be at least 2 characters'
      });
    }

    const users = await User.find({
      _id: { $ne: req.user._id },
      $or: [
        { name: { $regex: q, $options: 'i' } },
        { email: { $regex: q, $options: 'i' } }
      ]
    }).select('name email').limit(20);

    // Check friendship status for each user
    const usersWithStatus = await Promise.all(users.map(async (user) => {
      const friendship = await Friendship.findOne({
        $or: [
          { requester: req.user._id, recipient: user._id },
          { requester: user._id, recipient: req.user._id }
        ]
      });

      return {
        _id: user._id,
        name: user.name,
        email: user.email,
        friendshipStatus: friendship ? friendship.status : 'none',
        friendshipId: friendship ? friendship._id : null,
        isRequester: friendship ? friendship.requester.toString() === req.user._id.toString() : false
      };
    }));

    res.status(200).json({
      success: true,
      data: usersWithStatus
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get friend profile with stats
// @route   GET /api/friends/profile/:userId
// @access  Private
const getFriendProfile = async (req, res, next) => {
  try {
    const friendId = req.params.userId;

    // Check if they are friends
    const areFriends = await Friendship.areFriends(req.user._id, friendId);
    if (!areFriends) {
      return res.status(403).json({
        success: false,
        message: 'You can only view profiles of your friends'
      });
    }

    const friend = await User.findById(friendId).select('name email createdAt');
    if (!friend) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Get stats
    const totalEntries = await DailyEntry.countDocuments({ userId: friendId });
    
    const scheduleTasks = await Task.find({ userId: friendId, taskType: TASK_TYPES.SCHEDULE, completed: true });
    const totalProductiveHours = scheduleTasks.reduce((sum, t) => sum + ((t.duration || 0) / 60), 0);
    
    const totalRevisions = await Task.countDocuments({ userId: friendId, taskType: TASK_TYPES.REVISION, completed: true });

    // Recent entries (last 7 days)
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const recentEntries = await DailyEntry.find({
      userId: friendId,
      date: { $gte: sevenDaysAgo }
    }).sort({ date: -1 }).limit(7);

    // Recent schedule tasks (last 7 days including today)
    const recentSchedules = await Task.find({
      userId: friendId,
      taskType: TASK_TYPES.SCHEDULE,
      date: { $gte: sevenDaysAgo }
    }).sort({ date: -1 }).limit(7);

    // Recent revisions (last 30 days)
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const recentRevisions = await Task.find({
      userId: friendId,
      taskType: TASK_TYPES.REVISION,
      createdAt: { $gte: thirtyDaysAgo }
    }).sort({ createdAt: -1 }).limit(10);

    res.status(200).json({
      success: true,
      data: {
        user: friend,
        stats: {
          totalEntries,
          totalProductiveHours: Math.round(totalProductiveHours * 10) / 10,
          totalRevisions,
          memberSince: friend.createdAt
        },
        recentEntries,
        recentSchedules,
        recentRevisions
      }
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get leaderboard
// @route   GET /api/friends/leaderboard
// @access  Private
const getLeaderboard = async (req, res, next) => {
  try {
    const friends = await Friendship.getFriendsList(req.user._id);
    const friendIds = friends.map(f => f.friendId);
    friendIds.push(req.user._id); // Include current user

    // Get stats for all friends
    const leaderboardData = await Promise.all(friendIds.map(async (userId) => {
      const user = await User.findById(userId).select('name email timezone');
      const totalEntries = await DailyEntry.countDocuments({ userId });
      
      const scheduleTasks = await Task.find({ userId, taskType: TASK_TYPES.SCHEDULE, completed: true });
      const totalProductiveHours = scheduleTasks.reduce((sum, t) => sum + ((t.duration || 0) / 60), 0);
      
      const totalRevisions = await Task.countDocuments({ userId, taskType: TASK_TYPES.REVISION, completed: true });

      // Calculate current streak
      const entries = await DailyEntry.find({ userId }).sort({ date: -1 });
      let streak = 0;
      
      const timezone = user.timezone || DEFAULT_TIMEZONE;
      const todayStr = getCurrentDateInTimezone(timezone);
      const todayDate = new Date(todayStr + 'T00:00:00Z');

      for (const entry of entries) {
        const entryDate = new Date(entry.date + 'T00:00:00Z');
        const daysDiff = Math.floor((todayDate - entryDate) / (1000 * 60 * 60 * 24));
        
        if (daysDiff === streak) {
          streak++;
        } else {
          break;
        }
      }

      return {
        userId: user._id,
        name: user.name,
        email: user.email,
        totalEntries,
        totalProductiveHours: Math.round(totalProductiveHours * 10) / 10,
        totalRevisions,
        streak,
        isCurrentUser: userId.toString() === req.user._id.toString()
      };
    }));

    // Sort by total entries (can be changed to any metric)
    leaderboardData.sort((a, b) => b.totalEntries - a.totalEntries);

    res.status(200).json({
      success: true,
      data: leaderboardData
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Send friend invitation via email
// @route   POST /api/friends/invite
// @access  Private
const sendFriendInvite = async (req, res, next) => {
  try {
    const { email } = req.body;
    const requesterId = req.user._id;

    // Validate email
    if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address'
      });
    }

    // Check if user is trying to invite themselves
    if (email.toLowerCase() === req.user.email.toLowerCase()) {
      return res.status(400).json({
        success: false,
        message: 'You cannot invite yourself'
      });
    }

    // Check if email is already registered
    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'This user is already registered. Search for them in Add Friends instead!'
      });
    }

    // Send invitation email
    const { sendFriendInvitationEmail } = await import('../services/email.service.js');
    const invitationToken = randomBytes(32).toString('hex');
    
    try {
      await sendFriendInvitationEmail({
        email,
        invitedBy: req.user.name,
        invitedByEmail: req.user.email,
        invitationToken,
        invitationUrl: `${process.env.FRONTEND_URL}/signup?invitation=${invitationToken}`
      });
    } catch (emailError) {
      console.error('Failed to send invitation email:', emailError);
      return res.status(500).json({
        success: false,
        message: 'Failed to send invitation email. Please try again later.'
      });
    }

    res.status(200).json({
      success: true,
      message: `Invitation sent to ${email}!`,
      data: {
        invitedEmail: email,
        invitedBy: req.user.name
      }
    });
  } catch (error) {
    next(error);
  }
};

export {
  sendFriendRequest,
  acceptFriendRequest,
  rejectFriendRequest,
  unfriend,
  getFriends,
  getFriendRequests,
  searchUsers,
  getFriendProfile,
  getLeaderboard,
  sendFriendInvite
};
