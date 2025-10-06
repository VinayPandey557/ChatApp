const express = require('express');
const http = require('http');
const socketIo = require("socket.io");
const cors = require('cors');
const jwt = require('jsonwebtoken');
const Redis = require("redis");
const { PrismaClient }  = require("@prisma/client");
const authRoutes = require("./routes/auth")

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
    cors: {
        origin: "http://localhost:3000",
        methods: ["GET", "POST"]
    }
});

const redis  = Redis.createClient({
    host:'localhost',
    port: 6379
});

redis.on('error', (err) => {
    console.log('Redis Client Error', err);
});

redis.connect();

const prisma = new PrismaClient();

app.use(cors());
app.use(express.json());
app.use("/api/auth", authRoutes);

// TESTING MODE - Authentication disabled for video call testing
const authenticateSocket = async(socket, next) => {
    try {
        const token = socket.handshake.auth.token;


        if(!token) {
          return next(new Error('Authentication token required'));
        }
        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key');
        
        const user = await prisma.user.findUnique({
            where: { id: decoded.userId },
            select: { id: true, username: true, email: true, avatar: true }
        });

        if (!user) {
            return next(new Error('User not found'));
        }

        socket.userId = user.id;
        socket.username = user.username;
        socket.email = user.email;
        console.log(`User ${user.username} authenticated via socket`)
        next();
    } catch(err) {
        console.error('Socket authentication error: ', err);
        next(new Error('Authentication error'));
    }
};

const activeUsers = new Map();
const rooms = new Map();

// Enable socket authentication
io.use(authenticateSocket);

