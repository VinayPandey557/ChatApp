// frontend/src/App.jsx
import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import Login from './components/Login';
import Register from './components/Register';
import ChatApp from './components/ChatApp';
import ProtectedRoute from './components/ProtectedRoute';

const App = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState(null);

  // Check authentication status on app load
  useEffect(() => {
    checkAuthStatus();
  }, []);

  const checkAuthStatus = async () => {
    try {
      const token = localStorage.getItem('token');
      const savedUser = localStorage.getItem('user');

      if (!token || !savedUser) {
        setIsAuthenticated(false);
        setLoading(false);
        return;
      }

      // Verify token with backend
      const response = await fetch('http://localhost:5000/api/auth/me', {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (response.ok) {
        const userData = await response.json();
        setUser(userData.user);
        setIsAuthenticated(true);
      } else {
        // Token invalid, clear storage
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        setIsAuthenticated(false);
      }
    } catch (error) {
      console.error('Auth check failed:', error);
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      setIsAuthenticated(false);
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = () => {
    setIsAuthenticated(true);
    checkAuthStatus(); // Refresh user data
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setIsAuthenticated(false);
    setUser(null);
  };

  // Enhanced loading spinner with gradient background
  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center">
        <div className="text-center">
          {/* Animated loading spinner with glow effect */}
          <div className="relative">
            <div className="animate-spin rounded-full h-16 w-16 border-4 border-transparent bg-gradient-to-r from-purple-500 to-pink-500 bg-clip-border mx-auto mb-6">
              <div className="absolute inset-2 bg-slate-900 rounded-full"></div>
            </div>
            <div className="absolute inset-0 rounded-full h-16 w-16 bg-gradient-to-r from-purple-500 to-pink-500 opacity-20 blur-lg animate-pulse mx-auto"></div>
          </div>
          
          {/* Loading text with gradient */}
          <div className="space-y-2">
            <h2 className="text-xl font-semibold bg-gradient-to-r from-purple-400 to-pink-400 bg-clip-text text-transparent">
              Loading your experience
            </h2>
            <div className="flex items-center justify-center space-x-1">
              <div className="w-2 h-2 bg-purple-400 rounded-full animate-bounce"></div>
              <div className="w-2 h-2 bg-purple-400 rounded-full animate-bounce" style={{animationDelay: '0.1s'}}></div>
              <div className="w-2 h-2 bg-purple-400 rounded-full animate-bounce" style={{animationDelay: '0.2s'}}></div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <Router>
      <div >
        <Routes>
          {/* Public Routes with enhanced redirects */}
          <Route 
            path="/login" 
            element={
              !isAuthenticated ? (
                <div>
                  <div>
                    <Login onLogin={handleLogin} />
                  </div>
                </div>
              ) : (
                <Navigate to="/chat" replace />
              )
            } 
          />
          
          <Route 
            path="/register" 
            element={
              !isAuthenticated ? (
                <div>
                  <div className="w-full max-w-md">
                    <Register onLogin={handleLogin} />
                  </div>
                </div>
              ) : (
                <Navigate to="/chat" replace />
              )
            } 
          />

          {/* Protected Routes */}
          <Route 
            path='/chat'
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <ChatApp user={user} onLogout={handleLogout}/>
              </ProtectedRoute>
            } 
          />

          {/* Default Route */}
          <Route 
            path="/" 
            element={
              <Navigate to={isAuthenticated ? "/chat" : "/login"} replace />
            } 
          />

          {/* Enhanced 404 Page */}
          <Route 
            path="*" 
            element={
              <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center p-4">
                <div className="text-center max-w-md mx-auto">
                  {/* 404 with glitch effect */}
                  <div className="relative mb-8">
                    <h1 className="text-8xl font-black bg-gradient-to-r from-red-500 via-purple-500 to-pink-500 bg-clip-text text-transparent select-none">
                      404
                    </h1>
                    <div className="absolute inset-0 text-8xl font-black text-red-500 opacity-20 animate-pulse">
                      404
                    </div>
                  </div>
                  
                  {/* Error message with glassmorphism card */}
                  <div className="backdrop-blur-lg bg-white/10 border border-white/20 rounded-2xl p-8 mb-8 shadow-2xl">
                    <div className="mb-4">
                      <svg className="w-16 h-16 mx-auto text-purple-400 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.172 16.172a4 4 0 015.656 0M9 12h6m-6-4h6m2 5.291A7.962 7.962 0 0112 15c-2.34 0-4.44-1.01-5.88-2.62M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <h2 className="text-2xl font-bold text-white mb-2">Oops! Page Not Found</h2>
                      <p className="text-gray-300 leading-relaxed">
                        The page you're looking for seems to have wandered off into the digital void.
                      </p>
                    </div>
                    
                    {/* Action buttons */}
                    <div className="space-y-3">
                      <a 
                        href={isAuthenticated ? "/chat" : "/login"}
                        className="group relative w-full inline-flex items-center justify-center px-8 py-3 font-semibold text-white transition-all duration-300 ease-out bg-gradient-to-r from-purple-600 to-pink-600 rounded-xl hover:from-purple-700 hover:to-pink-700 hover:scale-105 hover:shadow-lg hover:shadow-purple-500/25 transform"
                      >
                        <span className="absolute inset-0 w-full h-full bg-gradient-to-r from-purple-600 to-pink-600 rounded-xl blur opacity-30 group-hover:opacity-50 transition-opacity"></span>
                        <span className="relative flex items-center">
                          <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
                          </svg>
                          Take me home
                        </span>
                      </a>
                      
                      <button 
                        onClick={() => window.history.back()}
                        className="w-full px-8 py-3 font-semibold text-gray-300 bg-white/10 backdrop-blur border border-white/20 rounded-xl hover:bg-white/20 hover:scale-105 transition-all duration-300 ease-out"
                      >
                        Go back
                      </button>
                    </div>
                  </div>
                  
                  {/* Decorative elements */}
                  <div className="flex justify-center space-x-4 opacity-50">
                    <div className="w-3 h-3 bg-purple-500 rounded-full animate-bounce"></div>
                    <div className="w-3 h-3 bg-pink-500 rounded-full animate-bounce" style={{animationDelay: '0.1s'}}></div>
                    <div className="w-3 h-3 bg-blue-500 rounded-full animate-bounce" style={{animationDelay: '0.2s'}}></div>
                  </div>
                </div>
              </div>
            } 
          />
        </Routes>
      </div>
    </Router>
  );
};

export default App;