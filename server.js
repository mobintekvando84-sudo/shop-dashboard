require('dotenv').config();
const express = require('express');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const multer = require('multer');
const fs = require('fs');
const session = require('express-session');
const bcrypt = require('bcryptjs');

const app = express();
const port = 3000;

let myCart = [];

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.use(session({
    secret: 'rose_shop_secret_key',
    resave: false,
    saveUninitialized: true
}));

// ==================== حالت تاریک (Dark Mode) ====================
const darkModeHeadInject = `
<style id="dark-mode-style">
    html.dark-mode, html.dark-mode body { background:#121212 !important; color:#e5e7eb !important; }
    html.dark-mode .product-card, html.dark-mode .form-container, html.dark-mode .container,
    html.dark-mode .menu-card, html.dark-mode .product-detail, html.dark-mode .gateway-card,
    html.dark-mode .products-grid > div {
        background:#1e1e24 !important; color:#e5e7eb !important;
        box-shadow:0 5px 15px rgba(0,0,0,0.6) !important; border-color:#374151 !important;
    }
    html.dark-mode table { background:#1e1e24 !important; }
    html.dark-mode th { background:#2a2a33 !important; color:#f9a8d4 !important; border-color:#374151 !important; }
    html.dark-mode td { border-color:#374151 !important; color:#e5e7eb !important; }
    html.dark-mode input, html.dark-mode textarea, html.dark-mode select {
        background:#2a2a33 !important; color:#f3f4f6 !important; border:1px solid #4b5563 !important;
    }
    html.dark-mode input::placeholder, html.dark-mode textarea::placeholder { color:#9ca3af !important; }
    html.dark-mode h1, html.dark-mode h2, html.dark-mode h3, html.dark-mode h4 { color:#f3f4f6; }
    html.dark-mode p, html.dark-mode label, html.dark-mode span { color:inherit; }
    html.dark-mode a { color:#f9a8d4; }
    html.dark-mode .product-card h3 { color:#f3f4f6 !important; }
    html.dark-mode img { opacity:0.95; }
    html.dark-mode .gateway-header { background:#9f1239 !important; }
    html.dark-mode .gateway-body input { background:#2a2a33 !important; }
    #dm-toggle {
        position:fixed; top:10px; right:10px; z-index:99999;
        width:42px; height:42px; border-radius:50%; border:none; cursor:pointer;
        background:#ec4899; color:#fff; font-size:20px; line-height:42px; text-align:center;
        box-shadow:0 2px 8px rgba(0,0,0,0.3); padding:0;
    }
    html.dark-mode #dm-toggle { background:#1f2937; color:#fde68a; }
</style>
<script>
    (function () {
        try {
            if (localStorage.getItem('theme') === 'dark') document.documentElement.classList.add('dark-mode');
        } catch (e) {}
    })();
</script>`;

const darkModeBodyInject = `
<button id="dm-toggle" type="button" title="تغییر حالت نمایش">🌙</button>
<script>
    (function () {
        var btn = document.getElementById('dm-toggle');
        function refresh() {
            var isDark = document.documentElement.classList.contains('dark-mode');
            btn.textContent = isDark ? '☀️' : '🌙';
        }
        btn.addEventListener('click', function () {
            var root = document.documentElement;
            root.classList.toggle('dark-mode');
            try {
                localStorage.setItem('theme', root.classList.contains('dark-mode') ? 'dark' : 'light');
            } catch (e) {}
            refresh();
        });
        refresh();
    })();
</script>`;

// این میان‌افزار به همه پاسخ‌های HTML استایل و دکمه تغییر حالت را اضافه می‌کند
app.use((req, res, next) => {
    const originalSend = res.send;
    res.send = function (body) {
        if (typeof body === 'string' && body.includes('<body')) {
            if (body.includes('</head>')) {
                body = body.replace('</head>', darkModeHeadInject + '</head>');
            } else {
                body = darkModeHeadInject + body;
            }
            if (body.includes('</body>')) {
                body = body.replace('</body>', darkModeBodyInject + '</body>');
            } else {
                body = body + darkModeBodyInject;
            }
        }
        return originalSend.call(this, body);
    };
    next();
});

const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        const dir = path.join(__dirname, 'public', 'uploads');
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        cb(null, dir);
    },
    filename: function (req, file, cb) { cb(null, Date.now() + path.extname(file.originalname)); }
});
const upload = multer({ storage: storage });

