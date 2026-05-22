-- =============================================
-- COST EFFECTIVE VEHICLE SHARING SYSTEM v2.0
-- Database Schema — MySQL
-- =============================================

CREATE DATABASE IF NOT EXISTS vehicle_sharing_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE vehicle_sharing_db;

-- ── users ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
    user_id                INT AUTO_INCREMENT PRIMARY KEY,
    name                   VARCHAR(100) NOT NULL,
    email                  VARCHAR(150) NOT NULL UNIQUE,
    phone_no               VARCHAR(15)  NOT NULL,
    password_hash          VARCHAR(255) NOT NULL,
    role                   ENUM('rider','vehicle_owner','admin') NOT NULL DEFAULT 'rider',
    rating                 DECIMAL(2,1) DEFAULT 0.0,
    vehicle_ownership_status TINYINT(1) DEFAULT 0,
    is_verified            TINYINT(1)  DEFAULT 0,
    is_active              TINYINT(1)  DEFAULT 1,
    reset_password_token   VARCHAR(255) DEFAULT NULL,
    reset_password_expires DATETIME    DEFAULT NULL,
    created_at             TIMESTAMP   DEFAULT CURRENT_TIMESTAMP,
    updated_at             TIMESTAMP   DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_email (email),
    INDEX idx_role  (role)
);

-- ── vehicles ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS vehicles (
    vehicle_id       INT AUTO_INCREMENT PRIMARY KEY,
    user_id          INT NOT NULL,
    registration_no  VARCHAR(20) NOT NULL UNIQUE,
    vehicle_type     ENUM('Car','Bike','Auto','Van','SUV') NOT NULL,
    brand            VARCHAR(50) NOT NULL,
    model            VARCHAR(50) NOT NULL,
    color            VARCHAR(30) NOT NULL,
    capacity         INT NOT NULL CHECK (capacity BETWEEN 1 AND 20),
    ac_available     TINYINT(1) DEFAULT 0,
    fuel_type        ENUM('Petrol','Diesel','Electric','CNG') DEFAULT 'Petrol',
    is_active        TINYINT(1) DEFAULT 1,
    created_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    INDEX idx_user_id (user_id)
);

-- ── trips ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS trips (
    trip_id           INT AUTO_INCREMENT PRIMARY KEY,
    vehicle_id        INT NOT NULL,
    owner_id          INT NOT NULL,
    origin            VARCHAR(200) NOT NULL,
    origin_lat        DECIMAL(10,8) DEFAULT NULL,
    origin_lng        DECIMAL(11,8) DEFAULT NULL,
    destination       VARCHAR(200) NOT NULL,
    destination_lat   DECIMAL(10,8) DEFAULT NULL,
    destination_lng   DECIMAL(11,8) DEFAULT NULL,
    departure_datetime DATETIME NOT NULL,
    seats_available   INT NOT NULL,
    seats_total       INT NOT NULL,
    fare_per_seat     DECIMAL(10,2) NOT NULL,
    distance_km       DECIMAL(8,2)  DEFAULT NULL,
    trip_status       ENUM('scheduled','ongoing','completed','cancelled') DEFAULT 'scheduled',
    description       TEXT DEFAULT NULL,
    created_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (vehicle_id) REFERENCES vehicles(vehicle_id) ON DELETE RESTRICT,
    FOREIGN KEY (owner_id)   REFERENCES users(user_id)    ON DELETE RESTRICT,
    INDEX idx_owner_id   (owner_id),
    INDEX idx_trip_status(trip_status),
    INDEX idx_departure  (departure_datetime)
);

