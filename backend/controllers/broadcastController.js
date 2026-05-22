const db = require('../config/db');

// Send broadcast message (driver only)
const sendBroadcast = async (req, res) => {
    try {
        const { trip_id, title, message, broadcast_type, is_important } = req.body;
        const driver_id = req.user.user_id;
        
        if (!trip_id || !title || !message) {
            return res.status(422).json({ success: false, message: 'Trip ID, title, and message are required.' });
        }
        
        // Check if user is the trip owner (driver)
        const [trip] = await db.execute(
            'SELECT * FROM trips WHERE trip_id = ? AND owner_id = ?',
            [trip_id, driver_id]
        );
        
        if (trip.length === 0 && req.user.role !== 'admin') {
            return res.status(403).json({ success: false, message: 'Only the trip driver can send broadcasts.' });
        }
        
        // Create broadcast
        const [result] = await db.execute(
            `INSERT INTO driver_broadcasts (driver_id, trip_id, title, message, broadcast_type, is_important) 
             VALUES (?, ?, ?, ?, ?, ?)`,
            [driver_id, trip_id, title, message, broadcast_type || 'general', is_important ? 1 : 0]
        );
        
        const broadcastId = result.insertId;
        
        // Get all trip participants
        const [participants] = await db.execute(`
            SELECT DISTINCT u.user_id, u.name, u.email
            FROM users u
            LEFT JOIN bookings b ON b.user_id = u.user_id
            WHERE u.user_id != ?
              AND (u.user_id = (SELECT owner_id FROM trips WHERE trip_id = ?)
                   OR (b.trip_id = ? AND b.booking_status IN ('confirmed', 'pending')))
        `, [driver_id, trip_id, trip_id]);
        
        // Send notifications to all participants
        for (const p of participants) {
            await db.execute(
                `INSERT INTO notifications (user_id, title, message, type) 
                 VALUES (?, ?, ?, ?)`,
                [p.user_id, `📢 ${title}`, message, 'broadcast']
            );
            
            // Create read status entry
            await db.execute(
                `INSERT INTO broadcast_read_status (broadcast_id, user_id) 
                 VALUES (?, ?)`,
                [broadcastId, p.user_id]
            );
        }
        
        res.status(201).json({
            success: true,
            message: 'Broadcast sent to all trip participants',
            data: { broadcast_id: broadcastId }
        });
        
    } catch (err) {
        console.error('Send broadcast error:', err);
        res.status(500).json({ success: false, message: 'Server error.' });
    }
};

// Get broadcasts for a trip
const getTripBroadcasts = async (req, res) => {
    try {
        const { trip_id } = req.params;
        const userId = req.user.user_id;
        
        // Check if user is part of the trip
        const [tripCheck] = await db.execute(`
            SELECT * FROM trips t
            LEFT JOIN bookings b ON b.trip_id = t.trip_id
            WHERE t.trip_id = ? AND (t.owner_id = ? OR b.user_id = ?)
        `, [trip_id, userId, userId]);
        
        if (tripCheck.length === 0 && req.user.role !== 'admin') {
            return res.status(403).json({ success: false, message: 'You are not part of this trip.' });
        }
        
        const [broadcasts] = await db.execute(`
            SELECT b.*, u.name as driver_name,
                   (SELECT is_read FROM broadcast_read_status 
                    WHERE broadcast_id = b.broadcast_id AND user_id = ?) as is_read
            FROM driver_broadcasts b
            JOIN users u ON b.driver_id = u.user_id
            WHERE b.trip_id = ?
            ORDER BY b.created_at DESC
        `, [userId, trip_id]);
        
        res.json({ success: true, data: broadcasts });
        
    } catch (err) {
        console.error('Get broadcasts error:', err);
        res.status(500).json({ success: false, message: 'Server error.' });
    }
};

// Mark broadcast as read
const markBroadcastRead = async (req, res) => {
    try {
        const { broadcast_id } = req.params;
        const userId = req.user.user_id;
        
        await db.execute(
            `UPDATE broadcast_read_status 
             SET is_read = 1, read_at = NOW() 
             WHERE broadcast_id = ? AND user_id = ?`,
            [broadcast_id, userId]
        );
        
        res.json({ success: true, message: 'Broadcast marked as read.' });
        
    } catch (err) {
        console.error('Mark broadcast read error:', err);
        res.status(500).json({ success: false, message: 'Server error.' });
    }
};

// Get unread broadcast count for user
const getUnreadBroadcastCount = async (req, res) => {
    try {
        const userId = req.user.user_id;
        
        const [count] = await db.execute(`
            SELECT COUNT(*) as count 
            FROM broadcast_read_status brs
            JOIN driver_broadcasts db ON brs.broadcast_id = db.broadcast_id
            JOIN trips t ON db.trip_id = t.trip_id
            WHERE brs.user_id = ? AND brs.is_read = 0
              AND (t.owner_id = ? OR t.trip_id IN (
                  SELECT trip_id FROM bookings WHERE user_id = ? AND booking_status IN ('confirmed', 'pending')
              ))
        `, [userId, userId, userId]);
        
        res.json({ success: true, data: { unread_broadcasts: count.count } });
        
    } catch (err) {
        console.error('Get unread broadcast count error:', err);
        res.status(500).json({ success: false, message: 'Server error.' });
    }
};

module.exports = {
    sendBroadcast,
    getTripBroadcasts,
    markBroadcastRead,
    getUnreadBroadcastCount
};