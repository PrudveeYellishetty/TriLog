# Database Cleanup Guide

## Orphaned Collections to Remove

The following collections exist in the MongoDB database but are **not used** by the application and should be removed:

### 1. **assistantconversations**
- **Status**: Orphaned - No model file, no code references
- **Purpose**: Appears to be from planned AI assistant feature (not implemented)
- **Action**: Safe to delete

### 2. **embeddingchunks**
- **Status**: Orphaned - No model file, no code references
- **Purpose**: Appears to be from planned embedding/AI feature (not implemented)
- **Action**: Safe to delete

### 3. **monthlysummaries**
- **Status**: Orphaned - No model file, no code references
- **Purpose**: Appears to be from planned monthly summary feature (not implemented)
- **Action**: Safe to delete

### 4. **weeklysummaries**
- **Status**: Orphaned - No model file, no code references
- **Purpose**: Appears to be from planned weekly summary feature (not implemented)
- **Action**: Safe to delete

---

## How to Clean Up

### Option 1: Using MongoDB Compass (Recommended)
1. Open MongoDB Compass
2. Navigate to the `trilog` database
3. Right-click each orphaned collection name
4. Select "Drop Collection"
5. Confirm deletion

### Option 2: Using MongoDB CLI
```bash
# Connect to MongoDB
mongosh mongodb://localhost:27017/trilog

# Drop collections one by one
db.assistantconversations.drop()
db.embeddingchunks.drop()
db.monthlysummaries.drop()
db.weeklysummaries.drop()

# Verify they're gone
db.getCollectionNames()
```

### Option 3: Using MongoDB Atlas (Cloud)
1. Go to MongoDB Atlas Console
2. Navigate to Collections tab
3. Select each orphaned collection
4. Click "Drop Collection" button
5. Confirm

---

## Core Collections to Keep

These collections are actively used and should **NOT** be deleted:

✅ **assistantconversations** - Wait, this is orphaned
✅ **dailyanswers** - Question answers (used by question controller)
✅ **dailyentries** - 3-point daily entries (core feature)
✅ **dailyquestions** - Daily micro-questions
✅ **dailyschedules** - User's daily timeline/schedule
✅ **friendships** - Friend system data
✅ **questiontemplates** - Question pool for randomization
✅ **revisionschedules** - Spaced repetition scheduling (1-3-7 days)
✅ **users** - User accounts and profiles

---

## Verification

After cleanup, run this command to confirm only needed collections remain:

```bash
# Using MongoDB CLI
mongosh mongodb://localhost:27017/trilog
db.getCollectionNames()
```

Expected output should show 9 collections (dailyanswers through users), without the 4 orphaned ones.

---

## Status Summary

| Collection | Status | Action |
|-----------|--------|--------|
| assistantconversations | ❌ Orphaned | DELETE |
| embeddingchunks | ❌ Orphaned | DELETE |
| monthlysummaries | ❌ Orphaned | DELETE |
| weeklysummaries | ❌ Orphaned | DELETE |
| dailyanswers | ✅ Active | KEEP |
| dailyentries | ✅ Active | KEEP |
| dailyquestions | ✅ Active | KEEP |
| dailyschedules | ✅ Active | KEEP |
| friendships | ✅ Active | KEEP |
| questiontemplates | ✅ Active | KEEP |
| revisionschedules | ✅ Active | KEEP |
| users | ✅ Active | KEEP |

---

**Note**: This cleanup is optional and won't affect application functionality. The orphaned collections are simply ignored by the application code.
