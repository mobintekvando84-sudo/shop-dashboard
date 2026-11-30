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

let myCart = [];

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.use(session({
    secret: 'rose_shop_secret_key',
    resave: false,
    saveUninitialized: true
}));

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

// ===== ساخت و آپدیت جداول =====
db.run(`CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, price INTEGER, description TEXT, image_url TEXT)`);
db.run(`ALTER TABLE products ADD COLUMN category TEXT`, (err) => { });
db.run(`ALTER TABLE products ADD COLUMN stock INTEGER DEFAULT 0`, (err) => { });
db.run(`ALTER TABLE products ADD COLUMN rating REAL DEFAULT 5.0`, (err) => { });
db.run(`ALTER TABLE products ADD COLUMN brand TEXT`, (err) => { });
db.run(`ALTER TABLE products ADD COLUMN ingredients TEXT`, (err) => { });
db.run(`ALTER TABLE products ADD COLUMN skin_type TEXT`, (err) => { });
db.run(`ALTER TABLE products ADD COLUMN benefits TEXT`, (err) => { });
db.run(`ALTER TABLE products ADD COLUMN how_to_use TEXT`, (err) => { });
db.run(`ALTER TABLE products ADD COLUMN volume TEXT`, (err) => { });

db.run(`CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, first_name TEXT, last_name TEXT, mobile TEXT, phone TEXT, province TEXT, city TEXT, address TEXT, postal_code TEXT, notes TEXT, total_price INTEGER, cart_items TEXT, order_date DATETIME DEFAULT CURRENT_TIMESTAMP, user_id INTEGER)`);
db.run(`ALTER TABLE orders ADD COLUMN user_id INTEGER`, (err) => { });
db.run(`CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, email TEXT UNIQUE, password TEXT)`);

function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// هدر داینامیک با منوی دسته‌بندی
function getHeader(req) {
    let userMenu = req.session.user 
        ? `<div style="display:inline-block; text-align:left; margin-left:15px;"><span style="color:white;">سلام، ${req.session.user.name}</span><br><a href="/my-orders" style="color:white; text-decoration:underline; font-size:13px;">سوابق خرید</a> | <a href="/logout" style="color:white; text-decoration:underline; font-size:13px;">خروج</a></div>`
        : `<a href="/login" style="color:white; text-decoration:underline; margin-left:15px;">ورود / ثبت‌نام</a>`;

    const searchQuery = req.query.q || '';
    const currentCategory = req.query.category || '';

    // منوی دسته‌بندی
    const categoriesMenu = 
        `<nav class="category-nav">
            <a href="/" class="${!currentCategory ? 'active' : ''}">همه محصولات</a>
            <a href="/?category=آرایشی" class="${currentCategory === 'آرایشی' ? 'active' : ''}">آرایشی</a>
            <a href="/?category=بهداشتی" class="${currentCategory === 'بهداشتی' ? 'active' : ''}">بهداشتی</a>
            <a href="/?category=مراقبت پوست" class="${currentCategory === 'مراقبت پوست' ? 'active' : ''}">مراقبت پوست</a>
        </nav>`
    ;
    return `
        <header>
            <div class="header-top">
                <div class="user-menu">${userMenu}</div>
                <div class="logo">
                    <h1>🌹 Rose Shop</h1>
                    <p>زیبایی شما، تخصص ماست</p>
                </div>
                <a href="/cart" class="cart-btn">🛒 سبد خرید (${myCart.length})</a>
            </div>
            
            <form action="/" method="GET" class="search-form">
                ${currentCategory ? `<input type="hidden" name="category" value="${escapeHtml(currentCategory)}">` : ''}
                <input type="text" name="q" value="${escapeHtml(searchQuery)}" placeholder="جستجوی محصول...">
                <button type="submit">🔍</button>
            </form>

            ${categoriesMenu}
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
        res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>سوابق خرید</title><link rel="stylesheet" href="/style.css"></head><body style="padding:20px;">${getHeader(req)}<div class="container" style="max-width:800px; margin-top:30px;"><h2 style="text-align:center; margin-bottom:20px;">🧾 سوابق خرید شما (${req.session.user.name})</h2><table><thead><tr><th>کد سفارش</th><th>مبلغ کل</th><th>تاریخ</th><th>وضعیت</th></tr></thead><tbody>${ordersHTML}</tbody></table><div style="text-align:center; margin-top:20px;"><a href="/" class="btn btn-pink" style="display:inline-block; width:auto; padding:10px 30px;">بازگشت به فروشگاه</a></div></div></body></html>`);
    });
});

