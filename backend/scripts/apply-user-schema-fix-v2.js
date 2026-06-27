require('dotenv').config();
const mysql = require('mysql2/promise');

(async () => {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME
  });

  const columns = ['email_otp', 'email_otp_expires', 'email_verified', 'otp_verified_at'];

  for (const column of columns) {
    const [rows] = await connection.query('SHOW COLUMNS FROM users LIKE ?', [column]);
    if (rows.length === 0) {
      let definition = '';
      switch (column) {
        case 'email_otp':
          definition = 'VARCHAR(6) DEFAULT NULL';
          break;
        case 'email_otp_expires':
          definition = 'DATETIME DEFAULT NULL';
          break;
        case 'email_verified':
          definition = 'TINYINT(1) DEFAULT 0';
          break;
        case 'otp_verified_at':
          definition = 'DATETIME DEFAULT NULL';
          break;
      }
      await connection.query(`ALTER TABLE users ADD COLUMN ${column} ${definition}`);
      console.log(`Added column: ${column}`);
    } else {
      console.log(`Column already exists: ${column}`);
    }
  }

  await connection.query('UPDATE users SET email_verified = 1 WHERE is_verified = 1 AND (email_verified IS NULL OR email_verified = 0)');
  console.log('Updated existing users');

  await connection.end();
})().catch(err => {
  console.error(err.message);
  process.exit(1);
});
