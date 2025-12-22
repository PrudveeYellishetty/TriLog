# TriLog - Immediate Action Plan (Safe Fixes)

## Current State
- You've already added sync between schedule and shared-goal tasks ✓
- But architecture still has 5 more critical issues

## Next Immediate Fixes (In Order)

---

## FIX #1: Cascade Deletions (HIGH PRIORITY, LOW RISK)

### Why Now
- Prevents orphaned data
- Simple to implement
- Non-breaking chang

### Changes Needed

#### File: `backend/models/SharedGoal.model.js`
```javascript
// Add middleware at the end, before `export const SharedGoal`

sharedGoalSchema.pre('deleteOne', async function(next) {
  try {
    // Delete all task records linked to this goal
    await mongoose.model('Task').deleteMany({
      'sharedGoalData.goalId': this._id
    });
    next();
  } catch (error) {
    next(error);
  }
});

sharedGoalSchema.pre('findOneAndDelete', async function(next) {
  try {
    const goal = await this.model.findOne(this.getFilter());
    if (goal) {
      await mongoose.model('Task').deleteMany({
        'sharedGoalData.goalId': goal._id
      });
    }
    next();
  } catch (error) {
    next(error);
  }
});
```

#### File: `backend/models/DailyEntry.model.js`
```javascript
// Add middleware at the end, before `export const DailyEntry`

dailyEntrySchema.pre('deleteOne', async function(next) {
  try {
    // Delete all revision tasks linked to this entry
    await mongoose.model('Task').deleteMany({
      'revisionData.entryId': this._id
    });
    next();
  } catch (error) {
    next(error);
  }
});

dailyEntrySchema.pre('findOneAndDelete', async function(next) {
  try {
    const entry = await this.model.findOne(this.getFilter());
    if (entry) {
      await mongoose.model('Task').deleteMany({
        'revisionData.entryId': entry._id
      });
    }
    next();
  } catch (error) {
    next(error);
  }
});
```

### Impact
- ✓ No breaking changes
- ✓ Automatically cleans up orphaned tasks
- ✓ Prevents stale data in dashboard/calendar

---

## FIX #2: Prevent Stale Revision Text (MEDIUM PRIORITY, MEDIUM RISK)

### Why Now
- Currently skips updating completed revision tasks
- This logic is backwards - completed tasks should retain original text
- Pending tasks text should always be fresh

### Current Problem (entry.controller.js, line 253)
```javascript
// WRONG: Only updates pending revisions
await Task.updateMany(
  {
    taskType: 'revision',
    'revisionData.entryId': entry._id,
    'revisionData.revisionItemId': item.id,
    completed: false  // ❌ Skips completed
  },
  {
    $set: {
      name: `Revision: ${item.text...}`,
      'revisionData.originalText': item.text  // ❌ Stale
    }
  }
);
```

### What We Should Do Instead

**Option A: Update ALL revision tasks (Recommended)**
```javascript
// Update ALL revision tasks regardless of completion status
await Task.updateMany(
  {
    taskType: 'revision',
    'revisionData.entryId': entry._id,
    'revisionData.revisionItemId': item.id
    // Remove completed: false filter
  },
  {
    $set: {
      name: `Revision: ${item.text.substring(0, 50)}${item.text.length > 50 ? '...' : ''}`,
      'revisionData.originalText': item.text
    }
  }
);
```

**Rationale:**
- Revision text is supposed to reflect current understanding
- User changed the text, so all revisions of that item should show new text
- If they change it back, revisions should reflect that too
- This is NOT the same as marking them incomplete

### File: `backend/controllers/entry.controller.js`

Change around line 253-270:

```javascript
// OLD: For each existing item, try to update if not completed
// for (const item of existingItems) {
//   const originalItem = entry.thingsToRevise.find(i => i.id === item.id);
//   try {
//      await Task.updateMany({
//        taskType: 'revision',
//        'revisionData.entryId': entry._id,
//        'revisionData.revisionItemId': item.id,
//        completed: false  // ❌ Wrong
//      },
//      ...

// NEW: Update ALL revisions for items that changed
const revisedItems = processedItems.filter(item => {
  const originalItem = existingIds.has(item.id);
  return originalItem;
});

for (const item of revisedItems) {
  try {
    await Task.updateMany(
      {
        taskType: 'revision',
        'revisionData.entryId': entry._id,
        'revisionData.revisionItemId': item.id
        // No completed filter - update all
      },
      {
        $set: {
          name: `Revision: ${item.text.substring(0, 50)}${item.text.length > 50 ? '...' : ''}`,
          'revisionData.originalText': item.text
        }
      }
    );
  } catch (updateError) {
    console.error(`Failed to update revision text for item ${item.id}:`, updateError);
  }
}
```

### Impact
- ✓ Revision text always matches current entry
- ✓ Completed revisions show accurate source material
- ✓ User sees what they intended to remember
- ⚠️ Completed revisions will show updated text (intentional)

---

## FIX #3: Single Completion Endpoint (MEDIUM PRIORITY, MEDIUM RISK)

### Why Now
- Completion logic is in 3 different places
- Impossible to ensure consistency
- Frontend has to know which endpoint to use

### Current Chaos

```
// Location 1: task.controller.js toggleTaskCompletion()
PATCH /tasks/:id/toggle
  ↓
  Handles: Schedule, Revision, Shared-goal
  Updates: completedAt, revisionData.status, SharedGoal.currentHours, Friendship streaks
  ✓ Correct behavior

// Location 2: sharedGoal.controller.js markScheduleComplete()
PATCH /shared-goals/schedule/:scheduleId/complete
  ↓
  Handles: Only shared-goal tasks
  Updates: completedAt, SharedGoal.currentHours, Friendship streaks
  ⚠️ Doesn't update linked schedule task
  ⚠️ Uses req.user.id instead of req.user._id (inconsistency!)

// Location 3: entry.controller.js updateEntry()
PUT /api/entries/:id
  ↓
  Doesn't complete tasks, but filters out completed revisions
  ⚠️ Hides completed revisions
```

