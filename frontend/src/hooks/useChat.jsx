import { useState, useEffect, useCallback } from 'react';

export const useChat = (socket) => {
  const [rooms, setRooms] = useState([]);
  const [activeRoom, setActiveRoom] = useState(null);
  const [messages, setMessages] = useState([]);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [typing, setTyping] = useState(new Set());

  // Socket event handlers
  useEffect(() => {
    if (!socket) return;

    const handleRoomJoined = (data) => {
      setActiveRoom(data.room);
      setMessages(data.messages || []);
    };

    const handleNewMessage = (message) => {
      setMessages(prev => [...prev, message]);
    };

    const handleUserOnline = (user) => {
      setOnlineUsers(prev => {
        const filtered = prev.filter(u => u.userId !== user.userId);
        return [...filtered, user];
      });
    };

    const handleUserOffline = (user) => {
      setOnlineUsers(prev => prev.filter(u => u.userId !== user.userId));
    };

    const handleOnlineUsers = (users) => {
      setOnlineUsers(users);
    };

    const handleUserTyping = (data) => {
      setTyping(prev => new Set([...prev, data.userId]));
    };

    const handleUserStoppedTyping = (data) => {
      setTyping(prev => {
        const newSet = new Set(prev);
        newSet.delete(data.userId);
        return newSet;
      });
    };

    const handleUserJoinedRoom = (data) => {
      if (data.roomId === activeRoom?.id) {
        console.log(`${data.username} joined the room`);
      }
    };

    const handleUserLeftRoom = (data) => {
      if (data.roomId === activeRoom?.id) {
        console.log(`${data.username} left the room`);
      }
    };

    const handleError = (error) => {
      console.error('Chat error:', error);
      // You might want to show a toast notification here
    };

    // Register event listeners
    socket.on('room-joined', handleRoomJoined);
    socket.on('new-message', handleNewMessage);
    socket.on('user-online', handleUserOnline);
    socket.on('user-offline', handleUserOffline);
    socket.on('online-users', handleOnlineUsers);
    socket.on('user-typing', handleUserTyping);
    socket.on('user-stopped-typing', handleUserStoppedTyping);
    socket.on('user-joined-room', handleUserJoinedRoom);
    socket.on('user-left-room', handleUserLeftRoom);
    socket.on('error', handleError);

    return () => {
      // Cleanup event listeners
      socket.off('room-joined', handleRoomJoined);
      socket.off('new-message', handleNewMessage);
      socket.off('user-online', handleUserOnline);
      socket.off('user-offline', handleUserOffline);
      socket.off('online-users', handleOnlineUsers);
      socket.off('user-typing', handleUserTyping);
      socket.off('user-stopped-typing', handleUserStoppedTyping);
      socket.off('user-joined-room', handleUserJoinedRoom);
      socket.off('user-left-room', handleUserLeftRoom);
      socket.off('error', handleError);
    };
  }, [socket, activeRoom?.id]);

  // Chat actions
  const joinRoom = useCallback((roomId) => {
    if (socket) {
      socket.emit('join-room', roomId);
    }
  }, [socket]);

  const sendMessage = useCallback((content, messageType = 'TEXT') => {
    if (socket && activeRoom && content.trim()) {
      socket.emit('send-message', {
        roomId: activeRoom.id,
        content: content.trim(),
        messageType
      });
    }
  }, [socket, activeRoom]);

  const startTyping = useCallback(() => {
    if (socket && activeRoom) {
      socket.emit('typing-start', { roomId: activeRoom.id });
    }
  }, [socket, activeRoom]);

  const stopTyping = useCallback(() => {
    if (socket && activeRoom) {
      socket.emit('typing-stop', { roomId: activeRoom.id });
    }
  }, [socket, activeRoom]);

  return {
    rooms,
    setRooms,
    activeRoom,
    messages,
    onlineUsers,
    typing,
    joinRoom,
    sendMessage,
    startTyping,
    stopTyping
  };
};