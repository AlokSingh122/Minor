const { body, param, query, validationResult } = require('express-validator');

const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({
      success: false,
      message: 'Validation failed',
      errors: errors.array().map(e => ({ field: e.path, message: e.msg }))
    });
  }
  next();
};

const validators = {
  register: [
    body('name').trim().notEmpty().withMessage('Full name is required').isLength({ min: 2, max: 100 }).withMessage('Name must be 2-100 characters').matches(/^[a-zA-Z\s]+$/).withMessage('Name can only contain letters and spaces'),
    body('email').trim().notEmpty().withMessage('Email is required').isEmail().withMessage('Invalid email address').normalizeEmail(),
    body('phone_no').trim().notEmpty().withMessage('Phone number is required').matches(/^[6-9]\d{9}$/).withMessage('Invalid Indian mobile number (must start with 6-9 and be 10 digits)'),
    body('password').notEmpty().withMessage('Password is required').isLength({ min: 8 }).withMessage('Password must be at least 8 characters').matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#])/).withMessage('Password must contain uppercase, lowercase, number, and special character'),
    body('role').optional().isIn(['rider', 'vehicle_owner']).withMessage('Role must be rider or vehicle_owner'),
    handleValidationErrors
  ],
  login: [
    body('email').trim().notEmpty().withMessage('Email is required').isEmail().withMessage('Invalid email'),
    body('password').notEmpty().withMessage('Password is required'),
    handleValidationErrors
  ],
  createVehicle: [
    body('registration_no').trim().notEmpty().withMessage('Registration number is required').matches(/^[A-Z]{2}[-\s]?\d{2}[-\s]?[A-Z]{1,2}[-\s]?\d{4}$/).withMessage('Invalid vehicle registration number (e.g. MP-09-AB-1234)'),
    body('vehicle_type').notEmpty().withMessage('Vehicle type is required').isIn(['Car', 'Bike', 'Auto', 'Van', 'SUV']).withMessage('Invalid vehicle type'),
    body('brand').trim().notEmpty().withMessage('Brand is required').isLength({ max: 50 }),
    body('model').trim().notEmpty().withMessage('Model is required').isLength({ max: 50 }),
    body('color').trim().notEmpty().withMessage('Color is required').isLength({ max: 30 }),
    body('capacity').notEmpty().withMessage('Capacity is required').isInt({ min: 1, max: 20 }).withMessage('Capacity must be between 1 and 20'),
    body('fuel_type').optional().isIn(['Petrol', 'Diesel', 'Electric', 'CNG']).withMessage('Invalid fuel type'),
    handleValidationErrors
  ],
  createTrip: [
    body('vehicle_id').notEmpty().withMessage('Vehicle ID is required').isInt(),
    body('origin').trim().notEmpty().withMessage('Origin is required').isLength({ max: 200 }),
    body('destination').trim().notEmpty().withMessage('Destination is required').isLength({ max: 200 }),
    body('departure_datetime').notEmpty().withMessage('Departure date/time is required').isISO8601().withMessage('Invalid date/time format').custom((value) => { if (new Date(value) <= new Date()) throw new Error('Departure must be in the future'); return true; }),
    body('seats_available').notEmpty().withMessage('Seats available is required').isInt({ min: 1, max: 20 }).withMessage('Seats must be 1-20'),
    body('fare_per_seat').notEmpty().withMessage('Fare per seat is required').isFloat({ min: 1, max: 10000 }).withMessage('Fare must be between ₹1 and ₹10000'),
    handleValidationErrors
  ],
  createBooking: [
    body('trip_id').notEmpty().withMessage('Trip ID is required').isInt(),
    body('seats_booked').notEmpty().withMessage('Seats booked is required').isInt({ min: 1, max: 10 }),
    body('pickup_point').optional().trim().isLength({ max: 200 }),
    body('drop_point').optional().trim().isLength({ max: 200 }),
    handleValidationErrors
  ],
  createComplaint: [
    body('subject').trim().notEmpty().withMessage('Subject is required').isLength({ min: 5, max: 200 }),
    body('description').trim().notEmpty().withMessage('Description is required').isLength({ min: 10, max: 2000 }),
    body('trip_id').optional().isInt(),
    handleValidationErrors
  ],
  createRating: [
    body('trip_id').notEmpty().withMessage('Trip ID is required').isInt(),
    body('rated_user_id').notEmpty().withMessage('Rated user ID is required').isInt(),
    body('rating_value').notEmpty().withMessage('Rating is required').isFloat({ min: 1, max: 5 }).withMessage('Rating must be between 1 and 5'),
    body('review').optional().trim().isLength({ max: 500 }),
    handleValidationErrors
  ],
  idParam: [
    param('id').isInt({ min: 1 }).withMessage('Invalid ID'),
    handleValidationErrors
  ]
};

module.exports = validators;