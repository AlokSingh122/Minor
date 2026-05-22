const db = require('../config/db');

// Get or create group chat for a trip
const getOrCreateGroupChat = async (tripId, userId) => {
    try {
        // Check if group chat exists
        let [groupChat] = await db.execute(
            'SELECT * FROM group_chats WHERE trip_id = ? AND is_active = 1',
            [tripId]
        );
        
        let groupChatId;
        if (groupChat.length === 0) {
            // Create new group chat
            const [result] = await db.execute(
                'INSERT INTO group_chats (trip_id) VALUES (?)',
                [tripId]
            );
            groupChatId = result.insertId;
            
            // Get all participants for this trip (owner + confirmed riders)
            const [participants] = await db.execute(`
                SELECT DISTINCT u.user_id FROM users u
                LEFT JOIN bookings b ON b.user_id = u.user_id
                WHERE u.user_id = (SELECT owner_id FROM trips WHERE trip_id = ?)
                OR (b.trip_id = ? AND b.booking_status IN ('confirmed', 'pending'))
            `, [tripId, tripId]);
            
            // Add participants to group chat
            for (const p of participants) {
                await db.execute(
                    'INSERT INTO group_chat_participants (group_chat_id, user_id) VALUES (?, ?)',
                    [groupChatId, p.user_id]
                );
            }
        } else {
            groupChatId = groupChat[0].group_chat_id;
        }
        
        // Ensure current user is a participant
        const [isParticipant] = await db.execute(
            'SELECT * FROM group_chat_participants WHERE group_chat_id = ? AND user_id = ?',
            [groupChatId, userId]
        );
        
        if (isParticipant.length === 0) {
            await db.execute(
                'INSERT INTO group_chat_participants (group_chat_id, user_id) VALUES (?, ?)',
                [groupChatId, userId]
            );
        }
        
        return groupChatId;
    } catch (err) {
        console.error('Get or create group chat error:', err);
        throw err;
    }
};

// Send private message
const sendPrivateMessage = async (req, res) => {
    try {
        const { receiver_id, message, trip_id } = req.body;
        const sender_id = req.user.user_id;
        
        if (!receiver_id || !message) {
            return res.status(422).json({ success: false, message: 'Receiver and message are required.' });
        }
        
        // Check if users have a trip together (for security)
        if (trip_id) {
            const [tripCheck] = await db.execute(`
                SELECT * FROM trips t
                LEFT JOIN bookings b ON b.trip_id = t.trip_id
                WHERE t.trip_id = ? AND (t.owner_id = ? OR t.owner_id = ? OR b.user_id = ? OR b.user_id = ?)
            `, [trip_id, sender_id, receiver_id, sender_id, receiver_id]);
            
            if (tripCheck.length === 0 && req.user.role !== 'admin') {
                return res.status(403).json({ success: false, message: 'You can only message users you share a trip with.' });
            }
        }
        
        const [result] = await db.execute(
            `INSERT INTO messages (sender_id, receiver_id, trip_id, message) 
             VALUES (?, ?, ?, ?)`,
            [sender_id, receiver_id, trip_id || null, message]
        );
        
        // Create notification for receiver
        await db.execute(
            `INSERT INTO notifications (user_id, title, message, type) 
             VALUES (?, ?, ?, ?)`,
            [receiver_id, 'New Message', `You have a new message from ${req.user.name}`, 'message']
        );
        
        res.status(201).json({
            success: true,
            message: 'Message sent successfully',
            data: { message_id: result.insertId }
        });
        
    } catch (err) {
        console.error('Send message error:', err);
        res.status(500).json({ success: false, message: 'Server error.' });
    }
};

// Get conversations list
const getConversations = async (req, res) => {
    try {
        const userId = req.user.user_id;
        
        const [conversations] = await db.execute(`
            SELECT DISTINCT 
                CASE 
                    WHEN m.sender_id = ? THEN m.receiver_id
                    ELSE m.sender_id
                END as other_user_id,
                u.name as other_user_name,
                u.phone_no as other_user_phone,
                u.role as other_user_role,
                (SELECT message FROM messages m2 
                 WHERE (m2.sender_id = ? AND m2.receiver_id = other_user_id)
                    OR (m2.sender_id = other_user_id AND m2.receiver_id = ?)
                 ORDER BY m2.created_at DESC LIMIT 1) as last_message,
                (SELECT created_at FROM messages m2 
                 WHERE (m2.sender_id = ? AND m2.receiver_id = other_user_id)
                    OR (m2.sender_id = other_user_id AND m2.receiver_id = ?)
                 ORDER BY m2.created_at DESC LIMIT 1) as last_message_time,
                (SELECT COUNT(*) FROM messages 
                 WHERE receiver_id = ? AND sender_id = other_user_id AND is_read = 0) as unread_count
            FROM messages m
            JOIN users u ON u.user_id = CASE 
                WHEN m.sender_id = ? THEN m.receiver_id
                ELSE m.sender_id
            END
            WHERE m.sender_id = ? OR m.receiver_id = ?
            ORDER BY last_message_time DESC
        `, [userId, userId, userId, userId, userId, userId, userId, userId, userId]);
        
        res.json({ success: true, data: conversations });
        
    } catch (err) {
        console.error('Get conversations error:', err);
        res.status(500).json({ success: false, message: 'Server error.' });
    }
};

