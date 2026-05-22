const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const db = require('../config/db');
const { sendEmail, emailTemplates } = require('../utils/email');

const generateToken = (userId, role) => {
  return jwt.sign({ userId, role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d'
  });
};

// Generate 6-digit OTP
const generateOTP = () => {
  return Math.floor(100000 + Math.random()  * 900000).toString();
};

// Register with OTP verification
const register = async (req, res) => {
  try {
    const { name, email, phone_no, password, role = 'rider' } = req.body;

    // Check if email already exists and is verified
    const [existing] = await db.execute('SELECT user_id, email_verified FROM users WHERE email = ?', [email]);
    if (existing.length) {
      if (existing[0].email_verified) {
        return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
      } else {
        // Delete unverified account to allow re-registration
        await db.execute('DELETE FROM users WHERE email = ? AND email_verified = 0', [email]);
      }
    }

    // Check phone number
    const [existingPhone] = await db.execute('SELECT user_id FROM users WHERE phone_no = ? AND email_verified = 1', [phone_no]);
    if (existingPhone.length) {
      return res.status(409).json({ success: false, message: 'An account with this phone number already exists.' });
    }

    const salt = await bcrypt.genSalt(12);
    const password_hash = await bcrypt.hash(password, salt);
    const vehicle_ownership_status = role === 'vehicle_owner' ? 1 : 0;
    
    // Generate OTP
    const otp = generateOTP();
    const otpExpires = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    const [result] = await db.execute(
      `INSERT INTO users (name, email, phone_no, password_hash, role, vehicle_ownership_status, 
       is_verified, email_otp, email_otp_expires, email_verified) 
       VALUES (?,?,?,?,?,?,0,?,?,0)`,
      [name, email, phone_no, password_hash, role, vehicle_ownership_status, otp, otpExpires]
    );

    // Send OTP email
    const tmpl = emailTemplates.emailVerificationOTP(name, otp);
    await sendEmail({ to: email, ...tmpl });
    
    console.log(`[REGISTER] OTP sent to ${email}: ${otp} (expires in 10 min)`);

    res.status(201).json({
      success: true,
      message: 'Registration successful! Please verify your email with the OTP sent.',
      requires_otp: true,
      data: {
        user_id: result.insertId,
        email: email,
        name: name
      }
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ success: false, message: 'Server error during registration.' });
  }
};

// Verify OTP
const verifyOTP = async (req, res) => {
  try {
    const { email, otp } = req.body;
    
    if (!email || !otp) {
      return res.status(422).json({ success: false, message: 'Email and OTP are required.' });
    }
    
    // Find user with matching OTP that hasn't expired
    const [rows] = await db.execute(
      `SELECT user_id, name, email, phone_no, role, email_otp_expires 
       FROM users 
       WHERE email = ? AND email_otp = ? AND email_verified = 0 AND email_otp_expires > NOW()`,
      [email, otp]
    );
    
    if (!rows.length) {
      return res.status(400).json({ success: false, message: 'Invalid or expired OTP. Please request a new one.' });
    }
    
    const user = rows[0];
    
    // Mark email as verified
    await db.execute(
      `UPDATE users 
       SET email_verified = 1, is_verified = 1, email_otp = NULL, email_otp_expires = NULL, otp_verified_at = NOW() 
       WHERE user_id = ?`,
      [user.user_id]
    );
    
    // Send welcome email after verification
    const welcomeTmpl = emailTemplates.welcomeVerified(user.name);
    sendEmail({ to: email, ...welcomeTmpl }).catch(() => {});
    
    // Create notification
    await db.execute(
      `INSERT INTO notifications (user_id, title, message, type) VALUES (?,?,?,?)`,
      [user.user_id, '🎉 Email Verified!', 'Your email has been verified. You can now book rides and use all features.', 'system']
    );
    
    // Generate JWT token
    const token = generateToken(user.user_id, user.role);
    
    res.json({
      success: true,
      message: 'Email verified successfully!',
      data: {
        token,
        user: {
          user_id: user.user_id,
          name: user.name,
          email: user.email,
          phone_no: user.phone_no,
          role: user.role,
          rating: 0,
          vehicle_ownership_status: user.role === 'vehicle_owner' ? 1 : 0
        }
      }
    });
    
  } catch (err) {
    console.error('OTP verification error:', err);
    res.status(500).json({ success: false, message: 'Server error during verification.' });
  }
};

