// Public storefront logic — Supabase version (no server of our own).
// Reads products + WhatsApp number from Supabase with the anon key.
// Writes are blocked for visitors by Row Level Security: only the admin
// account listed in the `admins` table can insert / update / delete.
let products = [];
let allProducts = [];
let whatsappNumber = '201028950440';
let activeCategory = '';
let supabaseClient = null;

const fmt = (n) => Number(n).toLocaleString('ar-EG') + ' جنيه';

function showSetupNotice(message) {
  const el = document.getElementById('setupNotice');
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
}

function getSupabase() {
  if (supabaseClient) return supabaseClient;
  const cfg = window.SUPABASE_CONFIG || {};
  const url = String(cfg.url || '');
  const key = String(cfg.anonKey || '');
  if (!url || !key || url.includes('YOUR_PROJECT_REF') || key.includes('YOUR_ANON')) {
    showSetupNotice('الموقع لسه متربطش بـ Supabase: املا SUPABASE_URL و SUPABASE_ANON_KEY في ملف config.js زي ما هو مشروح في README، وبعدين اعمل redeploy.');
    return null;
  }
  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    showSetupNotice('مكتبة Supabase متحملتش، اتأكد إن عندك اتصال بالإنترنت وحدّث الصفحة.');
    return null;
  }
  supabaseClient = window.supabase.createClient(url, key);
  return supabaseClient;
}

async function loadSettings() {
  const client = getSupabase();
  if (client) {
    const { data, error } = await client
      .from('settings')
      .select('value')
      .eq('key', 'whatsapp_number')
      .maybeSingle();
    if (error) {
      showSetupNotice('مش قادر أقرا إعدادات واتساب من Supabase: ' + error.message + ' — اتأكد إنك نفذت ملف supabase.sql في الـ SQL Editor.');
    } else if (data && data.value) {
      whatsappNumber = String(data.value).replace(/\D/g, '');
    }
  }
  document.getElementById('headerWa').href = `https://wa.me/${whatsappNumber}`;
  document.getElementById('headerWa').textContent = 'واتساب: 0' + whatsappNumber.replace(/^20/, '');
  document.getElementById('footerWa').href = `https://wa.me/${whatsappNumber}`;
  document.getElementById('footerWa').textContent = '0' + whatsappNumber.replace(/^20/, '');
}

async function loadAllProducts() {
  const client = getSupabase();
  if (!client) { render([]); return; }
  const { data, error } = await client
    .from('products')
    .select('id,name,price,size,shape,frame,description,category,images')
    .order('id', { ascending: true });
  if (error) {
    showSetupNotice('مش قادر أقرا المنتجات من Supabase: ' + error.message + ' — اتأكد إنك نفذت ملف supabase.sql، وإن جدول products موجود والـ RLS بتسمح بالقراءة للعامة.');
    allProducts = [];
  } else {
    allProducts = (data || []).map((p) => ({ ...p, price: Number(p.price), images: Array.isArray(p.images) ? p.images : [] }));
  }
  loadProducts();
}

function loadProducts() {
  const search = document.getElementById('search').value.trim().toLowerCase();
  let list = allProducts.slice();
  if (activeCategory) list = list.filter((p) => p.category === activeCategory);
  if (search) {
    list = list.filter((p) =>
      [p.name, p.description, p.size, p.shape, p.frame, p.category]
        .join(' ').toLowerCase().includes(search));
  }
  products = list;
  render(list);
}

