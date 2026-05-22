const db = require('../config/db');
const { sendEmail, emailTemplates } = require('../utils/email');

// Add emergency contact
const addEmergencyContact = async (req, res) => {
    try {
        const { contact_name, contact_phone, contact_email, is_primary } = req.body;
        
        if (!contact_name || !contact_phone) {
            return res.status(422).json({ success: false, message: 'Name and phone are required.' });
        }
        
        if (is_primary) {
            // Remove primary status from other contacts
            await db.execute(
                'UPDATE emergency_contacts SET is_primary = 0 WHERE user_id = ?',
                [req.user.user_id]
            );
        }
        
        const [result] = await db.execute(
            `INSERT INTO emergency_contacts (user_id, contact_name, contact_phone, contact_email, is_primary) 
             VALUES (?, ?, ?, ?, ?)`,
            [req.user.user_id, contact_name, contact_phone, contact_email || null, is_primary ? 1 : 0]
        );
        
        res.status(201).json({
            success: true,
            message: 'Emergency contact added',
            data: { contact_id: result.insertId }
        });
        
    } catch (err) {
        console.error('Add emergency contact error:', err);
        res.status(500).json({ success: false, message: 'Server error.' });
    }
};

// Get emergency contacts
const getEmergencyContacts = async (req, res) => {
    try {
        const [contacts] = await db.execute(
            'SELECT * FROM emergency_contacts WHERE user_id = ? ORDER BY is_primary DESC',
            [req.user.user_id]
        );
        
        res.json({ success: true, data: contacts });
        
    } catch (err) {
        console.error('Get emergency contacts error:', err);
        res.status(500).json({ success: false, message: 'Server error.' });
    }
};

// Delete emergency contact
const deleteEmergencyContact = async (req, res) => {
    try {
        await db.execute(
            'DELETE FROM emergency_contacts WHERE contact_id = ? AND user_id = ?',
            [req.params.id, req.user.user_id]
        );
        
        res.json({ success: true, message: 'Contact deleted' });
        
    } catch (err) {
        console.error('Delete emergency contact error:', err);
        res.status(500).json({ success: false, message: 'Server error.' });
    }
};

// Trigger SOS alert
const triggerSOS = async (req, res) => {
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        
        const { trip_id, location_lat, location_lng, alert_type, message } = req.body;
        const userId = req.user.user_id;
        
        if (!location_lat || !location_lng) {
            await conn.rollback();
            conn.release();
            return res.status(422).json({ success: false, message: 'Location is required.' });
        }
        
        // Get trip details
        let tripDetails = null;
        if (trip_id) {
            const [trip] = await conn.execute(`
                SELECT t.*, u.name as owner_name, u.phone_no as owner_phone
                FROM trips t
                JOIN users u ON t.owner_id = u.user_id
                WHERE t.trip_id = ?
            `, [trip_id]);
            tripDetails = trip[0];
        }
        
        // Create SOS alert
        const [result] = await conn.execute(
            `INSERT INTO sos_alerts (user_id, trip_id, location_lat, location_lng, alert_type, message, status) 
             VALUES (?, ?, ?, ?, ?, ?, 'active')`,
            [userId, trip_id || null, location_lat, location_lng, alert_type || 'emergency', message || null]
        );
        
        const sosId = result.insertId;
        
        // Get emergency contacts
        const [contacts] = await conn.execute(
            'SELECT * FROM emergency_contacts WHERE user_id = ?',
            [userId]
        );
        
        // Get trip participants to notify
        let participants = [];
        if (trip_id) {
            [participants] = await conn.execute(`
                SELECT DISTINCT u.user_id, u.name, u.email, u.phone_no
                FROM users u
                LEFT JOIN bookings b ON b.user_id = u.user_id
                WHERE u.user_id = (SELECT owner_id FROM trips WHERE trip_id = ?)
                   OR (b.trip_id = ? AND b.booking_status IN ('confirmed', 'pending'))
            `, [trip_id, trip_id]);
        }
        
        // Notify emergency contacts
        for (const contact of contacts) {
            await conn.execute(
                `INSERT INTO sos_notifications (sos_id, notified_user_id) 
                 VALUES (?, ?)`,
                [sosId, userId]
            );
            
            // Send SMS alert (simulated - you'd integrate with SMS API)
            console.log(`[SOS ALERT] Contact: ${contact.contact_name} (${contact.contact_phone})`);
            console.log(`Location: ${location_lat}, ${location_lng}`);
            console.log(`Map: https://maps.google.com/?q=${location_lat},${location_lng}`);
            
            // Send email if available
            if (contact.contact_email) {
                const emailContent = `
                    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                        <div style="background: #ef4444; padding: 20px; text-align: center; color: white;">
                            <h1>🚨 SOS ALERT 🚨</h1>
                        </div>
                        <div style="padding: 20px; background: #141b2b;">
                            <p><strong>${req.user.name}</strong> has triggered an emergency alert!</p>
                            <p><strong>Alert Type:</strong> ${alert_type || 'Emergency'}</p>
                            ${message ? `<p><strong>Message:</strong> ${message}</p>` : ''}
                            ${tripDetails ? `<p><strong>Trip:</strong> ${tripDetails.origin} → ${tripDetails.destination}</p>` : ''}
                            <p><strong>Location:</strong> <a href="https://maps.google.com/?q=${location_lat},${location_lng}" style="color: #f59e0b;">View on Map</a></p>
                            <hr style="border-color: #334155;">
                            <p style="font-size: 12px; color: #94a3b8;">This is an automated alert from RideShare. Please contact the user immediately.</p>
                        </div>
                    </div>
                `;
                
                await sendEmail({
                    to: contact.contact_email,
                    subject: `🚨 SOS ALERT: ${req.user.name} needs immediate assistance!`,
                    html: emailContent
                }).catch(() => {});
            }
        }
        
        // Notify trip participants
        for (const p of participants) {
            if (p.user_id !== userId) {
                await conn.execute(
                    `INSERT INTO notifications (user_id, title, message, type) 
                     VALUES (?, ?, ?, ?)`,
                    [p.user_id, '🚨 SOS Alert', 
                     `${req.user.name} has triggered an emergency alert on your trip! Check their location.`, 'sos']
                );
            }
        }
        
        // Notify admin
        const [admins] = await conn.execute(
            "SELECT user_id FROM users WHERE role = 'admin'"
        );
        for (const admin of admins) {
            await conn.execute(
                `INSERT INTO notifications (user_id, title, message, type) 
                 VALUES (?, ?, ?, ?)`,
                [admin.user_id, '🚨 SOS Alert', 
                 `User ${req.user.name} triggered an SOS alert${trip_id ? ` on trip #${trip_id}` : ''}.`, 'sos']
            );
        }
        
        await conn.commit();
        conn.release();
        
        res.status(201).json({
            success: true,
            message: 'SOS alert sent. Your emergency contacts have been notified.',
            data: { sos_id: sosId }
        });
        
    } catch (err) {
        if (conn) {
            await conn.rollback();
            conn.release();
        }
        console.error('Trigger SOS error:', err);
        res.status(500).json({ success: false, message: 'Server error.' });
    }
};

