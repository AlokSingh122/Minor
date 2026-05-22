const crypto = require('crypto');
const db = require('../config/db');
const { sendEmail, emailTemplates } = require('../utils/email');

// =============================================
// 🔑 RAZORPAY SETUP - PUT YOUR API KEYS HERE
// =============================================
// The keys come from your .env file:
// RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET
// Get them from: https://dashboard.razorpay.com → Settings → API Keys
// Use TEST MODE keys for development
// =============================================

let Razorpay = null;
let razorpayInstance = null;

try {
  if (process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET &&
      process.env.RAZORPAY_KEY_ID !== 'rzp_test_xxxxxxxxxxxxxxxxxxxx') {
    Razorpay = require('razorpay');
    razorpayInstance = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,      // 🔑 YOUR RAZORPAY KEY ID
      key_secret: process.env.RAZORPAY_KEY_SECRET, // 🔑 YOUR RAZORPAY KEY SECRET
    });
    console.log('✅ Razorpay initialized');
  } else {
    console.warn('⚠️  Razorpay not configured — payment will use demo/cash mode');
  }
} catch (e) {
  console.warn('⚠️  Razorpay package not found — install with: npm install razorpay');
}

const createOrder = async (req, res) => {
  try {
    const { booking_id } = req.body;

    if (!booking_id) {
      return res.status(422).json({ success: false, message: 'booking_id is required.' });
    }

    const [bookings] = await db.execute(
      `SELECT b.*, t.origin, t.destination, t.departure_datetime
       FROM bookings b JOIN trips t ON b.trip_id = t.trip_id
       WHERE b.booking_id = ? AND b.user_id = ?`,
      [booking_id, req.user.user_id]
    );

    if (!bookings.length) {
      return res.status(404).json({ success: false, message: 'Booking not found or unauthorized.' });
    }

    const booking = bookings[0];

    if (booking.booking_status === 'cancelled') {
      return res.status(400).json({ success: false, message: 'Cannot pay for a cancelled booking.' });
    }

    const [existingPay] = await db.execute(
      "SELECT * FROM payments WHERE booking_id = ? AND payment_status = 'success'",
      [booking_id]
    );
    if (existingPay.length) {
      return res.status(400).json({ success: false, message: 'This booking is already paid.' });
    }

    const amountPaise = Math.round(parseFloat(booking.total_fare) * 100);

    if (!razorpayInstance) {
      return res.json({
        success: true,
        demo_mode: true,
        message: 'Razorpay not configured. Use cash payment or configure API keys.',
        data: {
          booking_id: booking.booking_id,
          amount: booking.total_fare,
          currency: 'INR',
          route: `${booking.origin} → ${booking.destination}`,
        }
      });
    }

    const order = await razorpayInstance.orders.create({
      amount: amountPaise,
      currency: 'INR',
      receipt: `booking_${booking_id}_${Date.now()}`,
      notes: {
        booking_id: String(booking_id),
        user_id: String(req.user.user_id),
        route: `${booking.origin} to ${booking.destination}`,
      }
    });

    await db.execute(
      `INSERT INTO payments (booking_id, user_id, amount, payment_mode, payment_status, razorpay_order_id)
       VALUES (?, ?, ?, 'Razorpay', 'pending', ?)
       ON DUPLICATE KEY UPDATE razorpay_order_id = VALUES(razorpay_order_id), payment_status = 'pending'`,
      [booking_id, req.user.user_id, booking.total_fare, order.id]
    );

    res.json({
      success: true,
      data: {
        order_id: order.id,
        amount: amountPaise,
        currency: 'INR',
        key_id: process.env.RAZORPAY_KEY_ID,
        booking_id: booking.booking_id,
        prefill: {
          name: req.user.name,
          email: req.user.email,
        },
        notes: order.notes,
        description: `Ride: ${booking.origin} → ${booking.destination}`,
      }
    });

  } catch (err) {
    console.error('Create order error:', err);
    res.status(500).json({ success: false, message: 'Failed to create payment order. ' + (err.message || '') });
  }
};

