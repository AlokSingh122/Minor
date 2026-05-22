// SOS Alert Module

let currentLocationWatchId = null;

// Initialize SOS button on pages
function initSOSButton() {
    let sosBtn = document.getElementById('sos-button');
    if (!sosBtn) {
        sosBtn = document.createElement('button');
        sosBtn.id = 'sos-button';
        sosBtn.className = 'sos-button';
        sosBtn.innerHTML = '🚨 SOS';
        sosBtn.onclick = showSOSModal;
        document.body.appendChild(sosBtn);
    }
}

// SOS Button Styles
const sosStyles = `
<style>
.sos-button {
    position: fixed;
    bottom: 24px;
    right: 24px;
    width: 60px;
    height: 60px;
    border-radius: 50%;
    background: linear-gradient(135deg, #ef4444, #dc2626);
    border: none;
    color: white;
    font-size: 1.3rem;
    font-weight: 700;
    cursor: pointer;
    box-shadow: 0 4px 15px rgba(239, 68, 68, 0.4);
    z-index: 1000;
    transition: all 0.3s ease;
    animation: sosPulse 2s infinite;
}

.sos-button:hover {
    transform: scale(1.1);
    box-shadow: 0 6px 20px rgba(239, 68, 68, 0.6);
}

@keyframes sosPulse {
    0% {
        box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.7);
    }
    70% {
        box-shadow: 0 0 0 15px rgba(239, 68, 68, 0);
    }
    100% {
        box-shadow: 0 0 0 0 rgba(239, 68, 68, 0);
    }
}

.sos-modal-content {
    text-align: center;
}

.sos-alert-type {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 12px;
    margin: 20px 0;
}

.sos-type-btn {
    padding: 14px;
    border: 2px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: var(--bg-surface);
    cursor: pointer;
    transition: all 0.2s;
    text-align: center;
}

.sos-type-btn:hover, .sos-type-btn.selected {
    border-color: #ef4444;
    background: rgba(239, 68, 68, 0.1);
}

.sos-type-icon {
    font-size: 1.8rem;
    margin-bottom: 6px;
}

.emergency-contact-item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 10px;
    border-bottom: 1px solid var(--border-subtle);
}

.emergency-contact-item .primary-badge {
    background: var(--amber-500);
    color: #000;
    font-size: 0.6rem;
    padding: 2px 6px;
    border-radius: 10px;
    margin-left: 8px;
}
</style>
`;

document.head.insertAdjacentHTML('beforeend', sosStyles);

function showSOSModal() {
    // Create SOS modal if not exists
    let modal = document.getElementById('sos-modal');
    if (!modal) {
        modal = createSOSModal();
    }
    
    // Get user's current location
    getCurrentLocation(async (location, error) => {
        if (error) {
            document.getElementById('sos-location-status').innerHTML = `<span style="color: #ef4444;">⚠️ ${error}. Please enable location services.</span>`;
        } else {
            document.getElementById('sos-location-status').innerHTML = `📍 Location acquired: ${location.lat.toFixed(4)}, ${location.lng.toFixed(4)}`;
            window.currentSOSLocation = location;
        }
    });
    
    // Load emergency contacts
    loadEmergencyContacts();
    
    openModal('sos-modal');
}

