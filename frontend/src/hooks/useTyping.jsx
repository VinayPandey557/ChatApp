import { useCallback, useRef } from 'react';

export const useTyping = (socket, roomId) => {
  const typingTimeoutRef = useRef(null);

  const handleTyping = useCallback(() => {
    if (!socket || !roomId) return;

    // Emit typing start
    socket.emit('typing-start', { roomId });

    // Clear previous timeout
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    // Set timeout to stop typing indicator
    typingTimeoutRef.current = setTimeout(() => {
      socket.emit('typing-stop', { roomId });
    }, 1000);
  }, [socket, roomId]);

  const stopTyping = useCallback(() => {
    if (!socket || !roomId) return;

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    socket.emit('typing-stop', { roomId });
  }, [socket, roomId]);

  return { handleTyping, stopTyping };
};