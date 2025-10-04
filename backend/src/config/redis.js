// config/redis.js
const Redis = require('redis');

class RedisManager {
  constructor() {
    this.client = null;
    this.subscriber = null;
    this.publisher = null;
  }

  async connect() {
    try {
      // Main Redis client
      this.client = Redis.createClient({
        host: process.env.REDIS_HOST || 'localhost',
        port: process.env.REDIS_PORT || 6379,
        password: process.env.REDIS_PASSWORD || undefined,
        db: 0
      });

      // Publisher for pub/sub
      this.publisher = Redis.createClient({
        host: process.env.REDIS_HOST || 'localhost',
        port: process.env.REDIS_PORT || 6379,
        password: process.env.REDIS_PASSWORD || undefined,
        db: 0
      });

      // Subscriber for pub/sub
      this.subscriber = Redis.createClient({
        host: process.env.REDIS_HOST || 'localhost',
        port: process.env.REDIS_PORT || 6379,
        password: process.env.REDIS_PASSWORD || undefined,
        db: 0
      });

      await this.client.connect();
      await this.publisher.connect();
      await this.subscriber.connect();

      console.log('Redis connections established');

      // Error handling
      this.client.on('error', (err) => console.log('Redis Client Error:', err));
      this.publisher.on('error', (err) => console.log('Redis Publisher Error:', err));
      this.subscriber.on('error', (err) => console.log('Redis Subscriber Error:', err));

    } catch (error) {
      console.error('Failed to connect to Redis:', error);
    }
  }

  async disconnect() {
    try {
      if (this.client) await this.client.disconnect();
      if (this.publisher) await this.publisher.disconnect();
      if (this.subscriber) await this.subscriber.disconnect();
      console.log('Redis connections closed');
    } catch (error) {
      console.error('Error disconnecting from Redis:', error);
    }
  }

  // User status management
  async setUserOnline(userId, socketId) {
    await this.client.hSet(`user:${userId}:status`, {
      status: 'online',
      socketId: socketId,
      lastSeen: Date.now()
    });
    
    await this.client.sAdd('users:online', userId);
  }

  async setUserOffline(userId) {
    await this.client.hSet(`user:${userId}:status`, {
      status: 'offline',
      lastSeen: Date.now()
    });
    
    await this.client.sRem('users:online', userId);
  }

  async getUserStatus(userId) {
    return await this.client.hGetAll(`user:${userId}:status`);
  }

  async getOnlineUsers() {
    return await this.client.sMembers('users:online');
  }

  // Room management
  async addUserToRoom(userId, roomId) {
    await this.client.sAdd(`room:${roomId}:members`, userId);
    await this.client.sAdd(`user:${userId}:rooms`, roomId);
  }

  async removeUserFromRoom(userId, roomId) {
    await this.client.sRem(`room:${roomId}:members`, userId);
    await this.client.sRem(`user:${userId}:rooms`, roomId);
  }

  async getRoomMembers(roomId) {
    return await this.client.sMembers(`room:${roomId}:members`);
  }

  async getUserRooms(userId) {
    return await this.client.sMembers(`user:${userId}:rooms`);
  }

  // Message caching
  async cacheMessage(roomId, message) {
    const messageString = JSON.stringify(message);
    await this.client.lPush(`room:${roomId}:messages`, messageString);
    await this.client.lTrim(`room:${roomId}:messages`, 0, 99); // Keep only 100 recent messages
    await this.client.expire(`room:${roomId}:messages`, 86400); // 24 hours TTL
  }

  async getCachedMessages(roomId, count = 50) {
    const messages = await this.client.lRange(`room:${roomId}:messages`, 0, count - 1);
    return messages.map(msg => JSON.parse(msg)).reverse();
  }

  // Typing indicators
  async setUserTyping(userId, roomId) {
    await this.client.sAdd(`room:${roomId}:typing`, userId);
    await this.client.expire(`room:${roomId}:typing`, 10); // 10 seconds TTL
  }

  async removeUserTyping(userId, roomId) {
    await this.client.sRem(`room:${roomId}:typing`, userId);
  }

  async getTypingUsers(roomId) {
    return await this.client.sMembers(`room:${roomId}:typing`);
  }

  // Call management
  async setUserInCall(userId, callData) {
    await this.client.hSet(`user:${userId}:call`, {
      isInCall: 'true',
      callWith: callData.callWith || '',
      callType: callData.callType || 'video',
      startTime: Date.now()
    });
    await this.client.expire(`user:${userId}:call`, 3600); // 1 hour TTL
  }

  async removeUserFromCall(userId) {
    await this.client.del(`user:${userId}:call`);
  }

  async getUserCallStatus(userId) {
    return await this.client.hGetAll(`user:${userId}:call`);
  }

  // Session management
  async storeSession(sessionId, sessionData) {
    await this.client.hSet(`session:${sessionId}`, sessionData);
    await this.client.expire(`session:${sessionId}`, 86400); // 24 hours
  }

  async getSession(sessionId) {
    return await this.client.hGetAll(`session:${sessionId}`);
  }

  async deleteSession(sessionId) {
    await this.client.del(`session:${sessionId}`);
  }

  // Rate limiting
  async checkRateLimit(identifier, limit = 100, window = 3600) {
    const key = `rate_limit:${identifier}`;
    const current = await this.client.incr(key);
    
    if (current === 1) {
      await this.client.expire(key, window);
    }
    
    return {
      count: current,
      remaining: Math.max(0, limit - current),
      limited: current > limit
    };
  }

  // Pub/Sub for multi-server scaling
  async publishToRoom(roomId, event, data) {
    await this.publisher.publish(`room:${roomId}`, JSON.stringify({ event, data }));
  }

  async subscribeToRoom(roomId, callback) {
    await this.subscriber.subscribe(`room:${roomId}`, (message) => {
      const { event, data } = JSON.parse(message);
      callback(event, data);
    });
  }

  // Analytics and monitoring
  async incrementCounter(key) {
    await this.client.incr(`stats:${key}`);
  }

  async getCounter(key) {
    return await this.client.get(`stats:${key}`) || 0;
  }

  async logEvent(event, data = {}) {
    const logEntry = {
      event,
      data,
      timestamp: Date.now()
    };
    
    await this.client.lPush('events:log', JSON.stringify(logEntry));
    await this.client.lTrim('events:log', 0, 9999); // Keep last 10k events
  }

  // Health check
  async healthCheck() {
    try {
      const pong = await this.client.ping();
      return pong === 'PONG';
    } catch (error) {
      return false;
    }
  }
}

// Export singleton instance
const redisManager = new RedisManager();

module.exports = redisManager;