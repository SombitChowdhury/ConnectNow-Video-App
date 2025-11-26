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
const toggleChatButton = document.getElementById('toggleChatButton');
const toggleParticipants = document.getElementById('toggleParticipants');
const chatSidebar = document.getElementById('chatSidebar');
const participantsSidebar = document.getElementById('participantsSidebar');
const chatInput = document.getElementById('chatInput');
const sendMessage = document.getElementById('sendMessage');
const chatMessages = document.getElementById('chatMessages');
const participantsList = document.getElementById('participantsList');
const participantCount = document.getElementById('participantCount');

// NEW FEATURE ELEMENTS
const shareScreenBtn = document.getElementById('shareScreenBtn');
const stopScreenShareBtn = document.getElementById('stopScreenShareBtn');
const backgroundEffectsBtn = document.getElementById('backgroundEffectsBtn');
const backgroundEffectsModal = document.getElementById('backgroundEffectsModal');
const backgroundOptions = document.getElementById('backgroundOptions');
const closeBackgroundModal = document.getElementById('closeBackgroundModal');
const roomSettingsBtn = document.getElementById('roomSettingsBtn');
const roomSettingsModal = document.getElementById('roomSettingsModal');
const closeRoomSettings = document.getElementById('closeRoomSettings');
const inviteBtn = document.getElementById('inviteBtn');
const recordingBtn = document.getElementById('recordingBtn');
const moreOptionsBtn = document.getElementById('moreOptionsBtn');
const moreOptionsMenu = document.getElementById('moreOptionsMenu');

// WebRTC variables
let localStream = null;
let screenStream = null;
let peerConnections = new Map();
let socket = null;
let currentUser = null;
let currentRoom = null;
let isScreenSharing = false;
let currentBackgroundEffect = 'none';
let isAdmin = false;

// =====================
// DIRECT CALL VARIABLES - ADD THESE
// =====================
let activeDirectCall = null;
let callTimer = null;
let callStartTime = null;

// Initialize when page loads
document.addEventListener('DOMContentLoaded', function() {
    console.log('🚀 Initializing ConnectNow v2.0...');
    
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
    
    // Control buttons
    toggleAudio.addEventListener('click', toggleAudioHandler);
    toggleVideo.addEventListener('click', toggleVideoHandler);
    toggleChatButton.addEventListener('click', toggleChatHandler);
    toggleParticipants.addEventListener('click', toggleParticipantsHandler);
    
    // Chat handlers
    sendMessage.addEventListener('click', sendChatMessage);
    chatInput.addEventListener('keypress', function(e) {
        if (e.key === 'Enter') {
            sendChatMessage();
        }
    });
    
    // NEW FEATURE HANDLERS
    shareScreenBtn.addEventListener('click', startScreenShare);
    stopScreenShareBtn.addEventListener('click', stopScreenShare);
    backgroundEffectsBtn.addEventListener('click', toggleBackgroundEffectsModal);
    closeBackgroundModal.addEventListener('click', closeBackgroundModalHandler);
    roomSettingsBtn.addEventListener('click', toggleRoomSettingsModal);
    closeRoomSettings.addEventListener('click', closeRoomSettingsHandler);
    inviteBtn.addEventListener('click', generateInviteLink);
    recordingBtn.addEventListener('click', toggleRecording);
    moreOptionsBtn.addEventListener('click', toggleMoreOptionsMenu);
    
    // =====================
    // DIRECT CALL HANDLERS - ADD THESE
    // =====================
    document.getElementById('acceptCall').addEventListener('click', acceptDirectCall);
    document.getElementById('rejectCall').addEventListener('click', rejectDirectCall);
    
    // Background effects options
    setupBackgroundEffects();
    
    // Close modals when clicking outside
    setupModalCloseHandlers();
});

// =====================
// DIRECT CALL FUNCTIONS - ADD THESE
// =====================

// Start direct call with another participant
function startDirectCall(targetSocketId, targetUserId, callType) {
    if (activeDirectCall) {
        showNotification('You already have an active call. Please end it first.', 'error');
        return;
    }
    
    console.log(`📞 Starting ${callType} call with:`, targetUserId);
    
    // Set up active call data
    activeDirectCall = {
        targetUserId: targetUserId,
        targetSocketId: targetSocketId,
        targetUserName: getParticipantName(targetSocketId),
        callType: callType,
        status: 'outgoing'
    };
    
    // Send call request
    socket.emit('direct-call-request', {
        targetUserId: targetUserId,
        targetSocketId: targetSocketId,
        callType: callType
    });
    
    // Show calling state
    showNotification(`Calling ${activeDirectCall.targetUserName}...`, 'info');
    
    // Mark participant as in call
    markParticipantInCall(targetSocketId, true);
}

