const express = require('express');
const router = express.Router();

const authCtrl    = require('../controllers/authController');
const vehicleCtrl = require('../controllers/vehicleController');
const tripCtrl    = require('../controllers/tripController');
const bookingCtrl = require('../controllers/bookingController');
const adminCtrl   = require('../controllers/adminController');
const extraCtrl   = require('../controllers/extraController');
const payCtrl     = require('../controllers/paymentController');
const messageController = require('../controllers/messageController');
const sosController = require('../controllers/sosController');
const broadcastController = require('../controllers/broadcastController');

const { authenticate, authorize } = require('../middleware/auth');
const v = require('../middleware/validators');

// ── AUTH (with OTP) ──────────────────────────────────────────────────────────
router.post('/auth/register',         v.register, authCtrl.register);
router.post('/auth/verify-otp',       authCtrl.verifyOTP);
router.post('/auth/resend-otp',       authCtrl.resendOTP);
router.post('/auth/login',            v.login,    authCtrl.login);
router.get ('/auth/me',               authenticate, authCtrl.getMe);
router.put ('/auth/profile',          authenticate, authCtrl.updateProfile);
router.post('/auth/change-password',  authenticate, authCtrl.changePassword);
router.post('/auth/forgot-password',  authCtrl.forgotPassword);
router.post('/auth/reset-password',   authCtrl.resetPassword);

// ── VEHICLES ──────────────────────────────────────────────────────────────────
router.get ('/vehicles/admin/all', authenticate, authorize('admin'), vehicleCtrl.adminGetAllVehicles);
router.get ('/vehicles/my',        authenticate, vehicleCtrl.getMyVehicles);
router.get ('/vehicles/:id',       authenticate, vehicleCtrl.getVehicle);
router.post('/vehicles',           authenticate, authorize('vehicle_owner','admin'), v.createVehicle, vehicleCtrl.createVehicle);
router.put ('/vehicles/:id',       authenticate, authorize('vehicle_owner','admin'), vehicleCtrl.updateVehicle);
router.delete('/vehicles/:id',     authenticate, authorize('vehicle_owner','admin'), vehicleCtrl.deleteVehicle);

// ── TRIPS ─────────────────────────────────────────────────────────────────────
router.get ('/trips/search',               tripCtrl.searchTrips);
router.get ('/trips/nearby',               authenticate, tripCtrl.getNearbyTrips);
router.get ('/trips/admin/all',            authenticate, authorize('admin'), tripCtrl.adminGetAllTrips);
router.get ('/trips/my',                   authenticate, tripCtrl.getMyTrips);
router.get ('/trips/:id',                  authenticate, tripCtrl.getTrip);
router.get ('/trips/:id/route',            authenticate, tripCtrl.getTripRoute);
router.get ('/trips/:id/live-location',    authenticate, tripCtrl.getLiveLocation);
router.post('/trips',                      authenticate, authorize('vehicle_owner','admin'), v.createTrip, tripCtrl.createTrip);
router.put ('/trips/:id',                  authenticate, authorize('vehicle_owner','admin'), tripCtrl.updateTrip);
router.put ('/trips/:id/location',         authenticate, authorize('vehicle_owner','admin'), tripCtrl.updateTripLocation);
router.delete('/trips/:id',                authenticate, authorize('vehicle_owner','admin'), tripCtrl.cancelTrip);
router.put ('/trips/:id/status',           authenticate, authorize('admin'), adminCtrl.updateTripStatus);

// ── BOOKINGS ──────────────────────────────────────────────────────────────────
router.get ('/bookings/admin/all', authenticate, authorize('admin'), bookingCtrl.adminGetAllBookings);
router.get ('/bookings/my',        authenticate, bookingCtrl.getMyBookings);
router.get ('/bookings/:id',       authenticate, bookingCtrl.getBooking);
router.post('/bookings',           authenticate, v.createBooking, bookingCtrl.createBooking);
router.put ('/bookings/:id/cancel',authenticate, bookingCtrl.cancelBooking);

