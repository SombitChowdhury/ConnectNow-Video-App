// DOM elements
const loginModal = document.getElementById('loginModal');
const app = document.getElementById('app');
const loginForm = document.getElementById('loginForm');
const userNameInput = document.getElementById('userName');
const roomIdInput = document.getElementById('roomId');
const leaveButton = document.getElementById('leaveButton');
const roomInfo = document.getElementById('roomInfo');
const userInfo = document.getElementById('userInfo');
const connectionStatus = document.getElementById('connectionStatus');
const videoGrid = document.getElementById('videoGrid');
const toggleAudio = document.getElementById('toggleAudio');
const toggleVideo = document.getElementById('toggleVideo');

// WebRTC variables
let localStream = null;
let peerConnections = new Map(); // For multiple participants
let socket = null;

// WebRTC configuration
const configuration = {
    iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' }
    ]
};

// Initialize when page loads
document.addEventListener('DOMContentLoaded', function() {
    console.log('🚀 Initializing ConnectNow...');
    
    // Login form handler
    loginForm.addEventListener('submit', function(e) {
        e.preventDefault();
        handleLogin();
    });
    
    // Leave button handler
    leaveButton.addEventListener('click', function() {
        if (confirm('Are you sure you want to leave the call?')) {
            leaveCall();
        }
    });
    
    // Audio/video toggle handlers
    toggleAudio.addEventListener('click', toggleAudioHandler);
    toggleVideo.addEventListener('click', toggleVideoHandler);
});

// Handle login
async function handleLogin() {
    const userName = userNameInput.value.trim();
    const roomId = roomIdInput.value.trim() || 'default-room';
    
    if (!userName) {
        alert('Please enter your name!');
        return;
    }
    
    console.log('📝 Joining as:', userName, 'Room:', roomId);
    
    // Update UI
    updateLoginButton('Connecting...', true);
    
    try {
        // Initialize socket connection
        await initializeSocket(userName, roomId);
    } catch (error) {
        console.error('❌ Login failed:', error);
        alert('Failed to connect. Please try again.');
        updateLoginButton('Join Call', false);
    }
}

// Initialize Socket.IO
function initializeSocket(userName, roomId) {
    return new Promise((resolve, reject) => {
        console.log('🔌 Connecting to server...');
        
        socket = io({
            transports: ['websocket', 'polling']
        });
        
        socket.on('connect', () => {
            console.log('✅ Connected to server:', socket.id);
            
            // Join room
            const userData = {
                id: generateUserId(),
                name: userName,
                roomId: roomId
            };
            
            socket.emit('join-room', roomId, userData);
        });
        
        socket.on('room-joined', async (data) => {
            console.log('✅ Joined room:', data.roomId);
            console.log('👥 Participants:', data.participants);
            
            // Show main app
            showMainApp(userName, roomId, data.participants);
            
            // Start local camera
            await startCamera();
            
            // Connect to existing participants
            data.participants.forEach(participant => {
                if (participant.socketId !== socket.id) {
                    createPeerConnection(participant.socketId, participant.name);
                }
            });
            
            resolve();
        });
        
        socket.on('user-joined', (user) => {
            console.log('👋 User joined:', user.name);
            if (user.socketId !== socket.id) {
                createPeerConnection(user.socketId, user.name);
            }
        });
        
        socket.on('user-left', (user) => {
            console.log('👋 User left:', user.userName);
            removeVideoElement(user.socketId);
            if (peerConnections.has(user.socketId)) {
                peerConnections.get(user.socketId).close();
                peerConnections.delete(user.socketId);
            }
        });
        
        // WebRTC signaling
        socket.on('offer', async (data) => {
            console.log('📨 Received offer from:', data.senderName);
            await handleOffer(data.sender, data.offer, data.senderName);
        });
        
        socket.on('answer', async (data) => {
            console.log('📨 Received answer from:', data.senderName);
            await handleAnswer(data.sender, data.answer);
        });
        
        socket.on('ice-candidate', async (data) => {
            if (peerConnections.has(data.sender)) {
                try {
                    await peerConnections.get(data.sender).addIceCandidate(new RTCIceCandidate(data.candidate));
                } catch (error) {
                    console.error('Error adding ICE candidate:', error);
                }
            }
        });
        
        socket.on('connect_error', (error) => {
            console.error('❌ Connection failed:', error);
            reject(error);
        });
    });
}

