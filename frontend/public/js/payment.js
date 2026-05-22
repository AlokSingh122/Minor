// ═══════════════════════════════════════════════════════════════
//  payment.js — Razorpay Frontend Integration (FIXED)
// ═══════════════════════════════════════════════════════════════

function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (window.Razorpay) { resolve(true); return; }
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload  = () => resolve(true);
    s.onerror = () => {
      console.warn('Razorpay CDN failed');
      resolve(false);
    };
    document.head.appendChild(s);
  });
}

async function initiatePayment(bookingId, onSuccess, onFailure) {
  try {
    if (typeof api === 'undefined') {
      console.error('API helper not loaded');
      if (typeof toast !== 'undefined') toast.error('System error. Please refresh the page.');
      return;
    }

    console.log('[DEBUG] initiatePayment called for booking:', bookingId);

    const configRes = await api.get('/payments/config');
    const { razorpay_enabled, key_id } = configRes.data;
    console.log('[DEBUG] Razorpay enabled:', razorpay_enabled);

    if (!razorpay_enabled) {
      showPaymentModeModal(bookingId, onSuccess, onFailure);
      return;
    }

    const orderRes = await api.post('/payments/create-order', { booking_id: bookingId });
    if (orderRes.demo_mode) {
      showPaymentModeModal(bookingId, onSuccess, onFailure);
      return;
    }

    const { order_id, amount, currency, prefill, description } = orderRes.data;

    const loaded = await loadRazorpayScript();
    if (!loaded) {
      if (typeof toast !== 'undefined') toast.error('Failed to load payment gateway. Please try again.');
      return;
    }

    const options = {
      key: key_id,
      amount: amount,
      currency: currency,
      name: 'RideShare',
      description: description,
      image: '/favicon.ico',
      order_id: order_id,
      prefill: {
        name:  prefill.name,
        email: prefill.email,
      },
      theme: {
        color: '#f59e0b',
        backdrop_color: 'rgba(8,12,18,0.9)',
      },
      modal: {
        ondismiss: () => {
          if (typeof toast !== 'undefined') toast.warning('Payment cancelled.');
          if (onFailure) onFailure('cancelled');
        }
      },
      handler: async function(response) {
        await verifyRazorpayPayment(response, bookingId, onSuccess, onFailure);
      }
    };

    const rzp = new window.Razorpay(options);
    rzp.on('payment.failed', function(response) {
      if (typeof toast !== 'undefined') toast.error('Payment failed: ' + (response.error.description || 'Unknown error'));
      if (onFailure) onFailure(response.error);
    });
    rzp.open();

  } catch (err) {
    console.error('Payment error:', err);
    if (typeof toast !== 'undefined') toast.error(err.message || 'Failed to initiate payment.');
    if (onFailure) onFailure(err);
  }
}

async function verifyRazorpayPayment(razorpayResponse, bookingId, onSuccess, onFailure) {
  try {
    const verifyRes = await api.post('/payments/verify', {
      razorpay_order_id:   razorpayResponse.razorpay_order_id,
      razorpay_payment_id: razorpayResponse.razorpay_payment_id,
      razorpay_signature:  razorpayResponse.razorpay_signature,
      booking_id: bookingId,
    });

    if (typeof toast !== 'undefined') toast.success('Payment successful! 🎉 Check your email for confirmation.');
    if (onSuccess) onSuccess(verifyRes.data);

  } catch (err) {
    if (typeof toast !== 'undefined') toast.error('Payment verification failed: ' + (err.message || 'Please contact support.'));
    if (onFailure) onFailure(err);
  }
}

