const nodemailer = require('nodemailer');

// =============================================
// 📧 EMAIL SETUP - Using Gmail SMTP (Free & Works!)
// =============================================
// For Gmail: Enable "Less secure app access" or use App Password
// Get App Password: Google Account → Security → 2-Step Verification → App Passwords
// =============================================

let transporter = null;
let emailEnabled = false;

// Initialize email transporter
const initEmailTransporter = () => {
  // Check for Gmail SMTP credentials
  if (process.env.EMAIL_USER && process.env.EMAIL_PASS) {
    try {
      transporter = nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: 587,
        secure: false, // Use TLS
        auth: {
          user: process.env.EMAIL_USER,
          pass: process.env.EMAIL_PASS,
        },
        tls: {
          rejectUnauthorized: false
        }
      });
      emailEnabled = true;
      console.log('✅ Email service initialized (Gmail SMTP)');
      return true;
    } catch (err) {
      console.warn('⚠️ Failed to initialize email:', err.message);
      emailEnabled = false;
      return false;
    }
  } else if (process.env.EMAIL_API_KEY && process.env.EMAIL_API_KEY !== 're_xxxxxxxxxxxxxxxxxxxx') {
    // Fallback to Resend (only works for verified domain)
    const { Resend } = require('resend');
    try {
      const resend = new Resend(process.env.EMAIL_API_KEY);
      transporter = { sendMail: async (options) => {
        const { data, error } = await resend.emails.send({
          from: options.from,
          to: options.to,
          subject: options.subject,
          html: options.html,
          text: options.text,
        });
        if (error) throw error;
        return { messageId: data?.id };
      }};
      emailEnabled = true;
      console.log('✅ Email service initialized (Resend - limited to verified domain)');
      return true;
    } catch (err) {
      console.warn('⚠️ Resend init failed:', err.message);
    }
  }
  
  console.warn('⚠️ Email service NOT configured. Add EMAIL_USER and EMAIL_PASS to .env for Gmail SMTP');
  console.warn('   Or use Resend with a verified domain.');
  emailEnabled = false;
  return false;
};

// Store emails in database for backup/audit
const storeEmailInDb = async (to, subject, content, type = 'outgoing') => {
  try {
    const db = require('../config/db');
    await db.execute(
      `INSERT INTO notifications (user_id, title, message, type) 
       SELECT user_id, ?, ?, 'email' FROM users WHERE email = ?`,
      [`📧 ${subject}`, content.substring(0, 500), to]
    );
  } catch (err) {
    console.error('Failed to store email in DB:', err.message);
  }
};

const sendEmail = async ({ to, subject, html, text }) => {
  if (!to || !to.includes('@')) {
    console.error('❌ Invalid recipient email:', to);
    return { success: false, message: 'Invalid recipient email' };
  }

  const fromEmail = process.env.EMAIL_FROM || process.env.EMAIL_USER || 'noreply@rideshare.com';
  const fromName = process.env.EMAIL_FROM_NAME || 'RideShare';

  // Log email for debugging
  console.log(`\n📧 ========== EMAIL ATTEMPT ==========`);
  console.log(`   To: ${to}`);
  console.log(`   Subject: ${subject}`);
  console.log(`   From: ${fromName} <${fromEmail}>`);
  console.log(`   HTML Preview: ${html?.substring(0, 200)}...`);
  console.log(`=====================================\n`);

  // Store in database for record
  await storeEmailInDb(to, subject, html, 'outgoing');

  // Try to send real email if configured
  if (emailEnabled && transporter) {
    try {
      let result;
      if (transporter.sendMail) {
        // Nodemailer format
        result = await transporter.sendMail({
          from: `"${fromName}" <${fromEmail}>`,
          to: to,
          subject: subject,
          html: html,
          text: text || html.replace(/<[^>]*>/g, ''),
        });
        console.log(`✅ Email sent via SMTP to ${to}, Message ID: ${result.messageId}`);
        return { success: true, messageId: result.messageId };
      } else if (transporter.send) {
        // Resend format
        result = await transporter.send({
          from: `${fromName} <${fromEmail}>`,
          to: [to],
          subject: subject,
          html: html,
          text: text || html.replace(/<[^>]*>/g, ''),
        });
        console.log(`✅ Email sent via Resend to ${to}, ID: ${result.id}`);
        return { success: true, messageId: result.id };
      }
    } catch (error) {
      console.error('❌ Email send error:', error.message);
      console.log('📝 Email content logged to console for development');
      return { success: false, message: error.message, logged: true };
    }
  } else {
    console.log('📝 Email logged to console (no SMTP configured). For real emails, add EMAIL_USER and EMAIL_PASS to .env');
    console.log(`   Email content would be sent to: ${to}`);
    console.log(`   Subject: ${subject}`);
  }

  return { success: true, logged: true, message: 'Email logged to console (development mode)' };
};

