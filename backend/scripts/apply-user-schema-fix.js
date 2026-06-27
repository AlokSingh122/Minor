require('dotenv').config();
const mysql = require('mysql2/promise');

(async () => {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    multipleStatements: true
  });

  const sql = `
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS email_otp VARCHAR(6) DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS email_otp_expires DATETIME DEFAULT NULL,
      ADD COLUMN IF NOT EXISTS email_verified TINYINT(1) DEFAULT 0,
      ADD COLUMN IF NOT EXISTS otp_verified_at DATETIME DEFAULT NULL;

    UPDATE users
    SET email_verified = 1
    WHERE is_verified = 1 AND (email_verified IS NULL OR email_verified = 0);
  `;

  await connection.query(sql);
  console.log('Schema update complete');
  await connection.end();
})().catch(err => {
  console.error(err.message);
  process.exit(1);
});
