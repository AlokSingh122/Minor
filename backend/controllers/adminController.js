const db = require('../config/db');
const bcrypt = require('bcryptjs');
const { sendEmail, emailTemplates } = require('../utils/email');

const getDashboard = async (req, res) => {
  try {
    const [[users]] = await db.execute('SELECT COUNT(*) as count FROM users WHERE role != "admin"');
    const [[vehicles]] = await db.execute('SELECT COUNT(*) as count FROM vehicles WHERE is_active=1');
    const [[trips]] = await db.execute('SELECT COUNT(*) as count FROM trips');
    const [[bookings]] = await db.execute('SELECT COUNT(*) as count FROM bookings');
    const [[revenue]] = await db.execute("SELECT COALESCE(SUM(amount),0) as total FROM payments WHERE payment_status='success'");
    const [[openComplaints]] = await db.execute("SELECT COUNT(*) as count FROM complaints WHERE status='open'");
    const [[activeTrips]] = await db.execute("SELECT COUNT(*) as count FROM trips WHERE trip_status='scheduled' AND departure_datetime > NOW()");
    const [[pendingPayments]] = await db.execute("SELECT COUNT(*) as count FROM payments WHERE payment_status='pending'");

    const [recentBookings] = await db.execute(
      'SELECT * FROM booking_details ORDER BY booked_at DESC LIMIT 10'
    );
    const [recentUsers] = await db.execute(
      'SELECT user_id, name, email, role, created_at FROM users ORDER BY created_at DESC LIMIT 10'
    );

    const [monthlyRevenue] = await db.execute(`
      SELECT DATE_FORMAT(payment_date, '%Y-%m') as month, SUM(amount) as revenue, COUNT(*) as transactions
      FROM payments WHERE payment_status='success' AND payment_date >= DATE_SUB(NOW(), INTERVAL 6 MONTH)
      GROUP BY DATE_FORMAT(payment_date, '%Y-%m') ORDER BY month ASC
    `);

    res.json({
      success: true,
      data: {
        stats: {
          total_users: users.count,
          total_vehicles: vehicles.count,
          total_trips: trips.count,
          total_bookings: bookings.count,
          total_revenue: revenue.total,
          open_complaints: openComplaints.count,
          active_trips: activeTrips.count,
          pending_payments: pendingPayments.count
        },
        recent_bookings: recentBookings,
        recent_users: recentUsers,
        monthly_revenue: monthlyRevenue
      }
    });
  } catch (err) {
    console.error('Dashboard error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const getAllUsers = async (req, res) => {
  try {
    const { role, search } = req.query;
    let query = 'SELECT user_id, name, email, phone_no, role, rating, vehicle_ownership_status, is_active, created_at FROM users WHERE 1=1';
    const params = [];

    if (role) { query += ' AND role = ?'; params.push(role); }
    if (search) {
      query += ' AND (name LIKE ? OR email LIKE ? OR phone_no LIKE ?)';
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    query += ' ORDER BY created_at DESC';

    const [rows] = await db.execute(query, params);
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const toggleUserStatus = async (req, res) => {
  try {
    const [rows] = await db.execute('SELECT user_id, is_active, role, name FROM users WHERE user_id=?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ success: false, message: 'User not found.' });
    if (rows[0].role === 'admin') return res.status(400).json({ success: false, message: 'Cannot deactivate admin.' });

    const newStatus = rows[0].is_active ? 0 : 1;
    await db.execute('UPDATE users SET is_active=? WHERE user_id=?', [newStatus, req.params.id]);
    res.json({ success: true, message: `User ${newStatus ? 'activated' : 'deactivated'} successfully.` });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const deleteUser = async (req, res) => {
  try {
    const [rows] = await db.execute('SELECT role FROM users WHERE user_id=?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ success: false, message: 'User not found.' });
    if (rows[0].role === 'admin') return res.status(400).json({ success: false, message: 'Cannot delete admin.' });

    await db.execute('UPDATE users SET is_active=0 WHERE user_id=?', [req.params.id]);
    res.json({ success: true, message: 'User deleted (deactivated) successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const getComplaints = async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT c.*, u.name as user_name, u.email as user_email FROM complaints c
       JOIN users u ON c.user_id=u.user_id ORDER BY c.created_at DESC`
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const updateComplaint = async (req, res) => {
  try {
    const { status, admin_response } = req.body;
    const validStatuses = ['open', 'in_progress', 'resolved', 'closed'];
    if (!validStatuses.includes(status)) {
      return res.status(422).json({ success: false, message: 'Invalid status.' });
    }

    const [rows] = await db.execute('SELECT * FROM complaints WHERE complaint_id=?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ success: false, message: 'Complaint not found.' });

    await db.execute(
      'UPDATE complaints SET status=?, admin_response=? WHERE complaint_id=?',
      [status, admin_response || null, req.params.id]
    );

    const [user] = await db.execute('SELECT name, email FROM users WHERE user_id=?', [rows[0].user_id]);
    if (user.length) {
      const tmpl = emailTemplates.complaintUpdate({
        name: user[0].name,
        complaintId: req.params.id,
        status,
        adminResponse: admin_response
      });
      sendEmail({ to: user[0].email, ...tmpl }).catch(() => {});

      await db.execute(
        'INSERT INTO notifications (user_id, title, message, type) VALUES (?,?,?,?)',
        [rows[0].user_id, 'Complaint Updated', `Your complaint #${req.params.id} is now: ${status}`, 'complaint']
      );
    }

    res.json({ success: true, message: 'Complaint updated successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const getAllPayments = async (req, res) => {
  try {
    const [rows] = await db.execute(`
      SELECT p.*, u.name as user_name, u.email as user_email,
             b.seats_booked, t.origin, t.destination
      FROM payments p
      JOIN users u ON p.user_id=u.user_id
      JOIN bookings b ON p.booking_id=b.booking_id
      JOIN trips t ON b.trip_id=t.trip_id
      ORDER BY p.payment_date DESC
    `);
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const updateTripStatus = async (req, res) => {
  try {
    const { status } = req.body;
    const validStatuses = ['scheduled', 'ongoing', 'completed', 'cancelled'];
    if (!validStatuses.includes(status)) {
      return res.status(422).json({ success: false, message: 'Invalid trip status.' });
    }
    await db.execute('UPDATE trips SET trip_status=? WHERE trip_id=?', [status, req.params.id]);
    
    if (status === 'completed') {
      await db.execute(
        "UPDATE bookings SET booking_status='completed' WHERE trip_id=? AND booking_status='confirmed'",
        [req.params.id]
      );
    }
    res.json({ success: true, message: 'Trip status updated.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

module.exports = { getDashboard, getAllUsers, toggleUserStatus, deleteUser, getComplaints, updateComplaint, getAllPayments, updateTripStatus };