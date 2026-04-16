const express = require('express');
const cors = require('cors');
require('dotenv').config();

// Auto-connect and create all tables
require('./config/db');

const app = express();

app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// =============================================
// ROUTES
// =============================================
app.use('/api', require('./routes/publicRoutes'));       // Public: track, guest chat, public request
app.use('/api/auth', require('./routes/authRoutes'));     // User: register, login, profile
app.use('/api/user', require('./routes/userRoutes'));     // User: dashboard, shipments, chat, notifications
app.use('/api/admin', require('./routes/adminRoutes'));   // Admin: all admin operations

// Health check
app.get('/', (req, res) => {
  res.json({
    success: true,
    message: '🚀 NexaCargo Worldwide API v3.0',
    routes: {
      public:  'GET /api/track/:id | POST /api/requests | POST /api/chat/start',
      auth:    'POST /api/auth/register | POST /api/auth/login | GET /api/auth/profile',
      user:    'GET /api/user/dashboard | GET /api/user/shipments | GET /api/user/chat',
      admin:   'POST /api/admin/login | GET /api/admin/dashboard | POST /api/admin/shipments'
    }
  });
});

// 404
app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Route not found.' });
});

// Error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ success: false, message: 'Something went wrong.' });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log('');
  console.log('🚀 ================================');
  console.log(`🚀 NexaCargo API v3 on port ${PORT}`);
  console.log('🚀 ================================');
  console.log(`🌐 http://localhost:${PORT}`);
  console.log('');
});
