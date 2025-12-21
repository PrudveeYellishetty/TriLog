#!/bin/bash

# TriLog Installation Script for Mac/Linux

echo "================================"
echo "TriLog - Installation Script"
echo "================================"
echo ""

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo "❌ Node.js is not installed. Please install Node.js v16+ first."
    exit 1
fi

echo "✓ Node.js version: $(node --version)"
echo ""

# Install backend dependencies
echo "📦 Installing backend dependencies..."
cd backend
npm install
if [ $? -ne 0 ]; then
    echo "❌ Backend installation failed"
    exit 1
fi
echo "✓ Backend dependencies installed"
echo ""

# Install frontend dependencies
echo "📦 Installing frontend dependencies..."
cd ../frontend
npm install
if [ $? -ne 0 ]; then
    echo "❌ Frontend installation failed"
    exit 1
fi
echo "✓ Frontend dependencies installed"
echo ""

# Create .env file if it doesn't exist
echo "⚙️  Checking backend configuration..."
if [ ! -f ../backend/.env ]; then
    echo "📝 Creating backend/.env file..."
    cat > ../backend/.env << 'EOF'
# Database
MONGO_URI=mongodb://localhost:27017/trilog

# Authentication
JWT_SECRET=your-jwt-secret-change-this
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
EOF
    echo "✓ .env file created. Please update it with your MongoDB connection"
else
    echo "✓ .env file already exists"
fi

echo ""
echo "================================"
echo "✓ Installation Complete!"
echo "================================"
echo ""
echo "📋 Next steps:"
echo "1. Configure MongoDB in backend/.env (MONGO_URI)"
echo "2. Run: ./start.sh"
echo ""
