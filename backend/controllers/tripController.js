const db = require('../config/db');

const searchTrips = async (req, res) => {
  try {
    const { origin, destination, date, seats = 1 } = req.query;
    
    console.log('[DEBUG] Search params:', { origin, destination, date, seats });

    // Start building the query
    let query = `
      SELECT 
        t.trip_id, t.origin, t.destination, t.departure_datetime, 
        t.seats_available, t.fare_per_seat, t.description, t.distance_km,
        t.origin_lat, t.origin_lng, t.destination_lat, t.destination_lng,
        u.name AS owner_name, u.rating AS owner_rating, u.phone_no AS owner_phone,
        v.vehicle_type, v.brand, v.model, v.ac_available, v.fuel_type, v.capacity AS seats_total
      FROM trips t
      JOIN users u ON t.owner_id = u.user_id
      JOIN vehicles v ON t.vehicle_id = v.vehicle_id
      WHERE t.trip_status = 'scheduled' 
        AND t.seats_available >= ?
        AND t.departure_datetime > NOW()
    `;
    
    const params = [parseInt(seats) || 1];

    if (origin && origin.trim()) {
      query += ' AND (t.origin LIKE ? OR t.origin LIKE ?)';
      params.push(`%${origin.trim()}%`, `${origin.trim()}%`);
    }
    
    if (destination && destination.trim()) {
      query += ' AND (t.destination LIKE ? OR t.destination LIKE ?)';
      params.push(`%${destination.trim()}%`, `${destination.trim()}%`);
    }
    
    if (date) {
      query += ' AND DATE(t.departure_datetime) = ?';
      params.push(date);
    }

    query += ' ORDER BY t.departure_datetime ASC LIMIT 50';

    console.log('[DEBUG] Search query:', query);
    console.log('[DEBUG] Search params:', params);

    const [rows] = await db.execute(query, params);
    
    console.log('[DEBUG] Search results count:', rows.length);
    
    res.json({ success: true, data: rows, count: rows.length });
  } catch (err) {
    console.error('[ERROR] Search trips error:', err);
    res.status(500).json({ success: false, message: 'Server error during search.' });
  }
};