const db = new sqlite3.Database(path.join(__dirname, 'shop.db'), (err) => {
    if (err) console.error(err.message);
    console.log('Connected to the Shop database.');
});

db.run(`CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, price INTEGER, description TEXT, image_url TEXT)`);
db.run(`CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, first_name TEXT, last_name TEXT, mobile TEXT, phone TEXT, province TEXT, city TEXT, address TEXT, postal_code TEXT, notes TEXT, total_price INTEGER, cart_items TEXT, order_date DATETIME DEFAULT CURRENT_TIMESTAMP, user_id INTEGER)`);
db.run(`ALTER TABLE orders ADD COLUMN user_id INTEGER`, (err) => { });
db.run(`CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, email TEXT UNIQUE, password TEXT)`);

function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// هدر با نوار جستجو
function getHeader(req) {
    let userMenu = req.session.user
        ? `<div style="display:inline-block; text-align:left; margin-left:15px;"><span style="color:white;">سلام، ${req.session.user.name}</span><br><a href="/my-orders" style="color:white; text-decoration:underline; font-size:13px;">سوابق خرید</a> | <a href="/logout" style="color:white; text-decoration:underline; font-size:13px;">خروج</a></div>`
        : `<a href="/login" style="color:white; text-decoration:underline; margin-left:15px;">ورود / ثبت‌نام</a>`;

    // گرفتن مقدار جستجو از آدرس (اگر وجود داشته باشد)
    const searchQuery = req.query.q || '';

    return `
        <header style="position:relative; padding-bottom: 70px;">
            <h1>🌹 Rose Shop</h1>
            <p>زیبایی شما، تخصص ماست</p>
            <div style="position:absolute; top:20px; left:20px; font-size:14px;">${userMenu}</div>

            <!-- فرم جستجو -->
            <form action="/" method="GET" style="position:absolute; bottom:15px; right:50%; transform:translateX(50%); display:flex; width:80%; max-width:500px; background:white; border-radius:25px; overflow:hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
                <input type="text" name="q" value="${escapeHtml(searchQuery)}" placeholder="جستجوی محصول (مثلا: رژ لب)..." style="flex:1; padding:10px 20px; border:none; outline:none; font-family:inherit; color:#333;">
                <button type="submit" style="background:#ec4899; color:white; border:none; padding:10px 25px; cursor:pointer;">🔍 جستجو</button>
            </form>

            <a href="/cart" class="cart-btn" style="position:absolute; bottom:15px; left:20px;">🛒 سبد خرید (${myCart.length})</a>
        </header>
    `;
}

// ==================== بخش کاربران ====================
app.get('/register', (req, res) => {
    res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>ثبت‌نام</title><link rel="stylesheet" href="/style.css"><style>body{display:flex; justify-content:center; align-items:center; height:100vh;}</style></head><body><div class="form-container" style="width: 350px;"><h2 style="text-align:center; margin-bottom:20px;">ثبت‌نام در Rose Shop</h2><form action="/register" method="POST" style="display:flex; flex-direction:column; gap:15px;"><input type="text" name="name" placeholder="نام و نام خانوادگی" required><input type="email" name="email" placeholder="ایمیل" required><input type="password" name="password" placeholder="رمز عبور" required><button type="submit" class="btn btn-pink">ثبت‌نام</button><p style="text-align:center; font-size:14px;">حساب دارید؟ <a href="/login" style="color:#ec4899;">وارد شوید</a></p></form></div></body></html>`);
});

app.post('/register', (req, res) => {
    const { name, email, password } = req.body;
    bcrypt.hash(password, 10, (err, hash) => {
        if (err) return res.status(500).send('خطا در امنیت رمز');
        db.run(`INSERT INTO users (name, email, password) VALUES (?, ?, ?)`, [name, email, hash], function(err) {
            if (err) return res.send('<body style="text-align:center; margin-top:50px;"><h1 style="color:red;">این ایمیل قبلا ثبت شده است!</h1><a href="/register">تلاش مجدد</a></body>');
            res.redirect('/login');
        });
    });
});

app.get('/login', (req, res) => {
    res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>ورود</title><link rel="stylesheet" href="/style.css"><style>body{display:flex; justify-content:center; align-items:center; height:100vh;}</style></head><body><div class="form-container" style="width: 350px;"><h2 style="text-align:center; margin-bottom:20px;">ورود به Rose Shop</h2><form action="/login" method="POST" style="display:flex; flex-direction:column; gap:15px;"><input type="email" name="email" placeholder="ایمیل" required><input type="password" name="password" placeholder="رمز عبور" required><button type="submit" class="btn btn-pink">ورود</button><p style="text-align:center; font-size:14px;">حساب ندارید؟ <a href="/register" style="color:#ec4899;">ثبت‌نام کنید</a></p></form></div></body></html>`);
});

