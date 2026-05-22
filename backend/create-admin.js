require('dotenv').config();
const bcrypt = require('bcryptjs');
const mysql = require('mysql2/promise');

async function createAdmin() {
  const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'vehicle_sharing_db',
  });

  const email = 'adminvehiclesharing@gmail.com';  // ← Changed to your email
  const password = 'Admin@123#Secure';
  
  // Hash the password properly
  const salt = await bcrypt.genSalt(12);
  const password_hash = await bcrypt.hash(password, salt);
  
  console.log('Generated hash for password:', password);
  console.log('Hash:', password_hash);
  
  // Delete existing admin if any
  await pool.execute('DELETE FROM users WHERE email = ?', [email]);
  
  // Insert with proper hash
  const [result] = await pool.execute(
    `INSERT INTO users (name, email, phone_no, password_hash, role, is_verified, vehicle_ownership_status, is_active) 
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ['System Admin', email, '9999999999', password_hash, 'admin', 1, 0, 1]
  );
  
  console.log('\n✅ Admin user created successfully!');
  console.log('📧 Email:', email);
  console.log('🔑 Password:', password);
  console.log('🔒 Hash stored:', password_hash);
  console.log('📋 User ID:', result.insertId);
  
  await pool.end();
}

createAdmin().catch(console.error);