io.on('connection', (socket) => {
  console.log(`User ${socket.username} connected`);
  
  // Store user connection
  activeUsers.set(socket.userId, {
    socketId: socket.id,
    username: socket.username,
    email: socket.email,
    status: 'online'
  });

  // Cache user status in Redis (with error handling)
  try {
    redis.hSet(`user:${socket.userId}`, {
      status: 'online',
      socketId: socket.id,
      lastSeen: Date.now()
    }).catch(err => console.log('Redis error:', err));
  } catch (err) {
    console.log('Redis connection error:', err);
  }

  // Emit user online status to all clients
  socket.broadcast.emit('user-online', {
    userId: socket.userId,
    username: socket.username
  });

  // Send current online users to the new user
  const onlineUsersList = Array.from(activeUsers.values()).map(user => ({
    userId: user.socketId, // Use socketId as userId for frontend compatibility
    username: user.username,
    status: user.status
  }));
  
  socket.emit('online-users', onlineUsersList);

  // Handle joining chat rooms (simplified for testing)
 socket.on('join-room', async (roomId) => {
  console.log(`${socket.username} attempting to join room ${roomId}`);
  
  try {
    // Verify user has access to room in database
    const roomMember = await prisma.roomMember.findFirst({
      where: {
        userId: socket.userId,
        roomId: roomId
      },
      include: {
        room: {
          include: {
            members: {
              include: {
                user: {
                  select: { id: true, username: true, email: true, avatar: true }
                }
              }
            }
          }
        }
      }
    });

    if (!roomMember) {
      socket.emit('error', { message: 'Access denied to room' });
      return;
    }

    socket.join(roomId);
    
    // Store room membership in memory
    if (!rooms.has(roomId)) {
      rooms.set(roomId, new Set());
    }
    rooms.get(roomId).add(socket.userId);

    // Get messages from database
    const messages = await prisma.message.findMany({
      where: { roomId: roomId },
      include: {
        sender: {
          select: { id: true, username: true, email: true, avatar: true }
        }
      },
      orderBy: { createdAt: 'asc' },
      take: 50
    });

    // Cache messages in Redis
    try {
      for (const message of messages) {
        await redis.lPush(`room:${roomId}:messages`, JSON.stringify(message));
      }
      await redis.expire(`room:${roomId}:messages`, 86400);
    } catch (redisErr) {
      console.log('Redis cache error:', redisErr);
    }

    socket.emit('room-joined', {
      roomId,
      messages,
      room: roomMember.room
    });

    socket.to(roomId).emit('user-joined-room', {
      userId: socket.userId,
      username: socket.username,
      roomId
    });

    console.log(`${socket.username} joined room ${roomMember.room.name}`);
  } catch (error) {
    console.error('Error joining room:', error);
    socket.emit('error', { message: 'Failed to join room' });
  }
});

  // Handle sending messages (simplified)
 socket.on('send-message', async (data) => {
  try {
    const { roomId, content, messageType = 'TEXT' } = data;
    console.log(`Message from ${socket.username} in room ${roomId}: ${content}`);

    // Verify user is member of room
    const roomMember = await prisma.roomMember.findFirst({
      where: {
        userId: socket.userId,
        roomId: roomId
      }
    });

    if (!roomMember) {
      socket.emit('error', { message: 'Not a member of this room' });
      return;
    }

    // Save message to database
    const message = await prisma.message.create({
      data: {
        content: content.trim(),
        messageType: messageType,
        senderId: socket.userId,
        roomId: roomId
      },
      include: {
        sender: {
          select: { id: true, username: true, email: true, avatar: true }
        }
      }
    });

    // Cache message in Redis
    try {
      await redis.lPush(`room:${roomId}:messages`, JSON.stringify(message));
      await redis.ltrim(`room:${roomId}:messages`, 0, 99);
    } catch (redisErr) {
      console.log('Redis cache error:', redisErr);
    }

    // Emit message to room members
    io.to(roomId).emit('new-message', message);

  } catch (error) {
    console.error('Error sending message:', error);
    socket.emit('error', { message: 'Failed to send message' });
  }
});

  // Handle typing indicators
  socket.on('typing-start', (data) => {
    socket.to(data.roomId).emit('user-typing', {
      userId: socket.userId,
      username: socket.username,
      roomId: data.roomId
    });
  });

  socket.on('typing-stop', (data) => {
    socket.to(data.roomId).emit('user-stopped-typing', {
      userId: socket.userId,
      roomId: data.roomId
    });
  });

  // Video calling events
  socket.on('call-user', (data) => {
    const { targetUserId, offer, roomId } = data;
    console.log(`${socket.username} calling user ${targetUserId}`);
    
    // Find target user by socketId (since we're using socketId as userId in frontend)
    let targetUser = null;
    for (const [userId, userData] of activeUsers.entries()) {
      if (userData.socketId === targetUserId || userId === targetUserId) {
        targetUser = userData;
        break;
      }
    }
    
    if (targetUser) {
      console.log(`Forwarding call to ${targetUser.username}`);
      io.to(targetUser.socketId).emit('incoming-call', {
        callerId: socket.userId,
        callerName: socket.username,
        offer,
        roomId
      });
    } else {
      console.log(`Target user ${targetUserId} not found`);
      socket.emit('call-failed', { reason: 'User not found' });
    }
  });

  socket.on('call-answer', (data) => {
    const { callerId, answer } = data;
    console.log(`${socket.username} answering call from ${callerId}`);
    
    // Find caller
    let caller = null;
    for (const [userId, userData] of activeUsers.entries()) {
      if (userData.socketId === callerId || userId === callerId) {
        caller = userData;
        break;
      }
    }
    
    if (caller) {
      io.to(caller.socketId).emit('call-answered', {
        answer,
        answeredBy: socket.userId
      });
    }
  });

  socket.on('call-reject', (data) => {
    const { callerId } = data;
    console.log(`${socket.username} rejecting call from ${callerId}`);
    
    // Find caller
    let caller = null;
    for (const [userId, userData] of activeUsers.entries()) {
      if (userData.socketId === callerId || userId === callerId) {
        caller = userData;
        break;
      }
    }
    
    if (caller) {
      io.to(caller.socketId).emit('call-rejected', {
        rejectedBy: socket.userId
      });
    }
  });

  socket.on('ice-candidate', (data) => {
    const { targetUserId, candidate } = data;
    
    // Find target user
    let targetUser = null;
    for (const [userId, userData] of activeUsers.entries()) {
      if (userData.socketId === targetUserId || userId === targetUserId) {
        targetUser = userData;
        break;
      }
    }
    
    if (targetUser) {
      io.to(targetUser.socketId).emit('ice-candidate', {
        candidate,
        from: socket.userId
      });
    }
  });

  socket.on('end-call', (data) => {
    const { targetUserId } = data;
    console.log(`${socket.username} ending call with ${targetUserId}`);
    
    // Find target user
    let targetUser = null;
    for (const [userId, userData] of activeUsers.entries()) {
      if (userData.socketId === targetUserId || userId === targetUserId) {
        targetUser = userData;
        break;
      }
    }
    
    if (targetUser) {
      io.to(targetUser.socketId).emit('call-ended', {
        endedBy: socket.userId
      });
    }
  });

  // Handle disconnect
  socket.on('disconnect', async () => {
    console.log(`User ${socket.username} disconnected`);
    
    // Remove from active users
    activeUsers.delete(socket.userId);
    
    // Update status in Redis (with error handling)
    try {
      redis.hSet(`user:${socket.userId}`, {
        status: 'offline',
        lastSeen: Date.now()
      }).catch(err => console.log('Redis error:', err));
    } catch (err) {
      console.log('Redis connection error:', err);
    }

    // Clean up room memberships
    for (const [roomId, members] of rooms.entries()) {
      if (members.has(socket.userId)) {
        members.delete(socket.userId);
        
        // Notify room members
        socket.to(roomId).emit('user-left-room', {
          userId: socket.userId,
          username: socket.username,
          roomId
        });
      }
    }

    // Emit user offline status
    socket.broadcast.emit('user-offline', {
      userId: socket.userId,
      username: socket.username
    });
  });
});