app.post('/login', (req, res) => {
    const { email, password } = req.body;
    db.get(`SELECT * FROM users WHERE email = ?`, [email], (err, user) => {
        if (err || !user) return res.send('<body style="text-align:center; margin-top:50px;"><h1 style="color:red;">ایمیل یا رمز عبور اشتباه است!</h1><a href="/login">تلاش مجدد</a></body>');
        bcrypt.compare(password, user.password, (err, isMatch) => {
            if (isMatch) { req.session.user = user; res.redirect('/'); }
            else { res.send('<body style="text-align:center; margin-top:50px;"><h1 style="color:red;">ایمیل یا رمز عبور اشتباه است!</h1><a href="/login">تلاش مجدد</a></body>'); }
        });
    });
});

app.get('/logout', (req, res) => { req.session.destroy(); res.redirect('/'); });

app.get('/my-orders', (req, res) => {
    if (!req.session.user) return res.redirect('/login');
    db.all(`SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC`, [req.session.user.id], (err, rows) => {
        if (err) return res.status(500).send('خطا در خواندن سفارشات');
        let ordersHTML = rows.length === 0 ? '<tr><td colspan="4" style="text-align:center; padding:20px;">شما هنوز سفارشی ثبت نکرده‌اید.</td></tr>' : '';
        rows.forEach(o => {
            ordersHTML += `<tr><td>${o.id}</td><td style="font-weight:bold; color:#ec4899;">${escapeHtml(o.total_price)} تومان</td><td>${o.order_date}</td><td>ثبت شده (در حال پردازش)</td></tr>`;
        });
        res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>سوابق خرید</title><link rel="stylesheet" href="/style.css"></head><body style="padding:20px;">${getHeader(req)}<div class="container" style="max-width:800px; margin-top:30px;"><h2 style="text-align:center; margin-bottom:20px;">🧾 سوابق خرید شما
(${req.session.user.name})</h2><table><thead><tr><th>کد سفارش</th><th>مبلغ کل</th><th>تاریخ</th><th>وضعیت</th></tr></thead><tbody>${ordersHTML}</tbody></table><div style="text-align:center; margin-top:20px;"><a href="/" class="btn btn-pink" style="display:inline-block; width:auto; padding:10px 30px;">بازگشت به فروشگاه</a></div></div></body></html>`);
    });
});

// ==================== بخش فروشگاه و جستجو ====================

app.get('/', (req, res) => {
    const searchQuery = req.query.q || '';
    let sql = `SELECT * FROM products`;
    let params = [];

    // اگر کاربر چیزی جستجو کرده بود، کوئری رو تغییر بده
    if (searchQuery) {
        sql += ` WHERE title LIKE ? OR description LIKE ?`;
        params = [`%${searchQuery}%`, `%${searchQuery}%`];
    }

    db.all(sql, params, (err, rows) => {
        if (err) return res.status(500).send('Database error');

        let productsHTML = '';
        if (rows.length === 0) {
            productsHTML = `<h2 style="text-align:center; width:100%; color:red; margin-top:50px;">محصولی با عبارت "${escapeHtml(searchQuery)}" پیدا نشد.</h2>`;
        } else {
            rows.forEach(p => {
                const imageUrl = p.image_url ? escapeHtml(p.image_url) : 'https://placehold.co/250x200/png?text=No+Image';
                productsHTML += `
                    <div class="product-card">
                        <a href="/product/${p.id}" style="text-decoration:none; color:inherit;">
                            <img src="${imageUrl}" alt="${escapeHtml(p.title)}">
                            <h3>${escapeHtml(p.title)}</h3>
                        </a>
                        <p class="price">${escapeHtml(p.price)} تومان</p>
                        <button onclick="addToCart(${p.id})" class="btn btn-pink">افزودن به سبد خرید</button>
                    </div>
                `;
            });
        }
        res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>Rose Shop</title><link rel="stylesheet" href="/style.css"></head><body>${getHeader(req)}<div class="products-grid">${productsHTML}</div><script>function addToCart(productId) { fetch('/api/cart', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ productId: productId }) }).then(response => response.json()).then(data => { if(data.success) { alert('محصول با موفقیت به سبد خرید اضافه شد! 🛒'); location.reload(); } }); }</script></body></html>`);
    });
});