function createSOSModal() {
    const modal = document.createElement('div');
    modal.id = 'sos-modal';
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal" style="max-width: 500px;">
            <div class="modal-header" style="background: linear-gradient(135deg, #ef4444, #dc2626);">
                <h3 class="modal-title" style="color: white;">🚨 EMERGENCY SOS 🚨</h3>
                <button class="modal-close" onclick="closeModal('sos-modal')" style="color: white;">✕</button>
            </div>
            <div class="modal-body">
                <div class="sos-modal-content">
                    <p style="color: var(--text-secondary); margin-bottom: 16px;">
                        This will immediately notify your emergency contacts and trip participants.
                        Only use in genuine emergencies.
                    </p>
                    
                    <div id="sos-location-status" style="background: var(--bg-surface); padding: 10px; border-radius: var(--radius-sm); margin-bottom: 16px; font-size: 0.8rem;">
                        📍 Getting your location...
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Alert Type</label>
                        <div class="sos-alert-type" id="sos-alert-type">
                            <div class="sos-type-btn" data-type="emergency">
                                <div class="sos-type-icon">🚨</div>
                                <div>Emergency</div>
                            </div>
                            <div class="sos-type-btn" data-type="accident">
                                <div class="sos-type-icon">💥</div>
                                <div>Accident</div>
                            </div>
                            <div class="sos-type-btn" data-type="breakdown">
                                <div class="sos-type-icon">🔧</div>
                                <div>Breakdown</div>
                            </div>
                            <div class="sos-type-btn" data-type="medical">
                                <div class="sos-type-icon">🏥</div>
                                <div>Medical</div>
                            </div>
                        </div>
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Additional Message (optional)</label>
                        <textarea id="sos-message" class="form-control" rows="2" placeholder="Describe your situation..."></textarea>
                    </div>
                    
                    <div class="form-group">
                        <label class="form-label">Emergency Contacts</label>
                        <div id="sos-contacts-list" style="max-height: 150px; overflow-y: auto;">
                            <div class="empty-state" style="padding: 20px;">Loading contacts...</div>
                        </div>
                        <button type="button" class="btn btn-outline btn-sm" style="margin-top: 8px; width: 100%;" onclick="openEmergencyContactsModal()">
                            + Manage Emergency Contacts
                        </button>
                    </div>
                </div>
            </div>
            <div class="modal-footer">
                <button class="btn btn-outline" onclick="closeModal('sos-modal')">Cancel</button>
                <button class="btn btn-danger" onclick="triggerSOS()" style="background: #ef4444;">🚨 SEND SOS ALERT</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
    
    // Alert type selection
    const typeBtns = modal.querySelectorAll('.sos-type-btn');
    let selectedType = 'emergency';
    typeBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            typeBtns.forEach(b => b.classList.remove('selected'));
            btn.classList.add('selected');
            selectedType = btn.dataset.type;
        });
    });
    typeBtns[0].classList.add('selected');
    window.selectedSOSType = selectedType;
    
    return modal;
}

async function loadEmergencyContacts() {
    try {
        const res = await api.get('/sos/contacts');
        const contacts = res.data || [];
        const container = document.getElementById('sos-contacts-list');
        
        if (contacts.length === 0) {
            container.innerHTML = '<div class="empty-state" style="padding: 20px;"><div class="empty-icon">📞</div><div class="empty-text">No emergency contacts added. Add one now!</div></div>';
            return;
        }
        
        container.innerHTML = contacts.map(c => `
            <div class="emergency-contact-item">
                <div>
                    <strong>${escapeHtml(c.contact_name)}</strong>
                    ${c.is_primary ? '<span class="primary-badge">Primary</span>' : ''}
                    <div style="font-size: 0.7rem; color: var(--text-muted);">${c.contact_phone}</div>
                </div>
                <button class="btn btn-danger btn-sm" onclick="deleteEmergencyContact(${c.contact_id})">Remove</button>
            </div>
        `).join('');
        
    } catch (err) {
        console.error('Load emergency contacts error:', err);
    }
}

