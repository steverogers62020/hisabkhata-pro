// লোকাল ডেটাবেস স্ট্রাকচার
const DEFAULT_DB = {
  shop: null,
  products: [],
  customers: [],
  sales: [],
  expenses: []
};

function loadDB() {
  try {
    const raw = localStorage.getItem('hisabkhata_pro_db');
    if (!raw) return { ...DEFAULT_DB };
    const parsed = JSON.parse(raw);
    return {
      shop: parsed.shop || null,
      products: Array.isArray(parsed.products) ? parsed.products : [],
      customers: Array.isArray(parsed.customers) ? parsed.customers : [],
      sales: Array.isArray(parsed.sales) ? parsed.sales : [],
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : []
    };
  } catch {
    return { ...DEFAULT_DB };
  }
}

let db = loadDB();
let cart = [];
let isStaffMode = false;
let lastReceiptText = '';
let html5QrCode = null;
let isScanning = false;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getLocalDateStr(dateInput = new Date()) {
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput)) {
    return dateInput;
  }
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) {
    return String(dateInput || '').slice(0, 10);
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatWhatsAppPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('880') && digits.length >= 13) return digits;
  if (digits.startsWith('01') && digits.length === 11) return `88${digits}`;
  if (digits.length >= 10) return digits;
  return '';
}

function saveDB() {
  localStorage.setItem('hisabkhata_pro_db', JSON.stringify(db));
  updateDashboard();
}

// অ্যাপ লোড চেক
window.addEventListener('DOMContentLoaded', () => {
  if (!db.shop) {
    document.getElementById('onboarding-screen').classList.remove('hidden');
  } else {
    initApp();
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./service-worker.js').catch(() => {});
  }
});

// ১. অনবোর্ডিং সম্পন্ন করা
function completeOnboarding() {
  const name = document.getElementById('setup-shop-name').value.trim();
  const type = document.getElementById('setup-shop-type').value;
  const mobile = document.getElementById('setup-mobile').value.trim();
  const pin = document.getElementById('setup-pin').value.trim();

  if (!name || !/^\d{4}$/.test(pin)) {
    alert('দোকানের নাম এবং ৪ ডিজিটের সংখ্যার পিন দিন!');
    return;
  }
  db.shop = { name, type, mobile, pin };
  saveDB();
  document.getElementById('onboarding-screen').classList.add('hidden');
  initApp();
}

function initApp() {
  document.getElementById('app-container').classList.remove('hidden');
  document.getElementById('header-shop-name').innerText = db.shop.name;
  updateDashboard();
  renderPosProducts();
  renderCustomers();
  renderStock();
}

// ২. ড্যাশবোর্ড ও স্মার্ট অ্যালার্ট আপডেট
function updateDashboard() {
  if (!db.shop) return;
  const today = getLocalDateStr();

  let todaySales = 0;
  let todayProfit = 0;
  let cashSales = 0;

  db.sales.forEach(s => {
    if (getLocalDateStr(s.date) === today) {
      if (!s.isDuePayment) {
        todaySales += Number(s.total) || 0;
        todayProfit += Number(s.profit) || 0;
      }
      if (s.type === 'cash') {
        cashSales += Number(s.total) || 0;
      }
    }
  });

  const totalDue = db.customers.reduce((sum, c) => sum + (Number(c.due) || 0), 0);
  const totalExp = db.expenses
    .filter(e => getLocalDateStr(e.date) === today)
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

  document.getElementById('dash-sales').innerText = `৳ ${todaySales}`;
  document.getElementById('dash-profit').innerText = `৳ ${todayProfit}`;
  document.getElementById('dash-due').innerText = `৳ ${totalDue}`;
  document.getElementById('dash-cash').innerText = `৳ ${cashSales - totalExp}`;

  // লো-স্টক ও এক্সপায়ারি অ্যালার্ট চেক
  const lowStock = db.products.filter(p => p.qty < 5).length;
  const now = new Date();
  const soonExpiry = db.products.filter(p => {
    if (!p.expiry || p.qty <= 0) return false;
    const parts = String(p.expiry).split('-').map(Number);
    if (parts.length !== 3) return false;
    const expDate = new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59);
    const diffDays = (expDate - now) / (1000 * 60 * 60 * 24);
    return diffDays <= 15;
  }).length;

  const banner = document.getElementById('alert-banner');
  const warnings = [];
  if (lowStock > 0) warnings.push(`${lowStock}টি পণ্যের স্টক কম`);
  if (soonExpiry > 0) warnings.push(`${soonExpiry}টি পণ্যের মেয়াদ ১৫ দিনের মধ্যে শেষ বা উত্তীর্ণ`);

  if (warnings.length > 0) {
    banner.classList.remove('hidden');
    banner.innerText = `⚠️ সতর্কতা: ${warnings.join(' এবং ')}!`;
  } else {
    banner.classList.add('hidden');
  }
}

