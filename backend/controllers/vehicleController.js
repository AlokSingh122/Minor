const db = require('../config/db');

const getMyVehicles = async (req, res) => {
  try {
    const [rows] = await db.execute(
      'SELECT * FROM vehicles WHERE user_id = ? AND is_active = 1 ORDER BY created_at DESC',
      [req.user.user_id]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const getVehicle = async (req, res) => {
  try {
    const [rows] = await db.execute(
      'SELECT v.*, u.name as owner_name FROM vehicles v JOIN users u ON v.user_id=u.user_id WHERE v.vehicle_id = ?',
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ success: false, message: 'Vehicle not found.' });
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const createVehicle = async (req, res) => {
  try {
    if (req.user.role === 'rider') {
      return res.status(403).json({ success: false, message: 'Only vehicle owners can add vehicles.' });
    }
    const { registration_no, vehicle_type, brand, model, color, capacity, ac_available = 0, fuel_type = 'Petrol' } = req.body;

    const [existing] = await db.execute('SELECT vehicle_id FROM vehicles WHERE registration_no = ?', [registration_no.toUpperCase()]);
    if (existing.length) {
      return res.status(409).json({ success: false, message: 'Vehicle with this registration number already exists.' });
    }

    const [result] = await db.execute(
      'INSERT INTO vehicles (user_id, registration_no, vehicle_type, brand, model, color, capacity, ac_available, fuel_type) VALUES (?,?,?,?,?,?,?,?,?)',
      [req.user.user_id, registration_no.toUpperCase(), vehicle_type, brand, model, color, capacity, ac_available ? 1 : 0, fuel_type]
    );

    await db.execute('UPDATE users SET vehicle_ownership_status = 1 WHERE user_id = ?', [req.user.user_id]);

    res.status(201).json({ success: true, message: 'Vehicle added successfully!', data: { vehicle_id: result.insertId } });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const updateVehicle = async (req, res) => {
  try {
    const [rows] = await db.execute(
      'SELECT * FROM vehicles WHERE vehicle_id = ? AND user_id = ?',
      [req.params.id, req.user.user_id]
    );
    if (!rows.length && req.user.role !== 'admin') {
      return res.status(404).json({ success: false, message: 'Vehicle not found or unauthorized.' });
    }

    const { brand, model, color, capacity, ac_available, fuel_type, vehicle_type } = req.body;
    const errors = [];

    if (!brand || brand.trim().length < 1) errors.push({ field: 'brand', message: 'Brand is required' });
    if (!model || model.trim().length < 1) errors.push({ field: 'model', message: 'Model is required' });
    if (!color || color.trim().length < 1) errors.push({ field: 'color', message: 'Color is required' });
    if (!capacity || isNaN(capacity) || capacity < 1 || capacity > 20) errors.push({ field: 'capacity', message: 'Capacity must be 1-20' });

    if (errors.length) return res.status(422).json({ success: false, message: 'Validation failed', errors });

    await db.execute(
      'UPDATE vehicles SET vehicle_type=?, brand=?, model=?, color=?, capacity=?, ac_available=?, fuel_type=? WHERE vehicle_id=?',
      [vehicle_type, brand, model, color, capacity, ac_available ? 1 : 0, fuel_type, req.params.id]
    );
    res.json({ success: true, message: 'Vehicle updated successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const deleteVehicle = async (req, res) => {
  try {
    const [rows] = await db.execute(
      'SELECT vehicle_id FROM vehicles WHERE vehicle_id = ? AND user_id = ?',
      [req.params.id, req.user.user_id]
    );
    if (!rows.length && req.user.role !== 'admin') {
      return res.status(404).json({ success: false, message: 'Vehicle not found or unauthorized.' });
    }

    const [activeTrips] = await db.execute(
      "SELECT trip_id FROM trips WHERE vehicle_id = ? AND trip_status IN ('scheduled','ongoing')",
      [req.params.id]
    );
    if (activeTrips.length) {
      return res.status(400).json({ success: false, message: 'Cannot delete vehicle with active or upcoming trips.' });
    }

    await db.execute('UPDATE vehicles SET is_active = 0 WHERE vehicle_id = ?', [req.params.id]);
    res.json({ success: true, message: 'Vehicle removed successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const adminGetAllVehicles = async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT v.*, u.name as owner_name, u.email as owner_email, u.phone_no as owner_phone
       FROM vehicles v JOIN users u ON v.user_id=u.user_id ORDER BY v.created_at DESC`
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

module.exports = { getMyVehicles, getVehicle, createVehicle, updateVehicle, deleteVehicle, adminGetAllVehicles };