// Start camera
async function startCamera() {
    try {
        console.log('📷 Starting camera...');
        updateConnectionStatus('Starting camera...', 'connecting');
        
        localStream = await navigator.mediaDevices.getUserMedia({
            video: {
                width: { ideal: 1280 },
                height: { ideal: 720 }
            },
            audio: true
        });
        
        // Create local video element
        createLocalVideoElement();
        
        console.log('✅ Camera started');
        updateConnectionStatus('Connected', 'connected');
        
    } catch (error) {
        console.error('❌ Camera error:', error);
        updateConnectionStatus('Camera access denied', 'error');
        alert('Could not access camera. Please check permissions.');
    }
}

// Create local video element
function createLocalVideoElement() {
    const videoItem = document.createElement('div');
    videoItem.className = 'video-item local-video';
    videoItem.id = 'local-video-container';
    videoItem.innerHTML = `
        <video autoplay muted playsinline></video>
        <div class="video-label">You</div>
    `;
    
    const video = videoItem.querySelector('video');
    video.srcObject = localStream;
    
    videoGrid.appendChild(videoItem);
}

// Create peer connection for a specific user
function createPeerConnection(remoteSocketId, remoteUserName) {
    console.log('🔗 Creating peer connection to:', remoteUserName);
    
    if (peerConnections.has(remoteSocketId)) {
        console.log('⚠️ Peer connection already exists for:', remoteSocketId);
        return;
    }
    
    const peerConnection = new RTCPeerConnection(configuration);
    peerConnections.set(remoteSocketId, peerConnection);
    
    // Add local tracks
    if (localStream) {
        localStream.getTracks().forEach(track => {
            peerConnection.addTrack(track, localStream);
        });
    }
    
    // Handle remote stream
    peerConnection.ontrack = (event) => {
        console.log('✅ Received remote stream from:', remoteUserName);
        const remoteStream = event.streams[0];
        createRemoteVideoElement(remoteSocketId, remoteUserName, remoteStream);
    };
    
    // Handle ICE candidates
    peerConnection.onicecandidate = (event) => {
        if (event.candidate) {
            socket.emit('ice-candidate', {
                target: remoteSocketId,
                candidate: event.candidate
            });
        }
    };
    
    // Create and send offer
    createAndSendOffer(peerConnection, remoteSocketId);
}

// Create and send offer
async function createAndSendOffer(peerConnection, remoteSocketId) {
    try {
        const offer = await peerConnection.createOffer();
        await peerConnection.setLocalDescription(offer);
        
        socket.emit('offer', {
            target: remoteSocketId,
            offer: offer
        });
        
        console.log('📤 Sent offer to:', remoteSocketId);
    } catch (error) {
        console.error('❌ Error creating offer:', error);
    }
}

// Handle incoming offer
async function handleOffer(remoteSocketId, offer, remoteUserName) {
    console.log('🤔 Handling offer from:', remoteUserName);
    
    if (!localStream) {
        await startCamera();
    }
    
    const peerConnection = new RTCPeerConnection(configuration);
    peerConnections.set(remoteSocketId, peerConnection);
    
    // Add local tracks
    localStream.getTracks().forEach(track => {
        peerConnection.addTrack(track, localStream);
    });
    
    // Handle remote stream
    peerConnection.ontrack = (event) => {
        console.log('✅ Received remote stream from:', remoteUserName);
        const remoteStream = event.streams[0];
        createRemoteVideoElement(remoteSocketId, remoteUserName, remoteStream);
    };
    
    // Handle ICE candidates
    peerConnection.onicecandidate = (event) => {
        if (event.candidate) {
            socket.emit('ice-candidate', {
                target: remoteSocketId,
                candidate: event.candidate
            });
        }
    };
    
    try {
        await peerConnection.setRemoteDescription(offer);
        const answer = await peerConnection.createAnswer();
        await peerConnection.setLocalDescription(answer);
        
        socket.emit('answer', {
            target: remoteSocketId,
            answer: answer
        });
        
        console.log('📤 Sent answer to:', remoteSocketId);
    } catch (error) {
        console.error('❌ Error handling offer:', error);
    }
}

