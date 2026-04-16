const pool = require('../config/db');
const { v4: uuidv4 } = require('uuid');

// =============================================
// PUBLIC (guest chat - no account needed)
// =============================================

// POST /api/chat/start
const startChat = async (req, res) => {
  const { customer_name, message } = req.body;
  if (!customer_name || !message) {
    return res.status(400).json({ success: false, message: 'Name and message are required.' });
  }
  try {
    const session_id = uuidv4();
    await pool.query(
      'INSERT INTO chat_messages (session_id, sender, customer_name, message) VALUES ($1,$2,$3,$4)',
      [session_id, 'customer', customer_name, message]
    );
    res.status(201).json({ success: true, message: 'Chat started. Our team will reply shortly.', session_id });
  } catch (err) {
    console.error('Start chat error:', err.message);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// POST /api/chat/:session_id — guest sends message
const guestSendMessage = async (req, res) => {
  const { message, customer_name } = req.body;
  if (!message) return res.status(400).json({ success: false, message: 'Message cannot be empty.' });
  try {
    const result = await pool.query(
      'INSERT INTO chat_messages (session_id, sender, customer_name, message) VALUES ($1,$2,$3,$4) RETURNING *',
      [req.params.session_id, 'customer', customer_name || 'Customer', message]
    );
    res.status(201).json({ success: true, message_data: result.rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// GET /api/chat/:session_id — get chat history by session
const getChatBySession = async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM chat_messages WHERE session_id=$1 ORDER BY created_at ASC',
      [req.params.session_id]
    );
    res.json({ success: true, messages: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// =============================================
// USER (logged in chat)
// =============================================

// POST /api/user/chat/start — logged-in user starts chat
const userStartChat = async (req, res) => {
  const { message } = req.body;
  const userId = req.user.id;
  const customerName = req.user.name;

  if (!message) return res.status(400).json({ success: false, message: 'Message is required.' });

  try {
    // Check if user already has an active session
    const existing = await pool.query(
      "SELECT DISTINCT session_id FROM chat_messages WHERE user_id=$1 ORDER BY session_id LIMIT 1",
      [userId]
    );

    let session_id;
    if (existing.rows.length > 0) {
      // Continue existing session
      session_id = existing.rows[0].session_id;
    } else {
      session_id = uuidv4();
    }

    await pool.query(
      'INSERT INTO chat_messages (session_id, user_id, sender, customer_name, message) VALUES ($1,$2,$3,$4,$5)',
      [session_id, userId, 'customer', customerName, message]
    );

    res.status(201).json({ success: true, session_id });
  } catch (err) {
    console.error('User start chat error:', err.message);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// POST /api/user/chat/send — logged-in user sends message
const userSendMessage = async (req, res) => {
  const { message, session_id } = req.body;
  const userId = req.user.id;
  if (!message || !session_id) return res.status(400).json({ success: false, message: 'Message and session_id required.' });
  try {
    const result = await pool.query(
      'INSERT INTO chat_messages (session_id, user_id, sender, customer_name, message) VALUES ($1,$2,$3,$4,$5) RETURNING *',
      [session_id, userId, 'customer', req.user.name, message]
    );
    res.status(201).json({ success: true, message_data: result.rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// GET /api/user/chat — logged-in user gets their chat history
const getUserChat = async (req, res) => {
  const userId = req.user.id;
  try {
    // Get user's session
    const sessionResult = await pool.query(
      "SELECT DISTINCT session_id FROM chat_messages WHERE user_id=$1 LIMIT 1",
      [userId]
    );

    if (!sessionResult.rows.length) {
      return res.json({ success: true, messages: [], session_id: null });
    }

    const session_id = sessionResult.rows[0].session_id;

    // Mark admin messages as read
    await pool.query(
      "UPDATE chat_messages SET is_read=TRUE WHERE session_id=$1 AND sender='admin'",
      [session_id]
    );

    const messages = await pool.query(
      'SELECT * FROM chat_messages WHERE session_id=$1 ORDER BY created_at ASC',
      [session_id]
    );

    res.json({ success: true, messages: messages.rows, session_id });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// GET /api/user/chat/unread — count of unread admin replies
const getUserChatUnread = async (req, res) => {
  const userId = req.user.id;
  try {
    const sessionResult = await pool.query(
      "SELECT DISTINCT session_id FROM chat_messages WHERE user_id=$1 LIMIT 1", [userId]
    );
    if (!sessionResult.rows.length) return res.json({ success: true, unread: 0 });
    const session_id = sessionResult.rows[0].session_id;
    const result = await pool.query(
      "SELECT COUNT(*) FROM chat_messages WHERE session_id=$1 AND sender='admin' AND is_read=FALSE",
      [session_id]
    );
    res.json({ success: true, unread: parseInt(result.rows[0].count) });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// =============================================
// ADMIN
// =============================================

// GET /api/admin/chats
const getAllChats = async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT DISTINCT ON (session_id)
        session_id,
        user_id,
        customer_name,
        message AS last_message,
        created_at,
        (SELECT COUNT(*) FROM chat_messages cm2
         WHERE cm2.session_id = chat_messages.session_id
         AND cm2.sender='customer' AND cm2.is_read=FALSE) AS unread_count
      FROM chat_messages
      ORDER BY session_id, created_at DESC
    `);
    res.json({ success: true, chats: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// GET /api/admin/chats/:session_id
const getAdminChatSession = async (req, res) => {
  try {
    await pool.query(
      "UPDATE chat_messages SET is_read=TRUE WHERE session_id=$1 AND sender='customer'",
      [req.params.session_id]
    );
    const result = await pool.query(
      'SELECT * FROM chat_messages WHERE session_id=$1 ORDER BY created_at ASC',
      [req.params.session_id]
    );
    res.json({ success: true, messages: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// POST /api/admin/chats/:session_id — admin replies
const adminReply = async (req, res) => {
  const { message } = req.body;
  if (!message) return res.status(400).json({ success: false, message: 'Message cannot be empty.' });
  try {
    const result = await pool.query(
      'INSERT INTO chat_messages (session_id, sender, customer_name, message, is_read) VALUES ($1,$2,$3,$4,TRUE) RETURNING *',
      [req.params.session_id, 'admin', 'NexaCargo Support', message]
    );

    // Get user_id from this session and create notification
    const sessionMsg = await pool.query(
      'SELECT user_id FROM chat_messages WHERE session_id=$1 AND user_id IS NOT NULL LIMIT 1',
      [req.params.session_id]
    );
    if (sessionMsg.rows.length && sessionMsg.rows[0].user_id) {
      await pool.query(
        `INSERT INTO notifications (user_id, type, title, message) VALUES ($1,'chat','New message from Support',$2)`,
        [sessionMsg.rows[0].user_id, message.length > 80 ? message.slice(0,80) + '...' : message]
      );
    }

    res.status(201).json({ success: true, message_data: result.rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// DELETE /api/admin/chats/:session_id
const deleteChatSession = async (req, res) => {
  try {
    await pool.query('DELETE FROM chat_messages WHERE session_id=$1', [req.params.session_id]);
    res.json({ success: true, message: 'Chat session deleted.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

module.exports = {
  startChat, guestSendMessage, getChatBySession,
  userStartChat, userSendMessage, getUserChat, getUserChatUnread,
  getAllChats, getAdminChatSession, adminReply, deleteChatSession
};
