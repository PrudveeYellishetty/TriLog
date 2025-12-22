# TriLog Data Flow & Architecture Diagrams

## Current Problem: Dual Task Records

```
┌─────────────────────────────────────────────────────────────┐
│                  USER ACTION                                │
│         "Add TypeScript to schedule with friend"            │
└─────────────────────────────────────────────────────────────┘
                            │
                    ┌───────┴────────┐
                    ▼                ▼
        ┌──────────────────┐  ┌──────────────────┐
        │ scheduleSharedGoal│  │ POST /tasks      │
        │  (backend)       │  │ (frontend call)  │
        └────────┬─────────┘  └────────┬─────────┘
                 │                      │
                 ▼                      ▼
        ┌──────────────────┐  ┌──────────────────┐
        │ Task Document    │  │ Task Document    │
        │  taskType:       │  │  taskType:       │
        │  "shared-goal"   │  │  "schedule"      │
        │  _id: 222        │  │  _id: 111        │
        │  completed: ?    │  │  completed: ?    │
        │                  │  │  sharedGoalData: │
        │                  │  │    {             │
        │                  │  │     sharedGoal   │
        │                  │  │     ScheduleId:  │
        │                  │  │     222          │
        │                  │  │    }             │
        └────────┬─────────┘  └────────┬─────────┘
                 │                      │
                 │ ❌ PROBLEM START    │
                 │                      │
                 ▼                      ▼
            User marks complete    User marks complete
            via Shared Goals page  via Schedule page
                 │                      │
                 ▼                      ▼
            PATCH /shared-goals/    PATCH /tasks/111/
            schedule/222/complete   toggle
                 │                      │
                 ├─► 222.completed=true ├─► 111.completed=true
                 │   222.sync→111?      │   111.sync→222? (via our fix)
                 │   Check streak       │   Check streak
                 │   (might work)       │   (might work)
                 │                      │
                 └──────────┬───────────┘
                            │
                    ┌───────▼────────┐
                    │ OUTCOMES:      │
                    │ ✓ Both done?   │
                    │ ✓ Streak +1?   │
                    │ ✗ Data in sync?│
                    └────────────────┘

  REALITY: Sometimes sync works, sometimes one path misses the other
```

---

## Current Completion Logic (Chaos Map)

```
                    ┌─ COMPLETE TASK ─┐
                    │                  │
                    ▼                  ▼
        Path A: task.controller.js   Path B: sharedGoal.controller.js
        PATCH /tasks/:id/toggle      PATCH /shared-goals/schedule/:id/complete
               │                             │
               ├─ Get task                   ├─ Get task
               ├─ task.completed = true      ├─ schedule.completed = true
               ├─ If REVISION:               ├─ If SHARED_GOAL:
               │  └─ Update revisionData.status  └─ Update SharedGoal.currentHours
               ├─ If SHARED_GOAL:            ├─ Check goal completion
               │  ├─ Update SharedGoal.currentHours  ├─ Update Friendship streaks
               │  ├─ Check goal completion   └─ MISSING: Doesn't sync to schedule!
               │  ├─ Update Friendship streaks
               │  └─ Sync to schedule task (our fix)
               └─ Save task
                    │
                    └─► May or may not update streaks
                    └─► May or may not sync linked record
                    └─► Response format differs
                    └─► Side effects differ

  KEY ISSUE: Same logical operation has different outcomes depending on which path is taken!
```

---

## Revision Task Lifecycle (Current)

