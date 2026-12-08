// Admin dashboard.
let supabaseClient = null;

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

// Dark mode toggle, remembered on this device (shared with the storefront).
const themeBtn = document.getElementById('themeBtn');
function applyTheme(dark) {
  document.documentElement.classList.toggle('dark', dark);
  themeBtn.setAttribute('aria-label', dark ? 'الوضع النهاري' : 'الوضع الليلي');
  try { localStorage.setItem('wameed-theme', dark ? 'dark' : 'light'); } catch (e) { /* private mode */ }
}
applyTheme(document.documentElement.classList.contains('dark'));
themeBtn.addEventListener('click', () => applyTheme(!document.documentElement.classList.contains('dark')));

// Tabs: products / delivery rates / WhatsApp number.
document.querySelectorAll('.tab').forEach((tab) => tab.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach((t) => {
    const active = t === tab;
    t.classList.toggle('active', active);
    t.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.panel').forEach((p) => { p.hidden = p.id !== 'panel-' + tab.dataset.tab; });
}));

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function showLogin() {
  document.getElementById('loginBox').hidden = false;
  document.getElementById('dash').hidden = true;
}
function showDash(email) {
  document.getElementById('loginBox').hidden = true;
  document.getElementById('dash').hidden = false;
  document.getElementById('adminEmail').textContent = email;
}

async function requireAdmin(client, user) {
  const { data, error } = await client
    .from('admins')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle();
  if (error) {
    console.error('Failed to check admin status:', error);
    throw new Error('تعذّر التحقق من صلاحيات الحساب، حاول مرة أخرى لاحقًا.');
  }
  if (!data) {
    console.error('Signed-in user has no row in the admins table.');
    throw new Error('هذا الحساب غير مصرّح له بإدارة المتجر.');
  }
}

document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const err = document.getElementById('loginError');
  err.hidden = true;
  try {
    const client = getSupabase();
    if (!client) throw new Error('تعذّر الاتصال بالخدمة، حاول مرة أخرى لاحقًا.');
    const { data, error } = await client.auth.signInWithPassword({
      email: String(f.get('email')).trim(),
      password: String(f.get('password')),
    });
    if (error) throw new Error('بيانات الدخول غير صحيحة.');
    if (!data.user) throw new Error('بيانات الدخول غير صحيحة.');
    await requireAdmin(client, data.user);
    showDash(data.user.email);
    await loadAll();
  } catch (ex) {
    err.textContent = ex.message;
    err.hidden = false;
    const client = getSupabase();
    if (client) await client.auth.signOut().catch(() => {});
  }
});

document.getElementById('logoutBtn').addEventListener('click', async () => {
  const client = getSupabase();
  if (client) await client.auth.signOut().catch(() => {});
  showLogin();
});

