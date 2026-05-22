// Driver Broadcast Module

// Show broadcasts for a trip
async function showBroadcasts(tripId) {
    try {
        const res = await api.get(`/broadcasts/trip/${tripId}`);
        const broadcasts = res.data || [];
        
        let modal = document.getElementById('broadcasts-modal');
        if (!modal) {
            modal = createBroadcastsModal();
        }
        
        const container = document.getElementById('broadcasts-list');
        if (broadcasts.length === 0) {
            container.innerHTML = '<div class="empty-state"><div class="empty-icon">📢</div><div class="empty-text">No announcements yet</div></div>';
        } else {
            container.innerHTML = broadcasts.map(b => `
                <div class="broadcast-item ${!b.is_read ? 'unread' : ''}" data-broadcast-id="${b.broadcast_id}">
                    <div class="broadcast-header">
                        <span class="broadcast-type ${b.broadcast_type}">${getBroadcastTypeIcon(b.broadcast_type)} ${b.broadcast_type}</span>
                        ${b.is_important ? '<span class="badge badge-red">Important</span>' : ''}
                        <span class="broadcast-time">${formatTimeAgo(b.created_at)}</span>
                    </div>
                    <div class="broadcast-title">${escapeHtml(b.title)}</div>
                    <div class="broadcast-message">${escapeHtml(b.message)}</div>
                    <div class="broadcast-driver">— ${b.driver_name} (Driver)</div>
                </div>
            `).join('');
        }
        
        openModal('broadcasts-modal');
        
        // Mark broadcasts as read after viewing
        for (const b of broadcasts) {
            if (!b.is_read) {
                await api.put(`/broadcasts/${b.broadcast_id}/read`);
            }
        }
        
    } catch (err) {
        toast.error(err.message || 'Failed to load broadcasts');
    }
}

function createBroadcastsModal() {
    const modal = document.createElement('div');
    modal.id = 'broadcasts-modal';
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal" style="max-width: 550px; max-height: 80vh; overflow-y: auto;">
            <div class="modal-header">
                <h3 class="modal-title">📢 Driver Announcements</h3>
                <button class="modal-close" onclick="closeModal('broadcasts-modal')">✕</button>
            </div>
            <div class="modal-body">
                <div id="broadcasts-list" style="display: flex; flex-direction: column; gap: 16px;"></div>
            </div>
            <div class="modal-footer">
                <button class="btn btn-outline" onclick="closeModal('broadcasts-modal')">Close</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
    return modal;
}

function getBroadcastTypeIcon(type) {
    const icons = {
        traffic: '🚦',
        delay: '⏰',
        route_change: '🔄',
        weather: '🌤️',
        general: '📢'
    };
    return icons[type] || '📢';
}

// Driver: Send broadcast modal
function openSendBroadcastModal(tripId, tripName) {
    let modal = document.getElementById('send-broadcast-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'send-broadcast-modal';
        modal.className = 'modal-overlay';
        modal.innerHTML = `
            <div class="modal" style="max-width: 500px;">
                <div class="modal-header">
                    <h3 class="modal-title">📢 Send Announcement</h3>
                    <button class="modal-close" onclick="closeModal('send-broadcast-modal')">✕</button>
                </div>
                <div class="modal-body">
                    <form id="broadcast-form" onsubmit="event.preventDefault(); sendBroadcast()">
                        <div class="form-group">
                            <label class="form-label">Title *</label>
                            <input type="text" id="broadcast-title" class="form-control" placeholder="e.g., Traffic Update" required>
                        </div>
                        <div class="form-group">
                            <label class="form-label">Type</label>
                            <select id="broadcast-type" class="form-control">
                                <option value="general">General</option>
                                <option value="traffic">Traffic Update</option>
                                <option value="delay">Delay Alert</option>
                                <option value="route_change">Route Change</option>
                                <option value="weather">Weather Alert</option>
                            </select>
                        </div>
                        <div class="form-group">
                            <label class="form-label">Message *</label>
                            <textarea id="broadcast-message" class="form-control" rows="4" placeholder="Your announcement details..." required></textarea>
                        </div>
                        <div class="form-group">
                            <label>
                                <input type="checkbox" id="broadcast-important"> Mark as Important
                            </label>
                        </div>
                        <button type="submit" class="btn btn-primary" style="width: 100%;">Send Announcement</button>
                    </form>
                </div>
                <div class="modal-footer">
                    <button class="btn btn-outline" onclick="closeModal('send-broadcast-modal')">Cancel</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
    }
    
    document.getElementById('broadcast-form').reset();
    window.currentBroadcastTripId = tripId;
    openModal('send-broadcast-modal');
}

async function sendBroadcast() {
    const title = document.getElementById('broadcast-title').value.trim();
    const message = document.getElementById('broadcast-message').value.trim();
    const type = document.getElementById('broadcast-type').value;
    const isImportant = document.getElementById('broadcast-important').checked;
    const tripId = window.currentBroadcastTripId;
    
    if (!title || !message) {
        toast.error('Title and message are required');
        return;
    }
    
    try {
        await api.post('/broadcasts', {
            trip_id: tripId,
            title: title,
            message: message,
            broadcast_type: type,
            is_important: isImportant
        });
        
        closeModal('send-broadcast-modal');
        toast.success('Announcement sent to all trip participants!');
        
    } catch (err) {
        toast.error(err.message || 'Failed to send announcement');
    }
}

// CSS for broadcasts
const broadcastStyles = `
<style>
.broadcast-item {
    background: var(--bg-surface);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    padding: 16px;
    transition: all 0.2s;
}

.broadcast-item.unread {
    border-left: 3px solid var(--amber-500);
    background: rgba(245, 158, 11, 0.05);
}

.broadcast-header {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 10px;
    flex-wrap: wrap;
}

.broadcast-type {
    font-size: 0.7rem;
    padding: 2px 8px;
    border-radius: 12px;
    background: var(--bg-hover);
}

.broadcast-type.traffic { background: rgba(59, 130, 246, 0.2); color: #3b82f6; }
.broadcast-type.delay { background: rgba(245, 158, 11, 0.2); color: #f59e0b; }
.broadcast-type.route_change { background: rgba(139, 92, 246, 0.2); color: #8b5cf6; }
.broadcast-type.weather { background: rgba(16, 185, 129, 0.2); color: #10b981; }

.broadcast-title {
    font-weight: 700;
    font-size: 1rem;
    margin-bottom: 8px;
}

.broadcast-message {
    font-size: 0.875rem;
    color: var(--text-secondary);
    margin-bottom: 10px;
}

.broadcast-driver {
    font-size: 0.7rem;
    color: var(--text-muted);
    text-align: right;
}

.broadcast-time {
    font-size: 0.65rem;
    color: var(--text-muted);
    margin-left: auto;
}
</style>
`;

document.head.insertAdjacentHTML('beforeend', broadcastStyles);