// REST API endpoints for chat functionality

// Get online users (simplified for testing)
app.get('/api/users/online', async (req, res) => {
  try {
    const onlineUsers = Array.from(activeUsers.values());
    res.json(onlineUsers);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch online users' });
  }
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    timestamp: new Date().toISOString(),
    activeUsers: activeUsers.size,
    activeRooms: rooms.size
  });
});


// Get user's rooms - WITH DATABASE
app.get('/api/rooms', async (req, res) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];
    
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key');
    
    const rooms = await prisma.room.findMany({
      where: {
        members: {
          some: {
            userId: decoded.userId
          }
        }
      },
      include: {
        members: {
          include: {
            user: {
              select: { id: true, username: true, email: true, avatar: true }
            }
          }
        },
        _count: {
          select: { messages: true }
        }
      },
      orderBy: {
        updatedAt: 'desc'
      }
    });

    res.json(rooms);
  } catch (error) {
    console.error('Error fetching rooms:', error);
    res.status(500).json({ error: 'Failed to fetch rooms' });
  }
});



app.post('/api/rooms', async (req, res) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];
    
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key');
    const { name, description, isPrivate = false, memberIds = [] } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Room name is required' });
    }

    // Create room in database with Prisma
    const room = await prisma.room.create({
      data: {
        name: name.trim(),
        description: description?.trim() || '',
        isPrivate: isPrivate,
        createdBy: decoded.userId,
        members: {
          create: [
            { userId: decoded.userId, role: 'ADMIN' },
            ...memberIds.map(memberId => ({ userId: memberId, role: 'MEMBER' }))
          ]
        }
      },
      include: {
        members: {
          include: {
            user: {
              select: { id: true, username: true, email: true, avatar: true }
            }
          }
        },
        _count: {
          select: { messages: true }
        }
      }
    });

    // Add to in-memory rooms Map for socket handling
    rooms.set(room.id, new Set([decoded.userId]));

    console.log(`Room created: ${room.name} by user ${decoded.userId}`);
    res.status(201).json(room);

  } catch (error) {
    console.error('Error creating room:', error);
    res.status(500).json({ error: 'Failed to create room' });
  }
});

// Get all public rooms
app.get('/api/rooms/public', async (req, res) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key');

    const publicRooms = await prisma.room.findMany({
      where: { 
        isPrivate: false,
        // Exclude rooms user is already in
        NOT: {
          members: {
            some: {
              userId: decoded.userId
            }
          }
        }
      },
      include: {
        members: {
          include: {
            user: { select: { id: true, username: true } }
          }
        },
        _count: { select: { messages: true } }
      }
    });

    res.json(publicRooms);
  } catch (error) {
    console.error('Error fetching public rooms:', error);
    res.status(500).json({ error: 'Failed to fetch public rooms' });
  }
});

// Join a public room
app.post('/api/rooms/:roomId/join', async (req, res) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key');
    const { roomId } = req.params;

    // Check if room exists and is public
    const room = await prisma.room.findUnique({
      where: { id: roomId }
    });

    if (!room) {
      return res.status(404).json({ error: 'Room not found' });
    }

    if (room.isPrivate) {
      return res.status(403).json({ error: 'Cannot join private room' });
    }

    // Check if already a member
    const existing = await prisma.roomMember.findFirst({
      where: { userId: decoded.userId, roomId }
    });

    if (existing) {
      return res.json({ message: 'Already a member' });
    }

    // Add user as member
    await prisma.roomMember.create({
      data: {
        userId: decoded.userId,
        roomId: roomId,
        role: 'MEMBER'
      }
    });

    // Get the room with members
    const updatedRoom = await prisma.room.findUnique({
      where: { id: roomId },
      include: {
        members: {
          include: {
            user: { select: { id: true, username: true, email: true } }
          }
        }
      }
    });

    res.json(updatedRoom);
  } catch (error) {
    console.error('Error joining room:', error);
    res.status(500).json({ error: 'Failed to join room' });
  }
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`TESTING MODE: Authentication disabled for video call testing`);
});