const GOVERNORATES = ['القاهرة', 'الجيزة', 'القليوبية', 'الإسكندرية', 'البحيرة', 'مطروح', 'دمياط', 'الدقهلية', 'كفر الشيخ', 'الغربية', 'المنوفية', 'الشرقية', 'بورسعيد', 'الإسماعيلية', 'السويس', 'الفيوم', 'بني سويف', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر', 'أسوان', 'البحر الأحمر', 'الوادي الجديد', 'شمال سيناء', 'جنوب سيناء'];
let deliveryRates = {};

// Delivery editor: one price input per governorate, 300 EGP by default.
function buildRatesEditor() {
  const grid = document.getElementById('ratesGrid');
  if (!grid) return;
  grid.innerHTML = GOVERNORATES.map((g) => {
    const v = deliveryRates[g];
    const val = (typeof v === 'number' && v >= 0) ? v : 300;
    return `<label>${g} <input type="number" min="0" step="1" inputmode="numeric" data-gov="${g}" value="${val}"></label>`;
  }).join('');
}

document.getElementById('ratesSaveBtn').addEventListener('click', async () => {
  const msg = document.getElementById('ratesMsg');
  const rates = {};
  let bad = null;
  document.querySelectorAll('#ratesGrid input[data-gov]').forEach((inp) => {
    const v = Number(inp.value);
    if (inp.value === '' || Number.isNaN(v) || v < 0) { bad = inp.dataset.gov; return; }
    rates[inp.dataset.gov] = v;
  });
  if (bad) { msg.textContent = `سعر التوصيل لمحافظة ${bad} لازم يكون رقم 0 أو أكتر.`; return; }
  try {
    const client = getSupabase();
    const { error } = await client
      .from('settings')
      .upsert({ key: 'delivery_rates', value: JSON.stringify(rates) }, { onConflict: 'key' });
    if (error) {
      console.error('Failed to save delivery rates:', error);
      throw new Error('تعذّر حفظ الأسعار، حاول مرة أخرى.');
    }
    deliveryRates = rates;
    msg.textContent = 'تم حفظ أسعار التوصيل.';
  } catch (ex) { msg.textContent = ex.message; }
});

async function loadSettings() {
  const client = getSupabase();
  const { data, error } = await client
    .from('settings')
    .select('value')
    .eq('key', 'whatsapp_number')
    .maybeSingle();
  if (error) {
    console.error('Failed to load settings:', error);
    throw new Error('تعذّر تحميل الإعدادات، حاول مرة أخرى لاحقًا.');
  }
  document.querySelector('#settingsForm [name=whatsapp_number]').value = (data && data.value) || '';
  const ratesRes = await client
    .from('settings')
    .select('value')
    .eq('key', 'delivery_rates')
    .maybeSingle();
  if (ratesRes.error) {
    console.error('Failed to load delivery rates:', ratesRes.error);
  } else if (ratesRes.data && ratesRes.data.value) {
    try {
      const parsed = JSON.parse(ratesRes.data.value);
      if (parsed && typeof parsed === 'object') deliveryRates = parsed;
    } catch (e) {
      console.error('Failed to parse delivery rates:', e);
    }
  }
  buildRatesEditor();
}

document.getElementById('settingsForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const msg = document.getElementById('settingsMsg');
  try {
    const client = getSupabase();
    const number = String(f.get('whatsapp_number') || '').replace(/\D/g, '');
    if (number.length < 10 || number.length > 15) throw new Error('الرقم لازم يكون 10–15 رقم بالكود الدولي، مثال: 201080908274');
    const { error } = await client
      .from('settings')
      .upsert({ key: 'whatsapp_number', value: number }, { onConflict: 'key' });
    if (error) {
      console.error('Failed to save settings:', error);
      throw new Error('تعذّر حفظ الرقم، حاول مرة أخرى.');
    }
    msg.textContent = 'تم الحفظ: ' + number;
  } catch (ex) { msg.textContent = ex.message; }
});

let editingId = null;
let formImages = [];
let originalSize = '';