// ৩. প্রাইভেসি ব্লার ও স্টাফ মোড লক
function togglePrivacyBlur() {
  document.body.classList.toggle('privacy-blur');
}

function toggleStaffMode() {
  const badge = document.getElementById('role-badge');
  if (!isStaffMode) {
    isStaffMode = true;
    document.body.classList.add('staff-mode');
    badge.innerText = '👤 স্টাফ মোড (লাভ লুকানো)';
    badge.classList.remove('owner');
    badge.classList.add('staff');
    alert('স্টাফ মোড চালু হয়েছে। কর্মচারীরা এখন ক্রয়মূল্য বা লাভ দেখতে পারবেন না।');
  } else {
    const enteredPin = prompt('মালিক মোডে ফিরতে ৪ ডিজিটের পিন দিন:');
    if (enteredPin === null) return;
    if (enteredPin === db.shop.pin) {
      isStaffMode = false;
      document.body.classList.remove('staff-mode');
      badge.innerText = '👑 মালিক মোড';
      badge.classList.remove('staff');
      badge.classList.add('owner');
    } else {
      alert('ভুল পিন দিয়েছেন!');
    }
  }
}

// ৪. স্টক ম্যানেজমেন্ট
function addProduct() {
  const barcode = document.getElementById('prod-barcode').value.trim();
  const name = document.getElementById('prod-name').value.trim();
  const buy = Math.max(0, parseFloat(document.getElementById('prod-buy').value) || 0);
  const sell = parseFloat(document.getElementById('prod-sell').value) || 0;
  const qty = Math.max(0, parseInt(document.getElementById('prod-qty').value, 10) || 0);
  const expiry = document.getElementById('prod-expiry').value;

  if (!name || sell <= 0) return alert('পণ্যের নাম ও সঠিক বিক্রয়মূল্য দিন!');
  if (barcode && db.products.some(p => p.barcode === barcode)) {
    return alert('এই বারকোডের একটি পণ্য আগে থেকেই স্টকে আছে!');
  }

  db.products.push({ id: Date.now(), barcode, name, buy, sell, qty, expiry });
  saveDB();
  renderStock();
  renderPosProducts();
  ['prod-barcode', 'prod-name', 'prod-buy', 'prod-sell', 'prod-qty', 'prod-expiry'].forEach(id => {
    document.getElementById(id).value = '';
  });
}

function restockProduct(prodId) {
  const prod = db.products.find(p => p.id === prodId);
  if (!prod) return;
  const raw = prompt(`"${prod.name}"-এর সাথে নতুন কতটি স্টক যোগ করবেন?`);
  if (raw === null) return;
  const addQty = parseInt(raw, 10);
  if (!addQty || addQty <= 0) return alert('সঠিক সংখ্যা দিন!');
  prod.qty += addQty;
  saveDB();
  renderStock();
  renderPosProducts();
}

function deleteProduct(prodId) {
  const prod = db.products.find(p => p.id === prodId);
  if (!prod) return;
  if (!confirm(`"${prod.name}" পণ্যটি তালিকা থেকে মুছে ফেলতে চান?`)) return;
  db.products = db.products.filter(p => p.id !== prodId);
  cart = cart.filter(c => c.id !== prodId);
  saveDB();
  renderStock();
  renderPosProducts();
  renderCart();
}

function renderStock() {
  const container = document.getElementById('stock-list');
  if (db.products.length === 0) {
    container.innerHTML = '<div class="card"><p class="empty-msg">এখনো কোনো পণ্য স্টকে যোগ করা হয়নি</p></div>';
    return;
  }
  container.innerHTML = db.products.map(p => `
    <div class="list-item">
      <div>
        <strong>${escapeHtml(p.name)}</strong> ${p.qty < 5 ? '<span style="color:red;">(স্টক কম)</span>' : ''}
        <div style="font-size:0.8rem;color:#666;">বিক্রয়: ৳${p.sell} | মজুদ: ${p.qty}টি ${p.expiry ? '| মেয়াদ: ' + escapeHtml(p.expiry) : ''}</div>
      </div>
      <div class="list-actions owner-only">
        <span style="font-size:0.8rem;color:#059669;margin-right:4px;">ক্রয়: ৳${p.buy}</span>
        <button type="button" class="mini-btn" style="background:#2563eb;" onclick="restockProduct(${p.id})">+স্টক</button>
        <button type="button" class="mini-btn" style="background:#dc2626;" onclick="deleteProduct(${p.id})">🗑️</button>
      </div>
    </div>
  `).join('');
}

