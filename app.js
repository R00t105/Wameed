// Public storefront logic.
let products = [];
let allProducts = [];
let whatsappNumber = '201080908274';
let selectedShapes = new Set();
let supabaseClient = null;
const DEFAULT_EMPTY_TEXT = 'مفيش مرايات مطابقة لبحثك دلوقتي، جرّب كلمة تانية.';
const HOME_LIMIT = 3;
// The products page (products.html) shows everything with search + filters;
// the homepage shows only the first few, with a button to the products page.
const isProductsPage = /(^|\/)products(\.html)?$/.test(location.pathname) || !!document.getElementById('search');

const fmt = (n) => Number(n).toLocaleString('ar-EG') + ' جنيه';

function getSupabase() {
  if (supabaseClient) return supabaseClient;
  const cfg = window.SUPABASE_CONFIG || {};
  const url = String(cfg.url || '');
  const key = String(cfg.anonKey || '');
  if (!url || !key || url.includes('YOUR_PROJECT_REF') || key.includes('YOUR_ANON')) {
    console.error('Supabase is not configured: SUPABASE_CONFIG is missing or still has placeholder values.');
    return null;
  }
  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    console.error('Supabase library failed to load.');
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
      console.error('Failed to load WhatsApp settings:', error);
    } else if (data && data.value) {
      whatsappNumber = String(data.value).replace(/\D/g, '');
    }
  }
  document.getElementById('headerWa').href = `https://wa.me/${whatsappNumber}`;
  document.getElementById('footerWa').href = `https://wa.me/${whatsappNumber}`;
  const footerNum = document.getElementById('footerWaNumber');
  if (footerNum) footerNum.textContent = '0' + whatsappNumber.replace(/^20/, '');
}

async function loadAllProducts() {
  const client = getSupabase();
  if (!client) { render([]); return; }
  const { data, error } = await client
    .from('products')
    .select('id,name,price,size,shape,frame,description,category,images')
    .order('id', { ascending: true });
  if (error) {
    console.error('Failed to load products:', error);
    document.getElementById('empty').textContent = 'تعذّر تحميل المنتجات حاليًا، حاول مرة أخرى لاحقًا.';
    allProducts = [];
  } else {
    document.getElementById('empty').textContent = DEFAULT_EMPTY_TEXT;
    allProducts = (data || []).map((p) => ({ ...p, price: Number(p.price), images: Array.isArray(p.images) ? p.images : [] }));
  }
  loadProducts();
}

function loadProducts() {
  const searchEl = document.getElementById('search');
  const search = searchEl ? searchEl.value.trim().toLowerCase() : '';
  let list = allProducts.slice();
  if (selectedShapes.size) {
    list = list.filter((p) => selectedShapes.has(p.shape || p.category));
  }
  if (search) {
    list = list.filter((p) =>
      [p.name, p.description, p.size, p.shape, p.frame, p.category]
        .join(' ').toLowerCase().includes(search));
  }
  if (!isProductsPage) list = list.slice(0, HOME_LIMIT);
  products = list;
  render(list);
}

function render(list) {
  const grid = document.getElementById('grid');
  const stat = document.getElementById('statCount');
  if (stat) stat.textContent = allProducts.length || list.length;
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

function buildShapeFilter() {
  const panel = document.getElementById('filterPanel');
  const btn = document.getElementById('filterBtn');
  if (!panel || !btn) return;
  const shapes = [...new Set(allProducts.map((p) => p.shape || p.category).filter(Boolean))];
  const wanted = new URLSearchParams(location.search).get('cat') || '';
  if (wanted && shapes.includes(wanted)) selectedShapes.add(wanted);
  panel.innerHTML = '<button type="button" class="filter-clear" id="filterClear">الكل</button>' +
    shapes.map((s) => `<label><input type="checkbox" value="${escapeHtml(s)}"${selectedShapes.has(s) ? ' checked' : ''}> ${escapeHtml(s)}</label>`).join('');
  const updateLabel = () => {
    const sel = [...selectedShapes];
    btn.textContent = sel.length === 0 ? 'الشكل: الكل ▾'
      : (sel.length <= 2 ? `الشكل: ${sel.join('، ')} ▾` : `الشكل: ${sel.length} أشكال مختارة ▾`);
  };
  updateLabel();
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = panel.hidden;
    panel.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#filterDropdown')) { panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); }
  });
  panel.querySelectorAll('input[type=checkbox]').forEach((cb) => cb.addEventListener('change', () => {
    if (cb.checked) selectedShapes.add(cb.value); else selectedShapes.delete(cb.value);
    updateLabel();
    loadProducts();
  }));
  document.getElementById('filterClear').addEventListener('click', () => {
    selectedShapes.clear();
    panel.querySelectorAll('input[type=checkbox]').forEach((cb) => { cb.checked = false; });
    updateLabel();
    loadProducts();
  });
  if (selectedShapes.size) loadProducts();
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
      'طلب جديد من wameed 🪞',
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
const searchEl = document.getElementById('search');
if (searchEl) searchEl.addEventListener('input', () => loadProducts());

(async () => {
  await loadSettings();
  await loadAllProducts();
  buildShapeFilter();
})();
