# TriLog Backend Architecture Analysis

## Executive Summary
TriLog has **systemic data consistency issues** rooted in:
1. **Duplicate task representations** (schedule + shared-goal tasks for the same logical item)
2. **Distributed state management** (completion/sync logic scattered across multiple controllers)
3. **Lossy data denormalization** (copied data not staying in sync)
4. **Event-agnostic booleans** (completion is a boolean, not an auditable event)
5. **Missing source of truth** (which task state is authoritative?)

---

## Root Causes

### 🔴 Problem 1: Duplicate Task Records (Shared Goals)

**Current Flow:**
```
User adds shared goal to schedule
    ↓
scheduleSharedGoal() creates Task (taskType: 'shared-goal')
    ↓
Frontend also creates Task (taskType: 'schedule')
    ↓
TWO separate documents exist with different IDs
```

**Issues:**
- Schedule task and shared-goal task have different IDs but represent the same logical activity
- When user updates schedule task (time, completion), shared-goal task is ignored
- When checking completion streaks, code queries shared-goal task but user sees schedule task
- Deleting one doesn't delete the other (though fix was added)
- Both have `completed` field that can diverge

**Example Data Mismatch:**
```
// Schedule task (what user sees in Schedule page)
Task {
  _id: 111,
  taskType: 'schedule',
  name: 'Learn TypeScript',
  completed: true,
  completedAt: 2025-12-21T14:00:00Z,
  sharedGoalData: { sharedGoalScheduleId: 222 }
}

// Shared-goal task (what streak logic sees)
Task {
  _id: 222,
  taskType: 'shared-goal',
  name: 'Learn TypeScript',
  completed: false,  // ❌ OUT OF SYNC!
  completedAt: null,
  sharedGoalData: { goalId: goal123 }
}
```

**Why It's Broken:**
- Streak calculation queries shared-goal task → sees `completed: false` → doesn't increment streak
- But user sees their schedule task marked complete in the UI
- They wonder why streak didn't increase

---

### 🔴 Problem 2: Revision Tasks Become Stale

**Current Flow:**
```
User creates entry with thingsToRevise = ["Learn React", "Practice testing"]
    ↓
scheduleRevisions() creates 6 Task documents (3 intervals × 2 items)
    ↓
Each revision task stores COPIED text: "Revision: Learn React"
    ↓
User edits entry, changes "Learn React" → "Master React"
    ↓
updateEntry() tries to update all related revision tasks...
    ↓
But some revision tasks are already completed → not updated
    ↓
Some revision tasks are displayed in Revisions page → stale text
```

**Issues:**
- Revision text is **copied** from DailyEntry.thingsToRevise into Task.revisionData.originalText
- When entry changes, code tries to update pending tasks (see entry.controller.js line 253)
- **Completed revision tasks are skipped** (`completed: false` filter on line 258)
- Revision page shows old text for completed items
- User can't tell what they originally wrote vs what's been updated

**Current Update Logic (Fragile):**
```javascript
await Task.updateMany(
  {
    taskType: 'revision',
    'revisionData.entryId': entry._id,
    'revisionData.revisionItemId': item.id,
    completed: false  // ❌ Skips completed revisions
  },
  {
    $set: {
      name: `Revision: ${item.text...}`,
      'revisionData.originalText': item.text  // ❌ Denormalized
    }
  }
);
```

---

### 🔴 Problem 3: Completion Logic Scattered Everywhere

**Where completion is handled:**
1. `task.controller.js` - `toggleTaskCompletion()` (core logic)
2. `task.controller.js` - Lines 256-387 (shared-goal completion + streak updates)
3. `sharedGoal.controller.js` - `markScheduleComplete()` (another completion endpoint)
4. `entry.controller.js` - Line 258 (filters out completed revision tasks)
5. Frontend - Multiple mutation endpoints that each call different backend handlers

