// Map Picker Utility for selecting locations
let activeMap = null;
let activeMarker = null;
let currentPickerCallback = null;
let currentUserLocation = null;
let userLocationMarker = null;

async function reverseGeocode(lat, lng) {
  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1&countrycodes=IN`,
      {
        headers: {
          'Accept-Language': 'en',
          'User-Agent': 'RideShare-CDGI/1.0'
        }
      }
    );
    const data = await response.json();
    
    if (data.display_name) {
      // Extract a clean, short address
      const parts = [];
      if (data.address.road) parts.push(data.address.road);
      if (data.address.suburb) parts.push(data.address.suburb);
      if (data.address.city || data.address.town || data.address.village) {
        parts.push(data.address.city || data.address.town || data.address.village);
      }
      if (parts.length === 0) parts.push(data.display_name.split(',')[0]);
      return parts.join(', ');
    }
    return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  } catch (err) {
    console.error('Geocoding error:', err);
    return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  }
}

async function forwardGeocode(query) {
  if (!query || query.length < 3) return null;
  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query + ', Indore, Madhya Pradesh, India')}&limit=1&addressdetails=1`,
      {
        headers: {
          'Accept-Language': 'en',
          'User-Agent': 'RideShare-CDGI/1.0'
        }
      }
    );
    const data = await response.json();
    if (data && data.length) {
      return {
        lat: parseFloat(data[0].lat),
        lng: parseFloat(data[0].lon),
        display_name: data[0].display_name,
        address: data[0].display_name.split(',')[0]
      };
    }
    return null;
  } catch (err) {
    console.error('Geocoding error:', err);
    return null;
  }
}