function openEmergencyContactsModal() {
    let modal = document.getElementById('emergency-contacts-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'emergency-contacts-modal';
        modal.className = 'modal-overlay';
        modal.innerHTML = `
            <div class="modal" style="max-width: 450px;">
                <div class="modal-header">
                    <h3 class="modal-title">📞 Emergency Contacts</h3>
                    <button class="modal-close" onclick="closeModal('emergency-contacts-modal')">✕</button>
                </div>
                <div class="modal-body">
                    <form id="add-contact-form" onsubmit="event.preventDefault(); addEmergencyContact()">
                        <div class="form-row">
                            <div class="form-group">
                                <label class="form-label">Name *</label>
                                <input type="text" id="contact-name" class="form-control" placeholder="Full name" required>
                            </div>
                            <div class="form-group">
                                <label class="form-label">Phone *</label>
                                <input type="tel" id="contact-phone" class="form-control" placeholder="10-digit mobile" required>
                            </div>
                        </div>
                        <div class="form-group">
                            <label class="form-label">Email (optional)</label>
                            <input type="email" id="contact-email" class="form-control" placeholder="email@example.com">
                        </div>
                        <div class="form-group">
                            <label>
                                <input type="checkbox" id="contact-primary"> Set as primary contact
                            </label>
                        </div>
                        <button type="submit" class="btn btn-primary" style="width: 100%;">Add Contact</button>
                    </form>
                    
                    <hr style="margin: 20px 0; border-color: var(--border-subtle);">
                    
                    <h4 style="margin-bottom: 12px;">Your Contacts</h4>
                    <div id="emergency-contacts-list"></div>
                </div>
                <div class="modal-footer">
                    <button class="btn btn-outline" onclick="closeModal('emergency-contacts-modal')">Close</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
    }
    
    loadEmergencyContactsList();
    openModal('emergency-contacts-modal');
}

async function loadEmergencyContactsList() {
    try {
        const res = await api.get('/sos/contacts');
        const contacts = res.data || [];
        const container = document.getElementById('emergency-contacts-list');
        
        if (contacts.length === 0) {
            container.innerHTML = '<div class="empty-state"><div class="empty-text">No contacts added yet</div></div>';
            return;
        }
        
        container.innerHTML = contacts.map(c => `
            <div class="emergency-contact-item">
                <div>
                    <strong>${escapeHtml(c.contact_name)}</strong>
                    ${c.is_primary ? '<span class="primary-badge">Primary</span>' : ''}
                    <div>${c.contact_phone}</div>
                    ${c.contact_email ? `<div style="font-size: 0.7rem;">${c.contact_email}</div>` : ''}
                </div>
                <button class="btn btn-danger btn-sm" onclick="deleteEmergencyContact(${c.contact_id})">Remove</button>
            </div>
        `).join('');
        
    } catch (err) {
        console.error('Load contacts list error:', err);
    }
}

async function addEmergencyContact() {
    const name = document.getElementById('contact-name').value.trim();
    const phone = document.getElementById('contact-phone').value.trim();
    const email = document.getElementById('contact-email').value.trim();
    const isPrimary = document.getElementById('contact-primary').checked;
    
    if (!name || !phone) {
        toast.error('Name and phone are required');
        return;
    }
    
    if (!/^[6-9]\d{9}$/.test(phone)) {
        toast.error('Enter a valid 10-digit mobile number');
        return;
    }
    
    try {
        await api.post('/sos/contacts', { contact_name: name, contact_phone: phone, contact_email: email || null, is_primary: isPrimary });
        toast.success('Emergency contact added');
        document.getElementById('add-contact-form').reset();
        loadEmergencyContactsList();
        loadEmergencyContacts();
    } catch (err) {
        toast.error(err.message || 'Failed to add contact');
    }
}

async function deleteEmergencyContact(contactId) {
    if (!confirm('Remove this emergency contact?')) return;
    try {
        await api.delete(`/sos/contacts/${contactId}`);
        toast.success('Contact removed');
        loadEmergencyContactsList();
        loadEmergencyContacts();
    } catch (err) {
        toast.error(err.message || 'Failed to remove contact');
    }
}

async function triggerSOS() {
    const message = document.getElementById('sos-message').value.trim();
    const selectedType = document.querySelector('.sos-type-btn.selected')?.dataset.type || 'emergency';
    const location = window.currentSOSLocation;
    
    if (!location) {
        toast.error('Getting your location... Please wait a moment.');
        return;
    }
    
    // Get current trip if user is on an active trip
    let tripId = null;
    try {
        const bookingsRes = await api.get('/bookings/my');
        const activeBooking = (bookingsRes.data || []).find(b => 
            b.booking_status === 'confirmed' && new Date(b.departure_datetime) <= new Date()
        );
        if (activeBooking) tripId = activeBooking.trip_id;
    } catch (err) {
        console.error('Get active trip error:', err);
    }
    
    if (!confirm('⚠️ WARNING: This will send an emergency alert to your contacts and trip participants. Only use in real emergencies. Continue?')) {
        return;
    }
    
    try {
        await api.post('/sos/trigger', {
            trip_id: tripId,
            location_lat: location.lat,
            location_lng: location.lng,
            alert_type: selectedType,
            message: message
        });
        
        closeModal('sos-modal');
        toast.success('🚨 SOS Alert sent! Emergency contacts have been notified.');
        
        // Show confirmation modal
        showSOSConfirmation();
        
    } catch (err) {
        toast.error(err.message || 'Failed to send SOS alert. Please try again.');
    }
}

function showSOSConfirmation() {
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.id = 'sos-confirm-modal';
    modal.innerHTML = `
        <div class="modal" style="max-width: 380px; text-align: center;">
            <div class="modal-header" style="background: linear-gradient(135deg, #22c55e, #16a34a);">
                <h3 class="modal-title" style="color: white;">✅ SOS Alert Sent</h3>
                <button class="modal-close" onclick="closeModal('sos-confirm-modal')">✕</button>
            </div>
            <div class="modal-body">
                <div style="font-size: 3rem; margin-bottom: 16px;">🚨</div>
                <p style="margin-bottom: 16px;">Your emergency contacts and trip participants have been notified.</p>
                <p style="font-size: 0.8rem; color: var(--text-muted);">Help is on the way. Stay calm and safe.</p>
            </div>
            <div class="modal-footer">
                <button class="btn btn-primary" onclick="closeModal('sos-confirm-modal')">OK</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
    openModal('sos-confirm-modal');
    
    setTimeout(() => {
        closeModal('sos-confirm-modal');
        setTimeout(() => modal.remove(), 500);
    }, 5000);
}

// Initialize SOS on page load if user is logged in
if (auth.isLoggedIn()) {
    initSOSButton();
}