// Handle incoming direct call
function handleIncomingDirectCall(data) {
    if (activeDirectCall) {
        // Auto-reject if already in a call
        socket.emit('direct-call-reject', {
            targetUserId: data.fromUserId
        });
        return;
    }
    
    console.log('📞 Incoming direct call from:', data.fromUserName);
    
    // Show incoming call modal
    const callerInfo = document.getElementById('callerInfo');
    callerInfo.innerHTML = `
        <div class="caller-name">${data.fromUserName}</div>
        <div class="call-type">${data.callType === 'video' ? 'Video Call' : 'Audio Call'}</div>
    `;
    
    document.getElementById('incomingCallModal').classList.remove('hidden');
    
    // Store call data
    activeDirectCall = {
        fromUserId: data.fromUserId,
        fromUserName: data.fromUserName,
        fromSocketId: data.fromSocketId,
        callType: data.callType,
        status: 'incoming'
    };
    
    // Mark participant as in call
    markParticipantInCall(data.fromSocketId, true);
}

// Accept direct call
function acceptDirectCall() {
    if (!activeDirectCall) return;
    
    console.log('✅ Accepting direct call from:', activeDirectCall.fromUserName);
    
    socket.emit('direct-call-accept', {
        targetUserId: activeDirectCall.fromUserId,
        targetSocketId: activeDirectCall.fromSocketId
    });
    
    // Hide modal
    document.getElementById('incomingCallModal').classList.add('hidden');
    
    // Start the call
    startDirectCallSession(activeDirectCall.fromSocketId, activeDirectCall.callType);
    
    activeDirectCall.status = 'active';
    showNotification(`Call started with ${activeDirectCall.fromUserName}`, 'success');
}

// Reject direct call
function rejectDirectCall() {
    if (!activeDirectCall) return;
    
    console.log('❌ Rejecting direct call from:', activeDirectCall.fromUserName);
    
    socket.emit('direct-call-reject', {
        targetUserId: activeDirectCall.fromUserId
    });
    
    // Hide modal
    document.getElementById('incomingCallModal').classList.add('hidden');
    
    // Reset call data
    markParticipantInCall(activeDirectCall.fromSocketId, false);
    activeDirectCall = null;
    
    showNotification('Call rejected', 'info');
}

// Start direct call session
function startDirectCallSession(targetSocketId, callType) {
    console.log('🎬 Starting direct call session with:', targetSocketId);
    
    // Create peer connection for direct call
    createPeerConnection(targetSocketId, getParticipantName(targetSocketId));
    
    // Show call controls
    showCallControls();
    
    // Start timer
    startCallTimer();
}

// Show call controls during active call
function showCallControls() {
    const callControls = document.createElement('div');
    callControls.className = 'call-controls';
    callControls.id = 'directCallControls';
    callControls.innerHTML = `
        <div class="call-info">
            <span class="call-with">Call with: ${activeDirectCall.fromUserName || activeDirectCall.targetUserName}</span>
            <span class="call-timer" id="callTimer">00:00</span>
        </div>
        <button class="end-call-btn" onclick="endDirectCall()">
            <i class="fas fa-phone-slash"></i>
        </button>
    `;
    
    document.body.appendChild(callControls);
}

// Start call timer
function startCallTimer() {
    callStartTime = new Date();
    callTimer = setInterval(() => {
        const now = new Date();
        const diff = Math.floor((now - callStartTime) / 1000);
        const minutes = Math.floor(diff / 60).toString().padStart(2, '0');
        const seconds = (diff % 60).toString().padStart(2, '0');
        
        const timerElement = document.getElementById('callTimer');
        if (timerElement) {
            timerElement.textContent = `${minutes}:${seconds}`;
        }
    }, 1000);
}

