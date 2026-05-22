const pool = require('../config/db');
const { sendEmail, emailTemplates } = require('../utils/email');

// GET /api/bookings/my
const getMyBookings = async (req, res) => {
  try {
    const [rows] = await pool.execute(
      `SELECT b.*, t.origin, t.destination, t.departure_datetime, t.owner_id,
              v.vehicle_type, v.brand, v.model, v.registration_no
       FROM bookings b
       JOIN trips t ON b.trip_id = t.trip_id
       JOIN vehicles v ON t.vehicle_id = v.vehicle_id
       WHERE b.user_id = ? 
       ORDER BY b.booked_at DESC`,
      [req.user.user_id]
    );
    
    for (let b of rows) {
      const [pay] = await pool.execute(
        'SELECT payment_status, payment_mode, transaction_id FROM payments WHERE booking_id = ?',
        [b.booking_id]
      );
      b.payment = pay[0] || null;
    }
    
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// GET /api/bookings/:id
const getBooking = async (req, res) => {
  try {
    const [rows] = await pool.execute('SELECT * FROM booking_details WHERE booking_id = ?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ success: false, message: 'Booking not found.' });

    const booking = rows[0];
    const [bookingRaw] = await pool.execute('SELECT user_id FROM bookings WHERE booking_id=?', [req.params.id]);
    const [trips] = await pool.execute('SELECT owner_id FROM trips WHERE trip_id = ?', [booking.trip_id]);
    const isOwner  = trips[0]?.owner_id === req.user.user_id;
    const isRider  = bookingRaw[0]?.user_id === req.user.user_id;
    if (!isRider && !isOwner && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Unauthorized.' });
    }

    const [pay] = await pool.execute('SELECT * FROM payments WHERE booking_id = ?', [req.params.id]);
    res.json({ success: true, data: { ...booking, payment: pay[0] || null } });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// GET /api/bookings/owner/pending
const getOwnerPendingBookings = async (req, res) => {
  try {
    const [rows] = await pool.execute(
      `SELECT b.*, u.name AS rider_name, u.email AS rider_email, u.phone_no AS rider_phone,
              t.origin, t.destination, t.departure_datetime, t.fare_per_seat,
              v.vehicle_type, v.brand, v.model, v.registration_no
       FROM bookings b
       JOIN trips t ON b.trip_id = t.trip_id
       JOIN users u ON b.user_id = u.user_id
       JOIN vehicles v ON t.vehicle_id = v.vehicle_id
       WHERE t.owner_id = ? AND b.booking_status = 'pending'
       ORDER BY b.booked_at ASC`,
      [req.user.user_id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// GET /api/bookings/owner/all
const getOwnerAllBookings = async (req, res) => {
  try {
    const [rows] = await pool.execute(
      `SELECT b.*, u.name AS rider_name, u.email AS rider_email, u.phone_no AS rider_phone,
              t.origin, t.destination, t.departure_datetime, t.fare_per_seat,
              v.vehicle_type, v.brand, v.model
       FROM bookings b
       JOIN trips t ON b.trip_id = t.trip_id
       JOIN users u ON b.user_id = u.user_id
       JOIN vehicles v ON t.vehicle_id = v.vehicle_id
       WHERE t.owner_id = ?
       ORDER BY b.booked_at DESC`,
      [req.user.user_id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// PUT /api/bookings/:id/confirm
const confirmBooking = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.execute(
      `SELECT b.*, t.owner_id, t.origin, t.destination, t.departure_datetime, t.seats_available,
              u.name AS rider_name, u.email AS rider_email
       FROM bookings b
       JOIN trips t ON b.trip_id = t.trip_id
       JOIN users u ON b.user_id = u.user_id
       WHERE b.booking_id = ?`,
      [req.params.id]
    );
    
    if (!rows.length) {
      await conn.rollback();
      conn.release();
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }
    
    const booking = rows[0];
    
    if (booking.owner_id !== req.user.user_id && req.user.role !== 'admin') {
      await conn.rollback();
      conn.release();
      return res.status(403).json({ success: false, message: 'Only the trip owner can confirm bookings.' });
    }
    
    if (booking.booking_status !== 'pending') {
      await conn.rollback();
      conn.release();
      return res.status(400).json({ success: false, message: `Cannot confirm booking with status: ${booking.booking_status}` });
    }
    
    if (booking.seats_booked > booking.seats_available) {
      await conn.rollback();
      conn.release();
      return res.status(400).json({ success: false, message: 'Not enough seats available for this booking.' });
    }
    
    await conn.execute(
      `UPDATE bookings 
       SET booking_status = 'confirmed', owner_confirmed_at = NOW() 
       WHERE booking_id = ?`,
      [req.params.id]
    );
    
    await conn.execute(
      'UPDATE trips SET seats_available = seats_available - ? WHERE trip_id = ?',
      [booking.seats_booked, booking.trip_id]
    );
    
    await conn.commit();
    conn.release();
    
    // Get owner info for email
    const [ownerRows] = await pool.execute('SELECT name, phone_no FROM users WHERE user_id = ?', [req.user.user_id]);
    const owner = ownerRows[0];
    
    // Send confirmation email to rider
    const riderTmpl = emailTemplates.bookingConfirmed({
      bookingId: booking.booking_id,
      riderName: booking.rider_name,
      origin: booking.origin,
      destination: booking.destination,
      departure: new Date(booking.departure_datetime).toLocaleString('en-IN'),
      seats: booking.seats_booked,
      totalFare: booking.total_fare,
      ownerName: owner?.name || req.user.name,
      ownerPhone: owner?.phone_no || 'Not provided'
    });
    
    console.log(`[EMAIL] Sending confirmation email to rider: ${booking.rider_email}`);
    const emailResult = await sendEmail({ to: booking.rider_email, ...riderTmpl });
    console.log(`[EMAIL] Result:`, emailResult);
    
    await pool.execute(
      `INSERT INTO notifications (user_id, title, message, type) 
       VALUES (?, ?, ?, ?)`,
      [booking.user_id, '✅ Booking Confirmed!', 
       `Your booking for ${booking.origin} → ${booking.destination} has been confirmed by the owner.`, 'booking']
    );
    
    res.json({ success: true, message: 'Booking confirmed successfully. Rider has been notified.' });
    
  } catch (err) {
    if (conn) {
      await conn.rollback();
      conn.release();
    }
    console.error('Confirm booking error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// PUT /api/bookings/:id/reject
const rejectBooking = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.execute(
      `SELECT b.*, t.owner_id, t.origin, t.destination, t.departure_datetime,
              u.name AS rider_name, u.email AS rider_email
       FROM bookings b
       JOIN trips t ON b.trip_id = t.trip_id
       JOIN users u ON b.user_id = u.user_id
       WHERE b.booking_id = ?`,
      [req.params.id]
    );
    
    if (!rows.length) {
      await conn.rollback();
      conn.release();
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }
    
    const booking = rows[0];
    const { rejection_reason } = req.body;
    
    if (booking.owner_id !== req.user.user_id && req.user.role !== 'admin') {
      await conn.rollback();
      conn.release();
      return res.status(403).json({ success: false, message: 'Only the trip owner can reject bookings.' });
    }
    
    if (booking.booking_status !== 'pending') {
      await conn.rollback();
      conn.release();
      return res.status(400).json({ success: false, message: `Cannot reject booking with status: ${booking.booking_status}` });
    }
    
    await conn.execute(
      `UPDATE bookings 
       SET booking_status = 'rejected', rejection_reason = ? 
       WHERE booking_id = ?`,
      [rejection_reason || null, req.params.id]
    );
    
    await conn.execute(
      `UPDATE payments SET payment_status = 'refunded' WHERE booking_id = ? AND payment_status = 'success'`,
      [req.params.id]
    );
    
    await conn.commit();
    conn.release();
    
    // Send rejection email to rider
    const riderTmpl = emailTemplates.bookingRejected({
      bookingId: booking.booking_id,
      riderName: booking.rider_name,
      origin: booking.origin,
      destination: booking.destination,
      departure: new Date(booking.departure_datetime).toLocaleString('en-IN'),
      seats: booking.seats_booked,
      reason: rejection_reason
    });
    
    console.log(`[EMAIL] Sending rejection email to rider: ${booking.rider_email}`);
    const emailResult = await sendEmail({ to: booking.rider_email, ...riderTmpl });
    console.log(`[EMAIL] Result:`, emailResult);
    
    await pool.execute(
      `INSERT INTO notifications (user_id, title, message, type) 
       VALUES (?, ?, ?, ?)`,
      [booking.user_id, '❌ Booking Rejected', 
       `Your booking for ${booking.origin} → ${booking.destination} was rejected by the owner.${rejection_reason ? ` Reason: ${rejection_reason}` : ''}`, 'booking']
    );
    
    res.json({ success: true, message: 'Booking rejected. Rider has been notified.' });
    
  } catch (err) {
    if (conn) {
      await conn.rollback();
      conn.release();
    }
    console.error('Reject booking error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// POST /api/bookings
const createBooking = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const { trip_id, seats_booked, pickup_point, drop_point, special_requests } = req.body;

    if (!trip_id || !seats_booked || seats_booked < 1) {
      await conn.rollback();
      conn.release();
      return res.status(422).json({ success: false, message: 'Trip ID and seats are required.' });
    }

    const [trips] = await conn.execute(
      `SELECT t.*, u.name AS owner_name, u.email AS owner_email, u.phone_no AS owner_phone
       FROM trips t JOIN users u ON t.owner_id = u.user_id
       WHERE t.trip_id = ? AND t.trip_status = 'scheduled' FOR UPDATE`,
      [trip_id]
    );
    
    if (!trips.length) {
      await conn.rollback();
      conn.release();
      return res.status(404).json({ success: false, message: 'Trip not found or not available.' });
    }
    
    const trip = trips[0];

    if (trip.owner_id === req.user.user_id) {
      await conn.rollback();
      conn.release();
      return res.status(400).json({ success: false, message: 'You cannot book your own trip.' });
    }
    
    if (trip.seats_available < seats_booked) {
      await conn.rollback();
      conn.release();
      return res.status(400).json({ success: false, message: `Only ${trip.seats_available} seat(s) available.` });
    }
    
    if (new Date(trip.departure_datetime) <= new Date()) {
      await conn.rollback();
      conn.release();
      return res.status(400).json({ success: false, message: 'This trip has already departed.' });
    }

    const [existing] = await conn.execute(
      "SELECT booking_id FROM bookings WHERE trip_id = ? AND user_id = ? AND booking_status NOT IN ('cancelled', 'rejected', 'completed')",
      [trip_id, req.user.user_id]
    );
    
    if (existing.length) {
      await conn.rollback();
      conn.release();
      return res.status(409).json({ success: false, message: 'You already have an active booking for this trip.' });
    }

    const total_fare = trip.fare_per_seat * seats_booked;

    const [result] = await conn.execute(
      `INSERT INTO bookings (trip_id, user_id, seats_booked, total_fare, pickup_point, drop_point, special_requests)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [trip_id, req.user.user_id, seats_booked, total_fare,
       pickup_point || null, drop_point || null, special_requests || null]
    );

    await conn.execute(
      `INSERT INTO payments (booking_id, user_id, amount, payment_status)
       VALUES (?, ?, ?, 'pending')`,
      [result.insertId, req.user.user_id, total_fare]
    );

    await conn.commit();
    conn.release();

    const [userRows] = await pool.execute('SELECT name, email, phone_no FROM users WHERE user_id=?', [req.user.user_id]);
    const rider = userRows[0];

    // Send email notification to OWNER about new booking request
    const ownerTmpl = emailTemplates.newBookingRequest({
      ownerName: trip.owner_name,
      origin: trip.origin,
      destination: trip.destination,
      riderName: rider.name,
      riderPhone: rider.phone_no || 'N/A',
      seats: seats_booked,
      totalFare: total_fare,
      bookingId: result.insertId
    });
    
    console.log(`[EMAIL] Sending booking request email to owner: ${trip.owner_email}`);
    const emailResult = await sendEmail({ to: trip.owner_email, ...ownerTmpl });
    console.log(`[EMAIL] Result:`, emailResult);
    
    // Also create in-app notification for owner
    await pool.execute(
      `INSERT INTO notifications (user_id, title, message, type) 
       VALUES (?, ?, ?, ?)`,
      [trip.owner_id, '📝 New Booking Request!', 
       `${rider.name} requested ${seats_booked} seat(s) on your trip from ${trip.origin} to ${trip.destination}. Please confirm or reject.`, 'booking']
    );

    // In-app notification for rider
    await pool.execute(
      `INSERT INTO notifications (user_id, title, message, type) 
       VALUES (?, ?, ?, ?)`,
      [req.user.user_id, '⏳ Booking Request Sent', 
       `Your booking request for ${trip.origin} → ${trip.destination} has been sent to the owner. You will be notified when they respond.`, 'booking']
    );

    res.status(201).json({
      success: true,
      message: 'Booking request sent! The owner will confirm your booking shortly.',
      data: { booking_id: result.insertId, total_fare, status: 'pending' }
    });
    
  } catch (err) {
    if (conn) {
      await conn.rollback();
      conn.release();
    }
    console.error('Booking error:', err);
    res.status(500).json({ success: false, message: 'Server error during booking: ' + err.message });
  }
};

// PUT /api/bookings/:id/cancel
const cancelBooking = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.execute('SELECT * FROM bookings WHERE booking_id=?', [req.params.id]);
    if (!rows.length) { 
      await conn.rollback();
      conn.release();
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }
    const booking = rows[0];

    if (booking.user_id !== req.user.user_id && req.user.role !== 'admin') {
      await conn.rollback();
      conn.release();
      return res.status(403).json({ success: false, message: 'Unauthorized.' });
    }
    
    if (booking.booking_status === 'cancelled') {
      await conn.rollback();
      conn.release();
      return res.status(400).json({ success: false, message: 'Booking already cancelled.' });
    }
    
    if (booking.booking_status === 'completed') {
      await conn.rollback();
      conn.release();
      return res.status(400).json({ success: false, message: 'Cannot cancel a completed booking.' });
    }

    if (booking.booking_status === 'confirmed') {
      await conn.execute('UPDATE trips SET seats_available = seats_available + ? WHERE trip_id = ?', [booking.seats_booked, booking.trip_id]);
    }
    
    await conn.execute("UPDATE bookings SET booking_status='cancelled' WHERE booking_id=?", [req.params.id]);
    await conn.execute("UPDATE payments SET payment_status='refunded' WHERE booking_id=?", [req.params.id]);

    await conn.commit();
    conn.release();

    const [user] = await pool.execute('SELECT name, email FROM users WHERE user_id=?', [booking.user_id]);
    const [trip] = await pool.execute('SELECT origin, destination FROM trips WHERE trip_id=?', [booking.trip_id]);
    if (user.length && trip.length) {
      const tmpl = emailTemplates.bookingCancelled({ 
        name: user[0].name, 
        bookingId: booking.booking_id, 
        origin: trip[0].origin, 
        destination: trip[0].destination 
      });
      console.log(`[EMAIL] Sending cancellation email to: ${user[0].email}`);
      await sendEmail({ to: user[0].email, ...tmpl }).catch(e => console.error('Email error:', e));
    }

    await pool.execute('INSERT INTO notifications (user_id, title, message, type) VALUES (?,?,?,?)',
      [booking.user_id, 'Booking Cancelled', `Booking #${booking.booking_id} cancelled.`, 'booking']
    );

    res.json({ success: true, message: 'Booking cancelled successfully.' });
  } catch (err) {
    if (conn) {
      await conn.rollback();
      conn.release();
    }
    console.error('Cancel booking error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// GET /api/bookings/admin/all
const adminGetAllBookings = async (req, res) => {
  try {
    const [rows] = await pool.execute('SELECT * FROM booking_details ORDER BY booked_at DESC');
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// Legacy endpoint for compatibility
const updatePayment = async (req, res) => {
  try {
    const { payment_mode, transaction_id } = req.body;
    const validModes = ['Card', 'UPI', 'Wallet', 'Cash', 'Razorpay', 'NetBanking'];
    if (!validModes.includes(payment_mode)) {
      return res.status(422).json({ success: false, message: 'Invalid payment mode.' });
    }
    await pool.execute(
      "UPDATE payments SET payment_mode=?, payment_status='success', transaction_id=? WHERE booking_id=?",
      [payment_mode, transaction_id || null, req.params.id]
    );
    await pool.execute('INSERT INTO notifications (user_id, title, message, type) VALUES (?,?,?,?)',
      [req.user.user_id, 'Payment Recorded', `Payment via ${payment_mode} recorded.`, 'payment']
    );
    res.json({ success: true, message: 'Payment recorded successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

module.exports = { 
  getMyBookings, 
  getBooking, 
  createBooking, 
  cancelBooking, 
  updatePayment, 
  adminGetAllBookings,
  getOwnerPendingBookings,
  getOwnerAllBookings,
  confirmBooking,
  rejectBooking
};