**Issues:**
- No single source of truth for "what happens when a task completes"
- Each controller has different logic for the same operation
- Streak logic only in `toggleTaskCompletion()` → if other endpoints complete tasks, no streak update
- Shared goal status calculation duplicated in multiple places
- Leads to inconsistent outcomes (sometimes streak updates, sometimes doesn't)

**Example: Completing a Shared Goal Task**
```javascript
// Path 1: Via Schedule page
PATCH /tasks/:id/toggle
  → toggleTaskCompletion()
  → Updates shared-goal task sync
  → Updates streaks
  → Marks shared goal as completed

// Path 2: Via SharedGoals page  
PATCH /shared-goals/schedule/:scheduleId/complete
  → markScheduleComplete()
  → Updates streaks
  → Marks shared goal as completed
  → But doesn't update the schedule task!

// Result: Users who complete via different pages get different behavior
```

---

### 🔴 Problem 4: Lossy Denormalization Without Change Tracking

**Denormalized fields that go stale:**
- `sharedGoalData.goalName` (copied from SharedGoal.goalName)
- `sharedGoalData.description` (copied from SharedGoal.description)
- `sharedGoalData.participants` (copied from SharedGoal.participants)
- `revisionData.originalText` (copied from DailyEntry.thingsToRevise)

**Why this is problematic:**
- These fields are copied into Task for convenience (avoid N+1 queries)
- But when source data changes, copies don't update automatically
- Mongoose doesn't have built-in change tracking across collections
- Code tries to patch updates manually → incomplete, buggy

**Queries depend on both:**
```javascript
// Dashboard checks completion
Task.find({ taskType: 'shared-goal', completed: true })

// Then loops and checks
task.sharedGoalData.goalName  // ❌ Old name if goal was renamed

// Friendship streak calculation
Task.findOne({
  taskType: TASK_TYPES.SHARED_GOAL,
  'sharedGoalData.goalId': sharedGoal._id,
  completed: true
})
// What if sharedGoalData changed but goalId didn't?
```

---

### 🔴 Problem 5: Completion as Boolean, Not Event

**Current Model:**
```javascript
completed: {
  type: Boolean,
  default: false
},
completedAt: {
  type: Date,
  default: null
}
```

**Issues:**
- Can't tell if task was actually done or just marked complete by accident
- Can't replay completion history
- Can't detect "completed then uncompleted" pattern for UI analytics
- Undoing completion clears everything, losing audit trail
- Streaks should be based on COMPLETED_DATE, not just current state

**Example Bug:**
```javascript
// User A completes task on Dec 21
Task.updateOne({ _id: taskA }, { completed: true, completedAt: Dec-21 })

// Both User A and B now see streak at 1 day
// User A panics, uncompletes the task
Task.updateOne({ _id: taskA }, { completed: false, completedAt: null })

// Now streak logic sees: both NOT completed
// Streak resets to 0, even though work was done and witnessed

// If completion was an event, we could recover the streak
```

---

### 🔴 Problem 6: No Cascade Deletions

**Current:**
```javascript
// Schedule page deletes schedule task
DELETE /tasks/:id
  → Deletes Task 111 (schedule)
  → May or may not delete Task 222 (shared-goal) depending on fix

// But nothing prevents orphaned tasks or data
```

**Issues:**
- Deleting entry doesn't clean up all revision tasks (see entry.controller.js line 290+)
- Deleting shared goal doesn't cascade to tasks
- Dashboard might query for shared-goal tasks that point to deleted goals
- Orphaned data accumulates over time

---

## Current Query Patterns (Multiple Pages)

### Dashboard
```javascript
// Gets today's tasks (all types)
GET /tasks?date=2025-12-21
```

### Schedule
```javascript
// Gets all tasks for a date
GET /tasks?date=2025-12-21&type=schedule|revision|shared-goal
```

### Calendar
```javascript
// Gets all tasks for the month (actually just dumps 1000 tasks)
GET /tasks?limit=1000
```

### SharedGoals
```javascript
// Gets today's tasks
GET /tasks?date=2025-12-21
```

### Revisions
```javascript
// Gets pending revisions with pagination
GET /tasks?type=revision&limit=10&page=1&status=pending
```

**Issue:** Each page uses different filtering logic, different cache keys (queryKey), no coordinated invalidation.

---

## Data Flow Issues

### Issue 1: Update Propagation
```
User edits shared goal metadata (name, description)
    ↓
PUT /shared-goals/:id
    ↓
SharedGoal document updates
    ↓
Task.sharedGoalData still has old copies
    ↓
Dashboard shows old data
    ↓
Frontend cache invalidates, but data is already stale
```

### Issue 2: Completion Atomicity
```
User completes shared-goal task on Schedule page
    ↓
PATCH /tasks/:id/toggle
    ↓
Updates Task 111 (schedule)
    ↓
Updates Task 222 (shared-goal) sync
    ✓ Both updated
    ↓
Streak calculation queries for shared-goal completion
    ✓ Found
    ↓
BUT: If Task 222 save fails, Task 111 is already saved
    ✗ Out of sync with no way to recover
```

### Issue 3: Cascade on Soft Delete
```
User deletes entry
    ↓
DELETE /entries/:id
    ↓
Code tries to delete revision tasks
    ↓
But if deletion fails, entry is already gone
    ✗ Revision tasks orphaned
    ✗ Running tasks point to deleted entry
```

---

## Architecture Anti-Patterns

| Anti-Pattern | Location | Impact |
|---|---|---|
| **Dual Records** | scheduleSharedGoal + schedule task | Sync hell, consistency issues |
| **Denormalized Copies** | sharedGoalData.*, revisionData.originalText | Stale data, update complexity |
| **Scattered Logic** | Completion in 3+ places | Inconsistent behavior |
| **Boolean State** | completed: boolean | No audit trail, undo problems |
| **Conditional Updates** | "Only update if not completed" | Silent data loss |
| **No Transactions** | Multi-step operations | Partial failures |
| **Filtered Queries** | "Get all tasks" then filter in code | Pagination breaks, N+1 at scale |
| **Manual Sync** | "Update task, then sync to shared-goal" | Easy to forget, race conditions |

---

## Why Standard Fixes Don't Work

### ❌ "Just add a sync field"
- Already tried: sharedGoalScheduleId added to link records
- Doesn't help because logic still scattered

### ❌ "Refactor completion to one place"
- Can't remove endpoints without breaking frontend
- Different pages expect different response formats

### ❌ "Use frontend state management"
- Task data is shared across 5+ pages
- Would need complex cache synchronization
- Backend is still the source of truth

### ❌ "Add more indexes"
- Problem isn't query speed, it's data consistency
- Queries don't help with sync

---

## Safe, Incremental Fixes (Priority Order)

### Fix 1: Eliminate Dual Records (CRITICAL)
**Problem:** Schedule + shared-goal task duality

**Solution:** Single Task record with references to both contexts
```javascript
// NEW: Single task record with multiple contexts
Task {
  _id: 111,
  userId: user1,
  date: 2025-12-21,
  
  // Core fields
  name: 'Learn TypeScript',
  completed: false,
  completedAt: null,
  
  // Context 1: Personal schedule
  scheduleContext: {
    startTime: '09:00',
    endTime: '10:00',
    priority: 'high',
    color: '#3b82f6'
  },
  
  // Context 2: Shared goal
  sharedGoalContext: {
    goalId: goal123,
    goalName: 'Learn TypeScript',  // Still denormalized for display
    targetHours: 1
  },
  
  // Type determines which context is active
  taskType: 'schedule'  // Could also be 'revision'
}
```

**Benefits:**
- No more syncing between two records
- Completion is atomic (one document)
- Easier to track in queries
- Backward compatible if done carefully

### Fix 2: Replace Denormalization with References
**Problem:** goalName, description, originalText copied and go stale

**Solution:** Only store IDs, query joins at read time
```javascript
// Remove these:
sharedGoalData: {
  goalName: String,           // ❌ Remove
  description: String,        // ❌ Remove
  participants: [...]         // ❌ Remove
}

// Keep only references:
sharedGoalData: {
  goalId: ObjectId,          // ✓ Keep
  // Everything else fetches via populate()
}

// In queries:
Task.find(...)
  .populate('sharedGoalData.goalId', 'goalName description')
```

**Tradeoff:**
- Extra queries (but .populate() is optimized)
- Data always fresh
- No sync needed

### Fix 3: Centralize Completion Logic
**Problem:** Completion logic in 3+ places

**Solution:** Single `completeTask()` service function
```javascript
// New: backend/services/task-completion.service.js
export const completeTask = async (taskId, userId, options = {}) => {
  const task = await Task.findOne({ _id: taskId, userId });
  
  task.completed = true;
  task.completedAt = new Date();
  
  // Revision: update status
  if (task.taskType === TASK_TYPES.REVISION) {
    task.revisionData.status = REVISION_STATUS.COMPLETED;
  }
  
  // Shared goal: update hours, streaks, goal status
  if (task.taskType === TASK_TYPES.SHARED_GOAL) {
    await updateSharedGoalProgress(task);
    await updateFriendshipStreaks(task);
  }
  
  await task.save();
  return task;
};

// All endpoints call this ONE function:
// PATCH /tasks/:id/toggle
// PATCH /shared-goals/schedule/:id/complete
// etc.
```

### Fix 4: Make Completion Auditable
**Problem:** Can't undo or audit completion

**Solution:** Add completion events
```javascript
Task {
  completed: false,  // Current state
  completedAt: null,
  
  // NEW: Track all completions
  completionHistory: [
    {
      completedAt: 2025-12-21T14:00:00Z,
      completedBy: userId,
      notes: 'Finished at 2pm',
      uncompletedAt: null  // If later reverted
    },
    {
      completedAt: 2025-12-20T10:30:00Z,
      completedBy: userId,
      uncompletedAt: 2025-12-20T15:00:00Z  // Was undone
    }
  ]
}
```

**Benefits:**
- Streaks can be calculated from history
- Can see undo/redo patterns
- Audit trail for accountability

### Fix 5: Cascade Deletions
**Problem:** Orphaned tasks after deletes

**Solution:** Mongoose middleware
```javascript
// entry.controller.js - before delete
entrySchema.pre('deleteOne', async function() {
  await Task.deleteMany({
    'revisionData.entryId': this._id
  });
});

// sharedGoal.controller.js - before delete
sharedGoalSchema.pre('deleteOne', async function() {
  await Task.deleteMany({
    'sharedGoalData.goalId': this._id
  });
});
```

### Fix 6: Unified Query Endpoint
**Problem:** Different pages use different queries

**Solution:** Single normalized endpoint
```javascript
// Current mess:
GET /tasks?date=2025-12-21
GET /tasks?type=revision
GET /tasks?limit=1000
GET /shared-goals/:id/schedules

// New unified:
GET /api/tasks/unified?filters[date]=2025-12-21&filters[status]=pending&include[]=sharedGoals
  ↓
  Returns all tasks with consistent structure across pages
  ↓
  Frontend cache key is simpler: queryKey: ['tasks', filters]
```

---

## Implementation Roadmap (Safe, No Breaking Changes)

### Phase 1: Sync & Reference Fixes (Week 1)
1. ✅ Already done: Add sync when updating schedule task → shared-goal task (you just fixed this)
2. Update revision.service to populate() instead of storing copies
3. Add cascade delete middleware to SharedGoal and DailyEntry

### Phase 2: Deduplicate Records (Week 2-3)
1. Create new Task schema with scheduleContext + sharedGoalContext
2. Migrate old data (schedule + shared-goal pairs → single records)
3. Update API endpoints to work with new schema
4. Verify no breaking changes for frontend

### Phase 3: Centralize Completion Logic (Week 3-4)
1. Extract completeTask() service
2. All completion endpoints call it
3. Add tests for streak calculation

### Phase 4: Event Audit Trail (Week 4-5)
1. Add completionHistory to Task schema
2. Update completeTask() to append events
3. Update streak logic to use history instead of boolean

---

## Why You're Seeing Bugs

### Scenario: "My streak didn't update"
```
1. User completes schedule task → Updates both Task 111 & 222 ✓
2. Streak calc queries Task 222 → FOUND ✓
3. But Task 222 hasn't fully persisted or friendship.save() failed
4. Or User moved to a different page before sync finished
5. Frontend re-fetches, sees schedule task completed
6. But friendship document wasn't updated (async race)
```

### Scenario: "I see stale revision text"
```
1. Revision task created with originalText = "Learn React"
2. User edits entry → "Master React"
3. Update code filters completed revisions → Skips mine (I completed it earlier)
4. Pending revision for same item gets updated, but mine doesn't
5. I see old text in history
```

### Scenario: "Deleting a task left garbage"
```
1. Deleted schedule task → Deletes shared-goal task ✓
2. But Task controller didn't cascade delete other references
3. Friendship document still points to deleted goal
4. Calendar page tries to render it → 404 or stale data
```

---

## Metrics to Track Post-Fix

- Task completion consistency (schedule ↔ shared-goal match rate)
- Streak calculation accuracy (completed count vs streak count)
- Orphaned task count (tasks with missing references)
- Revision staleness (time delta between entry update and displayed text)
- Query performance (time to fetch tasks across all pages)