// Get messages with a specific user
const getMessages = async (req, res) => {
    try {
        const { other_user_id } = req.params;
        const userId = req.user.user_id;
        
        const [messages] = await db.execute(`
            SELECT m.*, u.name as sender_name
            FROM messages m
            JOIN users u ON m.sender_id = u.user_id
            WHERE (m.sender_id = ? AND m.receiver_id = ?)
               OR (m.sender_id = ? AND m.receiver_id = ?)
            ORDER BY m.created_at ASC
            LIMIT 100
        `, [userId, other_user_id, other_user_id, userId]);
        
        // Mark messages as read
        await db.execute(
            `UPDATE messages SET is_read = 1 
             WHERE receiver_id = ? AND sender_id = ? AND is_read = 0`,
            [userId, other_user_id]
        );
        
        res.json({ success: true, data: messages });
        
    } catch (err) {
        console.error('Get messages error:', err);
        res.status(500).json({ success: false, message: 'Server error.' });
    }
};

// Send group message
const sendGroupMessage = async (req, res) => {
    try {
        const { trip_id, message } = req.body;
        const sender_id = req.user.user_id;
        
        if (!trip_id || !message) {
            return res.status(422).json({ success: false, message: 'Trip ID and message are required.' });
        }
        
        // Check if user is part of this trip
        const [tripCheck] = await db.execute(`
            SELECT * FROM trips t
            LEFT JOIN bookings b ON b.trip_id = t.trip_id
            WHERE t.trip_id = ? AND (t.owner_id = ? OR b.user_id = ?)
        `, [trip_id, sender_id, sender_id]);
        
        if (tripCheck.length === 0 && req.user.role !== 'admin') {
            return res.status(403).json({ success: false, message: 'You are not part of this trip.' });
        }
        
        // Get or create group chat
        const groupChatId = await getOrCreateGroupChat(trip_id, sender_id);
        
        // Insert message
        const [result] = await db.execute(
            `INSERT INTO group_messages (group_chat_id, sender_id, message) 
             VALUES (?, ?, ?)`,
            [groupChatId, sender_id, message]
        );
        
        // Get all participants except sender
        const [participants] = await db.execute(
            `SELECT user_id FROM group_chat_participants 
             WHERE group_chat_id = ? AND user_id != ?`,
            [groupChatId, sender_id]
        );
        
        // Send notifications to all participants
        for (const p of participants) {
            await db.execute(
                `INSERT INTO notifications (user_id, title, message, type) 
                 VALUES (?, ?, ?, ?)`,
                [p.user_id, 'New Group Message', 
                 `${req.user.name} sent a message in trip group chat`, 'message']
            );
        }
        
        res.status(201).json({
            success: true,
            message: 'Group message sent',
            data: { group_message_id: result.insertId }
        });
        
    } catch (err) {
        console.error('Send group message error:', err);
        res.status(500).json({ success: false, message: 'Server error.' });
    }
};

// Get group chat messages
const getGroupMessages = async (req, res) => {
    try {
        const { trip_id } = req.params;
        const userId = req.user.user_id;
        
        // Check if user is part of this trip
        const [tripCheck] = await db.execute(`
            SELECT * FROM trips t
            LEFT JOIN bookings b ON b.trip_id = t.trip_id
            WHERE t.trip_id = ? AND (t.owner_id = ? OR b.user_id = ?)
        `, [trip_id, userId, userId]);
        
        if (tripCheck.length === 0 && req.user.role !== 'admin') {
            return res.status(403).json({ success: false, message: 'You are not part of this trip.' });
        }
        
        // Get group chat ID
        const [groupChat] = await db.execute(
            'SELECT group_chat_id FROM group_chats WHERE trip_id = ? AND is_active = 1',
            [trip_id]
        );
        
        if (groupChat.length === 0) {
            return res.json({ success: true, data: [] });
        }
        
        const [messages] = await db.execute(`
            SELECT gm.*, u.name as sender_name, u.role as sender_role
            FROM group_messages gm
            JOIN users u ON gm.sender_id = u.user_id
            WHERE gm.group_chat_id = ?
            ORDER BY gm.created_at ASC
            LIMIT 200
        `, [groupChat[0].group_chat_id]);
        
        // Update last read time for user
        await db.execute(
            `UPDATE group_chat_participants 
             SET last_read_at = NOW() 
             WHERE group_chat_id = ? AND user_id = ?`,
            [groupChat[0].group_chat_id, userId]
        );
        
        res.json({ success: true, data: messages });
        
    } catch (err) {
        console.error('Get group messages error:', err);
        res.status(500).json({ success: false, message: 'Server error.' });
    }
};

// Get unread message count
const getUnreadCount = async (req, res) => {
    try {
        const userId = req.user.user_id;
        
        const [[privateCount]] = await db.execute(
            'SELECT COUNT(*) as count FROM messages WHERE receiver_id = ? AND is_read = 0',
            [userId]
        );
        
        const [[groupCount]] = await db.execute(`
            SELECT COUNT(DISTINCT gm.group_message_id) as count 
            FROM group_messages gm
            JOIN group_chats gc ON gm.group_chat_id = gc.group_chat_id
            JOIN group_chat_participants gcp ON gcp.group_chat_id = gc.group_chat_id
            WHERE gcp.user_id = ? AND gm.created_at > gcp.last_read_at
        `, [userId]);
        
        res.json({
            success: true,
            data: {
                private_messages: privateCount.count,
                group_messages: groupCount.count,
                total: privateCount.count + groupCount.count
            }
        });
        
    } catch (err) {
        console.error('Get unread count error:', err);
        res.status(500).json({ success: false, message: 'Server error.' });
    }
};

module.exports = {
    sendPrivateMessage,
    getConversations,
    getMessages,
    sendGroupMessage,
    getGroupMessages,
    getUnreadCount
};