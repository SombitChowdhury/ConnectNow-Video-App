const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);

// Enhanced CORS configuration for production
const io = socketIo(server, {
    cors: {
        origin: process.env.NODE_ENV === 'production' 
            ? ["https://yourdomain.com"] 
            : ["http://localhost:3000", "http://localhost:3001"],
        methods: ["GET", "POST"],
        credentials: true
    }
});

// Security middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.static(__dirname));

// Routes
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// Enhanced status route
app.get('/status', (req, res) => {
    const roomStats = Array.from(rooms.entries()).map(([roomId, room]) => ({
        roomId,
        participantCount: room.participants.size,
        activeScreenShares: room.activeScreenShares || 0
    }));

    res.json({
        status: 'Server is running',
        timestamp: new Date().toISOString(),
        connections: io.engine.clientsCount,
        rooms: roomStats,
        version: '2.0.0'
    });
});

// Enhanced room storage with additional features
const rooms = new Map();

// Utility functions
const generateRoomCode = () => {
    return Math.random().toString(36).substring(2, 8).toUpperCase();
};

const sanitizeUserInput = (input) => {
    return input.toString().replace(/[<>]/g, '');
};

io.on('connection', (socket) => {
    console.log('✅ User connected:', socket.id);
    console.log('📊 Total connections:', io.engine.clientsCount);

    // Enhanced join room with validation
    socket.on('join-room', (roomId, userData) => {
        try {
            // Validate input
            if (!userData?.name) {
                socket.emit('error', { message: 'Name is required' });
                return;
            }

            const sanitizedName = sanitizeUserInput(userData.name);
            const sanitizedRoomId = roomId || generateRoomCode();

            console.log(`📥 ${socket.id} joining room: ${sanitizedRoomId} as ${sanitizedName}`);
            
            // Leave previous room
            if (socket.roomId) {
                cleanupUserFromRoom(socket);
            }
            
            // Join new room
            socket.join(sanitizedRoomId);
            socket.roomId = sanitizedRoomId;
            socket.userId = userData?.id || socket.id;
            socket.userName = sanitizedName;
            
            // Initialize room if it doesn't exist
            if (!rooms.has(sanitizedRoomId)) {
                rooms.set(sanitizedRoomId, {
                    participants: new Map(),
                    chat: [],
                    settings: {
                        locked: false,
                        allowScreenShare: true,
                        allowBackgroundEffects: true,
                        maxParticipants: 50
                    },
                    activeScreenShares: new Set(),
                    createdAt: new Date()
                });
            }
            
            const room = rooms.get(sanitizedRoomId);
            
            // Check room capacity
            if (room.participants.size >= room.settings.maxParticipants) {
                socket.emit('error', { message: 'Room is full' });
                return;
            }
            
            // Add user to room
            room.participants.set(socket.id, {
                id: socket.userId,
                name: socket.userName,
                socketId: socket.id,
                joinedAt: new Date(),
                isAdmin: room.participants.size === 0, // First user becomes admin
                audioEnabled: true,
                videoEnabled: true,
                backgroundEffect: 'none'
            });
            
            // Get all users in this room
            const participants = Array.from(room.participants.values());
            console.log(`👥 Room ${sanitizedRoomId} has ${participants.length} users`);
            
            // Send confirmation to the user
            socket.emit('room-joined', {
                roomId: sanitizedRoomId,
                participants: participants,
                chatHistory: room.chat,
                roomSettings: room.settings,
                isAdmin: room.participants.get(socket.id).isAdmin
            });
            
            // Notify others about new user
            socket.to(sanitizedRoomId).emit('user-joined', {
                id: socket.userId,
                name: socket.userName,
                socketId: socket.id,
                isAdmin: false // Don't reveal admin status to others
            });
            
            // Update all participants list
            io.to(sanitizedRoomId).emit('participants-updated', participants);

        } catch (error) {
            console.error('Error joining room:', error);
            socket.emit('error', { message: 'Failed to join room' });
        }
    });

    // Enhanced chat with moderation
    socket.on('send-message', (messageData) => {
        const room = rooms.get(socket.roomId);
        if (room) {
            const sanitizedText = sanitizeUserInput(messageData.text);
            
            const message = {
                id: Date.now().toString(),
                userId: socket.userId,
                userName: socket.userName,
                text: sanitizedText,
                timestamp: new Date(),
                type: messageData.type || 'text'
            };
            
            room.chat.push(message);
            
            // Broadcast to all in room
            io.to(socket.roomId).emit('new-message', message);
        }
    });

    // WebRTC signaling for multiple users
    socket.on('offer', (data) => {
        console.log(`📤 Offer from ${socket.id} to ${data.target}`);
        socket.to(data.target).emit('offer', {
            offer: data.offer,
            sender: socket.id,
            senderName: socket.userName
        });
    });

    socket.on('answer', (data) => {
        console.log(`📥 Answer from ${socket.id} to ${data.target}`);
        socket.to(data.target).emit('answer', {
            answer: data.answer,
            sender: socket.id,
            senderName: socket.userName
        });
    });

    socket.on('ice-candidate', (data) => {
        socket.to(data.target).emit('ice-candidate', {
            candidate: data.candidate,
            sender: socket.id
        });
    });

    // Screen sharing with enhanced features
    socket.on('screen-share-started', (data) => {
        const room = rooms.get(socket.roomId);
        if (room) {
            room.activeScreenShares.add(socket.id);
            
            socket.to(socket.roomId).emit('user-started-screen-share', {
                userId: socket.userId,
                userName: socket.userName,
                socketId: socket.id,
                withAudio: data.withAudio || false
            });

            // Update room stats
            io.to(socket.roomId).emit('room-stats-updated', {
                activeScreenShares: room.activeScreenShares.size
            });
        }
    });

    socket.on('screen-share-stopped', () => {
        const room = rooms.get(socket.roomId);
        if (room) {
            room.activeScreenShares.delete(socket.id);
            
            socket.to(socket.roomId).emit('user-stopped-screen-share', {
                userId: socket.userId,
                userName: socket.userName
            });

            // Update room stats
            io.to(socket.roomId).emit('room-stats-updated', {
                activeScreenShares: room.activeScreenShares.size
            });
        }
    });

    // Background effects
    socket.on('background-effect-changed', (data) => {
        const room = rooms.get(socket.roomId);
        if (room && room.participants.has(socket.id)) {
            room.participants.get(socket.id).backgroundEffect = data.effect;
            
            // Notify others about background change
            socket.to(socket.roomId).emit('user-background-changed', {
                userId: socket.userId,
                userName: socket.userName,
                effect: data.effect
            });
        }
    });

    // User actions with enhanced features
    socket.on('toggle-audio', (isMuted) => {
        const room = rooms.get(socket.roomId);
        if (room && room.participants.has(socket.id)) {
            room.participants.get(socket.id).audioEnabled = !isMuted;
        }
        
        socket.to(socket.roomId).emit('user-audio-toggled', {
            userId: socket.userId,
            isMuted: isMuted
        });
    });

    socket.on('toggle-video', (isVideoOff) => {
        const room = rooms.get(socket.roomId);
        if (room && room.participants.has(socket.id)) {
            room.participants.get(socket.id).videoEnabled = !isVideoOff;
        }
        
        socket.to(socket.roomId).emit('user-video-toggled', {
            userId: socket.userId,
            isVideoOff: isVideoOff
        });
    });

    // Room management features
    socket.on('update-room-settings', (settings) => {
        const room = rooms.get(socket.roomId);
        if (room && room.participants.get(socket.id)?.isAdmin) {
            Object.assign(room.settings, settings);
            
            io.to(socket.roomId).emit('room-settings-updated', room.settings);
            socket.emit('success', { message: 'Room settings updated' });
        } else {
            socket.emit('error', { message: 'Only room admin can update settings' });
        }
    });

    socket.on('remove-participant', (targetSocketId) => {
        const room = rooms.get(socket.roomId);
        if (room && room.participants.get(socket.id)?.isAdmin) {
            const targetUser = room.participants.get(targetSocketId);
            if (targetUser) {
                // Notify the user they've been removed
                io.to(targetSocketId).emit('removed-from-room', {
                    reason: 'Removed by admin'
                });
                
                // Force disconnect the user
                io.sockets.sockets.get(targetSocketId)?.disconnect();
                
                socket.emit('success', { message: `Removed ${targetUser.name} from room` });
            }
        } else {
            socket.emit('error', { message: 'Only room admin can remove participants' });
        }
    });

    socket.on('promote-to-admin', (targetSocketId) => {
        const room = rooms.get(socket.roomId);
        if (room && room.participants.get(socket.id)?.isAdmin) {
            if (room.participants.has(targetSocketId)) {
                room.participants.get(targetSocketId).isAdmin = true;
                
                // Notify the promoted user
                io.to(targetSocketId).emit('promoted-to-admin');
                
                // Update all participants
                const participants = Array.from(room.participants.values());
                io.to(socket.roomId).emit('participants-updated', participants);
                
                socket.emit('success', { message: 'User promoted to admin' });
            }
        } else {
            socket.emit('error', { message: 'Only room admin can promote users' });
        }
    });

    // Invite system
    socket.on('generate-invite-link', (callback) => {
        const room = rooms.get(socket.roomId);
        if (room) {
            const inviteData = {
                roomId: socket.roomId,
                expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 hours
                generatedBy: socket.userName
            };
            
            // In production, you might want to store this in a database
            const inviteToken = Buffer.from(JSON.stringify(inviteData)).toString('base64');
            const inviteLink = `${process.env.BASE_URL || 'http://localhost:3001'}?invite=${inviteToken}`;
            
            callback({ success: true, link: inviteLink });
        } else {
            callback({ success: false, error: 'Room not found' });
        }
    });

    // Direct call features
    socket.on('direct-call-request', (data) => {
        console.log(`📞 Direct call request from ${socket.userName} to ${data.targetUserId}`);
        
        socket.to(data.targetUserId).emit('incoming-direct-call', {
            fromUserId: socket.userId,
            fromUserName: socket.userName,
            fromSocketId: socket.id,
            callType: data.callType
        });
    });

    socket.on('direct-call-accept', (data) => {
        console.log(`✅ Direct call accepted by ${socket.userName}`);
        
        socket.to(data.targetUserId).emit('direct-call-accepted', {
            acceptorUserId: socket.userId,
            acceptorUserName: socket.userName,
            acceptorSocketId: socket.id
        });
    });

    socket.on('direct-call-reject', (data) => {
        console.log(`❌ Direct call rejected by ${socket.userName}`);
        
        socket.to(data.targetUserId).emit('direct-call-rejected', {
            rejectorUserId: socket.userId,
            rejectorUserName: socket.userName
        });
    });

    socket.on('direct-call-end', (data) => {
        console.log(`📞 Direct call ended by ${socket.userName}`);
        
        if (data.targetUserId) {
            socket.to(data.targetUserId).emit('direct-call-ended', {
                endedBy: socket.userId,
                endedByName: socket.userName
            });
        }
    });

    // Recording features (conceptual - would need proper implementation)
    socket.on('start-recording', () => {
        const room = rooms.get(socket.roomId);
        if (room && room.participants.get(socket.id)?.isAdmin) {
            io.to(socket.roomId).emit('recording-started', {
                startedBy: socket.userName
            });
        }
    });

    socket.on('stop-recording', () => {
        const room = rooms.get(socket.roomId);
        if (room) {
            io.to(socket.roomId).emit('recording-stopped');
        }
    });

    // Handle user disconnect with cleanup
    socket.on('disconnect', (reason) => {
        console.log('❌ User disconnected:', socket.id, 'Reason:', reason);
        cleanupUserFromRoom(socket);
        console.log('📊 Remaining connections:', io.engine.clientsCount);
    });

    // Error handling
    socket.on('error', (error) => {
        console.error('Socket error:', error);
    });
});