function render(list) {
  const grid = document.getElementById('grid');
  document.getElementById('statCount').textContent = allProducts.length || list.length;
  document.getElementById('empty').hidden = list.length > 0;
  grid.innerHTML = list.map((p) => `
    <article class="card" data-id="${p.id}" tabindex="0">
      <img src="${escapeHtml(p.images[0] || '')}" alt="${escapeHtml(p.name)}" loading="lazy"
           onerror="this.src='https://placehold.co/800x600?text=Mirror'">
      <div class="card-body">
        <span class="badge">${escapeHtml(p.category)}</span>
        <h3>${escapeHtml(p.name)}</h3>
        <p class="size">📏 ${escapeHtml(p.size)} · ${escapeHtml(p.shape)}</p>
        <p class="desc">${escapeHtml(p.description)}</p>
        <p class="price">${fmt(p.price)}</p>
      </div>
    </article>`).join('');
  grid.querySelectorAll('.card').forEach((c) => {
    c.addEventListener('click', () => openProduct(Number(c.dataset.id)));
    c.addEventListener('keydown', (e) => { if (e.key === 'Enter') openProduct(Number(c.dataset.id)); });
  });
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function loadCategories() {
  const cats = [...new Set(allProducts.map((p) => p.category).filter(Boolean))];
  const chips = document.getElementById('chips');
  chips.innerHTML = '<button class="chip active" data-cat="">الكل</button>' +
    cats.map((c) => `<button class="chip" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('');
  chips.querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () => {
    chips.querySelectorAll('.chip').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    activeCategory = b.dataset.cat;
    loadProducts();
  }));
}

function openProduct(id) {
  const p = allProducts.find((x) => x.id === id);
  if (!p) return;
  const modal = document.getElementById('modal');
  const body = document.getElementById('modalBody');
  const images = p.images.length ? p.images : ['https://placehold.co/800x600?text=Mirror'];
  body.innerHTML = `
    <div class="gallery"><img id="mainImg" src="${escapeHtml(images[0])}" alt="${escapeHtml(p.name)}"></div>
    <div class="thumbs">${images.map((src, i) => `<img src="${escapeHtml(src)}" data-i="${i}" class="${i === 0 ? 'active' : ''}" alt="صورة ${i + 1}">`).join('')}</div>
    <h2>${escapeHtml(p.name)}</h2>
    <p class="price">${fmt(p.price)}</p>
    <div class="specs">
      <div><small>المقاس</small><strong>${escapeHtml(p.size)}</strong></div>
      <div><small>الشكل</small><strong>${escapeHtml(p.shape)}</strong></div>
      <div><small>الإطار</small><strong>${escapeHtml(p.frame)}</strong></div>
      <div><small>التصنيف</small><strong>${escapeHtml(p.category)}</strong></div>
    </div>
    <p>${escapeHtml(p.description)}</p>
    <hr>
    <h3>اطلب المراية دي</h3>
    <form id="orderForm">
      <label>الاسم <input name="name" required placeholder="اسمك بالكامل"></label>
      <label>الموبايل <input name="mobile" required inputmode="tel" placeholder="01xxxxxxxxx" pattern="[0-9+ ]{9,15}"></label>
      <label>المحافظة <input name="governorate" required placeholder="مثال: القاهرة"></label>
      <label>العنوان <textarea name="address" required rows="2" placeholder="الشارع، رقم العمارة، الدور"></textarea></label>
      <label>الكمية</label>
      <div class="qty-row">
        <button type="button" id="qtyMinus">−</button>
        <strong id="qtyVal">1</strong>
        <button type="button" id="qtyPlus">+</button>
      </div>
      <p class="total-line">الإجمالي: <span id="totalVal">${fmt(p.price)}</span></p>
      <button class="submit-wa" type="submit">إرسال الطلب على واتساب 💬</button>
    </form>`;
  modal.hidden = false;

  let qty = 1;
  const updateTotal = () => {
    document.getElementById('qtyVal').textContent = qty;
    document.getElementById('totalVal').textContent = fmt(p.price * qty);
  };
  document.getElementById('qtyMinus').onclick = () => { if (qty > 1) qty--; updateTotal(); };
  document.getElementById('qtyPlus').onclick = () => { qty++; updateTotal(); };
  body.querySelectorAll('.thumbs img').forEach((t) => t.addEventListener('click', () => {
    document.getElementById('mainImg').src = t.src;
    body.querySelectorAll('.thumbs img').forEach((x) => x.classList.remove('active'));
    t.classList.add('active');
  }));
  document.getElementById('orderForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const total = p.price * qty;
    const lines = [
      'طلب جديد من موقع المرايات 🪞',
      `المنتج: ${p.name}`,
      `المقاس: ${p.size}`,
      `الشكل: ${p.shape} — الإطار: ${p.frame}`,
      `الكمية: ${qty}`,
      `السعر: ${fmt(p.price)} — الإجمالي: ${fmt(total)}`,
      `الاسم: ${f.get('name')}`,
      `الموبايل: ${f.get('mobile')}`,
      `المحافظة: ${f.get('governorate')}`,
      `العنوان: ${f.get('address')}`,
    ];
    const url = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(lines.join('\n'))}`;
    window.open(url, '_blank', 'noopener');
  });
}

document.getElementById('modalClose').addEventListener('click', () => { document.getElementById('modal').hidden = true; });
document.getElementById('modal').addEventListener('click', (e) => { if (e.target.id === 'modal') e.target.hidden = true; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') document.getElementById('modal').hidden = true; });
document.getElementById('search').addEventListener('input', () => loadProducts());
document.querySelectorAll('[data-category-link]').forEach((a) => a.addEventListener('click', () => {
  activeCategory = a.dataset.categoryLink;
  loadProducts();
}));

(async () => {
  await loadSettings();
  await loadAllProducts();
  loadCategories();
})();
