require('dotenv').config();
const express = require('express');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const multer = require('multer');
const fs = require('fs');
const session = require('express-session');
const bcrypt = require('bcryptjs');

const app = express();
const port = process.env.PORT || 3000;

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.use(session({
    secret: process.env.SESSION_SECRET || 'rose_shop_secret_key',
    resave: false,
    saveUninitialized: true,
    cookie: { maxAge: 1000 * 60 * 60 * 24 } // یک روز
}));

// ===== آپلود تصویر =====
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        const dir = path.join(__dirname, 'public', 'uploads');
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        cb(null, dir);
    },
    filename: function (req, file, cb) {
        cb(null, Date.now() + path.extname(file.originalname));
    }
});
const upload = multer({ storage: storage });

const db = new sqlite3.Database(path.join(__dirname, 'shop.db'), (err) => {
    if (err) console.error(err.message);
    console.log('Connected to the Shop database.');
});

// ===== ساخت و آپدیت جداول دیتابیس =====
db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT,
        price INTEGER,
        description TEXT,
        image_url TEXT
    )`);

    // افزودن ستون‌ها یکی‌یکی (هر ALTER فقط یک ستون قبول می‌کند)
    const productColumns = [
        'category TEXT',
        'stock INTEGER DEFAULT 0',
        'rating REAL DEFAULT 5.0',
        'brand TEXT',
        'ingredients TEXT',
        'skin_type TEXT',
        'benefits TEXT',
        'how_to_use TEXT',
        'volume TEXT'
    ];

    productColumns.forEach((col) => {
        db.run(`ALTER TABLE products ADD COLUMN ${col}`, (err) => {
            if (err && !/duplicate column name/i.test(err.message)) {
                console.error('ALTER products:', err.message);
            }
        });
    });

    db.run(`CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        first_name TEXT,
        last_name TEXT,
        mobile TEXT,
        phone TEXT,
        province TEXT,
        city TEXT,
        address TEXT,
        postal_code TEXT,
        notes TEXT,
        total_price INTEGER,
        cart_items TEXT,
        order_date DATETIME DEFAULT CURRENT_TIMESTAMP,
        user_id INTEGER
    )`);

    db.run(`ALTER TABLE orders ADD COLUMN user_id INTEGER`, (err) => {
        if (err && !/duplicate column name/i.test(err.message)) {
            console.error('ALTER orders:', err.message);
        }
    });

    db.run(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT,
        email TEXT UNIQUE,
        password TEXT
    )`);
});

// ===== کمک‌تابع‌ها =====
function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[c]));
}

// سبد خرید مخصوص هر کاربر (در session)
function getCart(req) {
    if (!req.session.cart || typeof req.session.cart !== 'object' || Array.isArray(req.session.cart)) {
        req.session.cart = {}; // { productId: quantity }
    }
    return req.session.cart;
}

function cartCount(req) {
    return Object.values(getCart(req)).reduce((sum, q) => sum + q, 0);
}

function cartIds(req) {
    return Object.keys(getCart(req)).map(Number).filter(n => !isNaN(n));
}

// هدر داینامیک
function getHeader(req) {
    const userMenu = req.session.user
        ? `<div style="display:inline-block; text-align:left; margin-left:15px;"><span style="color:white;">سلام، ${escapeHtml(req.session.user.name)}</span><br><a href="/my-orders" style="color:white; text-decoration:underline; font-size:13px;">سوابق خرید</a> | <a href="/logout" style="color:white; text-decoration:underline; font-size:13px;">خروج</a></div>`
        : `<a href="/login" style="color:white; text-decoration:underline; margin-left:15px;">ورود / ثبت‌نام</a>`;

    const searchQuery = req.query.q || '';

    return `
        <header style="position:relative; padding-bottom: 70px;">
            <h1>🌹 Rose Shop</h1>
            <p>زیبایی شما، تخصص ماست</p>
            <div style="position:absolute; top:20px; left:20px; font-size:14px;">${userMenu}</div>

            <form action="/" method="GET" class="search-form" style="position:absolute; bottom:15px; right:50%; transform:translateX(50%); display:flex; width:80%; max-width:500px; background:white; border-radius:25px; overflow:hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
                <input type="text" name="q" value="${escapeHtml(searchQuery)}" placeholder="جستجوی محصول (مثلا: رژ لب)..." style="flex:1; padding:10px 20px; border:none; outline:none; font-family:inherit; color:#333;">
                <button type="submit" style="background:#ec4899; color:white; border:none; padding:10px 25px; cursor:pointer;">🔍 جستجو</button>
            </form>

            <a href="/cart" class="cart-btn" style="position:absolute; bottom:15px; left:20px;">🛒 سبد خرید (${cartCount(req)})</a>
        </header>
    `;
}