// End direct call
function endDirectCall() {
    if (!activeDirectCall) return;
    
    console.log('📞 Ending direct call with:', activeDirectCall.fromUserName || activeDirectCall.targetUserName);
    
    socket.emit('direct-call-end', {
        targetUserId: activeDirectCall.fromUserId || activeDirectCall.targetUserId
    });
    
    // Clean up
    cleanupDirectCall();
    showNotification('Call ended', 'info');
}

// Clean up direct call
function cleanupDirectCall() {
    // Remove call controls
    const callControls = document.getElementById('directCallControls');
    if (callControls) {
        callControls.remove();
    }
    
    // Stop timer
    if (callTimer) {
        clearInterval(callTimer);
        callTimer = null;
    }
    
    // Close peer connection for this call
    if (activeDirectCall) {
        const targetSocketId = activeDirectCall.fromSocketId || activeDirectCall.targetSocketId;
        if (peerConnections.has(targetSocketId)) {
            peerConnections.get(targetSocketId).close();
            peerConnections.delete(targetSocketId);
        }
        
        // Remove video and audio elements
        removeVideoElement(targetSocketId);
        
        // Mark participant as not in call
        markParticipantInCall(targetSocketId, false);
    }
    
    activeDirectCall = null;
    callStartTime = null;
}

// Handle direct call accepted
function handleDirectCallAccepted(data) {
    console.log('✅ Direct call accepted by:', data.acceptorUserName);
    
    if (activeDirectCall && activeDirectCall.status === 'outgoing') {
        activeDirectCall.status = 'active';
        startDirectCallSession(data.acceptorSocketId, activeDirectCall.callType);
        showNotification(`${data.acceptorUserName} accepted your call`, 'success');
    }
}

// Handle direct call rejected
function handleDirectCallRejected(data) {
    console.log('❌ Direct call rejected by:', data.rejectorUserName);
    
    if (activeDirectCall) {
        showNotification(`${data.rejectorUserName} rejected your call`, 'error');
        
        // Mark participant as not in call
        markParticipantInCall(activeDirectCall.targetSocketId, false);
        activeDirectCall = null;
    }
}

// Handle direct call ended
function handleDirectCallEnded(data) {
    console.log('📞 Direct call ended by:', data.endedByName);
    
    if (activeDirectCall) {
        showNotification(`Call ended by ${data.endedByName}`, 'info');
        cleanupDirectCall();
    }
}

// Mark participant as in/out of call
function markParticipantInCall(socketId, inCall) {
    const participantElement = document.querySelector(`[data-socket-id="${socketId}"]`);
    if (participantElement) {
        if (inCall) {
            participantElement.classList.add('in-call');
        } else {
            participantElement.classList.remove('in-call');
        }
    }
}

// Get participant name by socket ID
function getParticipantName(socketId) {
    const participantElement = document.querySelector(`[data-socket-id="${socketId}"]`);
    if (participantElement) {
        return participantElement.querySelector('.participant-name').textContent.replace(' (You)', '');
    }
    return 'Unknown';
}

// =====================
// LOGIN FUNCTION
// =====================

function handleLogin() {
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
        initializeSocket(userName, roomId);
    } catch (error) {
        console.error('❌ Login failed:', error);
        alert('Failed to connect. Please try again.');
        updateLoginButton('Join Call', false);
    }
}

function updateLoginButton(text, disabled) {
    const button = loginForm.querySelector('button');
    button.innerHTML = disabled ? 
        `<i class="fas fa-spinner fa-spin"></i> ${text}` :
        `<i class="fas fa-video"></i> ${text}`;
    button.disabled = disabled;
}

// =====================
// BASIC VIDEO/AUDIO FUNCTIONS
// =====================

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

function createLocalVideoElement() {
    const videoItem = document.createElement('div');
    videoItem.className = 'video-item local-video';
    videoItem.id = 'local-video-container';
    videoItem.innerHTML = `
        <video autoplay muted playsinline></video>
        <div class="video-label">You</div>
        <div class="video-status">
            <div class="status-indicator audio-on">Audio On</div>
            <div class="status-indicator video-on">Video On</div>
        </div>
    `;
    
    const video = videoItem.querySelector('video');
    video.srcObject = localStream;
    
    videoGrid.appendChild(videoItem);
}