```
┌──────────────────┐
│  User creates    │
│  entry with      │
│  "Learn React"   │
└────────┬─────────┘
         │
         ▼
┌──────────────────────────────────────────┐
│ scheduleRevisions() creates Tasks:       │
│ • Day 1: completedAt=null, status=pending
│ • Day 3: completedAt=null, status=pending
│ • Day 7: completedAt=null, status=pending
│ All have: originalText = "Learn React"   │
└────────┬─────────────────────────────────┘
         │
         ▼ (1 day later)
┌──────────────────────────────────────────┐
│ Day 1 revision shown in Revisions page   │
│ User reviews and clicks "I remember this"│
└────────┬─────────────────────────────────┘
         │
         ▼
┌──────────────────────────────────────────┐
│ PATCH /tasks/123/toggle                  │
│ → Day 1 task: completed=true ✓           │
│ → Day 1 task: status=COMPLETED ✓         │
└────────┬─────────────────────────────────┘
         │
         ▼ (Same day, user edits entry)
┌──────────────────────────────────────────┐
│ PUT /entries/456                         │
│ Edit: "Learn React" → "Master React"     │
└────────┬─────────────────────────────────┘
         │
         ▼
┌──────────────────────────────────────────────────────────┐
│ updateEntry() tries to update revision tasks:           │
│                                                          │
│ Task.updateMany({                                       │
│   entryId: 456,                                         │
│   completed: false  ◄── ❌ SKIPS Day 1 (completed=true)│
│ })                                                      │
│                                                          │
│ Result:                                                 │
│ • Day 3 revision: ✓ Updated to "Master React"         │
│ • Day 7 revision: ✓ Updated to "Master React"         │
│ • Day 1 revision: ✗ Still says "Learn React"          │
└────────┬─────────────────────────────────────────────────┘
         │
         ▼ (Frontend re-fetches)
┌──────────────────────────────────────────────────────────┐
│ Revisions page shows:                                   │
│ Day 1 revision: "Revision: Learn React" (old, completed)
│ Day 3 revision: "Revision: Master React" (new, pending) │
│ Day 7 revision: "Revision: Master React" (new, pending) │
│                                                          │
│ ❌ User confused: Why do Day 3 and 7 show new text      │
│    but Day 1 shows old? Did I change my mind?           │
└────────────────────────────────────────────────────────────┘
```

---

## Data Denormalization Problem

```
┌─────────────────────┐
│  DailyEntry Doc     │
├─────────────────────┤
│ _id: entry123       │
│ goalName: "Focused" │
│ description: "..."  │
└──────────┬──────────┘
           │ When entry is created
           │ All fields COPIED to Task
           ▼
┌─────────────────────────────────────────────────────────┐
│  Task Doc (Shared Goal)                                 │
├─────────────────────────────────────────────────────────┤
│ _id: task222                                            │
│ sharedGoalData: {                                       │
│   goalId: entry123                                      │
│   goalName: "Focused"  ◄── COPY #1                      │
│   description: "..."   ◄── COPY #2                      │
│   participants: [...]  ◄── COPY #3                      │
│ }                                                       │
└──────────┬─────────────────────────────────────────────┘
           │
           ├─► Dashboard reads this
           ├─► Calendar uses this
           ├─► Revisions displays this
           └─► SharedGoals page shows this
               │
               ▼ (2 weeks later, goal is renamed)
┌─────────────────────┐
│  SharedGoal Doc     │
├─────────────────────┤
│ _id: goal123        │
│ goalName:           │
│  "Learn Focused Dev" ◄── UPDATED
│ description: "..."  │
└──────────┬──────────┘
           │
           │ Update code tries to sync
           │ (but only if task is not completed)
           ▼
           ❌ MISMATCH CREATED
           
           DailyEntry: goalName = "Learn Focused Dev" ✓
           Task.sharedGoalData: goalName = "Focused" ✗ (stale)
           
           ▼
           Dashboard shows: "Focused" (stale)
           SharedGoals page: "Learn Focused Dev" (fresh from populate)
           
           User sees two different names in two places!
```

---

## Current Query Patterns (Inconsistent)