// Size is stored as one text column ("120 × 80 سم"), but the form edits
// it as two numbers. Parse the stored text back into length/width when
// editing; sizes that don't match (e.g. "قطر 80 سم") keep their original
// text unless both numbers are filled in.
function parseSize(size) {
  const m = String(size || '').match(/(\d+(?:\.\d+)?)\s*[×xX]\s*(\d+(?:\.\d+)?)/);
  return m ? { length: m[1], width: m[2] } : null;
}
function updateSizePreview() {
  const f = document.getElementById('productForm');
  const length = String(f.length_cm.value || '').trim();
  const width = String(f.width_cm.value || '').trim();
  document.getElementById('sizePreview').textContent =
    (length && width) ? `${length} × ${width} سم` : (originalSize || '—');
}
function renderFormImages() {
  const box = document.getElementById('formImages');
  box.innerHTML = formImages.map((src, i) => `
    <figure class="form-img">
      <img src="${escapeHtml(src)}" alt="" onerror="this.src='https://placehold.co/200x140?text=Mirror'">
      ${i === 0 ? '<figcaption class="cover-badge">الرئيسية</figcaption>' : ''}
      <div class="form-img-actions">
        ${i === 0 ? '' : `<button type="button" data-cover="${i}">خليها الرئيسية</button>`}
        <button type="button" class="del" data-remove="${i}" aria-label="حذف الصورة">✕</button>
      </div>
    </figure>`).join('');
  box.querySelectorAll('[data-cover]').forEach((b) => b.onclick = () => {
    const [src] = formImages.splice(Number(b.dataset.cover), 1);
    formImages.unshift(src);
    renderFormImages();
  });
  box.querySelectorAll('[data-remove]').forEach((b) => b.onclick = () => {
    formImages.splice(Number(b.dataset.remove), 1);
    renderFormImages();
  });
}
function showForm() {
  document.getElementById('formCard').hidden = false;
  document.getElementById('formCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function hideForm() {
  editingId = null;
  originalSize = '';
  formImages = [];
  renderFormImages();
  document.getElementById('productForm').reset();
  document.getElementById('uploadMsg').textContent = '';
  document.getElementById('formTitle').textContent = 'إضافة مراية جديدة';
  document.getElementById('saveBtn').textContent = 'إضافة المنتج';
  updateSizePreview();
  document.getElementById('formCard').hidden = true;
}

document.getElementById('addBtn').addEventListener('click', () => {
  hideForm();
  showForm();
  document.querySelector('#productForm [name=name]').focus();
});
document.getElementById('productForm').length_cm.addEventListener('input', updateSizePreview);
document.getElementById('productForm').width_cm.addEventListener('input', updateSizePreview);

async function loadProducts() {
  const client = getSupabase();
  const { data, error } = await client
    .from('products')
    .select('id,name,price,size,shape,frame,description,category,images')
    .order('id', { ascending: true });
  if (error) {
    console.error('Failed to load products:', error);
    throw new Error('تعذّر تحميل المنتجات، حاول مرة أخرى لاحقًا.');
  }
  const list = (data || []).map((p) => ({ ...p, price: Number(p.price), images: Array.isArray(p.images) ? p.images : [] }));
  document.getElementById('count').textContent = list.length;
  document.getElementById('list').innerHTML = list.map((p) => `
    <div class="item">
      <img src="${escapeHtml(p.images[0] || '')}" alt="" onerror="this.src='https://placehold.co/200x140?text=Mirror'">
      <div class="info"><h3>${escapeHtml(p.name)}</h3><p>${escapeHtml(p.size)} · ${escapeHtml(p.price)} جنيه · ${escapeHtml(p.category)} · ${p.images.length} صورة</p></div>
      <div class="actions">
        <button data-edit="${p.id}">تعديل</button>
        <button class="del" data-del="${p.id}">مسح</button>
      </div>
    </div>`).join('');
  document.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => startEdit(Number(b.dataset.edit)));
  document.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
    if (!confirm('متأكد إنك عاوز تمسح المنتج ده؟')) return;
    const { error: delError } = await client.from('products').delete().eq('id', Number(b.dataset.del));
    if (delError) { console.error('Failed to delete product:', delError); alert('تعذّر حذف المنتج، حاول مرة أخرى.'); return; }
    await loadProducts();
  });
  return list;
}

async function startEdit(id) {
  const client = getSupabase();
  const { data: p, error } = await client
    .from('products')
    .select('*')
    .eq('id', id)
    .single();
  if (error || !p) { console.error('Failed to load product for editing:', error); alert('تعذّر تحميل المنتج، حاول مرة أخرى.'); return; }
  editingId = id;
  originalSize = p.size || '';
  const parsed = parseSize(p.size);
  const f = document.getElementById('productForm');
  f.name.value = p.name; f.price.value = p.price;
  f.length_cm.value = parsed ? parsed.length : '';
  f.width_cm.value = parsed ? parsed.width : '';
  f.shape.value = p.shape || ''; f.frame.value = p.frame || ''; f.category.value = p.category || '';
  f.description.value = p.description || ''; f.images.value = '';
  formImages = Array.isArray(p.images) ? p.images.slice() : [];
  renderFormImages();
  updateSizePreview();
  document.getElementById('formTitle').textContent = 'تعديل: ' + p.name;
  document.getElementById('saveBtn').textContent = 'حفظ التعديلات';
  showForm();
}