app.get('/product/:id', (req, res) => {
    db.get(`SELECT * FROM products WHERE id = ?`, [req.params.id], (err, product) => {
        if (err || !product) return res.status(404).send('محصول پیدا نشد!');
        const imageUrl = product.image_url ? escapeHtml(product.image_url) : 'https://placehold.co/400x300/png?text=No+Image';
        res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>${escapeHtml(product.title)}</title><link rel="stylesheet" href="/style.css"><style>.product-detail { display: flex; gap: 40px; background: white; padding: 30px; border-radius: 15px; max-width: 900px; margin: 30px auto; box-shadow: 0 5px 15px rgba(0,0,0,0.05); } .product-image { flex: 1; } .product-image img { width: 100%; border-radius: 10px; object-fit: cover; } .product-info { flex: 1; display: flex; flex-direction: column; justify-content: center; } @media (max-width: 768px) { .product-detail { flex-direction: column; } }</style></head><body>${getHeader(req)}<div class="product-detail"><div class="product-image"><img src="${imageUrl}" alt="${escapeHtml(product.title)}"></div><div class="product-info"><h1 style="color:#be185d; margin-bottom: 15px;">${escapeHtml(product.title)}</h1><p style="font-size: 24px; font-weight: bold; color: #4a5568; margin-bottom: 20px;">${escapeHtml(product.price)} تومان</p><p style="color: gray; line-height: 1.6; margin-bottom: 30px;">${escapeHtml(product.description) || 'توضیحات برای این محصول ثبت نشده است.'}</p><button onclick="addToCart(${product.id})" class="btn btn-pink" style="font-size: 18px; padding: 15px;">🛒 افزودن به سبد
خرید</button></div></div><script>function addToCart(productId) { fetch('/api/cart', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ productId: productId }) }).then(response => response.json()).then(data => { if(data.success) { alert('محصول با موفقیت به سبد خرید اضافه شد! 🛒'); location.reload(); } }); }</script></body></html>`);
    });
});

app.post('/api/cart', (req, res) => { myCart.push(req.body.productId); res.json({ success: true }); });
app.get('/remove-from-cart/:id', (req, res) => { const index = myCart.indexOf(parseInt(req.params.id)); if (index > -1) myCart.splice(index, 1); res.redirect('/cart'); });

app.get('/cart', (req, res) => {
    if (myCart.length === 0) return res.send(`<body style="text-align:center; padding-top:50px;">${getHeader(req)}<h2>سبد خرید شما خالی است! 🛒</h2><a href="/" class="btn btn-pink" style="max-width:200px; display:inline-block;">بازگشت به فروشگاه</a></body>`);
    const placeholders = myCart.map(() => '?').join(',');
    db.all(`SELECT * FROM products WHERE id IN (${placeholders})`, myCart, (err, rows) => {
        if (err) return res.status(500).send('Database error');
        let cartHTML = '', totalPrice = 0;
        rows.forEach(p => { totalPrice += p.price; cartHTML += `<tr><td><a href="/remove-from-cart/${p.id}" class="btn btn-red" style="padding:5px 10px; font-size:14px; width:auto;">حذف</a></td><td>1</td><td><div style="display:flex; align-items:center; gap:15px;"><img src="${p.image_url || 'https://placehold.co/100x100'}" style="width:60px; height:60px; object-fit:cover; border-radius:5px;"><div><strong style="color:#be185d;">${escapeHtml(p.title)}</strong><br><span style="font-size:14px; color:gray;">${escapeHtml(p.price)} تومان</span></div></div></td></tr>`; });
        res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>سبد خرید</title><link rel="stylesheet" href="/style.css"></head><body>${getHeader(req)}<div class="container"><h2 style="text-align:center; margin-bottom:20px;">محصولات سبد خرید شما</h2><table><thead><tr><th>حذف</th><th>تعداد</th><th>مشخصات محصول</th></tr></thead><tbody>${cartHTML}</tbody></table><div style="text-align:left; margin-top:20px; border-top:2px solid #eee; padding-top:20px;"><h3 style="margin-bottom:15px;">مبلغ کل: <span style="color:#ec4899;">${totalPrice} تومان</span></h3><a href="/checkout" class="btn btn-green" style="display:inline-block; width:auto; padding:12px 30px;">ادامه فرآیند خرید</a></div></div></body></html>`);
    });
});