// ==================== بخش کاربران ====================
app.get('/register', (req, res) => {
    res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>ثبت‌نام</title><link rel="stylesheet" href="/style.css"><style>body{display:flex; justify-content:center; align-items:center; height:100vh;}</style></head><body><div class="form-container" style="width: 350px;"><h2 style="text-align:center; margin-bottom:20px;">ثبت‌نام در Rose Shop</h2><form action="/register" method="POST" style="display:flex; flex-direction:column; gap:15px;"><input type="text" name="name" placeholder="نام و نام خانوادگی" required><input type="email" name="email" placeholder="ایمیل" required><input type="password" name="password" placeholder="رمز عبور" required><button type="submit" class="btn btn-pink">ثبت‌نام</button><p style="text-align:center; font-size:14px;">حساب دارید؟ <a href="/login" style="color:#ec4899;">وارد شوید</a></p></form></div></body></html>`);
});

app.post('/register', (req, res) => {
    const { name, email, password } = req.body;
    if (!name || !email || !password) return res.status(400).send('اطلاعات ناقص است');
    bcrypt.hash(password, 10, (err, hash) => {
        if (err) return res.status(500).send('خطا در امنیت رمز');
        db.run(`INSERT INTO users (name, email, password) VALUES (?, ?, ?)`, [name, email, hash], function (err) {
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
            if (isMatch) {
                req.session.user = { id: user.id, name: user.name, email: user.email };
                res.redirect('/');
            } else {
                res.send('<body style="text-align:center; margin-top:50px;"><h1 style="color:red;">ایمیل یا رمز عبور اشتباه است!</h1><a href="/login">تلاش مجدد</a></body>');
            }
        });
    });
});

app.get('/logout', (req, res) => {
    req.session.destroy(() => res.redirect('/'));
});

app.get('/my-orders', (req, res) => {
    if (!req.session.user) return res.redirect('/login');
    db.all(`SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC`, [req.session.user.id], (err, rows) => {
        if (err) return res.status(500).send('خطا در خواندن سفارشات');

        let ordersHTML = rows.length === 0
            ? '<tr><td colspan="4" style="text-align:center; padding:20px;">شما هنوز سفارشی ثبت نکرده‌اید.</td></tr>'
            : '';

        rows.forEach(o => {
            ordersHTML += `<tr><td>${o.id}</td><td style="font-weight:bold; color:#ec4899;">${escapeHtml(o.total_price)} تومان</td><td>${escapeHtml(o.order_date)}</td><td>ثبت شده (در حال پردازش)</td></tr>`;
        });

        res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>سوابق خرید</title><link rel="stylesheet" href="/style.css"></head><body style="padding:20px;">${getHeader(req)}<div class="container" style="max-width:800px; margin-top:30px;"><h2 style="text-align:center; margin-bottom:20px;">🧾 سوابق خرید شما (${escapeHtml(req.session.user.name)})</h2><table><thead><tr><th>کد سفارش</th><th>مبلغ کل</th><th>تاریخ</th><th>وضعیت</th></tr></thead><tbody>${ordersHTML}</tbody></table><div style="text-align:center; margin-top:20px;"><a href="/" class="btn btn-pink" style="display:inline-block; width:auto; padding:10px 30px;">بازگشت به فروشگاه</a></div></div></body></html>`);
    });
});