-- ── bookings ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS bookings (
    booking_id      INT AUTO_INCREMENT PRIMARY KEY,
    trip_id         INT NOT NULL,
    user_id         INT NOT NULL,
    seats_booked    INT NOT NULL CHECK (seats_booked >= 1),
    booking_status  ENUM('pending','confirmed','cancelled','completed') DEFAULT 'confirmed',
    total_fare      DECIMAL(10,2) NOT NULL,
    pickup_point    VARCHAR(200) DEFAULT NULL,
    drop_point      VARCHAR(200) DEFAULT NULL,
    special_requests TEXT DEFAULT NULL,
    booked_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (trip_id)  REFERENCES trips(trip_id) ON DELETE RESTRICT,
    FOREIGN KEY (user_id)  REFERENCES users(user_id) ON DELETE RESTRICT,
    INDEX idx_trip_id      (trip_id),
    INDEX idx_user_id      (user_id),
    INDEX idx_booking_status(booking_status)
);

-- ── payments ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS payments (
    payment_id          INT AUTO_INCREMENT PRIMARY KEY,
    booking_id          INT NOT NULL,
    user_id             INT NOT NULL,
    amount              DECIMAL(10,2) NOT NULL,
    payment_date        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    payment_mode        ENUM('Card','UPI','Wallet','Cash','Razorpay','NetBanking') NOT NULL DEFAULT 'Cash',
    payment_status      ENUM('pending','success','failed','refunded') DEFAULT 'pending',
    transaction_id      VARCHAR(150) DEFAULT NULL,
    razorpay_order_id   VARCHAR(150) DEFAULT NULL,
    razorpay_payment_id VARCHAR(150) DEFAULT NULL,
    notes               TEXT DEFAULT NULL,
    updated_at          TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (booking_id) REFERENCES bookings(booking_id) ON DELETE RESTRICT,
    FOREIGN KEY (user_id)    REFERENCES users(user_id)       ON DELETE RESTRICT,
    INDEX idx_user_id      (user_id),
    INDEX idx_payment_status(payment_status),
    INDEX idx_booking_id    (booking_id)
);

-- ── ratings ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS ratings (
    rating_id     INT AUTO_INCREMENT PRIMARY KEY,
    trip_id       INT NOT NULL,
    rater_id      INT NOT NULL,
    rated_user_id INT NOT NULL,
    rating_value  DECIMAL(2,1) NOT NULL CHECK (rating_value BETWEEN 1.0 AND 5.0),
    review        TEXT DEFAULT NULL,
    created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (trip_id)       REFERENCES trips(trip_id) ON DELETE CASCADE,
    FOREIGN KEY (rater_id)      REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (rated_user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    UNIQUE KEY unique_rating (trip_id, rater_id, rated_user_id)
);

-- ── complaints ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS complaints (
    complaint_id   INT AUTO_INCREMENT PRIMARY KEY,
    user_id        INT NOT NULL,
    trip_id        INT DEFAULT NULL,
    subject        VARCHAR(200) NOT NULL,
    description    TEXT NOT NULL,
    status         ENUM('open','in_progress','resolved','closed') DEFAULT 'open',
    admin_response TEXT DEFAULT NULL,
    created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id)  REFERENCES users(user_id)  ON DELETE CASCADE,
    FOREIGN KEY (trip_id)  REFERENCES trips(trip_id)  ON DELETE SET NULL
);

-- ── notifications ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS notifications (
    notification_id INT AUTO_INCREMENT PRIMARY KEY,
    user_id         INT NOT NULL,
    title           VARCHAR(200) NOT NULL,
    message         TEXT NOT NULL,
    type            ENUM('booking','payment','trip','system','complaint') DEFAULT 'system',
    is_read         TINYINT(1) DEFAULT 0,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    INDEX idx_user_read (user_id, is_read)
);

-- ── VIEWS ─────────────────────────────────────────────────
CREATE OR REPLACE VIEW trip_details AS
SELECT
    t.trip_id, t.origin, t.destination, t.departure_datetime,
    t.seats_available, t.seats_total, t.fare_per_seat, t.trip_status,
    t.distance_km, t.description, t.owner_id, t.vehicle_id,
    u.name AS owner_name, u.phone_no AS owner_phone, u.rating AS owner_rating,
    v.registration_no, v.vehicle_type, v.brand, v.model,
    v.color, v.ac_available, v.capacity, v.fuel_type