app.get('/checkout', (req, res) => {
    if (myCart.length === 0) return res.redirect('/');
    res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>تسویه حساب</title><link rel="stylesheet" href="/style.css"></head><body>${getHeader(req)}<div class="form-container"><h2 style="text-align:center; margin-bottom:20px;">تکمیل اطلاعات خرید</h2><form action="/payment" method="POST"><div class="form-row"><div class="form-col"><label>نام *</label><input type="text" name="first_name" required></div><div class="form-col"><label>نام خانوادگی *</label><input type="text" name="last_name" required></div></div><div class="form-row"><div class="form-col"><label>موبایل *</label><input type="text" name="mobile" placeholder="09..." required></div><div class="form-col"><label>تلفن ثابت (اختیاری)</label><input type="text" name="phone"></div></div><div class="form-row"><div class="form-col"><label>استان *</label><input type="text" name="province" placeholder="مثلا: تهران" required></div><div class="form-col"><label>شهر *</label><input type="text" name="city" required></div></div><div class="form-row"><div class="form-col"><label>آدرس دقیق پستی *</label><textarea name="address" rows="3" required></textarea></div></div><div class="form-row"><div class="form-col"><label>کد پستی *</label><input type="text" name="postal_code" required></div><div class="form-col"><label>پیام شما (اختیاری)</label><textarea name="notes" rows="1"></textarea></div></div><button type="submit" class="btn btn-green" style="margin-top:20px;">انتقال به
درگاه پرداخت</button></form></div></body></html>`);
});

app.post('/payment', (req, res) => {
    const { first_name, last_name, mobile, phone, province, city, address, postal_code, notes } = req.body;
    const placeholders = myCart.map(() => '?').join(',');
    db.all(`SELECT price FROM products WHERE id IN (${placeholders})`, myCart, (err, rows) => {
        if (err) return res.status(500).send('خطا در محاسبه');
        let totalPrice = rows.reduce((sum, row) => sum + row.price, 0);
        res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>درگاه پرداخت</title><link rel="stylesheet" href="/style.css"><style>.gateway-card { background: white; max-width: 400px; margin: 50px auto; border-radius: 15px; box-shadow: 0 10px 20px rgba(0,0,0,0.1); overflow: hidden; } .gateway-header { background: #e11d48; color: white; padding: 20px; text-align: center; } .gateway-body { padding: 20px; } .gateway-body input { margin-bottom: 15px; text-align: left; direction: ltr; }</style></head><body><div class="gateway-card"><div class="gateway-header"><h2 style="margin:0;">درگاه پرداخت شبیه‌سازی شده</h2><p>مبلغ: ${totalPrice} تومان</p></div><div class="gateway-body"><form action="/verify-payment" method="POST"><input type="hidden" name="first_name" value="${escapeHtml(first_name)}"><input type="hidden" name="last_name" value="${escapeHtml(last_name)}"><input type="hidden" name="mobile" value="${escapeHtml(mobile)}"><input type="hidden" name="phone" value="${escapeHtml(phone)}"><input type="hidden" name="province" value="${escapeHtml(province)}"><input type="hidden" name="city" value="${escapeHtml(city)}"><input type="hidden" name="address" value="${escapeHtml(address)}"><input type="hidden" name="postal_code" value="${escapeHtml(postal_code)}"><input type="hidden" name="notes" value="${escapeHtml(notes)}"><input type="hidden" name="total_price" value="${totalPrice}"><label>شماره کارت</label><input type="text" placeholder="0000-0000-0000-0000" required maxlength="19"><label>CVV2</label><input type="text" placeholder="***" required maxlength="4"><label>تاریخ انقضا</label><input type="text" placeholder="MM/YY" required maxlength="5"><button type="submit" class="btn btn-green" style="margin-top:10px;">پرداخت و ثبت نهایی</button></form></div></div></body></html>`);
    });
});

