// Admin dashboard — Supabase version.
// Login: Supabase Auth (email + password, created in the Supabase dashboard).
// Authorisation: the signed-in user must have a row in the public `admins`
// table; Row Level Security enforces the same check on every write, so a
// visitor can never write even if they call Supabase directly.
// Session is kept by the Supabase client (localStorage), not by our own token.
let supabaseClient = null;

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
    showSetupNotice('اللوحة لسه متربطتش بـ Supabase: املا SUPABASE_URL و SUPABASE_ANON_KEY في ملف config.js زي ما هو مشروح في README، وبعدين اعمل redeploy.');
    return null;
  }
  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    showSetupNotice('مكتبة Supabase متحملتش، اتأكد إن عندك اتصال بالإنترنت وحدّث الصفحة.');
    return null;
  }
  supabaseClient = window.supabase.createClient(url, key);
  return supabaseClient;
}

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
  if (error) throw new Error('مش قادر أتحقق إن الحساب ده أدمن: ' + error.message);
  if (!data) throw new Error('الحساب ده مسجّل دخول بس مش أدمن. نفّذ ملف admin-setup.sql بالإيميل بتاعك في الـ SQL Editor، وبعدين جرّب تاني.');
}

document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const err = document.getElementById('loginError');
  err.hidden = true;
  try {
    const client = getSupabase();
    if (!client) throw new Error('Supabase مش متربط، شوف التنبيه فوق.');
    const { data, error } = await client.auth.signInWithPassword({
      email: String(f.get('email')).trim(),
      password: String(f.get('password')),
    });
    if (error) throw new Error('بيانات الدخول غلط، أو الحساب لسه متعملش في Supabase.');
    if (!data.user) throw new Error('بيانات الدخول غلط.');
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

async function loadSettings() {
  const client = getSupabase();
  const { data, error } = await client
    .from('settings')
    .select('value')
    .eq('key', 'whatsapp_number')
    .maybeSingle();
  if (error) throw new Error(error.message);
  document.querySelector('#settingsForm [name=whatsapp_number]').value = (data && data.value) || '';
}

document.getElementById('settingsForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const msg = document.getElementById('settingsMsg');
  try {
    const client = getSupabase();
    const number = String(f.get('whatsapp_number') || '').replace(/\D/g, '');
    if (number.length < 10 || number.length > 15) throw new Error('الرقم لازم يكون 10–15 رقم بالكود الدولي، مثال: 201028950440');
    const { error } = await client
      .from('settings')
      .upsert({ key: 'whatsapp_number', value: number }, { onConflict: 'key' });
    if (error) throw new Error(error.message);
    msg.textContent = 'تم الحفظ: ' + number;
  } catch (ex) { msg.textContent = ex.message; }
});

let editingId = null;

async function loadProducts() {
  const client = getSupabase();
  const { data, error } = await client
    .from('products')
    .select('id,name,price,size,shape,frame,description,category,images')
    .order('id', { ascending: true });
  if (error) throw new Error(error.message);
  const list = (data || []).map((p) => ({ ...p, price: Number(p.price), images: Array.isArray(p.images) ? p.images : [] }));
  document.getElementById('count').textContent = list.length;
  document.getElementById('list').innerHTML = list.map((p) => `
    <div class="item">
      <img src="${escapeHtml(p.images[0] || '')}" alt="" onerror="this.src='https://placehold.co/200x140?text=Mirror'">
      <div class="info"><h3>${escapeHtml(p.name)}</h3><p>${escapeHtml(p.size)} · ${escapeHtml(p.price)} جنيه · ${escapeHtml(p.category)}</p></div>
      <div class="actions">
        <button data-edit="${p.id}">تعديل</button>
        <button class="del" data-del="${p.id}">مسح</button>
      </div>
    </div>`).join('');
  document.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => startEdit(Number(b.dataset.edit)));
  document.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
    if (!confirm('متأكد إنك عاوز تمسح المنتج ده؟')) return;
    const { error: delError } = await client.from('products').delete().eq('id', Number(b.dataset.del));
    if (delError) { alert(delError.message); return; }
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
  if (error || !p) { alert(error ? error.message : 'المنتج مش موجود'); return; }
  editingId = id;
  const f = document.getElementById('productForm');
  f.name.value = p.name; f.price.value = p.price; f.size.value = p.size;
  f.shape.value = p.shape || ''; f.frame.value = p.frame || ''; f.category.value = p.category || '';
  f.description.value = p.description || ''; f.images.value = (Array.isArray(p.images) ? p.images : []).join('\n');
  document.getElementById('formTitle').textContent = 'تعديل: ' + p.name;
  document.getElementById('saveBtn').textContent = 'حفظ التعديلات';
  document.getElementById('cancelEdit').hidden = false;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

document.getElementById('cancelEdit').addEventListener('click', () => {
  editingId = null;
  document.getElementById('productForm').reset();
  document.getElementById('uploadMsg').textContent = '';
  document.getElementById('formTitle').textContent = 'إضافة مراية جديدة';
  document.getElementById('saveBtn').textContent = 'إضافة المنتج';
  document.getElementById('cancelEdit').hidden = true;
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
  if (error) throw new Error('فشل رفع الصورة: ' + error.message + ' — اتأكد إن bucket اسمه product-images موجود و public، وإن سياسات الـ Storage اتنفذت من supabase.sql.');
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
    let images = String(f.get('images') || '').split('\n').map((s) => s.trim()).filter(Boolean);
    const file = document.getElementById('imageFile').files[0];
    if (file) {
      msg.textContent = 'جارِ رفع الصورة…';
      const url = await uploadImage(client, file);
      images.unshift(url);
      msg.textContent = 'تم رفع الصورة.';
    }
    const name = String(f.get('name') || '').trim();
    const price = Number(f.get('price'));
    const size = String(f.get('size') || '').trim();
    if (!name) throw new Error('الاسم مطلوب.');
    if (!(price > 0)) throw new Error('السعر لازم يكون رقم أكبر من صفر.');
    if (!size) throw new Error('المقاس مطلوب.');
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
    if (error) throw new Error(error.message);
    document.getElementById('cancelEdit').click();
    await loadProducts();
  } catch (ex) {
    msg.textContent = ex.message;
  }
});

async function loadAll() { await loadSettings(); await loadProducts(); }

// On load: if a Supabase session exists and the user is an admin, open the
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