// Initialize on module load
initEmailTransporter();

// Email templates
const emailTemplates = {
  welcome: (name) => ({
    subject: '🚗 Welcome to Vehicle Sharing System!',
    html: `<div style="font-family:'Segoe UI',sans-serif;max-width:600px;margin:0 auto;background:#0f172a;color:#e2e8f0;border-radius:16px;overflow:hidden;"><div style="background:linear-gradient(135deg,#f59e0b,#ef4444);padding:40px 30px;text-align:center;"><h1 style="margin:0;color:#fff;font-size:28px;font-weight:800;">🚗 Vehicle Sharing</h1><p style="color:rgba(255,255,255,0.9);margin:8px 0 0;">Indore's Smart Ride Sharing Platform</p></div><div style="padding:40px 30px;"><h2 style="color:#f59e0b;margin-top:0;">Welcome, ${name}! 🎉</h2><p style="line-height:1.7;color:#94a3b8;">Your account has been successfully created. You can now search for rides, book vehicles, and travel smarter in Indore.</p><div style="background:#1e293b;border-radius:12px;padding:20px;margin:24px 0;border-left:4px solid #f59e0b;"><p style="margin:0;color:#e2e8f0;"><strong>🔐 Your account is now active</strong></p><p style="margin:8px 0 0;color:#94a3b8;font-size:14px;">Login at your portal to get started.</p></div><p style="color:#64748b;font-size:13px;margin-top:30px;">If you didn't create this account, please ignore this email.</p></div><div style="background:#1e293b;padding:20px 30px;text-align:center;"><p style="color:#475569;font-size:12px;margin:0;">© 2025 Vehicle Sharing System | CDGI, Indore</p></div></div>`
  }),
  
  emailVerificationOTP: (name, otp) => ({
    subject: '🔐 Verify Your Email Address - RideShare',
    html: `<div style="font-family:'Segoe UI',sans-serif;max-width:600px;margin:0 auto;background:#0f172a;color:#e2e8f0;border-radius:16px;overflow:hidden;">
      <div style="background:linear-gradient(135deg,#f59e0b,#d97706);padding:40px 30px;text-align:center;">
        <div style="font-size:48px;">📧</div>
        <h1 style="margin:8px 0 0;color:#fff;font-size:24px;">Verify Your Email</h1>
      </div>
      <div style="padding:40px 30px;">
        <h2 style="color:#f59e0b;margin-top:0;">Hello ${name}!</h2>
        <p style="color:#94a3b8;">Thank you for registering with RideShare. Please verify your email address using the OTP below:</p>
        <div style="background:#1e293b;border-radius:12px;padding:24px;margin:20px 0;text-align:center;">
          <div style="font-size:36px;font-weight:800;letter-spacing:8px;color:#f59e0b;font-family:monospace;">${otp}</div>
          <p style="margin-top:12px;color:#64748b;font-size:12px;">This OTP is valid for 10 minutes</p>
        </div>
        <p style="color:#64748b;font-size:13px;">If you didn't create an account with us, please ignore this email.</p>
      </div>
      <div style="background:#1e293b;padding:20px 30px;text-align:center;">
        <p style="color:#475569;font-size:12px;margin:0;">© 2025 Vehicle Sharing System | CDGI, Indore</p>
      </div>
    </div>`
  }),

  welcomeVerified: (name) => ({
    subject: '🎉 Welcome to RideShare - Email Verified!',
    html: `<div style="font-family:'Segoe UI',sans-serif;max-width:600px;margin:0 auto;background:#0f172a;color:#e2e8f0;border-radius:16px;overflow:hidden;">
      <div style="background:linear-gradient(135deg,#22c55e,#16a34a);padding:40px 30px;text-align:center;">
        <div style="font-size:48px;">✅</div>
        <h1 style="margin:8px 0 0;color:#fff;font-size:24px;">Email Verified!</h1>
      </div>
      <div style="padding:40px 30px;">
        <h2 style="color:#22c55e;margin-top:0;">Welcome aboard, ${name}! 🎉</h2>
        <p style="color:#94a3b8;">Your email has been successfully verified. You can now:</p>
        <ul style="color:#94a3b8;margin:16px 0;padding-left:20px;">
          <li>🔍 Search and book rides</li>
          <li>🚗 List your vehicle for sharing</li>
          <li>⭐ Rate your ride experiences</li>
          <li>💳 Make secure payments</li>
        </ul>
        <div style="text-align:center;margin:24px 0;">
          <a href="${process.env.FRONTEND_URL || 'http://localhost:5000'}/login.html" style="background:linear-gradient(135deg,#f59e0b,#d97706);color:#fff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:600;">Start Riding →</a>
        </div>
      </div>
      <div style="background:#1e293b;padding:20px 30px;text-align:center;">
        <p style="color:#475569;font-size:12px;margin:0;">© 2025 Vehicle Sharing System | CDGI, Indore</p>
      </div>
    </div>`
  }),
  
  bookingConfirmed: (data) => ({
    subject: `✅ Booking Confirmed - ${data.origin} → ${data.destination}`,
    html: `<div style="font-family:'Segoe UI',sans-serif;max-width:600px;margin:0 auto;background:#0f172a;color:#e2e8f0;border-radius:16px;overflow:hidden;"><div style="background:linear-gradient(135deg,#22c55e,#16a34a);padding:40px 30px;text-align:center;"><div style="font-size:48px;">✅</div><h1 style="margin:8px 0 0;color:#fff;font-size:24px;">Booking Confirmed!</h1></div><div style="padding:40px 30px;"><h2 style="color:#22c55e;margin-top:0;">Hello ${data.riderName}!</h2><p style="color:#94a3b8;">Your ride has been confirmed. Here are your booking details:</p><div style="background:#1e293b;border-radius:12px;padding:24px;margin:20px 0;"><table style="width:100%;border-collapse:collapse;"><tr><td style="padding:8px 0;color:#64748b;font-size:14px;">Booking ID</td><td style="padding:8px 0;color:#e2e8f0;font-weight:600;">#${data.bookingId}</td></tr><tr><td style="padding:8px 0;color:#64748b;font-size:14px;">From</td><td style="padding:8px 0;color:#e2e8f0;">📍 ${data.origin}</td></tr><tr><td style="padding:8px 0;color:#64748b;font-size:14px;">To</td><td style="padding:8px 0;color:#e2e8f0;">🏁 ${data.destination}</td></tr><tr><td style="padding:8px 0;color:#64748b;font-size:14px;">Departure</td><td style="padding:8px 0;color:#e2e8f0;">🕐 ${data.departure}</td></tr><tr><td style="padding:8px 0;color:#64748b;font-size:14px;">Seats</td><td style="padding:8px 0;color:#e2e8f0;">💺 ${data.seats}</td></tr><tr><td style="padding:8px 0;color:#64748b;font-size:14px;">Total Fare</td><td style="padding:8px 0;color:#f59e0b;font-weight:700;font-size:18px;">₹${data.totalFare}</td></tr><tr><td style="padding:8px 0;color:#64748b;font-size:14px;">Driver</td><td style="padding:8px 0;color:#e2e8f0;">${data.ownerName}</td></tr><tr><td style="padding:8px 0;color:#64748b;font-size:14px;">Driver Contact</td><td style="padding:8px 0;color:#e2e8f0;">📞 ${data.ownerPhone}</td></tr></table></div><p style="color:#64748b;font-size:13px;">Please be at the pickup point 5 minutes before departure time.</p></div><div style="background:#1e293b;padding:20px 30px;text-align:center;"><p style="color:#475569;font-size:12px;margin:0;">© 2025 Vehicle Sharing System | CDGI, Indore</p></div></div>`
  }),

  bookingRejected: (data) => ({
    subject: `❌ Booking Rejected - ${data.origin} → ${data.destination}`,
    html: `<div style="font-family:'Segoe UI',sans-serif;max-width:600px;margin:0 auto;background:#0f172a;color:#e2e8f0;border-radius:16px;overflow:hidden;">
      <div style="background:linear-gradient(135deg,#ef4444,#b91c1c);padding:40px 30px;text-align:center;">
        <div style="font-size:48px;">❌</div>
        <h1 style="margin:8px 0 0;color:#fff;font-size:24px;">Booking Rejected</h1>
      </div>
      <div style="padding:40px 30px;">
        <h2 style="color:#ef4444;margin-top:0;">Hello ${data.riderName},</h2>
        <p style="color:#94a3b8;">We regret to inform you that your booking request has been rejected by the trip owner.</p>
        <div style="background:#1e293b;border-radius:12px;padding:24px;margin:20px 0;">
          <table style="width:100%;border-collapse:collapse;">
            <tr><td style="padding:6px 0;color:#64748b;">Booking ID</td><td style="color:#e2e8f0;">#${data.bookingId}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b;">Route</td><td style="color:#e2e8f0;">${data.origin} → ${data.destination}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b;">Departure</td><td style="color:#e2e8f0;">${data.departure}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b;">Seats Requested</td><td style="color:#e2e8f0;">${data.seats}</td></tr>
            ${data.reason ? `<tr><td style="padding:6px 0;color:#64748b;">Reason</td><td style="color:#ef4444;">${data.reason}</td></tr>` : ''}
          </table>
        </div>
        <p style="color:#64748b;font-size:13px;">Don't worry! You can search for other available rides.</p>
        <div style="text-align:center;margin-top:24px;">
          <a href="${process.env.FRONTEND_URL || 'http://localhost:5000'}/search.html" style="background:linear-gradient(135deg,#f59e0b,#d97706);color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:600;">Find Another Ride →</a>
        </div>
      </div>
      <div style="background:#1e293b;padding:20px 30px;text-align:center;">
        <p style="color:#475569;font-size:12px;margin:0;">© 2025 Vehicle Sharing System | CDGI, Indore</p>
      </div>
    </div>`
  }),

  newBookingRequest: (data) => ({
    subject: `📝 New Booking Request - ${data.origin} → ${data.destination}`,
    html: `<div style="font-family:'Segoe UI',sans-serif;max-width:600px;margin:0 auto;background:#0f172a;color:#e2e8f0;border-radius:16px;overflow:hidden;">
      <div style="background:linear-gradient(135deg,#f59e0b,#d97706);padding:40px 30px;text-align:center;">
        <div style="font-size:48px;">📝</div>
        <h1 style="margin:8px 0 0;color:#fff;font-size:24px;">New Booking Request!</h1>
      </div>
      <div style="padding:40px 30px;">
        <h2 style="color:#f59e0b;margin-top:0;">Hello ${data.ownerName},</h2>
        <p style="color:#94a3b8;">A rider has requested to book seats on your upcoming trip. Please review and confirm or reject this request.</p>
        <div style="background:#1e293b;border-radius:12px;padding:24px;margin:20px 0;">
          <table style="width:100%;border-collapse:collapse;">
            <tr><td style="padding:6px 0;color:#64748b;">Booking ID</td><td style="color:#e2e8f0;">#${data.bookingId}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b;">Route</td><td style="color:#e2e8f0;">${data.origin} → ${data.destination}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b;">Rider Name</td><td style="color:#e2e8f0;">${data.riderName}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b;">Rider Contact</td><td style="color:#e2e8f0;">${data.riderPhone}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b;">Seats Requested</td><td style="color:#e2e8f0;">${data.seats}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b;">Total Fare</td><td style="color:#f59e0b;font-weight:700;font-size:18px;">₹${data.totalFare}</td></tr>
          </table>
        </div>
        <div style="text-align:center;margin-top:24px;">
          <a href="${process.env.FRONTEND_URL || 'http://localhost:5000'}/dashboard.html?section=owner-bookings&action=confirm&booking=${data.bookingId}" style="background:linear-gradient(135deg,#22c55e,#16a34a);color:#fff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:600;margin-right:12px;display:inline-block;">✓ Confirm Booking</a>
          <a href="${process.env.FRONTEND_URL || 'http://localhost:5000'}/dashboard.html?section=owner-bookings&action=reject&booking=${data.bookingId}" style="background:linear-gradient(135deg,#ef4444,#b91c1c);color:#fff;padding:12px 28px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block;">✗ Reject Booking</a>
        </div>
        <p style="color:#64748b;font-size:12px;margin-top:20px;">You can also manage this booking from your dashboard.</p>
      </div>
      <div style="background:#1e293b;padding:20px 30px;text-align:center;">
        <p style="color:#475569;font-size:12px;margin:0;">© 2025 Vehicle Sharing System | CDGI, Indore</p>
      </div>
    </div>`
  }),

  bookingCancelled: (data) => ({
    subject: `Booking Cancelled - #${data.bookingId}`,
    html: `<div style="font-family:'Segoe UI',sans-serif;max-width:600px;margin:0 auto;background:#0f172a;color:#e2e8f0;border-radius:16px;overflow:hidden;"><div style="background:linear-gradient(135deg,#f59e0b,#d97706);padding:40px 30px;text-align:center;"><div style="font-size:48px;">⚠️</div><h1 style="margin:8px 0 0;color:#fff;font-size:24px;">Booking Cancelled</h1></div><div style="padding:40px 30px;"><h2 style="color:#f59e0b;margin-top:0;">Hello ${data.name},</h2><p style="color:#94a3b8;">Your booking has been cancelled.</p><div style="background:#1e293b;border-radius:12px;padding:20px;margin:20px 0;"><p style="margin:0;color:#64748b;">Booking ID: <strong>#${data.bookingId}</strong></p><p style="margin:8px 0 0;color:#64748b;">Route: ${data.origin} → ${data.destination}</p></div></div><div style="background:#1e293b;padding:20px 30px;text-align:center;"><p style="color:#475569;font-size:12px;margin:0;">© 2025 Vehicle Sharing System | CDGI, Indore</p></div></div>`
  }),

  passwordReset: (name, resetLink) => ({
    subject: '🔐 Password Reset Request',
    html: `<div style="font-family:'Segoe UI',sans-serif;max-width:600px;margin:0 auto;background:#0f172a;color:#e2e8f0;border-radius:16px;overflow:hidden;"><div style="background:linear-gradient(135deg,#8b5cf6,#6d28d9);padding:40px 30px;text-align:center;"><div style="font-size:48px;">🔐</div><h1 style="margin:8px 0 0;color:#fff;font-size:24px;">Reset Your Password</h1></div><div style="padding:40px 30px;"><h2 style="color:#8b5cf6;margin-top:0;">Hello ${name},</h2><p style="color:#94a3b8;">We received a request to reset your password. Click the button below to create a new password. This link expires in 1 hour.</p><div style="text-align:center;margin:30px 0;"><a href="${resetLink}" style="background:linear-gradient(135deg,#8b5cf6,#6d28d9);color:#fff;padding:14px 32px;border-radius:8px;text-decoration:none;font-weight:600;font-size:16px;">Reset Password</a></div><p style="color:#64748b;font-size:13px;">If you didn't request a password reset, ignore this email. Your password will remain unchanged.</p></div><div style="background:#1e293b;padding:20px 30px;text-align:center;"><p style="color:#475569;font-size:12px;margin:0;">© 2025 Vehicle Sharing System | CDGI, Indore</p></div></div>`
  }),

  complaintUpdate: (data) => ({
    subject: `📋 Complaint Update - #${data.complaintId}`,
    html: `<div style="font-family:'Segoe UI',sans-serif;max-width:600px;margin:0 auto;background:#0f172a;color:#e2e8f0;border-radius:16px;overflow:hidden;"><div style="background:linear-gradient(135deg,#f59e0b,#d97706);padding:40px 30px;text-align:center;"><div style="font-size:48px;">📋</div><h1 style="margin:8px 0 0;color:#fff;font-size:24px;">Complaint Update</h1></div><div style="padding:40px 30px;"><h2 style="color:#f59e0b;margin-top:0;">Hello ${data.name},</h2><p style="color:#94a3b8;">Your complaint <strong>#${data.complaintId}</strong> has been updated.</p><div style="background:#1e293b;border-radius:12px;padding:20px;margin:20px 0;"><p style="margin:0;color:#64748b;">Status: <span style="color:#22c55e;font-weight:600;">${data.status}</span></p>${data.adminResponse ? `<p style="margin:12px 0 0;color:#94a3b8;font-size:14px;"><strong>Admin Response:</strong> ${data.adminResponse}</p>` : ''}</div></div><div style="background:#1e293b;padding:20px 30px;text-align:center;"><p style="color:#475569;font-size:12px;margin:0;">© 2025 Vehicle Sharing System | CDGI, Indore</p></div></div>`
  })
};

module.exports = { sendEmail, emailTemplates };