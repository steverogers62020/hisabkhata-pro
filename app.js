// লোকাল ডেটাবেস স্ট্রাকচার
let db = JSON.parse(localStorage.getItem('hisabkhata_pro_db')) || {
  shop: null,
  products: [],
  customers: [],
  sales: [],
  expenses: []
};

let cart = [];
let isStaffMode = false;
let lastReceiptText = "";
let html5QrCode = null;

function saveDB() {
  localStorage.setItem('hisabkhata_pro_db', JSON.stringify(db));
  updateDashboard();
}

// অ্যাপ লোড চেক
window.onload = () => {
  if (!db.shop) {
    document.getElementById('onboarding-screen').classList.remove('hidden');
  } else {
    initApp();
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('service-worker.js');
  }
};

// ১. অনবোর্ডিং সম্পন্ন করা
function completeOnboarding() {
  const name = document.getElementById('setup-shop-name').value.trim();
  const type = document.getElementById('setup-shop-type').value;
  const mobile = document.getElementById('setup-mobile').value.trim();
  const pin = document.getElementById('setup-pin').value.trim();

  if (!name || pin.length !== 4) {
    alert('দোকানের নাম এবং ৪ ডিজিটের পিন দিন!');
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
  const today = new Date().toISOString().slice(0, 10);
  
  let todaySales = 0, todayProfit = 0, cashSales = 0;
  db.sales.forEach(s => {
    if (s.date.startsWith(today)) {
      todaySales += s.total;
      todayProfit += s.profit;
      if (s.type === 'cash') cashSales += s.total;
    }
  });

  const totalDue = db.customers.reduce((sum, c) => sum + c.due, 0);
  const totalExp = db.expenses.filter(e => e.date === today).reduce((sum, e) => sum + e.amount, 0);

  document.getElementById('dash-sales').innerText = `৳ ${todaySales}`;
  document.getElementById('dash-profit').innerText = `৳ ${todayProfit}`;
  document.getElementById('dash-due').innerText = `৳ ${totalDue}`;
  document.getElementById('dash-cash').innerText = `৳ ${cashSales - totalExp}`;

  // লো-স্টক ও এক্সপায়ারি অ্যালার্ট চেক
  const lowStock = db.products.filter(p => p.qty < 5).length;
  const soonExpiry = db.products.filter(p => {
    if (!p.expiry) return false;
    const diffDays = (new Date(p.expiry) - new Date()) / (1000 * 60 * 60 * 24);
    return diffDays <= 15;
  }).length;

  const banner = document.getElementById('alert-banner');
  if (lowStock > 0 || soonExpiry > 0) {
    banner.classList.remove('hidden');
    banner.innerText = `⚠️ সতর্কতা: ${lowStock}টি পণ্যের স্টক কম এবং ${soonExpiry}টি পণ্যের মেয়াদ ১৫ দিনের মধ্যে শেষ হবে!`;
  } else {
    banner.classList.add('hidden');
  }
}

// ৩. প্রাইভেসি ব্লার ও স্টাফ মোড লক
function togglePrivacyBlur() {
  document.body.classList.toggle('privacy-blur');
}

function toggleStaffMode() {
  if (!isStaffMode) {
    isStaffMode = true;
    document.body.classList.add('staff-mode');
    document.getElementById('role-badge').innerText = '👤 স্টাফ মোড (লাভ লুকানো)';
    alert('স্টাফ মোড চালু হয়েছে। কর্মচারীরা এখন ক্রয়মূল্য বা লাভ দেখতে পারবেন না।');
  } else {
    const enteredPin = prompt('মালিক মোডে ফিরতে ৪ ডিজিটের পিন দিন:');
    if (enteredPin === db.shop.pin) {
      isStaffMode = false;
      document.body.classList.remove('staff-mode');
      document.getElementById('role-badge').innerText = '👑 মালিক মোড';
    } else {
      alert('ভুল পিন দিয়েছেন!');
    }
  }
}

// ৪. স্টক ম্যানেজমেন্ট
function addProduct() {
  const barcode = document.getElementById('prod-barcode').value.trim();
  const name = document.getElementById('prod-name').value.trim();
  const buy = parseFloat(document.getElementById('prod-buy').value) || 0;
  const sell = parseFloat(document.getElementById('prod-sell').value) || 0;
  const qty = parseInt(document.getElementById('prod-qty').value) || 0;
  const expiry = document.getElementById('prod-expiry').value;

  if (!name || sell <= 0) return alert('পণ্যের নাম ও বিক্রয়মূল্য দিন!');
  db.products.push({ id: Date.now(), barcode, name, buy, sell, qty, expiry });
  saveDB();
  renderStock();
  renderPosProducts();
  ['prod-barcode', 'prod-name', 'prod-buy', 'prod-sell', 'prod-qty', 'prod-expiry'].forEach(id => document.getElementById(id).value = '');
}

function renderStock() {
  const container = document.getElementById('stock-list');
  container.innerHTML = db.products.map(p => `
    <div class="list-item">
      <div>
        <strong>${p.name}</strong> ${p.qty < 5 ? '<span style="color:red;">(স্টক কম)</span>' : ''}
        <div style="font-size:0.8rem;color:#666;">বিক্রয়: ৳${p.sell} | মজুদ: ${p.qty}টি ${p.expiry ? '| মেয়াদ: ' + p.expiry : ''}</div>
      </div>
      <span class="owner-only" style="font-size:0.8rem;color:#059669;">ক্রয়: ৳${p.buy}</span>
    </div>
  `).join('');
}

// ৫. POS বিক্রি ও কার্ট
function renderPosProducts() {
  const query = document.getElementById('pos-search').value.toLowerCase();
  const filtered = db.products.filter(p => p.name.toLowerCase().includes(query) || (p.barcode && p.barcode.includes(query)));
  document.getElementById('pos-product-list').innerHTML = filtered.map(p => `
    <div class="prod-tile" onclick="addToCart(${p.id})">
      <strong>${p.name}</strong>
      <div style="font-size:0.85rem;color:#059669;">৳ ${p.sell} <span style="color:#666;">(${p.qty})</span></div>
    </div>
  `).join('');
}

function addToCart(prodId) {
  const prod = db.products.find(p => p.id === prodId);
  if (!prod || prod.qty <= 0) return alert('এই পণ্যটির স্টক শেষ!');
  const existing = cart.find(c => c.id === prodId);
  if (existing) {
    if (existing.qty < prod.qty) existing.qty++;
  } else {
    cart.push({ id: prod.id, name: prod.name, buy: prod.buy, sell: prod.sell, qty: 1 });
  }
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
      <span>${item.name} x ${item.qty}</span>
      <span>৳ ${item.sell * item.qty} <button onclick="cart.splice(${idx},1);renderCart()" style="color:red;border:none;background:none;cursor:pointer;">✖</button></span>
    </div>`;
  }).join('');
  document.getElementById('cart-total').innerText = `৳ ${total}`;
}

function completeSale() {
  if (cart.length === 0) return alert('কার্টে কোনো পণ্য নেই!');
  const custId = document.getElementById('checkout-customer').value;
  const type = document.getElementById('checkout-type').value;

  if (type === 'due' && !custId) return alert('বাকিতে বিক্রির জন্য কাস্টমার সিলেক্ট করুন!');

  let total = 0, profit = 0;
  cart.forEach(item => {
    total += item.sell * item.qty;
    profit += (item.sell - item.buy) * item.qty;
    const prod = db.products.find(p => p.id === item.id);
    if (prod) prod.qty -= item.qty;
  });

  if (type === 'due') {
    const cust = db.customers.find(c => c.id == custId);
    if (cust) cust.due += total;
  }

  const saleRecord = { id: Date.now(), date: new Date().toISOString(), items: [...cart], total, profit, type };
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
  document.getElementById('rec-shop').innerText = db.shop.name;
  document.getElementById('rec-phone').innerText = `মোবাইল: ${db.shop.mobile || 'N/A'}`;
  document.getElementById('rec-date').innerText = `তারিখ: ${new Date().toLocaleString('bn-BD')}`;
  document.getElementById('rec-items').innerHTML = sale.items.map(i => `<div class="cart-item"><span>${i.name} (${i.qty})</span><span>৳${i.sell * i.qty}</span></div>`).join('');
  document.getElementById('rec-total').innerText = `সর্বমোট: ৳ ${sale.total}`;
  document.getElementById('rec-status').innerText = `পেমেন্ট ধরন: ${sale.type === 'cash' ? 'নগদ পরিশোধ' : 'বাকি (খাতায় যুক্ত)'}`;

  lastReceiptText = `*${db.shop.name}*\nতারিখ: ${new Date().toLocaleDateString('bn-BD')}\n` +
    sale.items.map(i => `- ${i.name} x${i.qty} = ৳${i.sell * i.qty}`).join('\n') +
    `\n*সর্বমোট: ৳${sale.total}* (${sale.type === 'cash' ? 'নগদ' : 'বাকি'})\nধন্যবাদ!`;

  document.getElementById('receipt-modal').classList.remove('hidden');
}

function shareReceiptWhatsApp() {
  window.open(`https://wa.me/?text=${encodeURIComponent(lastReceiptText)}`, '_blank');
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
  select.innerHTML = '<option value="">নগদ কাস্টমার (Cash Sale)</option>';

  container.innerHTML = db.customers.map(c => {
    select.innerHTML += `<option value="${c.id}">${c.name} (বাকি: ৳${c.due})</option>`;
    const msg = `আসসালামু আলাইকুম ${c.name}, ${db.shop.name}-এ আপনার বর্তমান বকেয়া ৳${c.due}। অনুগ্রহ করে সুবিধামতো পরিশোধ করবেন। ধন্যবাদ।`;
    return `<div class="list-item">
      <div>
        <strong>${c.name}</strong>
        <div style="font-size:0.85rem;color:#d97706;">বাকি: <span class="sensitive-data">৳ ${c.due}</span></div>
      </div>
      <div>
        <button class="mini-btn" style="background:#059669;" onclick="payDue(${c.id})">জমা</button>
        <a class="mini-btn" style="background:#16a34a;text-decoration:none;" href="https://wa.me/88${c.phone}?text=${encodeURIComponent(msg)}" target="_blank">তাগাদা</a>
      </div>
    </div>`;
  }).join('');
}

function payDue(custId) {
  const amount = parseFloat(prompt('কত টাকা জমা দিল?'));
  if (!amount || amount <= 0) return;
  const cust = db.customers.find(c => c.id === custId);
  if (cust) {
    cust.due = Math.max(0, cust.due - amount);
    db.sales.push({ id: Date.now(), date: new Date().toISOString(), items: [{ name: 'বাকি আদায়', sell: amount, buy: amount, qty: 1 }], total: amount, profit: 0, type: 'cash' });
    saveDB();
    renderCustomers();
  }
}

// ৮. ক্যামেরা বারকোড স্ক্যানার
function startBarcodeScanner(mode) {
  const boxId = mode === 'pos' ? 'scanner-container-pos' : 'scanner-container-stock';
  const box = document.getElementById(boxId);
  if (html5QrCode) {
    try { html5QrCode.stop().catch(() => {}); } catch (e) {}
    html5QrCode = null;
  }
  box.classList.remove('hidden');
  html5QrCode = new Html5Qrcode(boxId);
  html5QrCode.start({ facingMode: "environment" }, { fps: 10, qrbox: 220 }, (decodedText) => {
    try { html5QrCode.stop(); } catch (e) {}
    html5QrCode = null;
    box.classList.add('hidden');
    if (mode === 'stock') {
      document.getElementById('prod-barcode').value = decodedText;
    } else {
      const found = db.products.find(p => p.barcode === decodedText);
      if (found) addToCart(found.id);
      else alert('এই বারকোডের পণ্য স্টকে পাওয়া যায়নি!');
    }
  }).catch(() => { alert('ক্যামেরা চালু করা যায়নি।'); box.classList.add('hidden'); });
}

// ৯. খরচ ও ফ্রি ব্যাকআপ
function addExpense() {
  const note = document.getElementById('exp-note').value.trim();
  const amount = parseFloat(document.getElementById('exp-amount').value);
  if (!note || !amount) return alert('খরচের বিবরণ ও টাকা দিন!');
  db.expenses.push({ date: new Date().toISOString().slice(0, 10), note, amount });
  saveDB();
  document.getElementById('exp-note').value = '';
  document.getElementById('exp-amount').value = '';
  alert('খরচ যুক্ত হয়েছে!');
}

function downloadBackup() {
  const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `HisabKhata_Backup_${new Date().toISOString().slice(0,10)}.json`;
  a.click();
}

function restoreBackup(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    let parsed;
    try {
      parsed = JSON.parse(e.target.result);
    } catch (err) {
      alert('ফাইলটি সঠিক নয়। ভুল বা অসম্পূর্ণ ব্যাকআপ ফাইল!');
      return;
    }
    if (!parsed || !Array.isArray(parsed.products) || !Array.isArray(parsed.customers) || !Array.isArray(parsed.sales)) {
      alert('এই ফাইল হিসাবখাতা প্রো ব্যাকআপ নয়!');
      return;
    }
    parsed.expenses = Array.isArray(parsed.expenses) ? parsed.expenses : [];
    db = parsed;
    saveDB();
    location.reload();
  };
  reader.readAsText(file);
}

// ট্যাব পরিবর্তন
function switchTab(tabName, btn) {
  document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.getElementById(`tab-${tabName}`).classList.add('active');
  btn.classList.add('active');
}