const express = require('express');
const router = express.Router();
const { trackShipment, createPublicRequest } = require('../controllers/shipmentController');
const { startChat, guestSendMessage, getChatBySession } = require('../controllers/chatController');

// Public tracking — no login needed
router.get('/track/:tracking_id', trackShipment);

// Public shipment request — no login needed
router.post('/requests', createPublicRequest);

// Guest chat — no login needed
router.post('/chat/start', startChat);
router.post('/chat/:session_id', guestSendMessage);
router.get('/chat/:session_id', getChatBySession);

module.exports = router;