FROM trips t
JOIN users    u ON t.owner_id   = u.user_id
JOIN vehicles v ON t.vehicle_id = v.vehicle_id;

CREATE OR REPLACE VIEW booking_details AS
SELECT
    b.booking_id, b.seats_booked, b.booking_status, b.total_fare, b.booked_at,
    b.pickup_point, b.drop_point, b.special_requests,
    b.user_id, b.trip_id,
    u.name    AS rider_name,  u.email    AS rider_email, u.phone_no AS rider_phone,
    t.origin, t.destination,  t.departure_datetime,      t.owner_id,
    v.vehicle_type, v.brand,  v.model,   v.registration_no
FROM bookings b
JOIN users    u ON b.user_id   = u.user_id
JOIN trips    t ON b.trip_id   = t.trip_id
JOIN vehicles v ON t.vehicle_id = v.vehicle_id;

-- ── SEED: Admin user ───────────────────────────────────────
-- Password: Admin@123#Secure


SELECT 'Database setup complete!' AS status;

ALTER TABLE bookings 
MODIFY COLUMN booking_status ENUM('pending','confirmed','rejected','cancelled','completed') DEFAULT 'pending',
ADD COLUMN owner_confirmed_at DATETIME DEFAULT NULL,
ADD COLUMN rejection_reason TEXT DEFAULT NULL,
ADD INDEX idx_owner_confirmed (owner_confirmed_at);
-- First, modify the booking_status column to add 'rejected' state


-- Add missing seats_total column
ALTER TABLE trips ADD COLUMN seats_total INT DEFAULT 0;

-- Update existing trips
UPDATE trips SET seats_total = seats_available;

-- Fix the ENUM to include 'rejected'
ALTER TABLE bookings 
MODIFY COLUMN booking_status ENUM('pending','confirmed','rejected','cancelled','completed') DEFAULT 'pending';

-- Add OTP verification fields to users table
ALTER TABLE users 
ADD COLUMN email_otp VARCHAR(6) DEFAULT NULL,
ADD COLUMN email_otp_expires DATETIME DEFAULT NULL,
ADD COLUMN email_verified TINYINT(1) DEFAULT 0,
ADD COLUMN otp_verified_at DATETIME DEFAULT NULL;

-- Update existing users to have email_verified = 1
UPDATE users SET email_verified = 1 WHERE is_verified = 1;

-- Add index for faster OTP lookups
CREATE INDEX idx_email_otp ON users(email_otp);
-- =============================================
-- NEW FEATURES SCHEMA UPDATE
-- Run these queries to add messaging, SOS, and broadcast features
-- =============================================

USE vehicle_sharing_db;