const verifyPayment = async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, booking_id } = req.body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !booking_id) {
      return res.status(422).json({ success: false, message: 'All payment verification fields are required.' });
    }

    const body = razorpay_order_id + '|' + razorpay_payment_id;
    const expectedSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(body)
      .digest('hex');

    if (expectedSignature !== razorpay_signature) {
      await db.execute("UPDATE payments SET payment_status = 'failed' WHERE booking_id = ?", [booking_id]);
      return res.status(400).json({ success: false, message: 'Payment verification failed. Invalid signature.' });
    }

    await db.execute(
      `UPDATE payments
       SET payment_status = 'success', payment_mode = 'Razorpay',
           razorpay_payment_id = ?, transaction_id = ?,
           payment_date = NOW()
       WHERE booking_id = ?`,
      [razorpay_payment_id, razorpay_payment_id, booking_id]
    );

    const [userRows] = await db.execute('SELECT name, email FROM users WHERE user_id = ?', [req.user.user_id]);
    const [bookingRows] = await db.execute(
      `SELECT b.total_fare, t.origin, t.destination, t.departure_datetime
       FROM bookings b JOIN trips t ON b.trip_id = t.trip_id WHERE b.booking_id = ?`,
      [booking_id]
    );

    if (userRows.length && bookingRows.length) {
      const bk = bookingRows[0];
      await sendEmail({
        to: userRows[0].email,
        subject: '💳 Payment Successful — RideShare',
        html: `<div style="font-family:'Segoe UI',sans-serif;max-width:600px;margin:0 auto;background:#0f172a;color:#e2e8f0;border-radius:16px;overflow:hidden;"><div style="background:linear-gradient(135deg,#22c55e,#16a34a);padding:36px;text-align:center;"><div style="font-size:48px;">💳</div><h1 style="margin:8px 0 0;color:#fff;font-size:22px;">Payment Successful!</h1></div><div style="padding:36px;"><h2 style="color:#22c55e;margin-top:0;">Hello ${userRows[0].name}!</h2><p style="color:#94a3b8;">Your payment has been processed successfully.</p><div style="background:#1e293b;border-radius:10px;padding:20px;margin:20px 0;"><table style="width:100%;border-collapse:collapse;"><tr><td style="padding:6px 0;color:#64748b;font-size:13px;">Booking ID</td><td style="color:#e2e8f0;font-weight:600;">#${booking_id}</td></tr><tr><td style="padding:6px 0;color:#64748b;font-size:13px;">Route</td><td style="color:#e2e8f0;">${bk.origin} → ${bk.destination}</td></tr><tr><td style="padding:6px 0;color:#64748b;font-size:13px;">Amount Paid</td><td style="color:#f59e0b;font-weight:800;font-size:18px;">₹${bk.total_fare}</td></tr><tr><td style="padding:6px 0;color:#64748b;font-size:13px;">Payment ID</td><td style="color:#94a3b8;font-size:12px;">${razorpay_payment_id}</td></tr></table></div></div><div style="background:#1e293b;padding:16px;text-align:center;"><p style="color:#475569;font-size:12px;margin:0;">© 2025 RideShare | CDGI Indore</p></div></div>`
      }).catch(() => {});
    }

    await db.execute(
      'INSERT INTO notifications (user_id, title, message, type) VALUES (?,?,?,?)',
      [req.user.user_id, '💳 Payment Successful', `Payment of ₹${bookingRows[0]?.total_fare} received via Razorpay.`, 'payment']
    );

    res.json({
      success: true,
      message: 'Payment verified and confirmed! 🎉',
      data: { payment_id: razorpay_payment_id, booking_id }
    });

  } catch (err) {
    console.error('Verify payment error:', err);
    res.status(500).json({ success: false, message: 'Payment verification failed.' });
  }
};

const getPaymentByBooking = async (req, res) => {
  try {
    const [rows] = await db.execute('SELECT * FROM payments WHERE booking_id = ?', [req.params.id]);
    res.json({ success: true, data: rows[0] || null });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const markCashPaid = async (req, res) => {
  try {
    const { booking_id } = req.params;

    const [bookings] = await db.execute(
      'SELECT * FROM bookings WHERE booking_id = ? AND user_id = ?',
      [booking_id, req.user.user_id]
    );
    if (!bookings.length) {
      return res.status(404).json({ success: false, message: 'Booking not found.' });
    }
    if (bookings[0].booking_status === 'cancelled') {
      return res.status(400).json({ success: false, message: 'Cannot pay for cancelled booking.' });
    }

    await db.execute(
      `INSERT INTO payments (booking_id, user_id, amount, payment_mode, payment_status, transaction_id)
       VALUES (?, ?, ?, 'Cash', 'success', ?)
       ON DUPLICATE KEY UPDATE payment_mode='Cash', payment_status='success', transaction_id=VALUES(transaction_id)`,
      [booking_id, req.user.user_id, bookings[0].total_fare, `CASH_${Date.now()}`]
    );

    await db.execute(
      'INSERT INTO notifications (user_id, title, message, type) VALUES (?,?,?,?)',
      [req.user.user_id, 'Cash Payment Recorded', `Cash payment of ₹${bookings[0].total_fare} recorded.`, 'payment']
    );

    res.json({ success: true, message: 'Cash payment recorded successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const getPaymentConfig = async (req, res) => {
  res.json({
    success: true,
    data: {
      razorpay_enabled: !!razorpayInstance,
      key_id: razorpayInstance ? process.env.RAZORPAY_KEY_ID : null,
    }
  });
};

module.exports = { createOrder, verifyPayment, getPaymentByBooking, markCashPaid, getPaymentConfig };