function showPaymentModeModal(bookingId, onSuccess, onFailure) {
  let modal = document.getElementById('pay-mode-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'pay-mode-modal';
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal" style="max-width:420px">
        <div class="modal-header">
          <h3 class="modal-title">💳 Select Payment Method</h3>
          <button class="modal-close" onclick="closeModal('pay-mode-modal')">✕</button>
        </div>
        <div class="modal-body">
          <div id="pay-mode-booking-info" style="background:var(--bg-surface);border-radius:var(--radius-md);padding:14px;margin-bottom:18px;font-size:0.875rem"></div>
          <div style="display:grid;gap:10px;margin-bottom:18px">
            <label style="display:flex;align-items:center;gap:12px;padding:14px;border:2px solid var(--border-subtle);border-radius:var(--radius-md);cursor:pointer;transition:all 0.2s" id="pm-upi" onclick="selectPayMode('UPI')">
              <span style="font-size:1.5rem">📱</span>
              <div><div style="font-weight:700;font-size:0.9rem">UPI</div><div style="font-size:0.75rem;color:var(--text-muted)">Google Pay, PhonePe, Paytm</div></div>
              <div style="margin-left:auto;width:18px;height:18px;border-radius:50%;border:2px solid var(--border-subtle)" id="pm-upi-dot"></div>
            </label>
            <label style="display:flex;align-items:center;gap:12px;padding:14px;border:2px solid var(--border-subtle);border-radius:var(--radius-md);cursor:pointer;transition:all 0.2s" id="pm-card" onclick="selectPayMode('Card')">
              <span style="font-size:1.5rem">💳</span>
              <div><div style="font-weight:700;font-size:0.9rem">Credit / Debit Card</div><div style="font-size:0.75rem;color:var(--text-muted)">Visa, Mastercard, RuPay</div></div>
              <div style="margin-left:auto;width:18px;height:18px;border-radius:50%;border:2px solid var(--border-subtle)" id="pm-card-dot"></div>
            </label>
            <label style="display:flex;align-items:center;gap:12px;padding:14px;border:2px solid var(--border-subtle);border-radius:var(--radius-md);cursor:pointer;transition:all 0.2s" id="pm-wallet" onclick="selectPayMode('Wallet')">
              <span style="font-size:1.5rem">👛</span>
              <div><div style="font-weight:700;font-size:0.9rem">Digital Wallet</div><div style="font-size:0.75rem;color:var(--text-muted)">Paytm, MobiKwik</div></div>
              <div style="margin-left:auto;width:18px;height:18px;border-radius:50%;border:2px solid var(--border-subtle)" id="pm-wallet-dot"></div>
            </label>
            <label style="display:flex;align-items:center;gap:12px;padding:14px;border:2px solid var(--border-subtle);border-radius:var(--radius-md);cursor:pointer;transition:all 0.2s" id="pm-cash" onclick="selectPayMode('Cash')">
              <span style="font-size:1.5rem">💵</span>
              <div><div style="font-weight:700;font-size:0.9rem">Cash to Driver</div><div style="font-size:0.75rem;color:var(--text-muted)">Pay the driver directly at pickup</div></div>
              <div style="margin-left:auto;width:18px;height:18px;border-radius:50%;border:2px solid var(--border-subtle)" id="pm-cash-dot"></div>
            </label>
          </div>
          <div id="upi-field" style="display:none">
            <div class="form-group"><label class="form-label">UPI ID <span class="required">*</span></label><input type="text" id="upi-id-input" class="form-control" placeholder="yourname@upi or phone@paytm"><div class="form-hint">Enter your UPI ID for reference</div></div>
          </div>
          <div id="txn-field" style="display:none">
            <div class="form-group"><label class="form-label">Transaction ID (optional)</label><input type="text" id="txn-id-input" class="form-control" placeholder="Reference number after payment"></div>
          </div>
          <div id="pay-mode-note" style="background:var(--amber-glow);border:1px solid var(--border);border-radius:var(--radius-sm);padding:10px 12px;font-size:0.8rem;color:var(--text-secondary);display:none"></div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-outline" onclick="closeModal('pay-mode-modal')">Cancel</button>
          <button class="btn btn-primary" id="confirm-pay-mode-btn" onclick="confirmPayMode()" disabled>Confirm Payment</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  }

  window._payBookingId = bookingId;
  window._payOnSuccess = onSuccess;
  window._payOnFailure = onFailure;
  window._selectedPayMode = null;

  document.getElementById('pay-mode-booking-info').textContent = `Booking #${bookingId}`;
  document.getElementById('confirm-pay-mode-btn').disabled = true;
  ['upi','card','wallet','cash'].forEach(m => {
    const el = document.getElementById(`pm-${m}`);
    if (el) el.style.border = '2px solid var(--border-subtle)';
    const dot = document.getElementById(`pm-${m}-dot`);
    if (dot) dot.style.background = 'transparent';
  });
  document.getElementById('upi-field').style.display = 'none';
  document.getElementById('txn-field').style.display = 'none';
  document.getElementById('pay-mode-note').style.display = 'none';

  if (typeof openModal !== 'undefined') openModal('pay-mode-modal');
}

function selectPayMode(mode) {
  window._selectedPayMode = mode;
  const modeMap = { UPI: 'upi', Card: 'card', Wallet: 'wallet', Cash: 'cash' };

  ['upi','card','wallet','cash'].forEach(m => {
    const el = document.getElementById(`pm-${m}`);
    if (el) el.style.border = '2px solid var(--border-subtle)';
    const dot = document.getElementById(`pm-${m}-dot`);
    if (dot) { dot.style.background = 'transparent'; dot.style.borderColor = 'var(--border-subtle)'; }
  });

  const key = modeMap[mode];
  const el = document.getElementById(`pm-${key}`);
  if (el) el.style.border = '2px solid var(--amber-500)';
  const dot = document.getElementById(`pm-${key}-dot`);
  if (dot) { dot.style.background = 'var(--amber-500)'; dot.style.borderColor = 'var(--amber-500)'; }

  document.getElementById('upi-field').style.display   = mode === 'UPI' ? 'block' : 'none';
  document.getElementById('txn-field').style.display   = mode !== 'Cash' && mode !== 'UPI' ? 'block' : 'none';

  const noteEl = document.getElementById('pay-mode-note');
  if (mode === 'Cash') {
    noteEl.textContent = '💡 Cash payment: Pay the driver at pickup. This records your intent to pay.';
    noteEl.style.display = 'block';
  } else {
    noteEl.style.display = 'none';
  }

  document.getElementById('confirm-pay-mode-btn').disabled = false;
}

async function confirmPayMode() {
  const mode = window._selectedPayMode;
  const bookingId = window._payBookingId;
  if (!mode) { if (typeof toast !== 'undefined') toast.warning('Please select a payment method.'); return; }

  const btn = document.getElementById('confirm-pay-mode-btn');
  if (typeof setLoading !== 'undefined') setLoading(btn, true);

  try {
    if (mode === 'Cash') {
      await api.post(`/payments/cash/${bookingId}`, {});
    } else {
      const txnId = document.getElementById('upi-id-input')?.value.trim() ||
                    document.getElementById('txn-id-input')?.value.trim() || null;
      await api.put(`/bookings/${bookingId}/payment`, {
        payment_mode: mode,
        transaction_id: txnId || `${mode.toUpperCase()}_${Date.now()}`
      });
    }

    if (typeof closeModal !== 'undefined') closeModal('pay-mode-modal');
    if (typeof toast !== 'undefined') toast.success(`${mode} payment recorded successfully! ✅`);
    if (window._payOnSuccess) window._payOnSuccess({ mode, bookingId });

  } catch (err) {
    if (typeof toast !== 'undefined') toast.error(err.message || 'Payment failed.');
    if (typeof setLoading !== 'undefined') setLoading(btn, false);
  }
}