// ==================== بخش فروشگاه با فیلتر دسته‌بندی ====================

app.get('/', (req, res) => {
    const searchQuery = req.query.q || '';
    const categoryFilter = req.query.category || '';

    let sql = `SELECT * FROM products WHERE 1=1`;
    let params = [];

    if (searchQuery) {
        sql += ` AND (title LIKE ? OR description LIKE ?)`;
        params.push(`%${searchQuery}%`, `%${searchQuery}%`);
    }

    if (categoryFilter) {
        sql += ` AND category = ?`;
        params.push(categoryFilter);
    }

    db.all(sql, params, (err, rows) => {
        if (err) return res.status(500).send('Database error');
        
        let productsHTML = '';
        if (rows.length === 0) {
            productsHTML = `<h2 style="text-align:center; width:100%; color:#be185d; margin-top:50px;">محصولی با این مشخصات پیدا نشد.</h2>`;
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

// صفحه جزئیات محصول
app.get('/product/:id', (req, res) => {
    db.get(`SELECT * FROM products WHERE id = ?`, [req.params.id], (err, product) => {
        if (err || !product) return res.status(404).send('محصول پیدا نشد!');
        const imageUrl = product.image_url ? escapeHtml(product.image_url) : 'https://placehold.co/400x300/png?text=No+Image';
        
        res.send(`
            <!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>${escapeHtml(product.title)}</title>
            <link rel="stylesheet" href="/style.css">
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
                            ${product.category ? `<div class="spec-row"><div class="spec-title">دسته‌بندی:</div><div class="spec-value">${escapeHtml(product.category)}</div></div>` : ''}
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
    res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>تسویه حساب</title><link rel="stylesheet" href="/style.css"></head><body>${getHeader(req)}<div class="form-container"><h2 style="text-align:center; margin-bottom:20px;">تکمیل اطلاعات خرید</h2><form action="/payment" method="POST"><div class="form-row"><div class="form-col"><label>نام *</label><input type="text" name="first_name" required></div><div class="form-col"><label>نام خانوادگی *</label><input type="text" name="last_name" required></div></div><div class="form-row"><div class="form-col"><label>موبایل *</label><input type="text" name="mobile" placeholder="09..." required></div><div class="form-col"><label>تلفن ثابت (اختیاری)</label><input type="text" name="phone"></div></div><div class="form-row"><div class="form-col"><label>استان *</label><input type="text" name="province" placeholder="مثلا: تهران" required></div><div class="form-col"><label>شهر *</label><input type="text" name="city" required></div></div><div class="form-row"><div class="form-col"><label>آدرس دقیق پستی *</label><textarea name="address" rows="3" required></textarea></div></div><div class="form-row"><div class="form-col"><label>کد پستی *</label><input type="text" name="postal_code" required></div><div class="form-col"><label>پیام شما (اختیاری)</label><textarea name="notes" rows="1"></textarea></div></div><button type="submit" class="btn btn-green" style="margin-top:20px;">انتقال به درگاه پرداخت</button></form></div></body></html>`);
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
    db.run(`INSERT INTO orders (first_name, last_name, mobile, phone, province, city, address, postal_code, notes, total_price, cart_items, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [first_name, last_name, mobile, phone, province, city, address, postal_code, notes, total_price, cartString, user_id], function (err) {
        if (err) return res.status(500).send('خطا در ذخیره سفارش');
        myCart = []; 
        res.send(`<body style="text-align:center; margin-top:100px;"><h1 style="color:#10b981; margin-bottom:20px;">پرداخت با موفقیت انجام شد و سفارش ثبت گردید! 🎉</h1><p style="margin-bottom:20px;">شماره پیگیری سفارش شما: <strong>${this.lastID}</strong></p><a href="/" class="btn btn-pink" style="display:inline-block; width:auto; padding:12px 30px;">بازگشت به فروشگاه</a><br><a href="/my-orders" class="btn btn-green" style="display:inline-block; width:auto; padding:12px 30px; margin-top:10px;">مشاهده سوابق خرید</a></body>`);
    });
});

// ==================== پنل ادمین ====================

app.get('/admin', (req, res) => { 
    res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>ورود ادمین</title><link rel="stylesheet" href="/style.css"><style>body{display:flex; justify-content:center; align-items:center; height:100vh;}</style></head><body><div class="form-container" style="width: 350px;"><h2 style="text-align:center; margin-bottom:20px;">پنل مدیریت Rose Shop</h2><form action="/admin/login" method="POST" style="display:flex; flex-direction:column; gap:15px;"><input type="text" name="username" placeholder="نام کاربری" required><input type="password" name="password" placeholder="رمز عبور" required><button type="submit" class="btn btn-pink">ورود</button></form></div></body></html>`); 
});

app.post('/admin/login', (req, res) => {
    const adminUser = process.env.ADMIN_USERNAME || 'admin';
    const adminPass = process.env.ADMIN_PASSWORD || '123456';

    if (req.body.username === adminUser && req.body.password === adminPass) {
        res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>داشبورد مدیریت</title><link rel="stylesheet" href="/style.css"><style>body{display:flex; justify-content:center; align-items:center; height:100vh;} .menu-card{background:white;padding:40px;border-radius:15px;box-shadow:0 5px 15px rgba(0,0,0,0.1);text-align:center; width:350px;} a{display:block; margin-bottom:15px; text-decoration:none;}</style></head><body><div class="menu-card"><h2 style="margin-bottom:25px;">🌹 خوش آمدید ادمین</h2><a href="/admin/add-product" class="btn btn-pink">➕ افزودن محصول جدید</a><a href="/admin/products" class="btn btn-green">📦 مدیریت محصولات</a><a href="/admin/orders" class="btn btn-pink">🧾 سفارشات کاربران</a><a href="/" class="btn btn-green">🏠 بازگشت به فروشگاه</a></div></body></html>`);
    } else {
        res.send('<body style="text-align:center; margin-top:50px;"><h1 style="color:red;">نام کاربری یا رمز عبور اشتباه است!</h1><a href="/admin">تلاش مجدد</a></body>');
    }
});

// فرم افزودن محصول
app.get('/admin/add-product', (req, res) => {
    res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>افزودن محصول</title><link rel="stylesheet" href="/style.css"><style>body{display:flex; justify-content:center; align-items:flex-start; padding:40px 0;}</style></head><body><div class="form-container" style="width:600px;"><h2 style="text-align:center; margin-bottom:20px;">افزودن محصول جدید</h2><form action="/admin/add-product" method="POST" enctype="multipart/form-data">
        <div class="form-row"><div class="form-col"><label>عنوان محصول *</label><input type="text" name="title" required></div><div class="form-col"><label>قیمت (تومان) *</label><input type="number" name="price" required></div></div>
        <div class="form-row"><div class="form-col"><label>دسته‌بندی</label><select name="category"><option value="آرایشی">آرایشی</option><option value="بهداشتی">بهداشتی</option><option value="مراقبت پوست">مراقبت پوست</option></select></div><div class="form-col"><label>موجودی</label><input type="number" name="stock" value="0"></div></div>
        <div class="form-row"><div class="form-col"><label>برند</label><input type="text" name="brand"></div><div class="form-col"><label>حجم</label><input type="text" name="volume" placeholder="مثلا: 200ml"></div></div>
        <div class="form-row"><div class="form-col"><label>نوع پوست</label><input type="text" name="skin_type" placeholder="خشک / چرب / نرمال"></div><div class="form-col"><label>امتیاز</label><input type="number" step="0.1" name="rating" value="5.0"></div></div>
        <div class="form-row"><div class="form-col"><label>ترکیبات</label><textarea name="ingredients" rows="2"></textarea></div></div>
        <div class="form-row"><div class="form-col"><label>فواید</label><textarea name="benefits" rows="2"></textarea></div></div>
        <div class="form-row"><div class="form-col"><label>نحوه استفاده</label><textarea name="how_to_use" rows="2"></textarea></div></div>
        <div class="form-row"><div class="form-col"><label>توضیحات</label><textarea name="description" rows="3"></textarea></div></div>
        <div class="form-row"><div class="form-col"><label>تصویر محصول</label><input type="file" name="image" accept="image/*"></div></div>
        <button type="submit" class="btn btn-green" style="margin-top:20px;">ثبت محصول</button>
        <p style="text-align:center; margin-top:15px;"><a href="/admin/products" style="color:#ec4899;">بازگشت به لیست محصولات</a></p>
    </form></div></body></html>`);
});

// ثبت محصول در دیتابیس
app.post('/admin/add-product', upload.single('image'), (req, res) => {
    const { title, price, description, category, stock, rating, brand, ingredients, skin_type, benefits, how_to_use, volume } = req.body;
    const image_url = req.file ? `/uploads/${req.file.filename}` : '';

    db.run(
        `INSERT INTO products (title, price, description, image_url, category, stock, rating, brand, ingredients, skin_type, benefits, how_to_use, volume) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [title, price, description || '', image_url, category || '', stock || 0, rating || 5.0, brand || '', ingredients || '', skin_type || '', benefits || '', how_to_use || '', volume || ''],
        function (err) {
            if (err) return res.status(500).send('خطا در ثبت محصول: ' + err.message);
            res.redirect('/admin/products');
        }
    );
});

// لیست محصولات برای مدیریت
app.get('/admin/products', (req, res) => {
    db.all(`SELECT * FROM products ORDER BY id DESC`, [], (err, rows) => {
        if (err) return res.status(500).send('خطا در خواندن محصولات');
        let listHTML = rows.length === 0 ? '<tr><td colspan="7" style="text-align:center; padding:20px;">هنوز محصولی ثبت نشده است.</td></tr>' : '';
        rows.forEach(p => {
            listHTML += `<tr>
                <td>${p.id}</td>
                <td><img src="${escapeHtml(p.image_url) || 'https://placehold.co/60x60'}" style="width:50px; height:50px; object-fit:cover; border-radius:5px;"></td>
                <td>${escapeHtml(p.title)}</td>
                <td>${escapeHtml(p.category)}</td>
                <td>${escapeHtml(p.price)} تومان</td>
                <td>${escapeHtml(p.stock ?? 0)}</td>
                <td style="white-space:nowrap;"><a href="/admin/edit-product/${p.id}" class="btn btn-pink" style="padding:5px 10px; font-size:13px; width:auto;">ویرایش</a> <a href="/admin/delete-product/${p.id}" class="btn btn-red" style="padding:5px 10px; font-size:13px; width:auto;" onclick="return confirm('محصول حذف شود؟');">حذف</a></td>
            </tr>`;
        });
        res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>مدیریت محصولات</title><link rel="stylesheet" href="/style.css"></head><body style="padding:20px;"><div class="container" style="max-width:1000px;"><h2 style="text-align:center; margin-bottom:20px;">📦 مدیریت محصولات (${rows.length} محصول)</h2><table><thead><tr><th>کد</th><th>تصویر</th><th>عنوان</th><th>دسته</th><th>قیمت</th><th>موجودی</th><th>عملیات</th></tr></thead><tbody>${listHTML}</tbody></table><div style="text-align:center; margin-top:25px;"><a href="/admin/add-product" class="btn btn-green" style="display:inline-block; width:auto; padding:10px 30px;">➕ افزودن محصول جدید</a> <a href="/" class="btn btn-pink" style="display:inline-block; width:auto; padding:10px 30px;">بازگشت به فروشگاه</a></div></div></body></html>`);
    });
});

// فرم ویرایش محصول
app.get('/admin/edit-product/:id', (req, res) => {
    db.get(`SELECT * FROM products WHERE id = ?`, [req.params.id], (err, p) => {
        if (err || !p) return res.status(404).send('محصول پیدا نشد!');
        res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>ویرایش محصول</title><link rel="stylesheet" href="/style.css"><style>body{display:flex; justify-content:center; align-items:flex-start; padding:40px 0;}</style></head><body><div class="form-container" style="width:600px;"><h2 style="text-align:center; margin-bottom:20px;">ویرایش محصول: ${escapeHtml(p.title)}</h2><form action="/admin/edit-product/${p.id}" method="POST" enctype="multipart/form-data">
            <div class="form-row"><div class="form-col"><label>عنوان *</label><input type="text" name="title" value="${escapeHtml(p.title)}" required></div><div class="form-col"><label>قیمت *</label><input type="number" name="price" value="${escapeHtml(p.price)}" required></div></div>
            <div class="form-row"><div class="form-col"><label>دسته‌بندی</label><select name="category"><option value="آرایشی" ${p.category === 'آرایشی' ? 'selected' : ''}>آرایشی</option><option value="بهداشتی" ${p.category === 'بهداشتی' ? 'selected' : ''}>بهداشتی</option><option value="مراقبت پوست" ${p.category === 'مراقبت پوست' ? 'selected' : ''}>مراقبت پوست</option></select></div><div class="form-col"><label>موجودی</label><input type="number" name="stock" value="${escapeHtml(p.stock ?? 0)}"></div></div>
            <div class="form-row"><div class="form-col"><label>برند</label><input type="text" name="brand" value="${escapeHtml(p.brand)}"></div><div class="form-col"><label>حجم</label><input type="text" name="volume" value="${escapeHtml(p.volume)}"></div></div>
            <div class="form-row"><div class="form-col"><label>نوع پوست</label><input type="text" name="skin_type" value="${escapeHtml(p.skin_type)}"></div><div class="form-col"><label>امتیاز</label><input type="number" step="0.1" name="rating" value="${escapeHtml(p.rating ?? 5.0)}"></div></div>
            <div class="form-row"><div class="form-col"><label>ترکیبات</label><textarea name="ingredients" rows="2">${escapeHtml(p.ingredients)}</textarea></div></div>
            <div class="form-row"><div class="form-col"><label>فواید</label><textarea name="benefits" rows="2">${escapeHtml(p.benefits)}</textarea></div></div>
            <div class="form-row"><div class="form-col"><label>نحوه استفاده</label><textarea name="how_to_use" rows="2">${escapeHtml(p.how_to_use)}</textarea></div></div>
            <div class="form-row"><div class="form-col"><label>توضیحات</label><textarea name="description" rows="3">${escapeHtml(p.description)}</textarea></div></div>
            <div class="form-row"><div class="form-col"><label>تصویر فعلی</label><img src="${escapeHtml(p.image_url) || 'https://placehold.co/100x100'}" style="width:100px; border-radius:5px; margin-bottom:10px;"><label>تصویر جدید (اختیاری)</label><input type="file" name="image" accept="image/*"></div></div>
            <button type="submit" class="btn btn-green" style="margin-top:20px;">ذخیره تغییرات</button>
            <p style="text-align:center; margin-top:15px;"><a href="/admin/products" style="color:#ec4899;">بازگشت</a></p>
        </form></div></body></html>`);
    });
});

// ذخیره ویرایش محصول
app.post('/admin/edit-product/:id', upload.single('image'), (req, res) => {
    const { title, price, description, category, stock, rating, brand, ingredients, skin_type, benefits, how_to_use, volume } = req.body;
    const id = req.params.id;

    db.get(`SELECT * FROM products WHERE id = ?`, [id], (err, p) => {
        if (err || !p) return res.status(404).send('محصول پیدا نشد!');
        const image_url = req.file ? `/uploads/${req.file.filename}` : p.image_url;
        db.run(
            `UPDATE products SET title = ?, price = ?, description = ?, image_url = ?, category = ?, stock = ?, rating = ?, brand = ?, ingredients = ?, skin_type = ?, benefits = ?, how_to_use = ?, volume = ? WHERE id = ?`,
            [title, price, description || '', image_url, category || '', stock || 0, rating || 5.0, brand || '', ingredients || '', skin_type || '', benefits || '', how_to_use || '', volume || '', id],
            function (err2) {
                if (err2) return res.status(500).send('خطا در ویرایش محصول: ' + err2.message);
                res.redirect('/admin/products');
            }
        );
    });
});

// حذف محصول
app.get('/admin/delete-product/:id', (req, res) => {
    db.run(`DELETE FROM products WHERE id = ?`, [req.params.id], function (err) {
        res.redirect('/admin/products');
    });
});

// لیست سفارشات برای ادمین
app.get('/admin/orders', (req, res) => {
    db.all(`SELECT * FROM orders ORDER BY id DESC`, [], (err, rows) => {
        if (err) return res.status(500).send('خطا در خواندن سفارشات');
        let ordersHTML = rows.length === 0 ? '<tr><td colspan="8" style="text-align:center; padding:20px;">هنوز سفارشی ثبت نشده است.</td></tr>' : '';
        rows.forEach(o => {
            ordersHTML += `<tr>
                <td>${o.id}</td>
                <td>${escapeHtml(o.first_name)} ${escapeHtml(o.last_name)}</td>
                <td>${escapeHtml(o.mobile)}</td>
                <td style="font-size:13px;">${escapeHtml(o.province)} - ${escapeHtml(o.city)}<br>${escapeHtml(o.address)}<br>کد پستی: ${escapeHtml(o.postal_code)}</td>
                <td style="font-weight:bold; color:#ec4899;">${escapeHtml(o.total_price)} تومان</td>
                <td style="font-size:12px; max-width:180px; word-break:break-all;">${escapeHtml(o.cart_items)}</td>
                <td style="font-size:12px;">${o.order_date}</td>
                <td>${o.user_id ? 'کاربر ' + o.user_id : 'مهمان'}</td>
            </tr>`;
        });
        res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>سفارشات</title><link rel="stylesheet" href="/style.css"></head><body style="padding:20px;"><div class="container" style="max-width:1100px;"><h2 style="text-align:center; margin-bottom:20px;">🧾 سفارشات ثبت‌شده (${rows.length})</h2><table><thead><tr><th>کد</th><th>نام</th><th>موبایل</th><th>آدرس</th><th>مبلغ</th><th>اقلام</th><th>تاریخ</th><th>کاربر</th></tr></thead><tbody>${ordersHTML}</tbody></table><div style="text-align:center; margin-top:25px;"><a href="/" class="btn btn-pink" style="display:inline-block; width:auto; padding:10px 30px;">بازگشت به فروشگاه</a></div></div></body></html>`);
    });
});

app.listen(port, () => {
    console.log(`Rose Shop is running on http://localhost:${port}`);
});
