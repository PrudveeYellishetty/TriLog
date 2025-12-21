#!/bin/bash

# TriLog Start Script for Mac/Linux

echo "================================"
echo "TriLog - Starting Application"
echo "================================"
echo ""

# Check if backend/.env exists
if [ ! -f backend/.env ]; then
    echo "❌ Error: backend/.env not found"
    echo "Please run ./install.sh first"
    exit 1
fi

# Start backend
echo "🚀 Starting backend server (port 5000)..."
cd backend
npm start &
BACKEND_PID=$!
echo "Backend PID: $BACKEND_PID"
echo ""

# Wait a moment for backend to start
sleep 3

# Start frontend
echo "🚀 Starting frontend dev server (port 3000)..."
cd ../frontend
npm run dev &
FRONTEND_PID=$!
echo "Frontend PID: $FRONTEND_PID"
echo ""

echo "================================"
echo "✓ Application Started!"
echo "================================"
echo ""
echo "🌐 Open in your browser:"
echo "   Frontend: http://localhost:3000"
echo "   Backend:  http://localhost:5000"
echo ""
echo "📝 Press Ctrl+C to stop both servers"
echo ""

# Keep script running
wait