```
Dashboard
    ▼
GET /tasks?date=2025-12-21
    └─► Returns all types for today
    └─► Frontend caches: queryKey=['tasks', 'schedule', date]
    └─► Also fetches: GET /tasks/revisions/pending?date=...
    └─► Frontend caches: queryKey=['tasks', 'revision']
    └─► TWO separate cache entries

Schedule
    ▼
GET /tasks?date=2025-12-21
    └─► Returns all types for that date
    └─► Frontend caches: queryKey=['tasks', 'schedule', date]
    └─► ⚠️ Different cache key than Dashboard if date differs

Calendar
    ▼
GET /tasks?limit=1000
    └─► Gets 1000 tasks (pagination broken)
    └─► Frontend caches: queryKey=['tasks', userId, monthStart, monthEnd]
    └─► ⚠️ Different from Schedule & Dashboard
    └─► RESULT: Same task data cached 3 different ways!

SharedGoals
    ▼
GET /tasks?date=2025-12-21
    └─► Gets today's tasks
    └─► Frontend caches: queryKey=['todays-tasks']
    └─► ⚠️ Different from Dashboard query

Revisions
    ▼
GET /tasks?type=revision&page=1&status=pending
    └─► Gets revision tasks with pagination
    └─► Frontend caches: queryKey=['tasks', 'revision', userId, filter, page]
    └─► ⚠️ 5-level key complexity

┌─────────────────────────────────────────────────────────┐
│              CACHE INVALIDATION NIGHTMARE                │
├─────────────────────────────────────────────────────────┤
│ User completes task on Schedule page:                   │
│ → invalidateQueries({queryKey: ['tasks', 'schedule', date]})
│ → Dashboard still stale (different cache key)            │
│ → Calendar still stale (different limit/pagination)      │
│ → Revisions still stale (if it's a revision task)       │
│                                                          │
│ 5 pages, 5 different query patterns, 5 cache keys        │
│ ❌ When one page updates, 4 pages don't know             │
└─────────────────────────────────────────────────────────┘
```

---

## Proposed Solution: Unified Task Model

```
BEFORE: Dual Records
┌─────────────────┐         ┌─────────────────┐
│ Task (schedule) │         │ Task (shared-   │
│ _id: 111        │         │ goal)           │
│ taskType: sch...│         │ _id: 222        │
└─────────────────┘         │ taskType: sha...│
                            └─────────────────┘
     ❌ Must sync manually
     ❌ Different completions
     ❌ Hard to query
     ❌ Race conditions

AFTER: Single Record with Contexts
     ┌─────────────────────────────────────────────────────────┐
     │ Task (unified)                                          │
     │ _id: 111 (single source of truth)                       │
     ├─────────────────────────────────────────────────────────┤
     │ Core fields:                                            │
     │ - userId, date, name, completed, completedAt           │
     │                                                         │
     │ Context A: Schedule                                    │
     │ - scheduleContext.startTime, endTime, priority, color  │
     │                                                         │
     │ Context B: Shared Goal                                │
     │ - sharedGoalContext.goalId, targetHours                │
     │                                                         │
     │ Context C: Revision                                   │
     │ - revisionContext.entryId, originalText, confidence   │
     │                                                         │
     │ taskType: 'schedule' (determines active context)       │
     └─────────────────────────────────────────────────────────┘
     
     ✓ One document = one completion
     ✓ No sync needed
     ✓ Atomic updates
     ✓ Simple to query
     ✓ Clear relationships
```

---

## Safe Migration Path

```
Phase 1: Backward Compatible Changes (Today)
┌─────────────────────────────────────────┐
│ Add middleware to cascade delete        │
│ Add req.user._id consistency fix        │
│ Update revision text for ALL revisions  │
│ Already done: sync between task types   │
│ NO SCHEMA CHANGES                       │
│ ✓ Safe, ✓ Non-breaking                  │
└─────────────────────────────────────────┘

Phase 2: Endpoint Consolidation (Next week)
┌─────────────────────────────────────────┐
│ Merge completion endpoints               │
│ Make /shared-goals endpoint delegate     │
│   to task.controller                     │
│ Add unified query endpoint               │
│ NO SCHEMA CHANGES                       │
│ ✓ Safe, ✓ Backward compatible            │
└─────────────────────────────────────────┘

Phase 3: Schema Evolution (2-3 weeks)
┌─────────────────────────────────────────┐
│ Create new Task schema with contexts     │
│ Write migration script (old → new)       │
│ Switch API to use new schema             │
│ Test thoroughly                          │
│ Phase out old endpoints                  │
│ ✓ Breaking changes, ✓ Planned            │
└─────────────────────────────────────────┘
```

---

## Expected Outcomes After Fixes

| Issue | Before | After |
|-------|--------|-------|
| **Streak doesn't update** | User completes task, streak stays at 0 | Streak always increments when both users complete |
| **Stale revision text** | User sees outdated text | Revision text always matches current entry |
| **Orphaned tasks** | Deleted entries leave dangling tasks | Clean cascade deletion |
| **Completion paths diverge** | Different endpoints, different behavior | All paths use same logic |
| **Cache invalidation** | 5 pages with 5 cache keys | Single unified cache key |
| **Denormalization bugs** | Copied data goes stale | Fresh data via populate() |