// ৫. POS বিক্রি ও কার্ট
function renderPosProducts() {
  const query = document.getElementById('pos-search').value.trim().toLowerCase();
  const filtered = db.products.filter(p =>
    p.name.toLowerCase().includes(query) || (p.barcode && p.barcode.toLowerCase().includes(query))
  );
  const container = document.getElementById('pos-product-list');
  if (filtered.length === 0) {
    container.innerHTML = '<p class="empty-msg">কোনো পণ্য পাওয়া যায়নি</p>';
    return;
  }
  container.innerHTML = filtered.map(p => `
    <div class="prod-tile ${p.qty <= 0 ? 'out-of-stock' : ''}" onclick="addToCart(${p.id})">
      <strong>${escapeHtml(p.name)}</strong>
      <div style="font-size:0.85rem;color:#059669;">৳ ${p.sell} <span style="color:#666;">(${p.qty})</span></div>
    </div>
  `).join('');
}

function addToCart(prodId) {
  const prod = db.products.find(p => p.id === prodId);
  if (!prod || prod.qty <= 0) return alert('এই পণ্যটির স্টক শেষ!');
  const existing = cart.find(c => c.id === prodId);
  if (existing) {
    if (existing.qty < prod.qty) {
      existing.qty++;
    } else {
      return alert('সর্বোচ্চ স্টক সীমায় পৌঁছেছে!');
    }
  } else {
    cart.push({ id: prod.id, name: prod.name, buy: prod.buy, sell: prod.sell, qty: 1 });
  }
  renderCart();
}

function updateCartQty(idx, delta) {
  const item = cart[idx];
  if (!item) return;
  const prod = db.products.find(p => p.id === item.id);
  const nextQty = item.qty + delta;
  if (nextQty <= 0) {
    cart.splice(idx, 1);
  } else if (prod && nextQty > prod.qty) {
    return alert('সর্বোচ্চ স্টক সীমায় পৌঁছেছে!');
  } else {
    item.qty = nextQty;
  }
  renderCart();
}

function removeFromCart(idx) {
  cart.splice(idx, 1);
  renderCart();
}

function renderCart() {
  const container = document.getElementById('cart-items');
  if (cart.length === 0) {
    container.innerHTML = '<p class="empty-msg">তালিকা থেকে পণ্য সিলেক্ট বা স্ক্যান করুন</p>';
    document.getElementById('cart-total').innerText = '৳ ০';
    return;
  }
  let total = 0;
  container.innerHTML = cart.map((item, idx) => {
    total += item.sell * item.qty;
    return `<div class="cart-item">
      <span>${escapeHtml(item.name)}</span>
      <span class="cart-item-actions">
        <button type="button" class="qty-btn" onclick="updateCartQty(${idx}, -1)">-</button>
        <strong>${item.qty}</strong>
        <button type="button" class="qty-btn" onclick="updateCartQty(${idx}, 1)">+</button>
        <span>৳ ${item.sell * item.qty}</span>
        <button type="button" class="remove-btn" onclick="removeFromCart(${idx})">✖</button>
      </span>
    </div>`;
  }).join('');
  document.getElementById('cart-total').innerText = `৳ ${total}`;
}

function completeSale() {
  if (cart.length === 0) return alert('কার্টে কোনো পণ্য নেই!');
  const custId = document.getElementById('checkout-customer').value;
  const type = document.getElementById('checkout-type').value;

  if (type === 'due' && !custId) return alert('বাকিতে বিক্রির জন্য কাস্টমার সিলেক্ট করুন!');

  for (const item of cart) {
    const prod = db.products.find(p => p.id === item.id);
    if (!prod || prod.qty < item.qty) {
      return alert(`"${item.name}"-এর পর্যাপ্ত স্টক নেই!`);
    }
  }

  let total = 0;
  let profit = 0;
  cart.forEach(item => {
    total += item.sell * item.qty;
    profit += (item.sell - item.buy) * item.qty;
    const prod = db.products.find(p => p.id === item.id);
    if (prod) prod.qty = Math.max(0, prod.qty - item.qty);
  });

  let customerName = '';
  if (custId) {
    const cust = db.customers.find(c => String(c.id) === String(custId));
    if (cust) {
      customerName = cust.name;
      if (type === 'due') {
        cust.due += total;
      }
    }
  }

  const saleRecord = {
    id: Date.now(),
    date: new Date().toISOString(),
    items: cart.map(item => ({ ...item })),
    total,
    profit,
    type,
    customerName
  };
  db.sales.push(saleRecord);
  saveDB();
  showReceipt(saleRecord);
  cart = [];
  renderCart();
  renderPosProducts();
  renderStock();
  renderCustomers();
}

