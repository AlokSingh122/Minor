const db = require('../config/db');

// ── COMPLAINTS ──────────────────────────────────────────────────────────────

const createComplaint = async (req, res) => {
  try {
    const { subject, description, trip_id } = req.body;
    
    const [result] = await db.execute(
      'INSERT INTO complaints (user_id, trip_id, subject, description) VALUES (?,?,?,?)',
      [req.user.user_id, trip_id || null, subject, description]
    );
    
    await db.execute(
      'INSERT INTO notifications (user_id, title, message, type) VALUES (?,?,?,?)',
      [req.user.user_id, 'Complaint Submitted', `Your complaint #${result.insertId} has been received.`, 'complaint']
    );
    
    res.status(201).json({ 
      success: true, 
      message: 'Complaint submitted. We will review it shortly.', 
      data: { complaint_id: result.insertId } 
    });
  } catch (err) {
    console.error('Create complaint error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const getMyComplaints = async (req, res) => {
  try {
    const [rows] = await db.execute(
      'SELECT * FROM complaints WHERE user_id=? ORDER BY created_at DESC',
      [req.user.user_id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('Get complaints error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// ── RATINGS ─────────────────────────────────────────────────────────────────

const createRating = async (req, res) => {
  try {
    const { trip_id, rated_user_id, rating_value, review } = req.body;

    // Verify trip is completed and user was part of it
    const [trips] = await db.execute(
      "SELECT trip_id, owner_id FROM trips WHERE trip_id=? AND trip_status='completed'",
      [trip_id]
    );
    if (!trips.length) {
      return res.status(400).json({ success: false, message: 'Trip not found or not completed.' });
    }

    // Check if already rated
    const [existing] = await db.execute(
      'SELECT rating_id FROM ratings WHERE trip_id=? AND rater_id=? AND rated_user_id=?',
      [trip_id, req.user.user_id, rated_user_id]
    );
    if (existing.length) {
      return res.status(409).json({ success: false, message: 'You have already rated this user for this trip.' });
    }

    await db.execute(
      'INSERT INTO ratings (trip_id, rater_id, rated_user_id, rating_value, review) VALUES (?,?,?,?,?)',
      [trip_id, req.user.user_id, rated_user_id, rating_value, review || null]
    );

    // Update user's average rating
    const [[avgResult]] = await db.execute(
      'SELECT AVG(rating_value) as avg_rating FROM ratings WHERE rated_user_id=?',
      [rated_user_id]
    );
    await db.execute('UPDATE users SET rating=? WHERE user_id=?', [avgResult.avg_rating.toFixed(1), rated_user_id]);

    res.status(201).json({ success: true, message: 'Rating submitted successfully.' });
  } catch (err) {
    console.error('Create rating error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// ── NOTIFICATIONS ────────────────────────────────────────────────────────────

const getNotifications = async (req, res) => {
  try {
    const [rows] = await db.execute(
      'SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 30',
      [req.user.user_id]
    );
    const [[unread]] = await db.execute(
      'SELECT COUNT(*) as count FROM notifications WHERE user_id=? AND is_read=0',
      [req.user.user_id]
    );
    res.json({ success: true, data: rows, unread_count: unread.count });
  } catch (err) {
    console.error('Get notifications error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const markNotificationsRead = async (req, res) => {
  try {
    await db.execute('UPDATE notifications SET is_read=1 WHERE user_id=?', [req.user.user_id]);
    res.json({ success: true, message: 'All notifications marked as read.' });
  } catch (err) {
    console.error('Mark notifications read error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

module.exports = { 
  createComplaint, 
  getMyComplaints, 
  createRating, 
  getNotifications, 
  markNotificationsRead 
};