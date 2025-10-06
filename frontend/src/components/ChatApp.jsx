import React, { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import axios from 'axios';
import { Phone, PhoneOff, Video, VideoOff, Mic, MicOff, Send, Users, Settings, Plus, X, LogOut } from 'lucide-react';

const ChatApp = ({ user, onLogout }) => {
  // Socket and connection states
  const [socket, setSocket] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  
  // Chat states
  const [rooms, setRooms] = useState([]);
  const [activeRoom, setActiveRoom] = useState(null);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [typing, setTyping] = useState(new Set());
  
  // Video call states
  const [isInCall, setIsInCall] = useState(false);
  const [incomingCall, setIncomingCall] = useState(null);
  const [isVideoEnabled, setIsVideoEnabled] = useState(true);
  const [isAudioEnabled, setIsAudioEnabled] = useState(true);
  const [callPartner, setCallPartner] = useState(null);
  
  // Room creation modal
  const [showCreateRoomModal, setShowCreateRoomModal] = useState(false);
  const [newRoomData, setNewRoomData] = useState({
    name: '',
    description: ''
  });

  // Browse rooms modal
  const [showBrowseRooms, setShowBrowseRooms] = useState(false);
  const [publicRooms, setPublicRooms] = useState([]);
  
  // WebRTC refs
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const peerConnection = useRef(null);
  const localStream = useRef(null);
  
  // Typing timeout ref
  const typingTimeoutRef = useRef(null);

  const userToken = localStorage.getItem('token');
  const currentUser = JSON.parse(localStorage.getItem('user') || '{}');

  // Initialize socket connection
  useEffect(() => {
    if (!userToken) return;

    const newSocket = io('http://localhost:5000', {
      auth: { token: userToken }
    });

    newSocket.on('connect', () => {
      setIsConnected(true);
      console.log('Connected to server');
    });

    newSocket.on('disconnect', () => {
      setIsConnected(false);
      console.log('Disconnected from server');
    });

    // Chat event listeners
    newSocket.on('room-joined', (data) => {
      setActiveRoom(data.room);
      setMessages(data.messages);
    });

    newSocket.on('new-message', (message) => {
      setMessages(prev => [...prev, message]);
    });

    newSocket.on('user-online', (user) => {
      setOnlineUsers(prev => [...prev.filter(u => u.userId !== user.userId), user]);
    });

    newSocket.on('user-offline', (user) => {
      setOnlineUsers(prev => prev.filter(u => u.userId !== user.userId));
    });

    newSocket.on('online-users', (users) => {
      setOnlineUsers(users);
    });

    newSocket.on('user-typing', (data) => {
      setTyping(prev => new Set([...prev, data.userId]));
    });

    newSocket.on('user-stopped-typing', (data) => {
      setTyping(prev => {
        const newSet = new Set(prev);
        newSet.delete(data.userId);
        return newSet;
      });
    });

    // Video call event listeners
    newSocket.on('incoming-call', handleIncomingCall);
    newSocket.on('call-answered', handleCallAnswered);
    newSocket.on('call-rejected', handleCallRejected);
    newSocket.on('ice-candidate', handleIceCandidate);
    newSocket.on('call-ended', handleCallEnded);

    setSocket(newSocket);

    return () => {
      newSocket.disconnect();
    };
  }, [userToken]);

  // Fetch rooms on component mount
  useEffect(() => {
    if (!userToken) return;
    fetchRooms();
  }, [userToken]);

  const fetchRooms = async () => {
    try {
      const response = await axios.get('http://localhost:5000/api/rooms', {
        headers: { Authorization: `Bearer ${userToken}` }
      });
      setRooms(response.data);
    } catch (error) {
      console.error('Error fetching rooms:', error);
    }
  };

  // Create new room
  const createRoom = async () => {
    if (!newRoomData.name.trim()) {
      alert('Room name is required');
      return;
    }

    try {
      const response = await axios.post(
        'http://localhost:5000/api/rooms',
        newRoomData,
        {
          headers: { Authorization: `Bearer ${userToken}` }
        }
      );

      setRooms([...rooms, response.data]);
      setShowCreateRoomModal(false);
      setNewRoomData({ name: '', description: '' });
    } catch (error) {
      console.error('Error creating room:', error);
      alert('Failed to create room');
    }
  };

  // Fetch public rooms
  const fetchPublicRooms = async () => {
    try {
      const response = await axios.get('http://localhost:5000/api/rooms/public', {
        headers: { Authorization: `Bearer ${userToken}` }
      });
      setPublicRooms(response.data);
      setShowBrowseRooms(true);
    } catch (error) {
      console.error('Error fetching public rooms:', error);
      alert('Failed to fetch public rooms');
    }
  };

  // Join public room
  const joinPublicRoom = async (roomId) => {
    try {
      await axios.post(
        `http://localhost:5000/api/rooms/${roomId}/join`,
        {},
        { headers: { Authorization: `Bearer ${userToken}` } }
      );
      
      // Refresh rooms list
      await fetchRooms();
      setShowBrowseRooms(false);
      alert('Joined room successfully!');
    } catch (error) {
      console.error('Error joining room:', error);
      alert('Failed to join room');
    }
  };

  // WebRTC setup
  const setupPeerConnection = () => {
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
    });

    pc.onicecandidate = (event) => {
      if (event.candidate && socket && callPartner) {
        socket.emit('ice-candidate', {
          targetUserId: callPartner.userId,
          candidate: event.candidate
        });
      }
    };

    pc.ontrack = (event) => {
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = event.streams[0];
      }
    };

    return pc;
  };

  // Video call handlers
  const handleIncomingCall = async (data) => {
    setIncomingCall(data);
  };

  const handleCallAnswered = async (data) => {
    if (peerConnection.current) {
      await peerConnection.current.setRemoteDescription(data.answer);
    }
  };

  const handleCallRejected = () => {
    endCall();
  };

  const handleIceCandidate = async (data) => {
    if (peerConnection.current && data.candidate) {
      await peerConnection.current.addIceCandidate(data.candidate);
    }
  };

  const handleCallEnded = () => {
    endCall();
  };

  // Start video call
  const startCall = async (targetUser) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true
      });

      localStream.current = stream;
      setIsInCall(true);
      setCallPartner(targetUser);

      setTimeout(() => {
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
      }, 100);

      peerConnection.current = setupPeerConnection();

      stream.getTracks().forEach(track => {
        peerConnection.current.addTrack(track, stream);
      });

      const offer = await peerConnection.current.createOffer();
      await peerConnection.current.setLocalDescription(offer);

      socket.emit('call-user', {
        targetUserId: targetUser.userId,
        offer: offer,
        roomId: activeRoom?.id
      });
    } catch (error) {
      console.error('Error starting call:', error);
      alert('Failed to start call. Please check camera/microphone permissions.');
    }
  };

  // Answer call
  const answerCall = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true
      });

      localStream.current = stream;
      setIsInCall(true);
      setCallPartner({ userId: incomingCall.callerId, username: incomingCall.callerName });
      setIncomingCall(null);

      setTimeout(() => {
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
      }, 100);

      peerConnection.current = setupPeerConnection();

      stream.getTracks().forEach(track => {
        peerConnection.current.addTrack(track, stream);
      });

      await peerConnection.current.setRemoteDescription(incomingCall.offer);
      const answer = await peerConnection.current.createAnswer();
      await peerConnection.current.setLocalDescription(answer);

      socket.emit('call-answer', {
        callerId: incomingCall.callerId,
        answer: answer
      });
    } catch (error) {
      console.error('Error answering call:', error);
      alert('Failed to answer call. Please check camera/microphone permissions.');
    }
  };

  // Reject call
  const rejectCall = () => {
    socket.emit('call-reject', { callerId: incomingCall.callerId });
    setIncomingCall(null);
  };

  // End call
  const endCall = () => {
    if (peerConnection.current) {
      peerConnection.current.close();
      peerConnection.current = null;
    }

    if (localStream.current) {
      localStream.current.getTracks().forEach(track => track.stop());
      localStream.current = null;
    }

    if (callPartner && socket) {
      socket.emit('end-call', { targetUserId: callPartner.userId });
    }

    setIsInCall(false);
    setCallPartner(null);
    setIncomingCall(null);

    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
  };

  // Toggle video/audio
  const toggleVideo = () => {
    if (localStream.current) {
      const videoTrack = localStream.current.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        setIsVideoEnabled(videoTrack.enabled);
      }
    }
  };

  const toggleAudio = () => {
    if (localStream.current) {
      const audioTrack = localStream.current.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        setIsAudioEnabled(audioTrack.enabled);
      }
    }
  };

  // Join room
  const joinRoom = (room) => {
    if (socket) {
      socket.emit('join-room', room.id);
    }
  };

  // Send message
  const sendMessage = () => {
    if (newMessage.trim() && socket && activeRoom) {
      socket.emit('send-message', {
        roomId: activeRoom.id,
        content: newMessage.trim(),
        messageType: 'TEXT'
      });
      setNewMessage('');
      
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
      socket.emit('typing-stop', { roomId: activeRoom.id });
    }
  };

  // Handle typing
  const handleTyping = (e) => {
    setNewMessage(e.target.value);
    
    if (socket && activeRoom) {
      socket.emit('typing-start', { roomId: activeRoom.id });
      
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
      
      typingTimeoutRef.current = setTimeout(() => {
        socket.emit('typing-stop', { roomId: activeRoom.id });
      }, 1000);
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  // Format message time
  const formatTime = (timestamp) => {
    return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const handleLogout = () => {
    if (socket) {
      socket.disconnect();
    }
    onLogout();
  };

  return (
    <div className="flex h-screen bg-gray-900 text-white">
      {/* Sidebar */}
      <div className="w-64 bg-gray-800 flex flex-col">
        {/* Header with user info */}
        <div className="p-4 border-b border-gray-700">
          <div className="flex items-center justify-between mb-3">
            <h1 className="text-xl font-bold">Chat App</h1>
            <button
              onClick={handleLogout}
              className="text-gray-400 hover:text-red-400 transition-colors"
              title="Logout"
            >
              <LogOut size={18} />
            </button>
          </div>
          <div className="flex items-center space-x-2">
            <div className={`w-3 h-3 rounded-full ${isConnected ? 'bg-green-500' : 'bg-red-500'}`}></div>
            <span className="text-sm text-gray-400">{currentUser.username}</span>
          </div>
        </div>

        {/* Rooms List */}
        <div className="flex-1 overflow-y-auto">
          <div className="p-3">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-semibold text-gray-400">ROOMS</h2>
              <div className="flex space-x-2">
                <button
                  onClick={fetchPublicRooms}
                  className="text-green-400 hover:text-green-300 transition-colors"
                  title="Browse Public Rooms"
                >
                  <Users size={18} />
                </button>
                <button
                  onClick={() => setShowCreateRoomModal(true)}
                  className="text-blue-400 hover:text-blue-300 transition-colors"
                  title="Create Room"
                >
                  <Plus size={18} />
                </button>
              </div>
            </div>
            {rooms.length === 0 ? (
              <p className="text-sm text-gray-500 text-center py-4">No rooms yet. Create one!</p>
            ) : (
              rooms.map((room) => (
                <div
                  key={room.id}
                  onClick={() => joinRoom(room)}
                  className={`p-3 rounded cursor-pointer mb-2 transition-colors ${
                    activeRoom?.id === room.id ? 'bg-blue-600' : 'bg-gray-700 hover:bg-gray-600'
                  }`}
                >
                  <div className="font-medium"># {room.name}</div>
                  <div className="text-xs text-gray-400">{room.members?.length || 0} members</div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Online Users */}
        <div className="border-t border-gray-700 p-3">
          <h2 className="text-sm font-semibold text-gray-400 mb-2">ONLINE ({onlineUsers.length})</h2>
          <div className="space-y-2 max-h-40 overflow-y-auto">
            {onlineUsers.length === 0 ? (
              <p className="text-xs text-gray-500">No users online</p>
            ) : (
              onlineUsers.map((user) => (
                <div key={user.userId} className="flex items-center justify-between text-sm">
                  <span className="truncate flex-1">{user.username}</span>
                  <div className="flex space-x-1">
                    <button
                      onClick={() => startCall(user)}
                      className="p-1 text-gray-400 hover:text-green-400 disabled:opacity-50"
                      disabled={isInCall}
                      title="Audio Call"
                    >
                      <Phone size={14} />
                    </button>
                    <button
                      onClick={() => startCall(user)}
                      className="p-1 text-gray-400 hover:text-blue-400 disabled:opacity-50"
                      disabled={isInCall}
                      title="Video Call"
                    >
                      <Video size={14} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col">
        {activeRoom ? (
          <>
            {/* Chat Header */}
            {/* Chat Header */}
             <div className="bg-gray-800 p-4 border-b border-gray-700 flex justify-between items-center">
               <div className="flex items-center space-x-3">
                 <button
                   onClick={() => setActiveRoom(null)}
                   className="text-gray-400 hover:text-white transition-colors"
                   title="Leave Room"
                 >
                   <X size={20} />
                 </button>
                 <div>
                   <h2 className="text-lg font-semibold"># {activeRoom.name}</h2>
                   <p className="text-sm text-gray-400">{activeRoom.description || 'No description'}</p>
                 </div>
               </div>
               <div className="flex items-center space-x-2">
                 <Users size={20} className="text-gray-400" />
                 <span className="text-sm text-gray-400">{activeRoom.members?.length || 0}</span>
               </div>
             </div> 
             
            {/* Messages Area */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {messages.length === 0 ? (
                <div className="text-center text-gray-500 mt-8">
                  <p>No messages yet. Start the conversation!</p>
                </div>
              ) : (
                messages.map((message) => (
                  <div key={message.id} className="flex space-x-3">
                    <div className="w-8 h-8 bg-blue-500 rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0">
                      {message.sender.username[0].toUpperCase()}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center space-x-2 mb-1">
                        <span className="font-medium">{message.sender.username}</span>
                        <span className="text-xs text-gray-400">{formatTime(message.createdAt)}</span>
                      </div>
                      <div className="text-gray-100">{message.content}</div>
                    </div>
                  </div>
                ))
              )}
              
              {/* Typing indicators */}
              {typing.size > 0 && (
                <div className="text-sm text-gray-400 italic">
                  {Array.from(typing).map(userId => {
                    const user = onlineUsers.find(u => u.userId === userId);
                    return user?.username;
                  }).filter(Boolean).join(', ')} {typing.size === 1 ? 'is' : 'are'} typing...
                </div>
              )}
            </div>

            {/* Message Input */}
            <div className="bg-gray-800 p-4 border-t border-gray-700">
              <div className="flex space-x-2">
                <input
                  type="text"
                  value={newMessage}
                  onChange={handleTyping}
                  onKeyPress={handleKeyPress}
                  placeholder={`Message # ${activeRoom.name}`}
                  className="flex-1 bg-gray-700 text-white px-4 py-2 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  onClick={sendMessage}
                  disabled={!newMessage.trim()}
                  className="bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Send size={18} />
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center text-gray-400">
              <h2 className="text-2xl font-semibold mb-2">Welcome to Chat App</h2>
              <p className="mb-4">Select a room to start chatting</p>
              <button
                onClick={() => setShowCreateRoomModal(true)}
                className="bg-blue-600 hover:bg-blue-700 px-6 py-2 rounded-lg transition-colors inline-flex items-center space-x-2"
              >
                <Plus size={18} />
                <span>Create a Room</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Create Room Modal */}
      {showCreateRoomModal && (
        <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-lg p-6 w-full max-w-md mx-4 border border-gray-700">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl font-semibold">Create New Room</h3>
              <button
                onClick={() => setShowCreateRoomModal(false)}
                className="text-gray-400 hover:text-white"
              >
                <X size={20} />
              </button>
            </div>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  Room Name *
                </label>
                <input
                  type="text"
                  value={newRoomData.name}
                  onChange={(e) => setNewRoomData({ ...newRoomData, name: e.target.value })}
                  placeholder="e.g., General Chat"
                  className="w-full bg-gray-700 text-white px-4 py-2 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  Description (optional)
                </label>
                <textarea
                  value={newRoomData.description}
                  onChange={(e) => setNewRoomData({ ...newRoomData, description: e.target.value })}
                  placeholder="What's this room about?"
                  rows={3}
                  className="w-full bg-gray-700 text-white px-4 py-2 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              
              <div className="flex space-x-3">
                <button
                  onClick={() => setShowCreateRoomModal(false)}
                  className="flex-1 bg-gray-700 hover:bg-gray-600 px-4 py-2 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={createRoom}
                  disabled={!newRoomData.name.trim()}
                  className="flex-1 bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Create Room
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Browse Rooms Modal */}
      {showBrowseRooms && (
        <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-lg p-6 w-full max-w-md mx-4 border border-gray-700 max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl font-semibold">Browse Public Rooms</h3>
              <button
                onClick={() => setShowBrowseRooms(false)}
                className="text-gray-400 hover:text-white"
              >
                <X size={20} />
              </button>
            </div>
            
            {publicRooms.length === 0 ? (
              <p className="text-gray-400 text-center py-8">No public rooms available</p>
            ) : (
              <div className="space-y-2">
                {publicRooms.map((room) => (
                  <div key={room.id} className="bg-gray-700 p-4 rounded-lg">
                    <div className="flex items-center justify-between">
                      <div className="flex-1">
                        <h4 className="font-medium"># {room.name}</h4>
                        <p className="text-sm text-gray-400">{room.description || 'No description'}</p>
                        <p className="text-xs text-gray-500 mt-1">
                          {room.members.length} members · {room._count.messages} messages
                        </p>
                      </div>
                      <button
                        onClick={() => joinPublicRoom(room.id)}
                        className="bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded-lg text-sm ml-3"
                      >
                        Join
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Video Call Modal */}
      {isInCall && (
        <div className="fixed inset-0 bg-black bg-opacity-95 flex items-center justify-center z-50">
          <div className="relative w-full h-full">
            {/* Remote video (main) */}
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="w-full h-full object-cover"
            />
            
            {/* Local video (picture-in-picture) */}
            <div className="absolute top-4 right-4 w-48 h-36 bg-gray-800 rounded-lg overflow-hidden shadow-lg border-2 border-gray-700">
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
            </div>

            {/* Call info */}
            <div className="absolute top-4 left-4 bg-black bg-opacity-60 rounded-lg p-3 backdrop-blur-sm">
              <div className="text-white">
                <div className="font-semibold">{callPartner?.username}</div>
                <div className="text-sm text-gray-300">In call...</div>
              </div>
            </div>

            {/* Call controls */}
            <div className="absolute bottom-8 left-1/2 transform -translate-x-1/2 flex space-x-4">
              <button
                onClick={toggleAudio}
                className={`p-4 rounded-full transition-all shadow-lg ${
                  isAudioEnabled ? 'bg-gray-700 hover:bg-gray-600' : 'bg-red-600 hover:bg-red-700'
                }`}
                title={isAudioEnabled ? 'Mute' : 'Unmute'}
              >
                {isAudioEnabled ? <Mic size={24} /> : <MicOff size={24} />}
              </button>
              
              <button
                onClick={toggleVideo}
                className={`p-4 rounded-full transition-all shadow-lg ${
                  isVideoEnabled ? 'bg-gray-700 hover:bg-gray-600' : 'bg-red-600 hover:bg-red-700'
                }`}
                title={isVideoEnabled ? 'Turn off camera' : 'Turn on camera'}
              >
                {isVideoEnabled ? <Video size={24} /> : <VideoOff size={24} />}
              </button>
              
              <button
                onClick={endCall}
                className="p-4 bg-red-600 hover:bg-red-700 rounded-full transition-all shadow-lg"
                title="End call"
              >
                <PhoneOff size={24} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Incoming Call Modal */}
      {incomingCall && (
        <div className="fixed inset-0 bg-black bg-opacity-90 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-lg p-8 text-center max-w-sm w-full mx-4 border border-gray-700">
            <div className="mb-6">
              <div className="w-20 h-20 bg-blue-500 rounded-full flex items-center justify-center text-2xl font-bold mx-auto mb-4 animate-pulse">
                {incomingCall.callerName[0].toUpperCase()}
              </div>
              <h3 className="text-xl font-semibold mb-2">Incoming Call</h3>
              <p className="text-gray-400">{incomingCall.callerName} is calling you</p>
            </div>
            
            <div className="flex justify-center space-x-4">
              <button
                onClick={rejectCall}
                className="bg-red-600 hover:bg-red-700 p-4 rounded-full transition-colors shadow-lg"
                title="Reject call"
              >
                <PhoneOff size={24} />
              </button>
              
              <button
                onClick={answerCall}
                className="bg-green-600 hover:bg-green-700 p-4 rounded-full transition-colors shadow-lg animate-pulse"
                title="Answer call"
              >
                <Phone size={24} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ChatApp;
