import { useState, useRef, useCallback, useEffect } from 'react';

export const useWebRTC = (socket) => {
  const [isInCall, setIsInCall] = useState(false);
  const [incomingCall, setIncomingCall] = useState(null);
  const [callPartner, setCallPartner] = useState(null);
  const [isVideoEnabled, setIsVideoEnabled] = useState(true);
  const [isAudioEnabled, setIsAudioEnabled] = useState(true);

  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const peerConnection = useRef(null);
  const localStream = useRef(null);

  // WebRTC Configuration
  const rtcConfig = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ]
  };

  // Setup peer connection
  const setupPeerConnection = useCallback(() => {
    const pc = new RTCPeerConnection(rtcConfig);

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

    pc.onconnectionstatechange = () => {
      console.log('Connection state:', pc.connectionState);
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        endCall();
      }
    };

    return pc;
  }, [socket, callPartner]);

  // Get user media
  const getUserMedia = useCallback(async (video = true, audio = true) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: video,
        audio: audio
      });

      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }

      return stream;
    } catch (error) {
      console.error('Error accessing media devices:', error);
      throw error;
    }
  }, []);

  // Start call
  const startCall = useCallback(async (targetUser) => {
    try {
      const stream = await getUserMedia(isVideoEnabled, isAudioEnabled);
      localStream.current = stream;

      peerConnection.current = setupPeerConnection();

      // Add local stream tracks to peer connection
      stream.getTracks().forEach(track => {
        peerConnection.current.addTrack(track, stream);
      });

      // Create offer
      const offer = await peerConnection.current.createOffer();
      await peerConnection.current.setLocalDescription(offer);

      // Send offer to target user
      socket.emit('call-user', {
        targetUserId: targetUser.userId,
        offer: offer
      });

      setIsInCall(true);
      setCallPartner(targetUser);
    } catch (error) {
      console.error('Error starting call:', error);
    }
  }, [socket, isVideoEnabled, isAudioEnabled, getUserMedia, setupPeerConnection]);

  // Answer call
  const answerCall = useCallback(async () => {
    try {
      const stream = await getUserMedia(isVideoEnabled, isAudioEnabled);
      localStream.current = stream;

      peerConnection.current = setupPeerConnection();

      // Add local stream tracks
      stream.getTracks().forEach(track => {
        peerConnection.current.addTrack(track, stream);
      });

      // Set remote description and create answer
      await peerConnection.current.setRemoteDescription(incomingCall.offer);
      const answer = await peerConnection.current.createAnswer();
      await peerConnection.current.setLocalDescription(answer);

      // Send answer
      socket.emit('call-answer', {
        callerId: incomingCall.callerId,
        answer: answer
      });

      setIsInCall(true);
      setCallPartner({
        userId: incomingCall.callerId,
        username: incomingCall.callerName
      });
      setIncomingCall(null);
    } catch (error) {
      console.error('Error answering call:', error);
    }
  }, [incomingCall, isVideoEnabled, isAudioEnabled, getUserMedia, setupPeerConnection, socket]);

  // Reject call
  const rejectCall = useCallback(() => {
    if (socket && incomingCall) {
      socket.emit('call-reject', { callerId: incomingCall.callerId });
    }
    setIncomingCall(null);
  }, [socket, incomingCall]);

  // End call
  const endCall = useCallback(() => {
    // Close peer connection
    if (peerConnection.current) {
      peerConnection.current.close();
      peerConnection.current = null;
    }

    // Stop local stream
    if (localStream.current) {
      localStream.current.getTracks().forEach(track => track.stop());
      localStream.current = null;
    }

    // Notify other participant
    if (callPartner && socket) {
      socket.emit('end-call', { targetUserId: callPartner.userId });
    }

    // Reset states
    setIsInCall(false);
    setCallPartner(null);
    setIncomingCall(null);

    // Clear video elements
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
  }, [callPartner, socket]);

  // Toggle video
  const toggleVideo = useCallback(() => {
    if (localStream.current) {
      const videoTrack = localStream.current.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        setIsVideoEnabled(videoTrack.enabled);
      }
    }
  }, []);

  // Toggle audio
  const toggleAudio = useCallback(() => {
    if (localStream.current) {
      const audioTrack = localStream.current.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        setIsAudioEnabled(audioTrack.enabled);
      }
    }
  }, []);

  // Socket event handlers for WebRTC
  useEffect(() => {
    if (!socket) return;

    const handleIncomingCall = (data) => {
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

    const handleCallEnded = () => {
      endCall();
    };

    const handleIceCandidate = async (data) => {
      if (peerConnection.current && data.candidate) {
        try {
          await peerConnection.current.addIceCandidate(data.candidate);
        } catch (error) {
          console.error('Error adding ICE candidate:', error);
        }
      }
    };

    const handleCallFailed = (data) => {
      console.error('Call failed:', data.reason);
      endCall();
    };

    // Register event listeners
    socket.on('incoming-call', handleIncomingCall);
    socket.on('call-answered', handleCallAnswered);
    socket.on('call-rejected', handleCallRejected);
    socket.on('call-ended', handleCallEnded);
    socket.on('ice-candidate', handleIceCandidate);
    socket.on('call-failed', handleCallFailed);

    return () => {
      // Cleanup
      socket.off('incoming-call', handleIncomingCall);
      socket.off('call-answered', handleCallAnswered);
      socket.off('call-rejected', handleCallRejected);
      socket.off('call-ended', handleCallEnded);
      socket.off('ice-candidate', handleIceCandidate);
      socket.off('call-failed', handleCallFailed);
    };
  }, [socket, endCall]);

  return {
    isInCall,
    incomingCall,
    callPartner,
    isVideoEnabled,
    isAudioEnabled,
    localVideoRef,
    remoteVideoRef,
    startCall,
    answerCall,
    rejectCall,
    endCall,
    toggleVideo,
    toggleAudio
  };
};