// Get active SOS alerts (for trip participants)
const getActiveSOS = async (req, res) => {
    try {
        const userId = req.user.user_id;
        
        const [alerts] = await db.execute(`
            SELECT s.*, u.name as user_name, u.phone_no as user_phone,
                   t.origin, t.destination
            FROM sos_alerts s
            JOIN users u ON s.user_id = u.user_id
            LEFT JOIN trips t ON s.trip_id = t.trip_id
            WHERE s.status = 'active' 
              AND (s.user_id = ? 
                   OR s.trip_id IN (SELECT trip_id FROM trips WHERE owner_id = ?)
                   OR s.trip_id IN (SELECT trip_id FROM bookings WHERE user_id = ? AND booking_status IN ('confirmed', 'pending')))
            ORDER BY s.created_at DESC
        `, [userId, userId, userId]);
        
        res.json({ success: true, data: alerts });
        
    } catch (err) {
        console.error('Get active SOS error:', err);
        res.status(500).json({ success: false, message: 'Server error.' });
    }
};

// Resolve SOS alert
const resolveSOS = async (req, res) => {
    try {
        const { id } = req.params;
        const { resolution_note } = req.body;
        
        const [sos] = await db.execute(
            'SELECT * FROM sos_alerts WHERE sos_id = ?',
            [id]
        );
        
        if (sos.length === 0) {
            return res.status(404).json({ success: false, message: 'SOS alert not found.' });
        }
        
        await db.execute(
            `UPDATE sos_alerts 
             SET status = 'resolved', resolved_by = ?, resolved_at = NOW(), resolution_note = ? 
             WHERE sos_id = ?`,
            [req.user.user_id, resolution_note || null, id]
        );
        
        // Notify user that SOS was resolved
        await db.execute(
            `INSERT INTO notifications (user_id, title, message, type) 
             VALUES (?, ?, ?, ?)`,
            [sos[0].user_id, '✅ SOS Alert Resolved', 
             `Your SOS alert has been marked as resolved by ${req.user.name}.`, 'sos']
        );
        
        res.json({ success: true, message: 'SOS alert resolved.' });
        
    } catch (err) {
        console.error('Resolve SOS error:', err);
        res.status(500).json({ success: false, message: 'Server error.' });
    }
};

module.exports = {
    addEmergencyContact,
    getEmergencyContacts,
    deleteEmergencyContact,
    triggerSOS,
    getActiveSOS,
    resolveSOS
};