async function searchLocation(query, callback) {
  if (!query || query.length < 3) {
    if (callback) callback([]);
    return;
  }
  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query + ', Indore, Madhya Pradesh, India')}&limit=5&addressdetails=1`,
      {
        headers: {
          'Accept-Language': 'en',
          'User-Agent': 'RideShare-CDGI/1.0'
        }
      }
    );
    const data = await response.json();
    if (callback) callback(data);
  } catch (err) {
    console.error('Search error:', err);
    if (callback) callback([]);
  }
}

// Get user's current location using browser geolocation
function getUserLocation(callback) {
  if (!navigator.geolocation) {
    if (callback) callback(null, 'Geolocation not supported by your browser');
    return;
  }
  
  navigator.geolocation.getCurrentPosition(
    (position) => {
      currentUserLocation = {
        lat: position.coords.latitude,
        lng: position.coords.longitude,
        accuracy: position.coords.accuracy
      };
      if (callback) callback(currentUserLocation, null);
    },
    (error) => {
      let errorMsg = 'Unable to get your location';
      switch(error.code) {
        case error.PERMISSION_DENIED:
          errorMsg = 'Location permission denied. Please enable location access.';
          break;
        case error.POSITION_UNAVAILABLE:
          errorMsg = 'Location information unavailable.';
          break;
        case error.TIMEOUT:
          errorMsg = 'Location request timed out.';
          break;
      }
      if (callback) callback(null, errorMsg);
    },
    {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 0
    }
  );
}

// Calculate distance between two coordinates (Haversine formula)
function calculateDistance(lat1, lng1, lat2, lng2) {
  const R = 6371; // Earth's radius in km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLng/2) * Math.sin(dLng/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}

function setupLocationPicker(inputId, mapId, toggleBtnId, onSelect, initialLat = null, initialLng = null) {
  const input = document.getElementById(inputId);
  const mapContainer = document.getElementById(mapId);
  const toggleBtn = document.getElementById(toggleBtnId);
  let mapInstance = null;
  let markerInstance = null;
  let isMapActive = false;
  let currentDatalist = null;
  let suggestionBox = null;
  let currentLocationBtn = null;
  
  if (!input || !mapContainer || !toggleBtn) {
    console.error('Map picker elements not found:', { inputId, mapId, toggleBtnId });
    return null;
  }
  
  // Create custom suggestion dropdown
  function createSuggestionBox() {
    if (suggestionBox) return;
    suggestionBox = document.createElement('div');
    suggestionBox.className = 'suggestion-box';
    suggestionBox.style.cssText = `
      position: absolute;
      background: var(--bg-card);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      max-height: 200px;
      overflow-y: auto;
      z-index: 1000;
      display: none;
      width: calc(100% - 2px);
      box-shadow: var(--shadow-card);
    `;
    input.parentElement.style.position = 'relative';
    input.parentElement.appendChild(suggestionBox);
    
    // Close suggestion box when clicking outside
    document.addEventListener('click', function(e) {
      if (!input.contains(e.target) && !suggestionBox.contains(e.target)) {
        suggestionBox.style.display = 'none';
      }
    });
  }
  
  async function updateSuggestions(query) {
    if (!query || query.length < 3) {
      if (suggestionBox) suggestionBox.style.display = 'none';
      return;
    }
    
    createSuggestionBox();
    const results = await new Promise((resolve) => {
      searchLocation(query, resolve);
    });
    
    if (!results || !results.length) {
      suggestionBox.style.display = 'none';
      return;
    }
    
    suggestionBox.innerHTML = '';
    results.forEach(place => {
      const item = document.createElement('div');
      let displayName = place.display_name.split(',')[0];
      if (place.address.city) displayName = place.address.city;
      if (place.address.town) displayName = place.address.town;
      if (place.address.village) displayName = place.address.village;
      if (place.address.road) displayName = place.address.road;
      
      const fullAddress = place.display_name;
      item.className = 'suggestion-item';
      item.style.cssText = `
        padding: 8px 12px;
        cursor: pointer;
        font-size: 0.85rem;
        border-bottom: 1px solid var(--border-subtle);
        transition: background 0.15s;
      `;
      item.innerHTML = `
        <div style="font-weight: 500; color: var(--text-primary)">${displayName}</div>
        <div style="font-size: 0.7rem; color: var(--text-muted); margin-top: 2px;">${fullAddress.substring(0, 80)}${fullAddress.length > 80 ? '...' : ''}</div>
      `;
      item.onmouseenter = () => item.style.background = 'var(--bg-hover)';
      item.onmouseleave = () => item.style.background = '';
      item.onclick = async () => {
        input.value = displayName;
        suggestionBox.style.display = 'none';
        // Get coordinates for the selected place
        const coords = await forwardGeocode(displayName);
        if (coords && onSelect) {
          onSelect(coords.address || displayName, coords.lat, coords.lng);
        }
        // Also update map marker if map is active
        if (mapInstance && markerInstance && coords) {
          markerInstance.setLatLng([coords.lat, coords.lng]);
          mapInstance.setView([coords.lat, coords.lng], 13);
        }
      };
      suggestionBox.appendChild(item);
    });
    
    suggestionBox.style.display = 'block';
    
    // Position the suggestion box below the input
    const rect = input.getBoundingClientRect();
    suggestionBox.style.width = rect.width + 'px';
    suggestionBox.style.top = rect.height + 'px';
    suggestionBox.style.left = '0px';
  }
  
  // Auto-geocode when user finishes typing
  let debounceTimer;
  input.addEventListener('input', function() {
    clearTimeout(debounceTimer);
    const query = this.value.trim();
    
    // Remove existing datalist
    if (currentDatalist) {
      currentDatalist.remove();
      currentDatalist = null;
    }
    
    if (query.length >= 3) {
      debounceTimer = setTimeout(() => updateSuggestions(query), 500);
    } else {
      if (suggestionBox) suggestionBox.style.display = 'none';
    }
  });
  
  // Handle blur - geocode the entered address
  input.addEventListener('blur', async function() {
    // Small delay to allow suggestion click to work
    setTimeout(async () => {
      if (suggestionBox) suggestionBox.style.display = 'none';
      
      const query = this.value.trim();
      if (query && query.length >= 3) {
        const coords = await forwardGeocode(query);
        if (coords && onSelect) {
          onSelect(coords.address || query, coords.lat, coords.lng);
          if (mapInstance && markerInstance) {
            markerInstance.setLatLng([coords.lat, coords.lng]);
            mapInstance.setView([coords.lat, coords.lng], 13);
          }
        }
      }
    }, 200);
  });
  
  // Add "Use My Location" button
  const locationBtn = document.createElement('button');
  locationBtn.type = 'button';
  locationBtn.className = 'btn btn-outline btn-sm';
  locationBtn.innerHTML = '📍 Use My Location';
  locationBtn.style.marginLeft = '8px';
  locationBtn.onclick = async () => {
    getUserLocation(async (location, error) => {
      if (error) {
        if (typeof toast !== 'undefined') toast.error(error);
        return;
      }
      if (location) {
        const address = await reverseGeocode(location.lat, location.lng);
        input.value = address;
        if (onSelect) onSelect(address, location.lat, location.lng);
        if (mapInstance && markerInstance) {
          markerInstance.setLatLng([location.lat, location.lng]);
          mapInstance.setView([location.lat, location.lng], 15);
        }
        if (typeof toast !== 'undefined') toast.success('Location set to your current position');
      }
    });
  };
  
  const parentDiv = input.parentElement;
  const btnContainer = parentDiv.querySelector('.map-picker-input-group');
  if (btnContainer) {
    btnContainer.appendChild(locationBtn);
  }
  
  if (toggleBtn) {
    toggleBtn.addEventListener('click', function() {
      if (!isMapActive) {
        mapContainer.classList.add('active');
        toggleBtn.textContent = 'Hide Map';
        toggleBtn.classList.add('btn-primary');
        toggleBtn.classList.remove('btn-outline');
        isMapActive = true;
        
        setTimeout(() => {
          if (!mapInstance) {
            const centerLat = initialLat || 22.7196;
            const centerLng = initialLng || 75.8577;
            mapInstance = L.map(mapId).setView([centerLat, centerLng], 13);
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
              attribution: '© OpenStreetMap',
              className: 'leaflet-tile-dark'
            }).addTo(mapInstance);
            
            markerInstance = L.marker([centerLat, centerLng], { draggable: true }).addTo(mapInstance);
            
            markerInstance.on('dragend', async function(e) {
              const latlng = markerInstance.getLatLng();
              const address = await reverseGeocode(latlng.lat, latlng.lng);
              input.value = address;
              if (onSelect) onSelect(address, latlng.lat, latlng.lng);
            });
            
            mapInstance.on('click', async function(e) {
              markerInstance.setLatLng(e.latlng);
              const address = await reverseGeocode(e.latlng.lat, e.latlng.lng);
              input.value = address;
              if (onSelect) onSelect(address, e.latlng.lat, e.latlng.lng);
            });
          } else {
            mapInstance.invalidateSize();
            if (initialLat && initialLng && markerInstance) {
              markerInstance.setLatLng([initialLat, initialLng]);
              mapInstance.setView([initialLat, initialLng], 13);
            }
          }
        }, 100);
      } else {
        mapContainer.classList.remove('active');
        toggleBtn.textContent = '📍 Pick from Map';
        toggleBtn.classList.remove('btn-primary');
        toggleBtn.classList.add('btn-outline');
        isMapActive = false;
      }
    });
  }
  
  // If initial coordinates provided, update the input
  if (initialLat && initialLng) {
    reverseGeocode(initialLat, initialLng).then(address => {
      input.value = address;
      if (onSelect) onSelect(address, initialLat, initialLng);
    });
  }
  
  return {
    setLocation: async (lat, lng) => {
      if (mapInstance && markerInstance) {
        markerInstance.setLatLng([lat, lng]);
        mapInstance.setView([lat, lng], 13);
      }
      const address = await reverseGeocode(lat, lng);
      input.value = address;
      if (onSelect) onSelect(address, lat, lng);
    },
    geocodeAndSet: async (query) => {
      const coords = await forwardGeocode(query);
      if (coords) {
        input.value = coords.address || query;
        if (onSelect) onSelect(coords.address || query, coords.lat, coords.lng);
        if (mapInstance && markerInstance) {
          markerInstance.setLatLng([coords.lat, coords.lng]);
          mapInstance.setView([coords.lat, coords.lng], 13);
        }
        return coords;
      }
      return null;
    }
  };
}

// Export for global use
window.reverseGeocode = reverseGeocode;
window.forwardGeocode = forwardGeocode;
window.searchLocation = searchLocation;
window.setupLocationPicker = setupLocationPicker;
window.getUserLocation = getUserLocation;
window.calculateDistance = calculateDistance;