// Handle incoming answer
async function handleAnswer(remoteSocketId, answer) {
    if (peerConnections.has(remoteSocketId)) {
        try {
            await peerConnections.get(remoteSocketId).setRemoteDescription(answer);
            console.log('✅ Answer processed for:', remoteSocketId);
        } catch (error) {
            console.error('❌ Error handling answer:', error);
        }
    }
}

// Create remote video element
function createRemoteVideoElement(socketId, userName, stream) {
    // Remove existing video if any
    removeVideoElement(socketId);
    
    const videoItem = document.createElement('div');
    videoItem.className = 'video-item remote-video';
    videoItem.id = `remote-video-${socketId}`;
    videoItem.innerHTML = `
        <video autoplay playsinline></video>
        <div class="video-label">${userName}</div>
    `;
    
    const video = videoItem.querySelector('video');
    video.srcObject = stream;
    
    videoGrid.appendChild(videoItem);
}

// Remove video element
function removeVideoElement(socketId) {
    const existingVideo = document.getElementById(`remote-video-${socketId}`);
    if (existingVideo) {
        existingVideo.remove();
    }
}

// Toggle audio
function toggleAudioHandler() {
    if (localStream) {
        const audioTrack = localStream.getAudioTracks()[0];
        if (audioTrack) {
            audioTrack.enabled = !audioTrack.enabled;
            toggleAudio.classList.toggle('muted', !audioTrack.enabled);
            toggleAudio.innerHTML = audioTrack.enabled ? 
                '<i class="fas fa-microphone"></i>' : 
                '<i class="fas fa-microphone-slash"></i>';
        }
    }
}

// Toggle video
function toggleVideoHandler() {
    if (localStream) {
        const videoTrack = localStream.getVideoTracks()[0];
        if (videoTrack) {
            videoTrack.enabled = !videoTrack.enabled;
            toggleVideo.classList.toggle('muted', !videoTrack.enabled);
            toggleVideo.innerHTML = videoTrack.enabled ? 
                '<i class="fas fa-video"></i>' : 
                '<i class="fas fa-video-slash"></i>';
        }
    }
}

// Show main app
function showMainApp(userName, roomId, participants) {
    loginModal.style.display = 'none';
    app.classList.remove('hidden');
    
    userInfo.textContent = userName;
    roomInfo.textContent = `Room: ${roomId}`;
    
    updateLoginButton('Join Call', false);
}

// Leave call
function leaveCall() {
    if (socket) {
        socket.disconnect();
    }
    
    // Stop all tracks
    if (localStream) {
        localStream.getTracks().forEach(track => track.stop());
    }
    
    // Close all peer connections
    peerConnections.forEach(pc => pc.close());
    peerConnections.clear();
    
    // Clear video grid
    videoGrid.innerHTML = '';
    
    // Show login modal
    app.classList.add('hidden');
    loginModal.style.display = 'flex';
    
    // Reset form
    loginForm.reset();
    roomIdInput.value = 'default-room';
}

// Utility functions
function generateUserId() {
    return 'user_' + Math.random().toString(36).substr(2, 9);
}

function updateLoginButton(text, disabled) {
    const button = loginForm.querySelector('button');
    button.innerHTML = disabled ? 
        `<i class="fas fa-spinner fa-spin"></i> ${text}` :
        `<i class="fas fa-video"></i> ${text}`;
    button.disabled = disabled;
}

function updateConnectionStatus(message, status) {
    const statusElement = connectionStatus;
    const icon = statusElement.querySelector('i');
    const text = statusElement.querySelector('span');
    
    statusElement.className = `connection-status ${status}`;
    text.textContent = message;
}