### Solution: Consolidate Endpoints

**Step 1:** Keep only one endpoint
```javascript
// backend/routes/task.routes.js

// ✓ KEEP THIS
router.patch('/:id/toggle', toggleTaskCompletion);

// ✗ DEPRECATE THIS (but keep for backward compat)
// router.patch('/shared-goals/schedule/:scheduleId/complete', ...)
// Just redirect to toggle endpoint
```

**Step 2:** Update sharedGoal.controller.js to use task endpoint
```javascript
// OLD: sharedGoal.controller.js markScheduleComplete()
export const markScheduleComplete = async (req, res, next) => {
  // ... complex logic ...
}

// NEW: Redirect to task endpoint
export const markScheduleComplete = async (req, res, next) => {
  // For backward compatibility, redirect to task toggle
  try {
    // Get the schedule task from sharedGoalScheduleId
    const sharedGoalTask = await Task.findById(req.params.scheduleId);
    
    if (!sharedGoalTask) {
      return res.status(404).json({
        success: false,
        message: 'Task not found'
      });
    }
    
    // Find the linked schedule task
    const scheduleTask = await Task.findOne({
      sharedGoalData: { sharedGoalScheduleId: req.params.scheduleId }
    });
    
    if (scheduleTask) {
      // Toggle the schedule task (which will sync to shared-goal)
      return toggleTaskCompletion(
        { ...req, params: { id: scheduleTask._id } },
        res,
        next
      );
    } else {
      // If no schedule task, toggle the shared-goal task directly
      return toggleTaskCompletion(
        { ...req, params: { id: sharedGoalTask._id } },
        res,
        next
      );
    }
  } catch (error) {
    next(error);
  }
};
```

### Impact
- ✓ Single source of truth for completion logic
- ✓ All completion paths use same code
- ✓ No behavior divergence
- ✓ Backward compatible (old endpoint still works)
- ⚠️ Requires frontend testing (but no frontend changes needed)

---

## FIX #4: Fix req.user Inconsistency (QUICK WIN)

### Why Now
- Some controllers use req.user.id, others use req.user._id
- Causes subtle bugs in comparisons

### Files to Fix

#### backend/controllers/sharedGoal.controller.js
```javascript
// Line 22: Change
// requester: req.user.id
// to
requester: req.user._id

// Line 45: Change
// createdBy: req.user.id
// to
createdBy: req.user._id

// Line 248: Change  
// 'participants.userId': req.user.id
// to
'participants.userId': req.user._id

// ... search for all req.user.id and replace with req.user._id
```

#### backend/controllers/friend.controller.js
```javascript
// Search for req.user.id and replace with req.user._id
```

### Impact
- ✓ Consistent user identification
- ✓ Prevents subtle query mismatches
- ✓ No breaking changes

---

## FIX #5: Transactional Completion (LOW PRIORITY FOR NOW)

### Why Later
- More complex
- Requires MongoDB sessions
- Only needed if failures increase

### Concept
```javascript
// Use MongoDB transactions to ensure atomicity

export const completeTask = async (taskId, userId) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  
  try {
    // Update task
    const task = await Task.findOneAndUpdate(
      { _id: taskId, userId },
      { completed: true, completedAt: new Date() },
      { session, new: true }
    );
    
    // Update shared goal
    if (task.sharedGoalData?.goalId) {
      await SharedGoal.findByIdAndUpdate(
        task.sharedGoalData.goalId,
        { $inc: { currentHours: 1 } },
        { session }
      );
    }
    
    // Update friendship
    if (task.taskType === 'shared-goal') {
      await Friendship.findOneAndUpdate(
        { ... },
        { $inc: { currentStreak: 1 } },
        { session }
      );
    }
    
    await session.commitTransaction();
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};
```

---

## Testing Checklist After Fixes

### Test Fix #1: Cascade Deletions
- [ ] Delete entry → All revision tasks gone
- [ ] Delete shared goal → All task records gone
- [ ] Calendar page shows no orphaned entries

### Test Fix #2: Stale Revision Text
- [ ] Edit entry, update revision text
- [ ] Check Revisions page → Shows new text
- [ ] Complete a revision, edit entry
- [ ] Check revision history → Shows updated text

### Test Fix #3: Single Completion Endpoint
- [ ] Complete schedule task → Streak updates
- [ ] Complete via old /shared-goals endpoint → Still works
- [ ] Toggle schedule task → Shared-goal task stays in sync
- [ ] Check dashboard → Both show completed

### Test Fix #4: User ID Consistency
- [ ] Share goal with friend → Works
- [ ] Accept/reject friendship → Works
- [ ] View friend profile → Works

---

## Rollout Strategy

1. **Phase 1** (Today): Fixes #1, #4 (low-risk)
2. **Phase 2** (Tomorrow): Fix #2 (medium-risk, well-tested)
3. **Phase 3** (Next week): Fix #3 (requires coordination)
4. **Phase 4** (Future): Fix #5 (performance optimization)

Each phase:
- Branch out (`git checkout -b fix/ISSUE-NAME`)
- Implement changes
- Run tests locally
- Commit with clear message
- Merge to main

---

## Why This Approach Works

✓ **No breaking changes** - All changes backward compatible
✓ **Incremental** - Can test one fix at a time
✓ **Focused** - Each fix solves one problem
✓ **Safe** - No schema migrations or data loss
✓ **Measurable** - Can verify each fix works

