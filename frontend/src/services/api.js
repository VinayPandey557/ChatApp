import axios from 'axios';

const BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';

// Create axios instance
const api = axios.create({
  baseURL: BASE_URL,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json'
  }
});

// Request interceptor to add auth token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor for error handling
api.interceptors.response.use(
  (response) => {
    return response;
  },
  (error) => {
    if (error.response?.status === 401) {
      // Token expired or invalid
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

// API methods
export const chatApi = {
  // Room management
  getRooms: () => api.get('/rooms'),
  
  createRoom: (roomData) => api.post('/rooms', roomData),
  
  getRoomById: (roomId) => api.get(`/rooms/${roomId}`),
  
  updateRoom: (roomId, updateData) => api.put(`/rooms/${roomId}`, updateData),
  
  deleteRoom: (roomId) => api.delete(`/rooms/${roomId}`),
  
  joinRoom: (roomId) => api.post(`/rooms/${roomId}/join`),
  
  leaveRoom: (roomId) => api.post(`/rooms/${roomId}/leave`),
  
  addMemberToRoom: (roomId, userId, role = 'MEMBER') => 
    api.post(`/rooms/${roomId}/members`, { userId, role }),
  
  removeMemberFromRoom: (roomId, userId) => 
    api.delete(`/rooms/${roomId}/members/${userId}`),
  
  updateMemberRole: (roomId, userId, role) => 
    api.put(`/rooms/${roomId}/members/${userId}`, { role }),

  // Message management
  getRoomMessages: (roomId, page = 1, limit = 50) => 
    api.get(`/rooms/${roomId}/messages?page=${page}&limit=${limit}`),
  
  sendMessage: (roomId, content, messageType = 'TEXT') => 
    api.post(`/rooms/${roomId}/messages`, { content, messageType }),
  
  updateMessage: (messageId, content) => 
    api.put(`/messages/${messageId}`, { content }),
  
  deleteMessage: (messageId) => 
    api.delete(`/messages/${messageId}`),
  
  searchMessages: (roomId, query) => 
    api.get(`/rooms/${roomId}/messages/search?q=${encodeURIComponent(query)}`),

  // User management
  getUsers: () => api.get('/users'),
  
  getOnlineUsers: () => api.get('/users/online'),
  
  getUserById: (userId) => api.get(`/users/${userId}`),
  
  updateUserProfile: (userData) => api.put('/users/profile', userData),
  
  updateUserAvatar: (formData) => 
    api.put('/users/avatar', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    }),
  
  getUserStatus: (userId) => api.get(`/users/${userId}/status`),
  
  updateUserStatus: (status) => api.put('/users/status', { status }),

  // File upload
  uploadFile: (file, roomId) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('roomId', roomId);
    
    return api.post('/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
  },

  // Statistics and analytics
  getRoomStats: (roomId) => api.get(`/rooms/${roomId}/stats`),
  
  getUserActivity: () => api.get('/users/activity'),
  
  getSystemStats: () => api.get('/stats'),

  // Search functionality
  searchRooms: (query) => 
    api.get(`/search/rooms?q=${encodeURIComponent(query)}`),
  
  searchUsers: (query) => 
    api.get(`/search/users?q=${encodeURIComponent(query)}`),
  
  searchGlobal: (query) => 
    api.get(`/search?q=${encodeURIComponent(query)}`),

  // Notifications
  getNotifications: () => api.get('/notifications'),
  
  markNotificationAsRead: (notificationId) => 
    api.put(`/notifications/${notificationId}/read`),
  
  markAllNotificationsAsRead: () => 
    api.put('/notifications/read-all'),
  
  deleteNotification: (notificationId) => 
    api.delete(`/notifications/${notificationId}`),

  // Settings
  getUserSettings: () => api.get('/settings'),
  
  updateUserSettings: (settings) => api.put('/settings', settings),
  
  resetUserSettings: () => api.delete('/settings'),

  // Health and monitoring
  healthCheck: () => api.get('/health'),
  
  getMetrics: () => api.get('/metrics')
};

// Utility functions
export const apiUtils = {
  // Handle file download
  downloadFile: async (url, filename) => {
    try {
      const response = await api.get(url, { responseType: 'blob' });
      const blob = new Blob([response.data]);
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(downloadUrl);
    } catch (error) {
      console.error('Error downloading file:', error);
      throw error;
    }
  },

  // Format API errors
  formatError: (error) => {
    if (error.response?.data?.message) {
      return error.response.data.message;
    } else if (error.response?.data?.error) {
      return error.response.data.error;
    } else if (error.message) {
      return error.message;
    } else {
      return 'An unexpected error occurred';
    }
  },

  // Retry failed requests
  retryRequest: async (requestFn, maxRetries = 3, delay = 1000) => {
    for (let i = 0; i < maxRetries; i++) {
      try {
        return await requestFn();
      } catch (error) {
        if (i === maxRetries - 1) throw error;
        await new Promise(resolve => setTimeout(resolve, delay * Math.pow(2, i)));
      }
    }
  },

  // Check if error is network related
  isNetworkError: (error) => {
    return !error.response && error.request;
  },

  // Check if error is server related
  isServerError: (error) => {
    return error.response?.status >= 500;
  },

  // Check if error is client related
  isClientError: (error) => {
    return error.response?.status >= 400 && error.response?.status < 500;
  }
};

// Real-time event handlers for API synchronization
export const apiEventHandlers = {
  // Sync room data with real-time updates
  syncRoomUpdate: (roomId, updateData) => {
    // This would typically update a global state or context
    console.log(`Room ${roomId} updated:`, updateData);
  },

  // Sync user status updates
  syncUserStatus: (userId, status) => {
    console.log(`User ${userId} status changed to:`, status);
  },

  // Handle real-time message updates
  syncMessageUpdate: (messageId, updateData) => {
    console.log(`Message ${messageId} updated:`, updateData);
  }
};

export default api;