// ==================== بخش فروشگاه ====================
app.get('/', (req, res) => {
    const searchQuery = req.query.q || '';
    let sql = `SELECT * FROM products`;
    let params = [];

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

// صفحه جزئیات محصول (با فیلدهای جدید)
app.get('/product/:id', (req, res) => {
    db.get(`SELECT * FROM products WHERE id = ?`, [req.params.id], (err, product) => {
        if (err || !product) return res.status(404).send('محصول پیدا نشد!');
        const imageUrl = product.image_url ? escapeHtml(product.image_url) : 'https://placehold.co/400x300/png?text=No+Image';

        res.send(`
            <!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>${escapeHtml(product.title)}</title>
            <link rel="stylesheet" href="/style.css">
            <style>
                .product-detail { display: flex; gap: 40px; background: white; padding: 30px; border-radius: 15px; max-width: 900px; margin: 30px auto; box-shadow: 0 5px 15px rgba(0,0,0,0.05); }
                .product-image { flex: 1; }
                .product-image img { width: 100%; border-radius: 10px; object-fit: cover; }
                .product-info { flex: 1.5; display: flex; flex-direction: column; }
                .spec-row { display: flex; border-bottom: 1px solid #eee; padding: 10px 0; }
                .spec-title { width: 120px; font-weight: bold; color: #be185d; }
                .spec-value { color: #4a5568; }
                @media (max-width: 768px) { .product-detail { flex-direction: column; } .spec-row { flex-direction: column; } .spec-title { width: 100%; margin-bottom: 5px; } }
            </style>
            </head><body>
                ${getHeader(req)}
                <div class="product-detail">
                    <div class="product-image">
                        <img src="${imageUrl}" alt="${escapeHtml(product.title)}">
                    </div>
                    <div class="product-info">
                        <h1 style="color:#be185d; margin-bottom: 10px;">${escapeHtml(product.title)}</h1>
                        <p style="font-size: 24px; font-weight: bold; color: #4a5568; margin-bottom: 20px;">${escapeHtml(product.price)} تومان</p>

                        <div style="margin-bottom: 20px;">
                            ${product.brand ? `<div class="spec-row"><div class="spec-title">برند:</div><div class="spec-value">${escapeHtml(product.brand)}</div></div>` : ''}
                            ${product.volume ? `<div class="spec-row"><div class="spec-title">حجم:</div><div class="spec-value">${escapeHtml(product.volume)}</div></div>` : ''}
                            ${product.skin_type ? `<div class="spec-row"><div class="spec-title">نوع پوست:</div><div class="spec-value">${escapeHtml(product.skin_type)}</div></div>` : ''}
                            ${product.ingredients ? `<div class="spec-row"><div class="spec-title">ترکیبات:</div><div class="spec-value">${escapeHtml(product.ingredients)}</div></div>` : ''}
                        </div>

                        <h3 style="color:#be185d; margin-bottom: 10px;">توضیحات:</h3>
                        <p style="color: gray; line-height: 1.6; margin-bottom: 20px;">${escapeHtml(product.description) || 'توضیحاتی ثبت نشده است.'}</p>

                        ${product.benefits ? `<h3 style="color:#be185d; margin-bottom: 10px;">فواید:</h3><p style="color: gray; line-height: 1.6; margin-bottom: 20px;">${escapeHtml(product.benefits)}</p>` : ''}
                        ${product.how_to_use ? `<h3 style="color:#be185d; margin-bottom: 10px;">نحوه استفاده:</h3><p style="color: gray; line-height: 1.6; margin-bottom: 20px;">${escapeHtml(product.how_to_use)}</p>` : ''}

                        <button onclick="addToCart(${product.id})" class="btn btn-pink" style="font-size: 18px; padding: 15px; margin-top: auto;">🛒 افزودن به سبد خرید</button>
                    </div>
                </div>
                <script>
                    function addToCart(productId) {
                        fetch('/api/cart', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ productId: productId }) }).then(response => response.json()).then(data => { if(data.success) { alert('محصول با موفقیت به سبد خرید اضافه شد! 🛒'); location.reload(); } });
                    }
                </script>
            </body></html>
        `);
    });
});

// ==================== سبد خرید ====================
app.post('/api/cart', (req, res) => {
    const productId = Number(req.body.productId);
    if (!productId) return res.status(400).json({ success: false });

    db.get(`SELECT stock FROM products WHERE id = ?`, [productId], (err, product) => {
        if (err || !product) return res.status(404).json({ success: false });

        const cart = getCart(req);
        const current = cart[productId] || 0;
        if (product.stock > 0 && current >= product.stock) {
            return res.json({ success: false, message: 'موجودی کافی نیست' });
        }

        cart[productId] = current + 1;
        res.json({ success: true });
    });
});

app.get('/remove-from-cart/:id', (req, res) => {
    const cart = getCart(req);
    const id = Number(req.params.id);
    if (cart[id]) {
        if (cart[id] > 1) cart[id] -= 1;
        else delete cart[id];
    }
    res.redirect('/cart');
});

app.get('/cart', (req, res) => {
    const ids = cartIds(req);

    if (ids.length === 0) {
        return res.send(`<body style="text-align:center; padding-top:50px;">${getHeader(req)}<h2>سبد خرید شما خالی است! 🛒</h2><a href="/" class="btn btn-pink" style="max-width:200px; display:inline-block;">بازگشت به فروشگاه</a></body>`);
    }

    const placeholders = ids.map(() => '?').join(',');
    db.all(`SELECT * FROM products WHERE id IN (${placeholders})`, ids, (err, rows) => {
        if (err) return res.status(500).send('Database error');

        const cart = getCart(req);
        let cartHTML = '';
        let totalPrice = 0;

        rows.forEach(p => {
            const qty = cart[p.id] || 1;
            totalPrice += (p.price || 0) * qty;
            const img = p.image_url ? escapeHtml(p.image_url) : 'https://placehold.co/100x100';
            cartHTML += `<tr><td><a href="/remove-from-cart/${p.id}" class="btn btn-red" style="padding:5px 10px; font-size:14px; width:auto;">حذف</a></td><td>${qty}</td><td><div style="display:flex; align-items:center; gap:15px;"><img src="${img}" style="width:60px; height:60px; object-fit:cover; border-radius:5px;"><div><strong style="color:#be185d;">${escapeHtml(p.title)}</strong><br><span style="font-size:14px; color:gray;">${escapeHtml(p.price)} تومان</span></div></div></td></tr>`;
        });

        res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>سبد خرید</title><link rel="stylesheet" href="/style.css"></head><body>${getHeader(req)}<div class="container"><h2 style="text-align:center; margin-bottom:20px;">محصولات سبد خرید شما</h2><table><thead><tr><th>حذف</th><th>تعداد</th><th>مشخصات محصول</th></tr></thead><tbody>${cartHTML}</tbody></table><div style="text-align:left; margin-top:20px; border-top:2px solid #eee; padding-top:20px;"><h3 style="margin-bottom:15px;">مبلغ کل: <span style="color:#ec4899;">${totalPrice} تومان</span></h3><a href="/checkout" class="btn btn-green" style="display:inline-block; width:auto; padding:12px 30px;">ادامه فرآیند خرید</a></div></div></body></html>`);
    });
});

app.get('/checkout', (req, res) => {
    if (cartIds(req).length === 0) return res.redirect('/');
    res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>تسویه حساب</title><link rel="stylesheet" href="/style.css"></head><body>${getHeader(req)}<div class="form-container"><h2 style="text-align:center; margin-bottom:20px;">تکمیل اطلاعات خرید</h2><form action="/payment" method="POST"><div class="form-row"><div class="form-col"><label>نام *</label><input type="text" name="first_name" required></div><div class="form-col"><label>نام خانوادگی *</label><input type="text" name="last_name" required></div></div><div class="form-row"><div class="form-col"><label>موبایل *</label><input type="text" name="mobile" placeholder="09..." required></div><div class="form-col"><label>تلفن ثابت (اختیاری)</label><input type="text" name="phone"></div></div><div class="form-row"><div class="form-col"><label>استان *</label><input type="text" name="province" placeholder="مثلا: تهران" required></div><div class="form-col"><label>شهر *</label><input type="text" name="city" required></div></div><div class="form-row"><div class="form-col"><label>آدرس دقیق پستی *</label><textarea name="address" rows="3" required></textarea></div></div><div class="form-row"><div class="form-col"><label>کد پستی *</label><input type="text" name="postal_code" required></div><div class="form-col"><label>پیام شما (اختیاری)</label><textarea name="notes" rows="1"></textarea></div></div><button type="submit" class="btn btn-green" style="margin-top:20px;">انتقال به درگاه پرداخت</button></form></div></body></html>`);
});

// محاسبه مبلغ در سمت سرور
function calculateTotal(req, cb) {
    const ids = cartIds(req);
    if (ids.length === 0) return cb(null, 0);
    const placeholders = ids.map(() => '?').join(',');
    db.all(`SELECT id, price FROM products WHERE id IN (${placeholders})`, ids, (err, rows) => {
        if (err) return cb(err);
        const cart = getCart(req);
        const total = rows.reduce((sum, r) => sum + (r.price || 0) * (cart[r.id] || 1), 0);
        cb(null, total);
    });
}

app.post('/payment', (req, res) => {
    const { first_name, last_name, mobile, phone, province, city, address, postal_code, notes } = req.body;

    calculateTotal(req, (err, totalPrice) => {
        if (err) return res.status(500).send('خطا در محاسبه');

        const v = (val) => escapeHtml(val || '');

        res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>درگاه پرداخت</title><link rel="stylesheet" href="/style.css"><style>.gateway-card { background: white; max-width: 400px; margin: 50px auto; border-radius: 15px; box-shadow: 0 10px 20px rgba(0,0,0,0.1); overflow: hidden; } .gateway-header { background: #e11d48; color: white; padding: 20px; text-align: center; } .gateway-body { padding: 20px; } .gateway-body input { margin-bottom: 15px; text-align: left; direction: ltr; }</style></head><body><div class="gateway-card"><div class="gateway-header"><h2 style="margin:0;">درگاه پرداخت شبیه‌سازی شده</h2><p>مبلغ: ${totalPrice} تومان</p></div><div class="gateway-body"><form action="/verify-payment" method="POST"><input type="hidden" name="first_name" value="${v(first_name)}"><input type="hidden" name="last_name" value="${v(last_name)}"><input type="hidden" name="mobile" value="${v(mobile)}"><input type="hidden" name="phone" value="${v(phone)}"><input type="hidden" name="province" value="${v(province)}"><input type="hidden" name="city" value="${v(city)}"><input type="hidden" name="address" value="${v(address)}"><input type="hidden" name="postal_code" value="${v(postal_code)}"><input type="hidden" name="notes" value="${v(notes)}"><label>شماره کارت</label><input type="text" placeholder="0000-0000-0000-0000" required maxlength="19"><label>CVV2</label><input type="text" placeholder="***" required maxlength="4"><label>تاریخ انقضا</label><input type="text" placeholder="MM/YY" required maxlength="5"><button type="submit" class="btn btn-green" style="margin-top:10px;">پرداخت و ثبت نهایی</button></form></div></div></body></html>`);
    });
});

app.post('/verify-payment', (req, res) => {
    const { first_name, last_name, mobile, phone, province, city, address, postal_code, notes } = req.body;
    const cart = getCart(req);

    if (Object.keys(cart).length === 0) return res.redirect('/');

    calculateTotal(req, (err, totalPrice) => {
        if (err) return res.status(500).send('خطا در محاسبه مبلغ');

        const cartString = JSON.stringify(cart);
        const user_id = req.session.user ? req.session.user.id : null;

        db.run(
            `INSERT INTO orders (first_name, last_name, mobile, phone, province, city, address, postal_code, notes, total_price, cart_items, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [first_name, last_name, mobile, phone, province, city, address, postal_code, notes, totalPrice, cartString, user_id],
            function (err) {
                if (err) return res.status(500).send('خطا در ذخیره سفارش');
                req.session.cart = {};

                res.send(`<body style="text-align:center; margin-top:100px;"><h1 style="color:#10b981; margin-bottom:20px;">پرداخت با موفقیت انجام شد و سفارش ثبت گردید! 🎉</h1><p style="margin-bottom:20px;">شماره پیگیری سفارش شما: <strong>${this.lastID}</strong></p><p style="margin-bottom:20px;">مبلغ: <strong>${totalPrice} تومان</strong></p><a href="/" class="btn btn-pink" style="display:inline-block; width:auto; padding:12px 30px;">بازگشت به فروشگاه</a><br><a href="/my-orders" class="btn btn-green" style="display:inline-block; width:auto; padding:12px 30px; margin-top:10px;">مشاهده سوابق خرید</a></body>`);
            }
        );
    });
});

// ==================== پنل ادمین ====================
app.get('/admin', (req, res) => {
    if (req.session.admin) return res.redirect('/admin/dashboard');

    res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>ورود ادمین</title><link rel="stylesheet" href="/style.css"><style>body{display:flex; justify-content:center; align-items:center; height:100vh;}</style></head><body><div class="form-container" style="width: 350px;"><h2 style="text-align:center; margin-bottom:20px;">پنل مدیریت Rose Shop</h2><form action="/admin/login" method="POST" style="display:flex; flex-direction:column; gap:15px;"><input type="text" name="username" placeholder="نام کاربری" required><input type="password" name="password" placeholder="رمز عبور" required><button type="submit" class="btn btn-pink">ورود</button></form></div></body></html>`);
});

app.post('/admin/login', (req, res) => {
    const { username, password } = req.body;
    const adminUser = process.env.ADMIN_USER || 'admin';
    const adminPass = process.env.ADMIN_PASS || 'admin123';

    if (username === adminUser && password === adminPass) {
        req.session.admin = true;
        return res.redirect('/admin/dashboard');
    }

    res.send('<body style="text-align:center; margin-top:50px;"><h1 style="color:red;">نام کاربری یا رمز عبور اشتباه است!</h1><a href="/admin">تلاش مجدد</a></body>');
});

app.get('/admin/logout', (req, res) => {
    req.session.admin = false;
    res.redirect('/admin');
});

app.get('/admin/dashboard', (req, res) => {
    if (!req.session.admin) return res.redirect('/admin');

    db.all(`SELECT * FROM products ORDER BY id DESC`, (err, products) => {
        if (err) return res.status(500).send('خطا در خواندن محصولات');

        db.all(`SELECT * FROM orders ORDER BY id DESC`, (err2, orders) => {
            if (err2) return res.status(500).send('خطا در خواندن سفارشات');

            let productsRows = products.map(p => `
                <tr>
                    <td>${p.id}</td>
                    <td>${escapeHtml(p.title)}</td>
                    <td>${escapeHtml(p.price)}</td>
                    <td>${escapeHtml(p.stock)}</td>
                    <td><a href="/admin/product/delete/${p.id}" class="btn btn-red" style="padding:5px 10px; font-size:13px; width:auto;" onclick="return confirm('حذف شود؟')">حذف</a></td>
                </tr>`).join('');

            if (!productsRows) productsRows = '<tr><td colspan="5" style="text-align:center;">محصولی ثبت نشده</td></tr>';

            let ordersRows = orders.map(o => `
                <tr>
                    <td>${o.id}</td>
                    <td>${escapeHtml(o.first_name)} ${escapeHtml(o.last_name)}</td>
                    <td>${escapeHtml(o.mobile)}</td>
                    <td>${escapeHtml(o.total_price)}</td>
                    <td>${escapeHtml(o.order_date)}</td>
                </tr>`).join('');

            if (!ordersRows) ordersRows = '<tr><td colspan="5" style="text-align:center;">سفارشی ثبت نشده</td></tr>';

            res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>داشبورد مدیریت</title><link rel="stylesheet" href="/style.css"></head><body style="padding:20px;">
                <div class="container" style="max-width:1100px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:20px;">
                        <h2>🛠️ داشبورد مدیریت</h2>
                        <a href="/admin/logout" class="btn btn-red" style="width:auto; padding:8px 20px;">خروج</a>
                    </div>

                    <h3 style="margin-bottom:15px;">افزودن محصول جدید</h3>
                    <form action="/admin/product" method="POST" enctype="multipart/form-data" class="form-container" style="margin-bottom:30px;">
                        <div class="form-row"><div class="form-col"><label>نام محصول *</label><input type="text" name="title" required></div><div class="form-col"><label>قیمت (تومان) *</label><input type="number" name="price" required></div></div>
                        <div class="form-row"><div class="form-col"><label>دسته‌بندی</label><input type="text" name="category"></div><div class="form-col"><label>برند</label><input type="text" name="brand"></div></div>
                        <div class="form-row"><div class="form-col"><label>حجم</label><input type="text" name="volume"></div><div class="form-col"><label>نوع پوست</label><input type="text" name="skin_type"></div></div>
                        <div class="form-row"><div class="form-col"><label>موجودی</label><input type="number" name="stock" value="0"></div><div class="form-col"><label>امتیاز</label><input type="number" step="0.1" name="rating" value="5"></div></div>
                        <div class="form-row"><div class="form-col"><label>ترکیبات</label><textarea name="ingredients" rows="2"></textarea></div></div>
                        <div class="form-row"><div class="form-col"><label>فواید</label><textarea name="benefits" rows="2"></textarea></div></div>
                        <div class="form-row"><div class="form-col"><label>نحوه استفاده</label><textarea name="how_to_use" rows="2"></textarea></div></div>
                        <div class="form-row"><div class="form-col"><label>توضیحات</label><textarea name="description" rows="3"></textarea></div></div>
                        <div class="form-row"><div class="form-col"><label>تصویر محصول</label><input type="file" name="image" accept="image/*"></div></div>
                        <button type="submit" class="btn btn-green" style="margin-top:15px;">افزودن محصول</button>
                    </form>

                    <h3 style="margin-bottom:15px;">محصولات</h3>
                    <table style="margin-bottom:30px;">
                        <thead><tr><th>کد</th><th>نام</th><th>قیمت</th><th>موجودی</th><th>عملیات</th></tr></thead>
                        <tbody>${productsRows}</tbody>
                    </table>

                    <h3 style="margin-bottom:15px;">سفارشات</h3>
                    <table>
                        <thead><tr><th>کد</th><th>خریدار</th><th>موبایل</th><th>مبلغ</th><th>تاریخ</th></tr></thead>
                        <tbody>${ordersRows}</tbody>
                    </table>
                </div>
            </body></html>`);
        });
    });
});

app.post('/admin/product', upload.single('image'), (req, res) => {
    if (!req.session.admin) return res.redirect('/admin');

    const {
        title, price, description, category, stock, rating,
        brand, ingredients, skin_type, benefits, how_to_use, volume
    } = req.body;

    const image_url = req.file ? '/uploads/' + req.file.filename : '';

    db.run(
        `INSERT INTO products (title, price, description, image_url, category, stock, rating, brand, ingredients, skin_type, benefits, how_to_use, volume) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            title,
            Number(price) || 0,
            description || '',
            image_url,
            category || '',
            Number(stock) || 0,
            Number(rating) || 5,
            brand || '',
            ingredients || '',
            skin_type || '',
            benefits || '',
            how_to_use || '',
            volume || ''
        ],
        function (err) {
            if (err) return res.status(500).send('خطا در افزودن محصول: ' + err.message);
            res.redirect('/admin/dashboard');
        }
    );
});

app.get('/admin/product/delete/:id', (req, res) => {
    if (!req.session.admin) return res.redirect('/admin');
    db.run(`DELETE FROM products WHERE id = ?`, [req.params.id], (err) => {
        if (err) return res.status(500).send('خطا در حذف محصول');
        res.redirect('/admin/dashboard');
    });
});

const port = process.env.PORT || 3000;

app.listen(port, "0.0.0.0", () => {
    console.log(`Server is running at http://localhost:${port}`);
});