// Resend OTP
const resendOTP = async (req, res) => {
  try {
    const { email } = req.body;
    
    if (!email) {
      return res.status(422).json({ success: false, message: 'Email is required.' });
    }
    
    const [rows] = await db.execute(
      `SELECT user_id, name, email_verified FROM users WHERE email = ?`,
      [email]
    );
    
    if (!rows.length) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }
    
    if (rows[0].email_verified) {
      return res.status(400).json({ success: false, message: 'Email already verified. Please login.' });
    }
    
    // Generate new OTP
    const otp = generateOTP();
    const otpExpires = new Date(Date.now() + 10 * 60 * 1000);
    
    await db.execute(
      `UPDATE users SET email_otp = ?, email_otp_expires = ? WHERE email = ?`,
      [otp, otpExpires, email]
    );
    
    // Send new OTP email
    const tmpl = emailTemplates.emailVerificationOTP(rows[0].name, otp);
    await sendEmail({ to: email, ...tmpl });
    
    console.log(`[RESEND OTP] New OTP sent to ${email}: ${otp}`);
    
    res.json({
      success: true,
      message: 'A new OTP has been sent to your email address.'
    });
    
  } catch (err) {
    console.error('Resend OTP error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// Check if email is verified (for login)
const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    const [rows] = await db.execute(
      `SELECT user_id, name, email, phone_no, password_hash, role, rating, 
              vehicle_ownership_status, is_active, email_verified 
       FROM users WHERE email = ?`,
      [email.toLowerCase().trim()]
    );

    if (!rows.length) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const user = rows[0];
    
    // Check if email is verified
    if (!user.email_verified) {
      return res.status(403).json({ 
        success: false, 
        message: 'Please verify your email address before logging in.',
        requires_verification: true,
        email: user.email
      });
    }

    if (!user.is_active) {
      return res.status(403).json({ success: false, message: 'Account has been deactivated. Contact admin.' });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const token = generateToken(user.user_id, user.role);

    res.json({
      success: true,
      message: 'Login successful',
      data: {
        token,
        user: {
          user_id: user.user_id,
          name: user.name,
          email: user.email,
          phone_no: user.phone_no,
          role: user.role,
          rating: user.rating,
          vehicle_ownership_status: user.vehicle_ownership_status
        }
      }
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ success: false, message: 'Server error during login.' });
  }
};

const getMe = async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT user_id, name, email, phone_no, role, rating, vehicle_ownership_status, 
              created_at, email_verified 
       FROM users WHERE user_id = ?`,
      [req.user.user_id]
    );
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const updateProfile = async (req, res) => {
  try {
    const { name, phone_no } = req.body;
    const errors = [];

    if (!name || name.trim().length < 2) errors.push({ field: 'name', message: 'Name must be at least 2 characters' });
    if (!phone_no || !/^[6-9]\d{9}$/.test(phone_no)) errors.push({ field: 'phone_no', message: 'Invalid Indian mobile number' });

    if (errors.length) return res.status(422).json({ success: false, message: 'Validation failed', errors });

    const [existing] = await db.execute(
      'SELECT user_id FROM users WHERE phone_no = ? AND user_id != ?', [phone_no, req.user.user_id]
    );
    if (existing.length) {
      return res.status(409).json({ success: false, message: 'Phone number already in use.' });
    }

    await db.execute('UPDATE users SET name=?, phone_no=? WHERE user_id=?', [name.trim(), phone_no, req.user.user_id]);
    res.json({ success: true, message: 'Profile updated successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const changePassword = async (req, res) => {
  try {
    const { current_password, new_password } = req.body;

    if (!current_password || !new_password) {
      return res.status(422).json({ success: false, message: 'Both current and new password are required.' });
    }

    const pwdRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#]).{8,}$/;
    if (!pwdRegex.test(new_password)) {
      return res.status(422).json({ success: false, message: 'New password must be 8+ chars with uppercase, lowercase, number, and special character.' });
    }

    const [rows] = await db.execute('SELECT password_hash FROM users WHERE user_id = ?', [req.user.user_id]);
    const isMatch = await bcrypt.compare(current_password, rows[0].password_hash);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Current password is incorrect.' });
    }

    const salt = await bcrypt.genSalt(12);
    const hash = await bcrypt.hash(new_password, salt);
    await db.execute('UPDATE users SET password_hash = ? WHERE user_id = ?', [hash, req.user.user_id]);

    res.json({ success: true, message: 'Password changed successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(422).json({ success: false, message: 'Email is required.' });

    const [rows] = await db.execute('SELECT user_id, name FROM users WHERE email = ? AND email_verified = 1', [email]);
    if (!rows.length) {
      return res.json({ success: true, message: 'If this email exists, a reset link has been sent.' });
    }

    const token = crypto.randomBytes(32).toString('hex');
    const expires = new Date(Date.now() + 3600000);

    await db.execute(
      'UPDATE users SET reset_password_token = ?, reset_password_expires = ? WHERE user_id = ?',
      [token, expires, rows[0].user_id]
    );

    const resetLink = `${process.env.FRONTEND_URL || 'http://localhost:5000'}/reset-password.html?token=${token}`;
    const tmpl = emailTemplates.passwordReset(rows[0].name, resetLink);
    await sendEmail({ to: email, ...tmpl });

    res.json({ success: true, message: 'If this email exists, a reset link has been sent.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const resetPassword = async (req, res) => {
  try {
    const { token, new_password } = req.body;
    if (!token || !new_password) {
      return res.status(422).json({ success: false, message: 'Token and new password are required.' });
    }

    const pwdRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#]).{8,}$/;
    if (!pwdRegex.test(new_password)) {
      return res.status(422).json({ success: false, message: 'Password must be 8+ chars with uppercase, lowercase, number, and special character.' });
    }

    const [rows] = await db.execute(
      'SELECT user_id FROM users WHERE reset_password_token = ? AND reset_password_expires > NOW()',
      [token]
    );
    if (!rows.length) {
      return res.status(400).json({ success: false, message: 'Invalid or expired reset token.' });
    }

    const salt = await bcrypt.genSalt(12);
    const hash = await bcrypt.hash(new_password, salt);
    await db.execute(
      'UPDATE users SET password_hash = ?, reset_password_token = NULL, reset_password_expires = NULL WHERE user_id = ?',
      [hash, rows[0].user_id]
    );

    res.json({ success: true, message: 'Password reset successfully. You can now login.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

module.exports = { 
  register, 
  verifyOTP, 
  resendOTP,
  login, 
  getMe, 
  updateProfile, 
  changePassword, 
  forgotPassword, 
  resetPassword 
};