-- 1. MESSAGING SYSTEM TABLES
-- Private messages between users
CREATE TABLE IF NOT EXISTS messages (
    message_id INT AUTO_INCREMENT PRIMARY KEY,
    sender_id INT NOT NULL,
    receiver_id INT NOT NULL,
    trip_id INT DEFAULT NULL,
    message TEXT NOT NULL,
    is_read TINYINT(1) DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (sender_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (receiver_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (trip_id) REFERENCES trips(trip_id) ON DELETE SET NULL,
    INDEX idx_conversation (sender_id, receiver_id),
    INDEX idx_trip_messages (trip_id),
    INDEX idx_unread (receiver_id, is_read)
);

-- Group chats for shared trips
CREATE TABLE IF NOT EXISTS group_chats (
    group_chat_id INT AUTO_INCREMENT PRIMARY KEY,
    trip_id INT NOT NULL UNIQUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    is_active TINYINT(1) DEFAULT 1,
    FOREIGN KEY (trip_id) REFERENCES trips(trip_id) ON DELETE CASCADE
);

-- Group chat participants
CREATE TABLE IF NOT EXISTS group_chat_participants (
    participant_id INT AUTO_INCREMENT PRIMARY KEY,
    group_chat_id INT NOT NULL,
    user_id INT NOT NULL,
    joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_read_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (group_chat_id) REFERENCES group_chats(group_chat_id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    UNIQUE KEY unique_participant (group_chat_id, user_id)
);

-- Group chat messages
CREATE TABLE IF NOT EXISTS group_messages (
    group_message_id INT AUTO_INCREMENT PRIMARY KEY,
    group_chat_id INT NOT NULL,
    sender_id INT NOT NULL,
    message TEXT NOT NULL,
    is_system_message TINYINT(1) DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (group_chat_id) REFERENCES group_chats(group_chat_id) ON DELETE CASCADE,
    FOREIGN KEY (sender_id) REFERENCES users(user_id) ON DELETE CASCADE,
    INDEX idx_group_messages (group_chat_id, created_at)
);

-- 2. SOS ALERT SYSTEM
CREATE TABLE IF NOT EXISTS emergency_contacts (
    contact_id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    contact_name VARCHAR(100) NOT NULL,
    contact_phone VARCHAR(15) NOT NULL,
    contact_email VARCHAR(150) DEFAULT NULL,
    is_primary TINYINT(1) DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    INDEX idx_user_contacts (user_id)
);

CREATE TABLE IF NOT EXISTS sos_alerts (
    sos_id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    trip_id INT DEFAULT NULL,
    location_lat DECIMAL(10,8) NOT NULL,
    location_lng DECIMAL(11,8) NOT NULL,
    alert_type ENUM('emergency', 'accident', 'breakdown', 'medical', 'other') DEFAULT 'emergency',
    status ENUM('active', 'resolved', 'false_alarm') DEFAULT 'active',
    message TEXT DEFAULT NULL,
    resolved_by INT DEFAULT NULL,
    resolved_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (trip_id) REFERENCES trips(trip_id) ON DELETE SET NULL,
    FOREIGN KEY (resolved_by) REFERENCES users(user_id) ON DELETE SET NULL,
    INDEX idx_active_alerts (status, created_at),
    INDEX idx_trip_alerts (trip_id)
);

CREATE TABLE IF NOT EXISTS sos_notifications (
    notification_id INT AUTO_INCREMENT PRIMARY KEY,
    sos_id INT NOT NULL,
    notified_user_id INT NOT NULL,
    is_read TINYINT(1) DEFAULT 0,
    read_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (sos_id) REFERENCES sos_alerts(sos_id) ON DELETE CASCADE,
    FOREIGN KEY (notified_user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    INDEX idx_sos_notifications (sos_id, is_read)
);

-- 3. DRIVER BROADCAST MESSAGES
CREATE TABLE IF NOT EXISTS driver_broadcasts (
    broadcast_id INT AUTO_INCREMENT PRIMARY KEY,
    driver_id INT NOT NULL,
    trip_id INT NOT NULL,
    title VARCHAR(200) NOT NULL,
    message TEXT NOT NULL,
    broadcast_type ENUM('traffic', 'delay', 'route_change', 'general', 'weather') DEFAULT 'general',
    is_important TINYINT(1) DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (driver_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (trip_id) REFERENCES trips(trip_id) ON DELETE CASCADE,
    INDEX idx_trip_broadcasts (trip_id, created_at)
);

CREATE TABLE IF NOT EXISTS broadcast_read_status (
    read_id INT AUTO_INCREMENT PRIMARY KEY,
    broadcast_id INT NOT NULL,
    user_id INT NOT NULL,
    is_read TINYINT(1) DEFAULT 0,
    read_at TIMESTAMP NULL,
    FOREIGN KEY (broadcast_id) REFERENCES driver_broadcasts(broadcast_id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    UNIQUE KEY unique_read_status (broadcast_id, user_id)
);

-- Add notification types for new features
ALTER TABLE notifications 
MODIFY COLUMN type ENUM('booking','payment','trip','system','complaint','message','sos','broadcast') DEFAULT 'system';

-- Add phone column to users if not already there
ALTER TABLE users ADD COLUMN if not exists phone_no varchar(15);

SELECT 'New features schema update complete!' AS status;