function toggleAudioHandler() {
    if (localStream) {
        const audioTrack = localStream.getAudioTracks()[0];
        if (audioTrack) {
            audioTrack.enabled = !audioTrack.enabled;
            toggleAudio.classList.toggle('muted', !audioTrack.enabled);
            toggleAudio.innerHTML = audioTrack.enabled ? 
                '<i class="fas fa-microphone"></i>' : 
                '<i class="fas fa-microphone-slash"></i>';
            
            // Update local video status
            updateLocalVideoStatus('audio', audioTrack.enabled);
        }
    }
}

function toggleVideoHandler() {
    if (localStream) {
        const videoTrack = localStream.getVideoTracks()[0];
        if (videoTrack) {
            videoTrack.enabled = !videoTrack.enabled;
            toggleVideo.classList.toggle('muted', !videoTrack.enabled);
            toggleVideo.innerHTML = videoTrack.enabled ? 
                '<i class="fas fa-video"></i>' : 
                '<i class="fas fa-video-slash"></i>';
            
            // Update local video status
            updateLocalVideoStatus('video', videoTrack.enabled);
        }
    }
}

function updateLocalVideoStatus(type, enabled) {
    const localVideoContainer = document.getElementById('local-video-container');
    if (localVideoContainer) {
        const statusElement = localVideoContainer.querySelector(`.${type}-on`);
        if (statusElement) {
            statusElement.textContent = type === 'audio' ? 
                (enabled ? 'Audio On' : 'Audio Off') :
                (enabled ? 'Video On' : 'Video Off');
            statusElement.style.color = enabled ? '#10b981' : '#ef4444';
        }
    }
}

function toggleChatHandler() {
    chatSidebar.classList.toggle('collapsed');
    const icon = toggleChatButton.querySelector('i');
    icon.className = chatSidebar.classList.contains('collapsed') ? 
        'fas fa-comments' : 'fas fa-comments';
}

function toggleParticipantsHandler() {
    participantsSidebar.classList.toggle('collapsed');
    const icon = toggleParticipants.querySelector('i');
    icon.className = participantsSidebar.classList.contains('collapsed') ? 
        'fas fa-users' : 'fas fa-users';
}

function sendChatMessage() {
    const message = chatInput.value.trim();
    if (message && socket) {
        socket.emit('send-message', {
            text: message
        });
        chatInput.value = '';
    }
}