const getMyTrips = async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT t.*, v.vehicle_type, v.brand, v.model, v.registration_no, v.capacity AS seats_total,
              (SELECT COUNT(*) FROM bookings b WHERE b.trip_id = t.trip_id AND b.booking_status IN ('confirmed', 'pending')) as booking_count
       FROM trips t 
       JOIN vehicles v ON t.vehicle_id = v.vehicle_id
       WHERE t.owner_id = ? 
       ORDER BY t.departure_datetime DESC`,
      [req.user.user_id]
    );
    
    console.log('[DEBUG] My trips count:', rows.length);
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('[ERROR] Get my trips error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const getTrip = async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT t.*, u.name AS owner_name, u.rating AS owner_rating, u.phone_no AS owner_phone,
              v.vehicle_type, v.brand, v.model, v.registration_no, v.ac_available, v.fuel_type, v.capacity AS seats_total
       FROM trips t
       JOIN users u ON t.owner_id = u.user_id
       JOIN vehicles v ON t.vehicle_id = v.vehicle_id
       WHERE t.trip_id = ?`,
      [req.params.id]
    );
    
    if (!rows.length) {
      return res.status(404).json({ success: false, message: 'Trip not found.' });
    }

    let bookings = [];
    if (req.user) {
      const [trips] = await db.execute('SELECT owner_id FROM trips WHERE trip_id = ?', [req.params.id]);
      if (trips.length && (trips[0].owner_id === req.user.user_id || req.user.role === 'admin')) {
        const [brows] = await db.execute(
          `SELECT b.*, u.name AS user_name, u.email AS user_email, u.phone_no AS user_phone
           FROM bookings b
           JOIN users u ON b.user_id = u.user_id
           WHERE b.trip_id = ? 
           ORDER BY b.booked_at DESC`,
          [req.params.id]
        );
        bookings = brows;
      }
    }

    res.json({ success: true, data: { ...rows[0], bookings } });
  } catch (err) {
    console.error('[ERROR] Get trip error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const createTrip = async (req, res) => {
  try {
    console.log('[DEBUG] Create trip - User role:', req.user.role);
    console.log('[DEBUG] Create trip - Request body:', req.body);
    
    if (req.user.role === 'rider') {
      return res.status(403).json({ success: false, message: 'Only vehicle owners can create trips.' });
    }
    
    const { 
      vehicle_id, origin, destination, departure_datetime, 
      seats_available, fare_per_seat, distance_km, description, 
      origin_lat, origin_lng, destination_lat, destination_lng 
    } = req.body;

    // Validate required fields
    const errors = [];
    if (!vehicle_id) errors.push({ field: 'vehicle_id', message: 'Vehicle ID is required' });
    if (!origin || origin.trim().length < 2) errors.push({ field: 'origin', message: 'Origin is required (min 2 characters)' });
    if (!destination || destination.trim().length < 2) errors.push({ field: 'destination', message: 'Destination is required (min 2 characters)' });
    if (!departure_datetime) errors.push({ field: 'departure_datetime', message: 'Departure date/time is required' });
    if (!seats_available || seats_available < 1) errors.push({ field: 'seats_available', message: 'Seats available must be at least 1' });
    if (!fare_per_seat || fare_per_seat < 1) errors.push({ field: 'fare_per_seat', message: 'Fare per seat must be at least ₹1' });
    
    if (errors.length) {
      return res.status(422).json({ success: false, message: 'Validation failed', errors });
    }

    // Check if departure is in future
    const depDate = new Date(departure_datetime);
    if (depDate <= new Date()) {
      return res.status(422).json({ 
        success: false, 
        message: 'Departure must be in the future',
        errors: [{ field: 'departure_datetime', message: 'Departure must be in the future' }]
      });
    }

    // Verify vehicle belongs to user
    const [vehicle] = await db.execute(
      'SELECT vehicle_id, capacity FROM vehicles WHERE vehicle_id = ? AND user_id = ? AND is_active = 1',
      [vehicle_id, req.user.user_id]
    );
    
    if (!vehicle.length) {
      return res.status(404).json({ success: false, message: 'Vehicle not found or does not belong to you.' });
    }
    
    if (seats_available > vehicle[0].capacity) {
      return res.status(400).json({ 
        success: false, 
        message: `Seats available cannot exceed vehicle capacity (${vehicle[0].capacity}).` 
      });
    }

    const [result] = await db.execute(
      `INSERT INTO trips (
        vehicle_id, owner_id, origin, destination, 
        origin_lat, origin_lng, destination_lat, destination_lng, 
        departure_datetime, seats_available, seats_total, fare_per_seat, 
        distance_km, description, trip_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled')`,
      [
        vehicle_id, req.user.user_id, origin.trim(), destination.trim(),
        origin_lat || null, origin_lng || null, destination_lat || null, destination_lng || null,
        departure_datetime, seats_available, seats_available, fare_per_seat,
        distance_km || null, description || null
      ]
    );
    
    console.log('[DEBUG] Trip created with ID:', result.insertId);
    
    res.status(201).json({ 
      success: true, 
      message: 'Trip created successfully!', 
      data: { trip_id: result.insertId } 
    });
  } catch (err) {
    console.error('[ERROR] Create trip error:', err);
    res.status(500).json({ success: false, message: 'Server error: ' + err.message });
  }
};

const updateTrip = async (req, res) => {
  try {
    const [rows] = await db.execute('SELECT * FROM trips WHERE trip_id=?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ success: false, message: 'Trip not found.' });
    const trip = rows[0];

    if (trip.owner_id !== req.user.user_id && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Unauthorized.' });
    }
    if (trip.trip_status === 'completed' || trip.trip_status === 'cancelled') {
      return res.status(400).json({ success: false, message: 'Cannot edit a completed or cancelled trip.' });
    }

    const { origin, destination, departure_datetime, seats_available, fare_per_seat, description, origin_lat, origin_lng, destination_lat, destination_lng } = req.body;
    const errors = [];

    if (!origin || origin.trim().length < 2) errors.push({ field: 'origin', message: 'Origin is required' });
    if (!destination || destination.trim().length < 2) errors.push({ field: 'destination', message: 'Destination is required' });
    if (!departure_datetime) errors.push({ field: 'departure_datetime', message: 'Departure time required' });
    if (!seats_available || seats_available < 1) errors.push({ field: 'seats_available', message: 'Seats must be at least 1' });
    if (!fare_per_seat || fare_per_seat < 1) errors.push({ field: 'fare_per_seat', message: 'Fare must be at least 1' });

    if (errors.length) {
      return res.status(422).json({ success: false, message: 'Validation failed', errors });
    }

    // Check if seats_available doesn't exceed original total
    const originalTotal = trip.seats_total;
    if (seats_available > originalTotal) {
      return res.status(400).json({ 
        success: false, 
        message: `Seats available cannot exceed original capacity (${originalTotal})` 
      });
    }

    await db.execute(
      `UPDATE trips 
       SET origin=?, destination=?, departure_datetime=?, 
           seats_available=?, fare_per_seat=?, description=?,
           origin_lat=?, origin_lng=?, destination_lat=?, destination_lng=?
       WHERE trip_id=?`,
      [origin.trim(), destination.trim(), departure_datetime, 
       seats_available, fare_per_seat, description || null,
       origin_lat || null, origin_lng || null, destination_lat || null, destination_lng || null,
       req.params.id]
    );
    
    res.json({ success: true, message: 'Trip updated successfully.' });
  } catch (err) {
    console.error('[ERROR] Update trip error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const cancelTrip = async (req, res) => {
  try {
    const [rows] = await db.execute('SELECT * FROM trips WHERE trip_id=?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ success: false, message: 'Trip not found.' });

    if (rows[0].owner_id !== req.user.user_id && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Unauthorized.' });
    }

    await db.execute("UPDATE trips SET trip_status = 'cancelled' WHERE trip_id = ?", [req.params.id]);
    await db.execute(
      "UPDATE bookings SET booking_status = 'cancelled' WHERE trip_id = ? AND booking_status IN ('pending', 'confirmed')",
      [req.params.id]
    );

    res.json({ success: true, message: 'Trip cancelled. All associated bookings have been cancelled.' });
  } catch (err) {
    console.error('[ERROR] Cancel trip error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const adminGetAllTrips = async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT t.*, u.name as owner_name, v.vehicle_type, v.brand, v.registration_no
       FROM trips t 
       JOIN users u ON t.owner_id = u.user_id 
       JOIN vehicles v ON t.vehicle_id = v.vehicle_id
       ORDER BY t.created_at DESC`
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('[ERROR] Admin get all trips error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// ==================== GPS TRACKING ENDPOINTS ====================

// Get trip route coordinates for live tracking
const getTripRoute = async (req, res) => {
  try {
    const { id } = req.params;
    
    const [rows] = await db.execute(
      `SELECT t.trip_id, t.origin, t.destination, t.origin_lat, t.origin_lng, 
              t.destination_lat, t.destination_lng, t.trip_status, t.departure_datetime,
              u.name AS owner_name, u.phone_no AS owner_phone,
              v.registration_no, v.vehicle_type, v.brand, v.model
       FROM trips t
       JOIN users u ON t.owner_id = u.user_id
       JOIN vehicles v ON t.vehicle_id = v.vehicle_id
       WHERE t.trip_id = ?`,
      [id]
    );
    
    if (!rows.length) {
      return res.status(404).json({ success: false, message: 'Trip not found.' });
    }
    
    const trip = rows[0];
    
    // Check if user has access to this trip
    let hasAccess = false;
    if (req.user) {
      // Owner has access
      const [ownerCheck] = await db.execute('SELECT owner_id FROM trips WHERE trip_id = ?', [id]);
      if (ownerCheck.length && ownerCheck[0].owner_id === req.user.user_id) {
        hasAccess = true;
      }
      // Admin has access
      if (req.user.role === 'admin') {
        hasAccess = true;
      }
      // Riders with confirmed bookings have access
      if (!hasAccess) {
        const [bookingCheck] = await db.execute(
          'SELECT booking_id FROM bookings WHERE trip_id = ? AND user_id = ? AND booking_status IN ("confirmed", "pending")',
          [id, req.user.user_id]
        );
        if (bookingCheck.length) {
          hasAccess = true;
        }
      }
    }
    
    if (!hasAccess && req.user) {
      return res.status(403).json({ success: false, message: 'You do not have access to track this trip.' });
    }
    
    // Calculate route if we have coordinates
    let route = null;
    if (trip.origin_lat && trip.origin_lng && trip.destination_lat && trip.destination_lng) {
      route = {
        origin: { lat: parseFloat(trip.origin_lat), lng: parseFloat(trip.origin_lng) },
        destination: { lat: parseFloat(trip.destination_lat), lng: parseFloat(trip.destination_lng) },
        waypoints: []
      };
    }
    
    res.json({
      success: true,
      data: {
        trip_id: trip.trip_id,
        origin: trip.origin,
        destination: trip.destination,
        origin_coords: trip.origin_lat && trip.origin_lng ? { lat: parseFloat(trip.origin_lat), lng: parseFloat(trip.origin_lng) } : null,
        destination_coords: trip.destination_lat && trip.destination_lng ? { lat: parseFloat(trip.destination_lat), lng: parseFloat(trip.destination_lng) } : null,
        trip_status: trip.trip_status,
        departure_datetime: trip.departure_datetime,
        owner_name: trip.owner_name,
        owner_phone: trip.owner_phone,
        vehicle_info: {
          registration_no: trip.registration_no,
          vehicle_type: trip.vehicle_type,
          brand: trip.brand,
          model: trip.model
        },
        route: route
      }
    });
    
  } catch (err) {
    console.error('[ERROR] Get trip route error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// Update trip status (for live tracking - owner only)
const updateTripLocation = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, current_lat, current_lng } = req.body;
    
    // Check if user is the owner
    const [rows] = await db.execute(
      'SELECT owner_id, trip_status FROM trips WHERE trip_id = ?',
      [id]
    );
    
    if (!rows.length) {
      return res.status(404).json({ success: false, message: 'Trip not found.' });
    }
    
    if (rows[0].owner_id !== req.user.user_id && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Only the trip owner can update location.' });
    }
    
    // Update trip status if provided
    if (status && ['scheduled', 'ongoing', 'completed', 'cancelled'].includes(status)) {
      await db.execute(
        'UPDATE trips SET trip_status = ? WHERE trip_id = ?',
        [status, id]
      );
      
      // If trip is completed, update related bookings
      if (status === 'completed') {
        await db.execute(
          "UPDATE bookings SET booking_status='completed' WHERE trip_id=? AND booking_status='confirmed'",
          [id]
        );
      }
    }
    
    // Store current location in a separate table for live tracking
    if (current_lat && current_lng) {
      // Create or update current location record
      await db.execute(
        `INSERT INTO trip_live_locations (trip_id, lat, lng, updated_at) 
         VALUES (?, ?, ?, NOW())
         ON DUPLICATE KEY UPDATE lat = VALUES(lat), lng = VALUES(lng), updated_at = NOW()`,
        [id, current_lat, current_lng]
      );
    }
    
    res.json({ 
      success: true, 
      message: status ? `Trip status updated to ${status}` : 'Location updated',
      data: { trip_id: id, status: status || rows[0].trip_status }
    });
    
  } catch (err) {
    console.error('[ERROR] Update trip location error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// Get live location of a trip
const getLiveLocation = async (req, res) => {
  try {
    const { id } = req.params;
    
    // Check if user has access to this trip
    let hasAccess = false;
    
    // Check if user is owner
    const [tripRows] = await db.execute('SELECT owner_id FROM trips WHERE trip_id = ?', [id]);
    if (!tripRows.length) {
      return res.status(404).json({ success: false, message: 'Trip not found.' });
    }
    
    if (tripRows[0].owner_id === req.user.user_id || req.user.role === 'admin') {
      hasAccess = true;
    }
    
    // Check if user is a rider with confirmed booking
    if (!hasAccess) {
      const [bookingRows] = await db.execute(
        'SELECT booking_id FROM bookings WHERE trip_id = ? AND user_id = ? AND booking_status IN ("confirmed", "pending")',
        [id, req.user.user_id]
      );
      if (bookingRows.length) {
        hasAccess = true;
      }
    }
    
    if (!hasAccess) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    
    // Get live location
    const [locationRows] = await db.execute(
      'SELECT lat, lng, updated_at FROM trip_live_locations WHERE trip_id = ?',
      [id]
    );
    
    // Get trip status
    const [tripInfo] = await db.execute(
      'SELECT trip_status FROM trips WHERE trip_id = ?',
      [id]
    );
    
    res.json({
      success: true,
      data: {
        trip_id: id,
        trip_status: tripInfo[0]?.trip_status || 'unknown',
        live_location: locationRows.length ? {
          lat: parseFloat(locationRows[0].lat),
          lng: parseFloat(locationRows[0].lng),
          updated_at: locationRows[0].updated_at
        } : null
      }
    });
    
  } catch (err) {
    console.error('[ERROR] Get live location error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// Get all trips near a location (for nearby rides)
const getNearbyTrips = async (req, res) => {
  try {
    const { lat, lng, radius = 10 } = req.query;
    
    if (!lat || !lng) {
      return res.status(422).json({ success: false, message: 'Latitude and longitude are required.' });
    }
    
    const latNum = parseFloat(lat);
    const lngNum = parseFloat(lng);
    const radiusKm = parseFloat(radius);
    
    // Query trips with origin coordinates within radius
    // Using Haversine formula approximation
    const query = `
      SELECT 
        t.trip_id, t.origin, t.destination, t.departure_datetime, 
        t.seats_available, t.fare_per_seat, t.description,
        t.origin_lat, t.origin_lng,
        (6371 * acos(
          cos(radians(?)) * cos(radians(t.origin_lat)) * 
          cos(radians(t.origin_lng) - radians(?)) + 
          sin(radians(?)) * sin(radians(t.origin_lat))
        )) AS distance_km,
        u.name AS owner_name, u.rating AS owner_rating,
        v.vehicle_type, v.brand, v.model, v.ac_available, v.fuel_type
      FROM trips t
      JOIN users u ON t.owner_id = u.user_id
      JOIN vehicles v ON t.vehicle_id = v.vehicle_id
      WHERE t.trip_status = 'scheduled' 
        AND t.departure_datetime > NOW()
        AND t.origin_lat IS NOT NULL
        AND t.origin_lng IS NOT NULL
      HAVING distance_km <= ?
      ORDER BY distance_km ASC, t.departure_datetime ASC
      LIMIT 20
    `;
    
    const [rows] = await db.execute(query, [latNum, lngNum, latNum, radiusKm]);
    
    res.json({ success: true, data: rows, count: rows.length });
    
  } catch (err) {
    console.error('[ERROR] Get nearby trips error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// Create the trip_live_locations table if it doesn't exist
const createLiveLocationsTable = async () => {
  try {
    await db.execute(`
      CREATE TABLE IF NOT EXISTS trip_live_locations (
        trip_id INT PRIMARY KEY,
        lat DECIMAL(10,8) NOT NULL,
        lng DECIMAL(11,8) NOT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (trip_id) REFERENCES trips(trip_id) ON DELETE CASCADE
      )
    `);
    console.log('✅ trip_live_locations table ready');
  } catch (err) {
    console.error('Failed to create trip_live_locations table:', err.message);
  }
};

// Call this when server starts
createLiveLocationsTable();

module.exports = { 
  searchTrips, 
  getMyTrips, 
  getTrip, 
  createTrip, 
  updateTrip, 
  cancelTrip, 
  adminGetAllTrips,
  getTripRoute,
  updateTripLocation,
  getLiveLocation,
  getNearbyTrips
};