document.getElementById('cancelEdit').addEventListener('click', hideForm);

document.getElementById('imageFile').addEventListener('change', async (e) => {
  const client = getSupabase();
  const msg = document.getElementById('uploadMsg');
  const files = Array.from(e.target.files || []);
  if (!files.length) return;
  if (!client) { msg.textContent = 'تعذّر الاتصال بالخدمة، حاول مرة أخرى لاحقًا.'; e.target.value = ''; return; }
  msg.textContent = 'جارِ رفع الصور…';
  try {
    for (const file of files) {
      const url = await uploadImage(client, file);
      if (!formImages.includes(url)) formImages.push(url);
      renderFormImages();
    }
    msg.textContent = `تم رفع ${files.length} صورة.`;
  } catch (ex) {
    msg.textContent = ex.message;
  }
  e.target.value = '';
});

async function uploadImage(client, file) {
  const okTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  if (!okTypes.includes(file.type)) throw new Error('الصورة لازم تكون jpg أو png أو webp أو gif.');
  if (file.size > 5 * 1024 * 1024) throw new Error('الصورة لازم تكون أقل من 5 ميجا.');
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await client.storage.from('product-images').upload(path, file, {
    cacheControl: '3600',
    upsert: false,
    contentType: file.type,
  });
  if (error) {
    console.error('Failed to upload image:', error);
    throw new Error('تعذّر رفع الصورة، حاول مرة أخرى.');
  }
  const { data } = client.storage.from('product-images').getPublicUrl(path);
  return data.publicUrl;
}

document.getElementById('productForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const client = getSupabase();
  const f = new FormData(e.target);
  const msg = document.getElementById('uploadMsg');
  msg.textContent = '';
  try {
    const urlImages = String(f.get('images') || '').split('\n').map((s) => s.trim()).filter(Boolean);
    const images = formImages.slice();
    for (const u of urlImages) if (!images.includes(u)) images.push(u);
    const name = String(f.get('name') || '').trim();
    const price = Number(f.get('price'));
    const lengthRaw = String(f.get('length_cm') || '').trim();
    const widthRaw = String(f.get('width_cm') || '').trim();
    let size = '';
    if (lengthRaw || widthRaw) {
      if (!(Number(lengthRaw) > 0) || !(Number(widthRaw) > 0)) throw new Error('الطول والعرض لازم يكونوا أرقام أكبر من صفر، واملاهم مع بعض.');
      size = `${lengthRaw} × ${widthRaw} سم`;
    } else if (editingId && originalSize) {
      size = originalSize;
    } else {
      throw new Error('المقاس مطلوب: املا الطول والعرض.');
    }
    if (!name) throw new Error('الاسم مطلوب.');
    if (!(price > 0)) throw new Error('السعر لازم يكون رقم أكبر من صفر.');
    const payload = {
      name,
      price,
      size,
      shape: String(f.get('shape') || '').trim(),
      frame: String(f.get('frame') || '').trim(),
      category: String(f.get('category') || 'عام').trim() || 'عام',
      description: String(f.get('description') || '').trim(),
      images,
    };
    let error = null;
    if (editingId) {
      ({ error } = await client.from('products').update(payload).eq('id', editingId));
    } else {
      ({ error } = await client.from('products').insert(payload));
    }
    if (error) {
      console.error('Failed to save product:', error);
      throw new Error('تعذّر حفظ المنتج، حاول مرة أخرى.');
    }
    hideForm();
    await loadProducts();
  } catch (ex) {
    msg.textContent = ex.message;
  }
});

async function loadAll() { await loadSettings(); await loadProducts(); }

// On load: if a session exists and the user is an admin, open the
// dashboard, else show login.
(async () => {
  const client = getSupabase();
  if (!client) return showLogin();
  try {
    const { data } = await client.auth.getSession();
    const user = data && data.session ? data.session.user : null;
    if (!user) return showLogin();
    await requireAdmin(client, user);
    showDash(user.email);
    await loadAll();
  } catch { showLogin(); }
})();