function addChatMessage(message) {
    const messageElement = document.createElement('div');
    messageElement.className = 'chat-message';
    messageElement.innerHTML = `
        <div class="message-header">
            <span class="message-sender">${message.userName}</span>
            <span class="message-time">${new Date(message.timestamp).toLocaleTimeString()}</span>
        </div>
        <div class="message-text">${message.text}</div>
    `;
    
    chatMessages.appendChild(messageElement);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

// =====================
// WEBRTC FUNCTIONS
// =====================

function createPeerConnection(remoteSocketId, remoteUserName) {
    console.log('🔗 Creating peer connection to:', remoteUserName);
    
    if (peerConnections.has(remoteSocketId)) {
        console.log('⚠️ Peer connection already exists for:', remoteSocketId);
        return;
    }
    
    const peerConnection = new RTCPeerConnection({
        iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' }
        ]
    });
    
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

function createRemoteVideoElement(socketId, userName, stream) {
    // Remove existing video if any
    removeVideoElement(socketId);
    
    const videoItem = document.createElement('div');
    videoItem.className = 'video-item remote-video';
    videoItem.id = `remote-video-${socketId}`;
    videoItem.innerHTML = `
        <video autoplay playsinline></video>
        <div class="video-label">${userName}</div>
        <div class="video-status">
            <div class="status-indicator audio-on">Audio On</div>
            <div class="status-indicator video-on">Video On</div>
        </div>
    `;
    
    const video = videoItem.querySelector('video');
    video.srcObject = stream;
    
    videoGrid.appendChild(videoItem);
}

function removeVideoElement(socketId) {
    const existingVideo = document.getElementById(`remote-video-${socketId}`);
    if (existingVideo) {
        existingVideo.remove();
    }
}

// =====================
// NEW FEATURES
// =====================

// NEW FEATURE: Screen Sharing
async function startScreenShare() {
    try {
        console.log('🖥️ Starting screen share...');
        
        // Get screen stream
        screenStream = await navigator.mediaDevices.getDisplayMedia({
            video: {
                cursor: 'always',
                displaySurface: 'window'
            },
            audio: true // Capture system audio if available
        });
        
        // Create screen share video element
        createScreenShareElement();
        
        // Replace local video track in all peer connections
        const videoTrack = screenStream.getVideoTracks()[0];
        peerConnections.forEach((pc, socketId) => {
            const sender = pc.getSenders().find(s => 
                s.track && s.track.kind === 'video'
            );
            if (sender) {
                sender.replaceTrack(videoTrack);
            }
        });
        
        // Update UI
        shareScreenBtn.style.display = 'none';
        stopScreenShareBtn.style.display = 'flex';
        isScreenSharing = true;
        
        // Notify others
        socket.emit('screen-share-started', { withAudio: true });
        
        // Handle when user stops screen share via browser UI
        videoTrack.onended = stopScreenShare;
        
        console.log('✅ Screen sharing started');
        
    } catch (error) {
        console.error('❌ Screen share failed:', error);
        alert('Screen sharing failed or was cancelled.');
    }
}

function stopScreenShare() {
    if (!isScreenSharing) return;
    
    console.log('🖥️ Stopping screen share...');
    
    // Stop screen stream
    if (screenStream) {
        screenStream.getTracks().forEach(track => track.stop());
        screenStream = null;
    }
    
    // Remove screen share element
    const screenShareElement = document.getElementById('screen-share-container');
    if (screenShareElement) {
        screenShareElement.remove();
    }
    
    // Restore camera track in all peer connections
    if (localStream) {
        const videoTrack = localStream.getVideoTracks()[0];
        peerConnections.forEach((pc, socketId) => {
            const sender = pc.getSenders().find(s => 
                s.track && s.track.kind === 'video'
            );
            if (sender) {
                sender.replaceTrack(videoTrack);
            }
        });
    }
    
    // Update UI
    shareScreenBtn.style.display = 'flex';
    stopScreenShareBtn.style.display = 'none';
    isScreenSharing = false;
    
    // Notify others
    socket.emit('screen-share-stopped');
    
    console.log('✅ Screen sharing stopped');
}

function createScreenShareElement() {
    const screenShareContainer = document.createElement('div');
    screenShareContainer.className = 'video-item screen-share';
    screenShareContainer.id = 'screen-share-container';
    screenShareContainer.innerHTML = `
        <video autoplay muted playsinline></video>
        <div class="video-label">Your Screen</div>
        <div class="screen-share-indicator">
            <i class="fas fa-desktop"></i> Screen Sharing
        </div>
    `;
    
    const video = screenShareContainer.querySelector('video');
    video.srcObject = screenStream;
    
    // Add to top of video grid
    videoGrid.insertBefore(screenShareContainer, videoGrid.firstChild);
}

// NEW FEATURE: Background Effects
function setupBackgroundEffects() {
    const backgroundEffects = [
        { id: 'none', name: 'No Effect', icon: 'fas fa-times' },
        { id: 'blur', name: 'Blur', icon: 'fas fa-droplet' },
        { id: 'virtual1', name: 'Office', icon: 'fas fa-building' },
        { id: 'virtual2', name: 'Nature', icon: 'fas fa-tree' },
        { id: 'virtual3', name: 'Abstract', icon: 'fas fa-shapes' }
    ];
    
    backgroundEffects.forEach(effect => {
        const option = document.createElement('div');
        option.className = `background-option ${currentBackgroundEffect === effect.id ? 'active' : ''}`;
        option.dataset.effect = effect.id;
        option.innerHTML = `
            <i class="${effect.icon}"></i>
            <span>${effect.name}</span>
        `;
        option.addEventListener('click', () => applyBackgroundEffect(effect.id));
        backgroundOptions.appendChild(option);
    });
}

function toggleBackgroundEffectsModal() {
    backgroundEffectsModal.classList.toggle('hidden');
}

function closeBackgroundModalHandler() {
    backgroundEffectsModal.classList.add('hidden');
}

function applyBackgroundEffect(effectId) {
    console.log('🎨 Applying background effect:', effectId);
    
    currentBackgroundEffect = effectId;
    
    // Update active state in UI
    document.querySelectorAll('.background-option').forEach(option => {
        option.classList.toggle('active', option.dataset.effect === effectId);
    });
    
    // Apply effect to local video (conceptual - would need proper implementation)
    const localVideo = document.querySelector('#local-video-container video');
    if (localVideo) {
        // In a real implementation, you would use a library like TensorFlow.js
        // or WebGL shaders to apply background effects
        localVideo.style.filter = effectId === 'blur' ? 'blur(10px)' : 'none';
    }
    
    // Notify others about background change
    socket.emit('background-effect-changed', { effect: effectId });
    
    // Close modal after selection
    closeBackgroundModalHandler();
}

// NEW FEATURE: Room Settings and Member Management
function toggleRoomSettingsModal() {
    if (!isAdmin) {
        alert('Only room admins can change room settings.');
        return;
    }
    roomSettingsModal.classList.toggle('hidden');
}

function closeRoomSettingsHandler() {
    roomSettingsModal.classList.add('hidden');
}

function generateInviteLink() {
    socket.emit('generate-invite-link', (response) => {
        if (response.success) {
            // Copy to clipboard
            navigator.clipboard.writeText(response.link).then(() => {
                alert('Invite link copied to clipboard!');
            }).catch(() => {
                // Fallback: show link in alert
                alert(`Invite link: ${response.link}`);
            });
        } else {
            alert('Failed to generate invite link.');
        }
    });
}

function toggleRecording() {
    if (!isAdmin) {
        alert('Only room admins can start recording.');
        return;
    }
    
    if (confirm('Start recording this session? Participants will be notified.')) {
        socket.emit('start-recording');
    }
}

function toggleMoreOptionsMenu() {
    moreOptionsMenu.classList.toggle('hidden');
}

function setupModalCloseHandlers() {
    // Close modals when clicking outside
    document.addEventListener('click', (e) => {
        if (!backgroundEffectsModal.contains(e.target) && !backgroundEffectsBtn.contains(e.target)) {
            backgroundEffectsModal.classList.add('hidden');
        }
        if (!roomSettingsModal.contains(e.target) && !roomSettingsBtn.contains(e.target)) {
            roomSettingsModal.classList.add('hidden');
        }
        if (!moreOptionsMenu.contains(e.target) && !moreOptionsBtn.contains(e.target)) {
            moreOptionsMenu.classList.add('hidden');
        }
    });
}

// =====================
// UPDATED PARTICIPANT LIST WITH CALL BUTTONS
// =====================

function addParticipant(participant) {
    const existingParticipant = document.querySelector(`[data-socket-id="${participant.socketId}"]`);
    if (existingParticipant) return;

    const isCurrentUser = participant.socketId === socket.id;
    
    const participantElement = document.createElement('div');
    participantElement.className = 'participant-item';
    participantElement.setAttribute('data-socket-id', participant.socketId);
    participantElement.setAttribute('data-user-id', participant.id);
    
    let adminBadge = participant.isAdmin ? '<span class="admin-badge">Admin</span>' : '';
    let actionButtons = '';
    
    if (!isCurrentUser) {
        actionButtons = `
            <div class="participant-actions">
                <button class="participant-action-btn video-call" onclick="startDirectCall('${participant.socketId}', '${participant.id}', 'video')" title="Video Call">
                    <i class="fas fa-video"></i>
                </button>
                <button class="participant-action-btn audio-call" onclick="startDirectCall('${participant.socketId}', '${participant.id}', 'audio')" title="Audio Call">
                    <i class="fas fa-phone"></i>
                </button>
                ${isAdmin ? `
                    <button class="participant-action-btn remove-user" onclick="removeParticipantFromRoom('${participant.socketId}')" title="Remove from room">
                        <i class="fas fa-user-slash"></i>
                    </button>
                    ${!participant.isAdmin ? `
                        <button class="participant-action-btn promote-user" onclick="promoteToAdmin('${participant.socketId}')" title="Make admin">
                            <i class="fas fa-crown"></i>
                        </button>
                    ` : ''}
                ` : ''}
            </div>
        `;
    }
    
    participantElement.innerHTML = `
        <div class="participant-avatar">${participant.name.charAt(0).toUpperCase()}</div>
        <div class="participant-info">
            <div class="participant-name">
                ${participant.name} ${isCurrentUser ? '(You)' : ''}
                ${adminBadge}
            </div>
            <div class="participant-status">In call</div>
        </div>
        ${actionButtons}
    `;
    
    participantsList.appendChild(participantElement);
    updateParticipantCount();
}

// Admin functions
function removeParticipantFromRoom(socketId) {
    if (confirm('Are you sure you want to remove this participant from the room?')) {
        socket.emit('remove-participant', socketId);
    }
}

function promoteToAdmin(socketId) {
    socket.emit('promote-to-admin', socketId);
}

// =====================
// ENHANCED SOCKET EVENT HANDLERS WITH DIRECT CALLS
// =====================

function initializeSocket(userName, roomId) {
    return new Promise((resolve, reject) => {
        socket = io({
            transports: ['websocket', 'polling']
        });
        
        socket.on('connect', () => {
            console.log('✅ Connected to server:', socket.id);
            updateConnectionStatus('Connected to server', 'connected');
            
            const userData = {
                id: generateUserId(),
                name: userName,
                roomId: roomId
            };
            
            currentUser = userData;
            currentRoom = roomId;
            
            socket.emit('join-room', roomId, userData);
        });
        
        socket.on('room-joined', async (data) => {
            console.log('✅ Joined room:', data.roomId);
            isAdmin = data.isAdmin;
            
            showMainApp(userName, data.roomId, data.participants);
            await startCamera();
            
            // Connect to existing participants
            data.participants.forEach(participant => {
                if (participant.socketId !== socket.id) {
                    createPeerConnection(participant.socketId, participant.name);
                }
            });
            
            // Enable admin features if applicable
            if (isAdmin) {
                document.querySelectorAll('.admin-only').forEach(el => {
                    el.style.display = 'flex';
                });
            }
            
            resolve();
        });
        
        // =====================
        // DIRECT CALL SOCKET HANDLERS - ADD THESE
        // =====================
        socket.on('incoming-direct-call', (data) => {
            handleIncomingDirectCall(data);
        });
        
        socket.on('direct-call-accepted', (data) => {
            handleDirectCallAccepted(data);
        });
        
        socket.on('direct-call-rejected', (data) => {
            handleDirectCallRejected(data);
        });
        
        socket.on('direct-call-ended', (data) => {
            handleDirectCallEnded(data);
        });
        
        // NEW SOCKET EVENT HANDLERS
        socket.on('user-started-screen-share', (data) => {
            console.log('🖥️ User started screen share:', data.userName);
            showNotification(`${data.userName} started screen sharing`, 'info');
        });
        
        socket.on('user-stopped-screen-share', (data) => {
            console.log('🖥️ User stopped screen share:', data.userName);
            showNotification(`${data.userName} stopped screen sharing`, 'info');
        });
        
        socket.on('user-background-changed', (data) => {
            console.log('🎨 User changed background:', data.userName, data.effect);
            // Update UI for remote user if needed
        });
        
        socket.on('room-settings-updated', (settings) => {
            console.log('⚙️ Room settings updated:', settings);
            showNotification('Room settings have been updated', 'success');
        });
        
        socket.on('promoted-to-admin', () => {
            isAdmin = true;
            showNotification('You have been promoted to room admin!', 'success');
            document.querySelectorAll('.admin-only').forEach(el => {
                el.style.display = 'flex';
            });
        });
        
        socket.on('removed-from-room', (data) => {
            alert(`You have been removed from the room: ${data.reason}`);
            leaveCall();
        });
        
        socket.on('recording-started', (data) => {
            showNotification(`Recording started by ${data.startedBy}`, 'warning');
            recordingBtn.classList.add('recording-active');
        });
        
        socket.on('recording-stopped', () => {
            showNotification('Recording stopped', 'info');
            recordingBtn.classList.remove('recording-active');
        });
        
        socket.on('error', (data) => {
            showNotification(data.message, 'error');
        });
        
        socket.on('success', (data) => {
            showNotification(data.message, 'success');
        });
        
        // Existing socket handlers
        socket.on('user-joined', (user) => {
            console.log('👋 User joined:', user.name);
            addParticipant(user);
            if (user.socketId !== socket.id) {
                createPeerConnection(user.socketId, user.name);
            }
        });
        
        socket.on('user-left', (user) => {
            console.log('👋 User left:', user.userName);
            removeParticipant(user.socketId);
            removeVideoElement(user.socketId);
            if (peerConnections.has(user.socketId)) {
                peerConnections.get(user.socketId).close();
                peerConnections.delete(user.socketId);
            }
        });
        
        socket.on('participants-updated', (participants) => {
            updateParticipantsList(participants);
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
        
        // Chat messages
        socket.on('new-message', (message) => {
            addChatMessage(message);
        });
        
        socket.on('connect_error', (error) => {
            console.error('❌ Connection failed:', error);
            updateConnectionStatus('Connection failed', 'error');
            reject(error);
        });
        
        socket.on('disconnect', () => {
            console.log('❌ Disconnected from server');
            updateConnectionStatus('Disconnected', 'disconnected');
        });
    });
}

async function handleOffer(remoteSocketId, offer, remoteUserName) {
    console.log('🤔 Handling offer from:', remoteUserName);
    
    if (!localStream) {
        await startCamera();
    }
    
    const peerConnection = new RTCPeerConnection({
        iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' }
        ]
    });
    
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

// Enhanced leave call function
function leaveCall() {
    // Stop screen share if active
    if (isScreenSharing) {
        stopScreenShare();
    }
    
    // End any active direct call
    if (activeDirectCall) {
        endDirectCall();
    }
    
    if (socket) {
        socket.disconnect();
    }
    
    if (localStream) {
        localStream.getTracks().forEach(track => track.stop());
    }
    
    peerConnections.forEach(pc => pc.close());
    peerConnections.clear();
    
    videoGrid.innerHTML = '';
    
    app.classList.add('hidden');
    loginModal.style.display = 'flex';
    
    loginForm.reset();
    roomIdInput.value = 'default-room';
    
    // Reset state
    isAdmin = false;
    isScreenSharing = false;
    currentBackgroundEffect = 'none';
    activeDirectCall = null;
}

// Utility functions
function showMainApp(userName, roomId, participants) {
    loginModal.style.display = 'none';
    app.classList.remove('hidden');
    
    userInfo.textContent = userName;
    roomInfo.textContent = `Room: ${roomId}`;
    
    updateParticipantsList(participants);
    updateLoginButton('Join Call', false);
}

function updateParticipantsList(participants) {
    participantsList.innerHTML = '';
    
    if (participants.length === 0) {
        participantsList.innerHTML = `
            <div class="participant-item empty-state">
                <div class="participant-info">
                    <div class="participant-name">No participants yet</div>
                    <div class="participant-status">Waiting for others to join...</div>
                </div>
            </div>
        `;
    } else {
        participants.forEach(participant => {
            addParticipant(participant);
        });
    }
    
    updateParticipantCount();
}

function removeParticipant(socketId) {
    const participantElement = document.querySelector(`[data-socket-id="${socketId}"]`);
    if (participantElement) {
        participantElement.remove();
        updateParticipantCount();
    }
    
    // Show empty state if no participants
    if (participantsList.children.length === 0) {
        participantsList.innerHTML = `
            <div class="participant-item empty-state">
                <div class="participant-info">
                    <div class="participant-name">No participants yet</div>
                    <div class="participant-status">Waiting for others to join...</div>
                </div>
            </div>
        `;
    }
}

function updateParticipantCount() {
    const count = participantsList.querySelectorAll('.participant-item:not(.empty-state)').length;
    participantCount.textContent = count;
}

function updateConnectionStatus(message, status) {
    const statusElement = connectionStatus;
    const icon = statusElement.querySelector('i');
    const text = statusElement.querySelector('span');
    
    statusElement.className = `connection-status ${status}`;
    text.textContent = message;
}

function generateUserId() {
    return 'user_' + Math.random().toString(36).substr(2, 9);
}

// Utility function to show notifications
function showNotification(message, type = 'info') {
    // Create notification element
    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    notification.innerHTML = `
        <div class="notification-content">
            <i class="fas fa-${getNotificationIcon(type)}"></i>
            <span>${message}</span>
        </div>
    `;
    
    document.body.appendChild(notification);
    
    // Remove after 5 seconds
    setTimeout(() => {
        notification.remove();
    }, 5000);
}

function getNotificationIcon(type) {
    const icons = {
        'info': 'info-circle',
        'success': 'check-circle',
        'warning': 'exclamation-triangle',
        'error': 'exclamation-circle'
    };
    return icons[type] || 'info-circle';
}

// Make functions available globally
window.removeParticipantFromRoom = removeParticipantFromRoom;
window.promoteToAdmin = promoteToAdmin;
window.startDirectCall = startDirectCall;
window.endDirectCall = endDirectCall;
window.debugAudio = function() {
    console.log('Audio debug information would go here');
};
window.generateInviteLink = generateInviteLink;