app.post('/verify-payment', (req, res) => {
    const { first_name, last_name, mobile, phone, province, city, address, postal_code, notes, total_price } = req.body;
    let cartString = JSON.stringify(myCart);
    const user_id = req.session.user ? req.session.user.id : null;
    db.run(`INSERT INTO orders (first_name, last_name, mobile, phone, province, city, address, postal_code, notes, total_price, cart_items, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [first_name, last_name, mobile, phone, province, city, address, postal_code, notes, total_price, cartString, user_id], function(err) {
        if (err) return res.status(500).send('خطا در ذخیره سفارش');
        const orderId = this.lastID;
        myCart = [];
        res.send(`<body style="text-align:center; margin-top:100px;"><h1 style="color:#10b981; margin-bottom:20px;">پرداخت با موفقیت انجام شد و سفارش ثبت گردید! 🎉</h1><p style="margin-bottom:20px;">شماره پیگیری سفارش شما: <strong>${orderId}</strong></p><a href="/" class="btn btn-pink" style="display:inline-block; width:auto; padding:12px 30px;">بازگشت به فروشگاه</a><br><a href="/my-orders" class="btn btn-green" style="display:inline-block; width:auto; padding:12px 30px; margin-top:10px;">مشاهده سوابق خرید</a></body>`);
    });
});

// ==================== پنل ادمین ====================
app.get('/admin', (req, res) => { res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>ورود ادمین</title><link rel="stylesheet" href="/style.css"><style>body{display:flex; justify-content:center; align-items:center; height:100vh;}</style></head><body><div class="form-container" style="width: 350px;"><h2 style="text-align:center; margin-bottom:20px;">پنل مدیریت Rose Shop</h2><form action="/admin/login" method="POST" style="display:flex; flex-direction:column; gap:15px;"><input type="text" name="username" placeholder="نام کاربری" required><input type="password" name="password" placeholder="رمز عبور" required><button type="submit" class="btn btn-pink">ورود</button></form></div></body></html>`); });

app.post('/admin/login', (req, res) => {
    if (req.body.username === process.env.ADMIN_USERNAME && req.body.password === process.env.ADMIN_PASSWORD) {
        res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>داشبورد مدیریت</title><link rel="stylesheet" href="/style.css"><style>body{display:flex; justify-content:center; align-items:center; height:100vh;} .menu-card{background:white;padding:40px;border-radius:15px;box-shadow:0 5px 15px rgba(0,0,0,0.1);text-align:center; width:350px;} a{display:block; margin-bottom:15px;}</style></head><body><div class="menu-card"><h2 style="margin-bottom:25px;">🌹 خوش آمدید ادمین</h2><a href="/admin/add-product" class="btn btn-pink">➕ افزودن محصول جدید</a><a href="/admin/manage-products" class="btn btn-red">🗑️ مدیریت و حذف محصولات</a><a href="/admin/orders" class="btn btn-gray">📦 مشاهده سفارشات مشتریان</a><a href="/" class="btn btn-green">🛍️ مشاهده سایت (صفحه اصلی)</a></div></body></html>`);
    } else { res.send('<h1 style="text-align:center; margin-top:50px; color:red; font-family:tahoma;">نام کاربری یا رمز اشتباه است!</h1>'); }
});

app.get('/admin/add-product', (req, res) => { res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>افزودن محصول</title><link rel="stylesheet" href="/style.css"><style>body{display:flex; justify-content:center; align-items:center; height:100vh;}</style></head><body><div class="form-container" style="width: 350px;"><h2 style="text-align:center; margin-bottom:20px;">افزودن محصول جدید</h2><form action="/admin/add-product" method="POST" enctype="multipart/form-data" style="display:flex; flex-direction:column; gap:15px;"><input type="text" name="title" placeholder="نام محصول" required><input type="number" name="price" placeholder="قیمت" required><input type="file" name="product_image" accept="image/*" style="padding:10px; border:1px solid #ccc; border-radius:8px;"><textarea name="description" placeholder="توضیحات" rows="3"></textarea><button type="submit" class="btn btn-pink">ثبت محصول</button><a href="/admin" style="text-align:center; color:gray; font-size:14px; margin-top:10px;">بازگشت به داشبورد</a></form></div></body></html>`); });

