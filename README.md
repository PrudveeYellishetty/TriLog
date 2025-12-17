# TriLog - 3-Point Daily Tracker

A full-stack MERN application for daily reflection, spaced repetition learning, and goal tracking with friends.

## Features

- **Daily 3-Point Entries**: Track what you completed, learned, and want to revise
- **Spaced Repetition**: Automatic revision scheduling at 1, 3, and 7 days
- **Daily Questions**: Answer rotating questions from different categories
- **Schedule Management**: Plan your day with time-blocked tasks
- **Friend System**: Connect with friends, share goals, and track streaks
- **Shared Goals**: Collaborate on goals and build accountability streaks
- **Calendar View**: Visual activity history with streak tracking
- **Progress Analytics**: Track productive hours, revisions, and achievements

## Quick Start

### Prerequisites
- Node.js (v16+)
- MongoDB (local or Atlas)

### Installation

**Windows:**
```bash
install.bat
```

**Mac/Linux:**
```bash
chmod +x install.sh
./install.sh
```

### Configuration

Edit `backend/.env` with your MongoDB connection:
```env
MONGO_URI=mongodb://localhost:27017/trilog
JWT_SECRET=your-secret-key
```

### Running the Application

**Windows:**
```bash
start.bat
```

**Mac/Linux:**
```bash
chmod +x start.sh
./start.sh
```

The application will run on:
- Backend: http://localhost:5000
- Frontend: http://localhost:3000

## Architecture

### Backend (Node.js + Express)
- **Unified Task System**: Single Task collection handles schedules, revisions, and shared goals
- **Models**: User, DailyEntry, Task, SharedGoal, Friendship
- **Authentication**: JWT-based auth with secure password hashing
- **API Routes**: RESTful endpoints for all operations

### Frontend (React + Vite)
- **State Management**: Zustand for auth state
- **Data Fetching**: React Query for server state
- **Styling**: Custom CSS with responsive design
- **Routing**: React Router for navigation

### Database (MongoDB)
- **4 Core Collections**: 
  - `users` - User accounts and preferences
  - `dailyentries` - Daily journal entries
  - `tasks` - Unified tasks (schedule/revision/shared-goal)
  - `friendships` - Friend connections and streaks
  - `sharedgoals` - Goal metadata

## Project Structure

```
TriLog/
├── backend/
│   ├── config/          # Database configuration
│   ├── controllers/     # Request handlers
│   ├── middleware/      # Auth, validation, rate limiting
│   ├── models/          # Mongoose schemas
│   ├── routes/          # API endpoints
│   ├── services/        # Business logic
│   ├── scheduler/       # Cron jobs for notifications
│   └── server.js        # Express app
│
├── frontend/
│   ├── src/
│   │   ├── components/  # Reusable UI components
│   │   ├── pages/       # Route pages
│   │   ├── store/       # State management
│   │   ├── lib/         # API client
│   │   └── App.jsx      # Main app component
│   └── public/          # Static assets
│
├── install.sh/bat       # Setup scripts
├── start.sh/bat         # Development server scripts
└── README.md            # This file
```

## API Endpoints

### Authentication
- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login user
- `GET /api/auth/verify-email` - Email verification

### Entries
- `GET /api/entries` - Get user entries
- `POST /api/entries` - Create new entry
- `PUT /api/entries/:id` - Update entry
- `DELETE /api/entries/:id` - Delete entry

### Tasks (Unified)
- `GET /api/tasks?date=YYYY-MM-DD&type=schedule|revision|shared-goal` - Get tasks
- `POST /api/tasks` - Create task
- `PUT /api/tasks/:id` - Update task
- `PATCH /api/tasks/:id/toggle` - Toggle completion
- `DELETE /api/tasks/:id` - Delete task
- `GET /api/tasks/revisions/pending` - Get pending revisions
- `POST /api/tasks/:id/allocate-time` - Schedule revision time
- `POST /api/tasks/:id/complete-revision` - Complete revision

### Friends
- `POST /api/friends/request/:userId` - Send friend request
- `POST /api/friends/accept/:friendshipId` - Accept request
- `GET /api/friends` - Get friends list
- `GET /api/friends/leaderboard` - Get friend rankings

### Shared Goals
- `GET /api/shared-goals` - Get shared goals
- `POST /api/shared-goals` - Create shared goal
- `POST /api/shared-goals/:id/schedule` - Schedule goal
- `PATCH /api/shared-goals/schedule/:id/complete` - Complete goal

## Key Features Explained

### Unified Task System
All task types (schedule, revision, shared-goal) use a single Task collection with polymorphic schema:
- **Schedule tasks**: Daily time-blocked activities
- **Revision tasks**: Spaced repetition items from entries
- **Shared goal tasks**: Collaborative goal work with friends

Benefits:
- Single timeline view across all task types
- Automatic time conflict detection
- Simplified cascade deletes
- Better query performance

### Spaced Repetition
When you mark items for revision, they're automatically scheduled:
- **Day 1**: First review (24 hours later)
- **Day 3**: Second review (72 hours later)  
- **Day 7**: Final review (168 hours later)

### Friend Streaks
Complete shared goals on the same day as your friends to build accountability streaks!

## Development

### Environment Variables
```env
# Database
MONGO_URI=mongodb://localhost:27017/trilog

# Authentication
JWT_SECRET=your-jwt-secret
JWT_EXPIRE=7d

# Email (optional)
EMAIL_ENABLED=false
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=587
EMAIL_USER=your-email@gmail.com
EMAIL_PASS=your-app-password

# Server
PORT=5000
NODE_ENV=development
```

### Database Seeding
```bash
cd backend
npm run seed
```

## Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

## License

This project is licensed under the MIT License.

## Support

For issues or questions, please open an issue on GitHub.