// ৬. ডিজিটাল রসিদ ও WhatsApp শেয়ার
function showReceipt(sale) {
  const saleDate = new Date(sale.date);
  document.getElementById('rec-shop').innerText = db.shop.name;
  document.getElementById('rec-phone').innerText = `মোবাইল: ${db.shop.mobile || 'N/A'}`;
  document.getElementById('rec-date').innerText = `তারিখ: ${saleDate.toLocaleString('bn-BD')}`;
  document.getElementById('rec-items').innerHTML = sale.items
    .map(i => `<div class="cart-item"><span>${escapeHtml(i.name)} (${i.qty})</span><span>৳${i.sell * i.qty}</span></div>`)
    .join('');
  document.getElementById('rec-total').innerText = `সর্বমোট: ৳ ${sale.total}`;
  const custText = sale.customerName ? ` - ${sale.customerName}` : '';
  document.getElementById('rec-status').innerText = `পেমেন্ট ধরন: ${sale.type === 'cash' ? 'নগদ পরিশোধ' : 'বাকি (খাতায় যুক্ত)'}${custText}`;

  lastReceiptText = `*${db.shop.name}*\nতারিখ: ${saleDate.toLocaleDateString('bn-BD')}\n` +
    (sale.customerName ? `কাস্টমার: ${sale.customerName}\n` : '') +
    sale.items.map(i => `- ${i.name} x${i.qty} = ৳${i.sell * i.qty}`).join('\n') +
    `\n*সর্বমোট: ৳${sale.total}* (${sale.type === 'cash' ? 'নগদ' : 'বাকি'})\nধন্যবাদ!`;

  document.getElementById('receipt-modal').classList.remove('hidden');
}

function shareReceiptWhatsApp() {
  if (!lastReceiptText) return;
  window.open(`https://wa.me/?text=${encodeURIComponent(lastReceiptText)}`, '_blank', 'noopener,noreferrer');
}

function closeReceiptModal() {
  document.getElementById('receipt-modal').classList.add('hidden');
}

// ৭. বাকি খাতা ও তাগাদা
function addCustomer() {
  const name = document.getElementById('cust-name').value.trim();
  const phone = document.getElementById('cust-phone').value.trim();
  if (!name) return alert('কাস্টমারের নাম দিন!');
  db.customers.push({ id: Date.now(), name, phone, due: 0 });
  saveDB();
  renderCustomers();
  document.getElementById('cust-name').value = '';
  document.getElementById('cust-phone').value = '';
}

function renderCustomers() {
  const container = document.getElementById('customer-list');
  const select = document.getElementById('checkout-customer');
  const prevSelected = select.value;
  select.innerHTML = '<option value="">নগদ কাস্টমার (Cash Sale)</option>';

  if (db.customers.length === 0) {
    container.innerHTML = '<div class="card"><p class="empty-msg">এখনো কোনো কাস্টমার যোগ করা হয়নি</p></div>';
    return;
  }

  container.innerHTML = db.customers.map(c => {
    select.innerHTML += `<option value="${c.id}">${escapeHtml(c.name)} (বাকি: ৳${c.due})</option>`;
    const msg = `আসসালামু আলাইকুম ${c.name}, ${db.shop.name}-এ আপনার বর্তমান বকেয়া ৳${c.due}। অনুগ্রহ করে সুবিধামতো পরিশোধ করবেন। ধন্যবাদ।`;
    const waPhone = formatWhatsAppPhone(c.phone);
    const waAction = waPhone
      ? `<a class="mini-btn" style="background:#16a34a;text-decoration:none;" href="https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener noreferrer">তাগাদা</a>`
      : '';
    return `<div class="list-item">
      <div>
        <strong>${escapeHtml(c.name)}</strong>
        <div style="font-size:0.85rem;color:#d97706;">বাকি: <span class="sensitive-data">৳ ${c.due}</span></div>
      </div>
      <div class="list-actions">
        <button type="button" class="mini-btn" style="background:#059669;" onclick="payDue(${c.id})">জমা</button>
        ${waAction}
      </div>
    </div>`;
  }).join('');

  if (prevSelected) select.value = prevSelected;
}