// ── BOOKINGS (Owner Management) ──────────────────────────────────────────────
router.get('/bookings/owner/pending', authenticate, authorize('vehicle_owner', 'admin'), bookingCtrl.getOwnerPendingBookings);
router.get('/bookings/owner/all', authenticate, authorize('vehicle_owner', 'admin'), bookingCtrl.getOwnerAllBookings);
router.put('/bookings/:id/confirm', authenticate, authorize('vehicle_owner', 'admin'), bookingCtrl.confirmBooking);
router.put('/bookings/:id/reject', authenticate, authorize('vehicle_owner', 'admin'), bookingCtrl.rejectBooking);

// ── PAYMENTS ────────────────────────────────────────────────────────────────
router.get ('/payments/config',              authenticate, payCtrl.getPaymentConfig);
router.get ('/payments/booking/:id',         authenticate, payCtrl.getPaymentByBooking);
router.post('/payments/create-order',        authenticate, payCtrl.createOrder);
router.post('/payments/verify',              authenticate, payCtrl.verifyPayment);
router.post('/payments/cash/:booking_id',    authenticate, payCtrl.markCashPaid);

// ── ADMIN ─────────────────────────────────────────────────────────────────────
router.get ('/admin/dashboard',        authenticate, authorize('admin'), adminCtrl.getDashboard);
router.get ('/admin/users',            authenticate, authorize('admin'), adminCtrl.getAllUsers);
router.put ('/admin/users/:id/toggle', authenticate, authorize('admin'), adminCtrl.toggleUserStatus);
router.delete('/admin/users/:id',      authenticate, authorize('admin'), adminCtrl.deleteUser);
router.get ('/admin/complaints',       authenticate, authorize('admin'), adminCtrl.getComplaints);
router.put ('/admin/complaints/:id',   authenticate, authorize('admin'), adminCtrl.updateComplaint);
router.get ('/admin/payments',         authenticate, authorize('admin'), adminCtrl.getAllPayments);

// ── COMPLAINTS ────────────────────────────────────────────────────────────────
router.post('/complaints',    authenticate, v.createComplaint, extraCtrl.createComplaint);
router.get ('/complaints/my', authenticate, extraCtrl.getMyComplaints);

// ── RATINGS ───────────────────────────────────────────────────────────────────
router.post('/ratings', authenticate, v.createRating, extraCtrl.createRating);

// ── NOTIFICATIONS ─────────────────────────────────────────────────────────────
router.get('/notifications',        authenticate, extraCtrl.getNotifications);
router.put('/notifications/read',   authenticate, extraCtrl.markNotificationsRead);

// ── HEALTH ────────────────────────────────────────────────────────────────────
router.get('/health', (req, res) => res.json({ success: true, message: 'Vehicle Sharing API v2.0 running!', timestamp: new Date() }));


// ── MESSAGING (In-app & Group Chats) ─────────────────────────────────────────
router.get('/messages/conversations', authenticate, messageController.getConversations);
router.get('/messages/unread-count', authenticate, messageController.getUnreadCount);
router.get('/messages/:other_user_id', authenticate, messageController.getMessages);
router.post('/messages/private', authenticate, messageController.sendPrivateMessage);
router.post('/messages/group', authenticate, messageController.sendGroupMessage);
router.get('/messages/group/:trip_id', authenticate, messageController.getGroupMessages);

// ── SOS ALERT SYSTEM ─────────────────────────────────────────────────────────
router.get('/sos/contacts', authenticate, sosController.getEmergencyContacts);
router.post('/sos/contacts', authenticate, sosController.addEmergencyContact);
router.delete('/sos/contacts/:id', authenticate, sosController.deleteEmergencyContact);
router.post('/sos/trigger', authenticate, sosController.triggerSOS);
router.get('/sos/active', authenticate, sosController.getActiveSOS);
router.put('/sos/:id/resolve', authenticate, authorize('admin'), sosController.resolveSOS);

// ── DRIVER BROADCASTS ────────────────────────────────────────────────────────
router.post('/broadcasts', authenticate, authorize('vehicle_owner', 'admin'), broadcastController.sendBroadcast);
router.get('/broadcasts/trip/:trip_id', authenticate, broadcastController.getTripBroadcasts);
router.put('/broadcasts/:broadcast_id/read', authenticate, broadcastController.markBroadcastRead);
router.get('/broadcasts/unread-count', authenticate, broadcastController.getUnreadBroadcastCount);

module.exports = router;