// Helper function to clean up user from room
function cleanupUserFromRoom(socket) {
    if (socket.roomId && rooms.has(socket.roomId)) {
        const room = rooms.get(socket.roomId);
        
        // Remove from participants
        room.participants.delete(socket.id);
        
        // Remove from screen shares
        room.activeScreenShares.delete(socket.id);
        
        // Notify others
        socket.to(socket.roomId).emit('user-left', {
            socketId: socket.id,
            userId: socket.userId,
            userName: socket.userName
        });
        
        // Update participants list
        const participants = Array.from(room.participants.values());
        io.to(socket.roomId).emit('participants-updated', participants);
        
        // Update room stats
        io.to(socket.roomId).emit('room-stats-updated', {
            activeScreenShares: room.activeScreenShares.size
        });
        
        // Clean up empty rooms
        if (room.participants.size === 0) {
            rooms.delete(socket.roomId);
            console.log(`🗑️ Room ${socket.roomId} deleted (empty)`);
        }
    }
}

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
    console.log(`🚀 ConnectNow Server v2.0 running on http://localhost:${PORT}`);
    console.log(`📊 Status: http://localhost:${PORT}/status`);
    console.log(`📍 App: http://localhost:${PORT}`);
    console.log('✨ Features: Screen Sharing, Background Effects, Member Management');
});