function payDue(custId) {
  const cust = db.customers.find(c => c.id === custId);
  if (!cust) return;
  if (cust.due <= 0) return alert('এই কাস্টমারের কোনো বকেয়া নেই!');
  const raw = prompt('কত টাকা জমা দিল?');
  if (raw === null) return;
  const amount = parseFloat(raw);
  if (!amount || amount <= 0) return alert('সঠিক টাকার পরিমাণ দিন!');
  if (amount > cust.due) return alert('বকেয়ার চেয়ে বেশি টাকা জমা দেওয়া যাবে না!');

  cust.due = Math.max(0, cust.due - amount);
  db.sales.push({
    id: Date.now(),
    date: new Date().toISOString(),
    items: [{ name: `বাকি আদায় (${cust.name})`, sell: amount, buy: amount, qty: 1 }],
    total: amount,
    profit: 0,
    type: 'cash',
    isDuePayment: true
  });
  saveDB();
  renderCustomers();
}

// ৮. ক্যামেরা বারকোড স্ক্যানার
async function stopBarcodeScanner() {
  if (html5QrCode && isScanning) {
    try {
      await html5QrCode.stop();
      html5QrCode.clear();
    } catch {
      // ignore stop errors when camera was not active
    }
  }
  isScanning = false;
  html5QrCode = null;
  document.getElementById('scanner-wrapper-pos').classList.add('hidden');
  document.getElementById('scanner-wrapper-stock').classList.add('hidden');
}

async function startBarcodeScanner(mode) {
  if (typeof Html5Qrcode === 'undefined') {
    alert('অফলাইন বা নেটওয়ার্ক সমস্যার কারণে ক্যামেরা স্ক্যানার লোড হয়নি। অনুগ্রহ করে একবার ইন্টারনেটে যুক্ত হয়ে রিলোড করুন।');
    return;
  }

  await stopBarcodeScanner();

  const wrapperId = mode === 'pos' ? 'scanner-wrapper-pos' : 'scanner-wrapper-stock';
  const boxId = mode === 'pos' ? 'scanner-container-pos' : 'scanner-container-stock';
  const wrapper = document.getElementById(wrapperId);
  wrapper.classList.remove('hidden');

  try {
    html5QrCode = new Html5Qrcode(boxId);
    isScanning = true;
    await html5QrCode.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: 220 },
      async (decodedText) => {
        await stopBarcodeScanner();
        if (mode === 'stock') {
          document.getElementById('prod-barcode').value = decodedText;
        } else {
          const found = db.products.find(p => p.barcode === decodedText);
          if (found) addToCart(found.id);
          else alert('এই বারকোডের পণ্য স্টকে পাওয়া যায়নি!');
        }
      }
    );
  } catch {
    isScanning = false;
    html5QrCode = null;
    wrapper.classList.add('hidden');
    alert('ক্যামেরা চালু করা যায়নি। ক্যামেরার অনুমতি (Permission) পরীক্ষা করুন।');
  }
}

// ৯. খরচ ও ফ্রি ব্যাকআপ
function addExpense() {
  const note = document.getElementById('exp-note').value.trim();
  const amount = parseFloat(document.getElementById('exp-amount').value);
  if (!note || Number.isNaN(amount) || amount <= 0) return alert('খরচের বিবরণ ও সঠিক টাকা দিন!');
  db.expenses.push({ date: getLocalDateStr(), note, amount });
  saveDB();
  document.getElementById('exp-note').value = '';
  document.getElementById('exp-amount').value = '';
  alert('খরচ যুক্ত হয়েছে!');
}

function downloadBackup() {
  const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `HisabKhata_Backup_${getLocalDateStr()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function restoreBackup(event) {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const parsed = JSON.parse(e.target.result);
      if (
        !parsed ||
        !parsed.shop ||
        typeof parsed.shop.name !== 'string' ||
        !Array.isArray(parsed.products) ||
        !Array.isArray(parsed.customers) ||
        !Array.isArray(parsed.sales) ||
        !Array.isArray(parsed.expenses)
      ) {
        alert('সঠিক হিসাবখাতা প্রো ব্যাকআপ ফাইল নয়!');
        return;
      }
      if (db.shop && !confirm('বর্তমান সব ডেটা মুছে ব্যাকআপ ডেটা রিস্টোর করতে চান?')) {
        return;
      }
      db = parsed;
      saveDB();
      location.reload();
    } catch {
      alert('ব্যাকআপ ফাইলটি পড়া যায়নি বা ক্ষতিগ্রস্ত!');
    }
  };
  reader.readAsText(file);
}

// ট্যাব পরিবর্তন
function switchTab(tabName, btn) {
  stopBarcodeScanner();
  document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.getElementById(`tab-${tabName}`).classList.add('active');
  if (btn) btn.classList.add('active');
}