app.post('/admin/add-product', upload.single('product_image'), (req, res) => {
    const { title, price, description } = req.body;
    let image_url = req.file ? '/uploads/' + req.file.filename : 'https://placehold.co/250x200/png?text=No+Image';
    db.run(`INSERT INTO products (title, price, description, image_url) VALUES (?, ?, ?, ?)`, [title, price, description, image_url], function(err) {
        if (err) return res.status(500).send('خطا در ذخیره محصول');
        res.send(`<body style="text-align:center; margin-top:50px;"><h1 style="color:#10b981; margin-bottom:20px;">محصول "${escapeHtml(title)}" با موفقیت ذخیره شد!</h1><a href="/admin" class="btn btn-pink" style="display:inline-block; width:auto; padding:10px 30px;">بازگشت به پنل</a></body>`);
    });
});

app.get('/admin/manage-products', (req, res) => {
    db.all(`SELECT * FROM products ORDER BY id DESC`, [], (err, rows) => {
        if (err) return res.status(500).send('خطا در خواندن محصولات');
        let productsHTML = rows.length === 0 ? '<tr><td colspan="4" style="text-align:center; padding:20px;">هیچ محصولی وجود ندارد.</td></tr>' : '';
        rows.forEach(p => { productsHTML += `<tr><td>${p.id}</td><td><strong>${escapeHtml(p.title)}</strong></td><td>${escapeHtml(p.price)} تومان</td><td><a href="/admin/delete-product/${p.id}" class="btn btn-red" style="padding:5px 15px; font-size:14px; width:auto;">حذف محصول</a></td></tr>`; });
        res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>مدیریت محصولات</title><link rel="stylesheet" href="/style.css"></head><body style="padding:20px;"><h2 style="text-align:center; margin-bottom:20px;">🗑️ لیست محصولات (برای حذف کلیک کنید)</h2><div class="container" style="max-width:800px;"><table><thead><tr><th>آیدی</th><th>نام محصول</th><th>قیمت</th><th>عملیات</th></tr></thead><tbody>${productsHTML}</tbody></table><div style="text-align:center; margin-top:20px;"><a href="/admin" class="btn btn-pink" style="display:inline-block; width:auto; padding:10px 30px;">بازگشت به داشبورد</a></div></div></body></html>`);
    });
});

app.get('/admin/delete-product/:id', (req, res) => {
    db.run(`DELETE FROM products WHERE id = ?`, [req.params.id], function(err) {
        if (err) return res.status(500).send('خطا در حذف محصول');
        res.redirect('/admin/manage-products');
    });
});

app.get('/admin/orders', (req, res) => {
    db.all(`SELECT orders.*, users.name as user_name FROM orders LEFT JOIN users ON orders.user_id = users.id ORDER BY orders.id DESC`, [], (err, rows) => {
        if (err) return res.status(500).send('خطا در خواندن سفارشات');
        let ordersHTML = rows.length === 0 ? '<tr><td colspan="6" style="text-align:center; padding:20px;">هنوز سفارشی ثبت نشده است.</td></tr>' : '';
        rows.forEach(o => {
            const customerName = o.user_name ? escapeHtml(o.user_name) : 'مهمان (ثبت‌نام نکرده)';
            ordersHTML += `<tr><td>${o.id}</td><td>${customerName}<br><small style="color:gray;">${escapeHtml(o.mobile)}</small></td><td>${escapeHtml(o.first_name)} ${escapeHtml(o.last_name)}</td><td style="font-size:14px;">${escapeHtml(o.province)} - ${escapeHtml(o.city)}<br><small style="color:gray;">${escapeHtml(o.address)}</small></td><td style="font-weight:bold; color:#ec4899;">${escapeHtml(o.total_price)} تومان</td><td style="font-size:12px; color:gray;">${o.order_date}</td></tr>`;
        });
        res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>سفارشات</title><link rel="stylesheet" href="/style.css"></head><body style="padding:20px;"><h2 style="text-align:center; margin-bottom:20px;">📦 لیست سفارشات مشتریان</h2><div class="container" style="max-width:1100px;"><table><thead><tr><th>کد</th><th>اکانت کاربری</th><th>نام گیرنده</th><th>آدرس</th><th>مبلغ کل</th><th>تاریخ</th></tr></thead><tbody>${ordersHTML}</tbody></table><div style="text-align:center; margin-top:20px;"><a href="/admin" class="btn btn-pink" style="display:inline-block; width:auto; padding:10px 30px;">بازگشت به داشبورد</a></div></div></body></html>`);
    });
});

app.listen(port, () => { console.log(`Server is running at http://localhost:${port}`); });
