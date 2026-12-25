require('dotenv').config();
const express = require('express');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const multer = require('multer');
const fs = require('fs');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const { GoogleGenAI } = require('@google/genai');

const app = express();
const port = process.env.PORT || 3000;

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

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

// ===== ساخت و آپدیت جداول دیتابیس =====
db.run(`CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, price INTEGER, description TEXT, image_url TEXT)`);
db.run(`ALTER TABLE products ADD COLUMN category TEXT`, (err) => { });
db.run(`ALTER TABLE products ADD COLUMN stock INTEGER DEFAULT 0`, (err) => { });
db.run(`ALTER TABLE products ADD COLUMN rating REAL DEFAULT 0`, (err) => { });
db.run(`ALTER TABLE products ADD COLUMN brand TEXT`, (err) => { });
db.run(`ALTER TABLE products ADD COLUMN ingredients TEXT`, (err) => { });
db.run(`ALTER TABLE products ADD COLUMN skin_type TEXT`, (err) => { });
db.run(`ALTER TABLE products ADD COLUMN benefits TEXT`, (err) => { });
db.run(`ALTER TABLE products ADD COLUMN how_to_use TEXT`, (err) => { });
db.run(`ALTER TABLE products ADD COLUMN volume TEXT`, (err) => { });
db.run(`ALTER TABLE products ADD COLUMN discount INTEGER DEFAULT 0`, (err) => { });
db.run(`ALTER TABLE products ADD COLUMN is_new INTEGER DEFAULT 1`, (err) => { });

db.run(`CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, first_name TEXT, last_name TEXT, mobile TEXT, phone TEXT, province TEXT, city TEXT, address TEXT, postal_code TEXT, notes TEXT, total_price INTEGER, cart_items TEXT, order_date DATETIME DEFAULT CURRENT_TIMESTAMP, user_id INTEGER, status TEXT DEFAULT 'در حال پردازش')`);
db.run(`ALTER TABLE orders ADD COLUMN user_id INTEGER`, (err) => { });
db.run(`ALTER TABLE orders ADD COLUMN status TEXT DEFAULT 'در حال پردازش'`, (err) => { });

db.run(`CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, email TEXT UNIQUE, password TEXT)`);
db.run(`CREATE TABLE IF NOT EXISTS reviews (id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER, user_id INTEGER, user_name TEXT, rating INTEGER, comment TEXT, review_date DATETIME DEFAULT CURRENT_TIMESTAMP)`);

function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const META_HEAD = `<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">`;

// ==================== هدر و فوتر داینامیک ====================
function getHeader(req) {
    let userMenu = req.session.user
        ? `<div class="user-menu"><span>سلام، ${escapeHtml(req.session.user.name)}</span><br><a href="/my-orders">سوابق خرید</a> | <a href="/logout">خروج</a></div>`
        : `<a href="/login" class="user-menu">ورود / ثبت‌نام</a>`;

    const searchQuery = req.query.q || '';
    const currentCategory = req.query.category || '';
    const discountFilter = req.query.discount === '1';
    return `
        <div class="announcement-bar">
            <span>🚚 ارسال رایگان برای خرید بالای ۵۰۰,۰۰۰ تومان | 💳 پرداخت قسطی در ۴ قسط بدون بهره</span>
        </div>
        <header class="lux-header">
            <div class="header-top">
                <div class="logo">
                    <h1>🌹 Rose Shop</h1>
                    <p>زیبایی شما، تخصص ماست</p>
                </div>
                <nav class="lux-nav">
                    <a href="/">صفحه اصلی</a>
                    <a href="/#categories">دسته‌بندی</a>
                    <a href="/?discount=1#products">تخفیفات</a>
                    <a href="/contact">تماس با ما</a>
                    <a href="/about">درباره ما</a>
                </nav>
                <div class="header-actions">
                    ${userMenu}
                    <a href="/cart" class="cart-btn">🛒 سبد خرید (<span id="cart-count">${myCart.length}</span>)</a>
                </div>
            </div>
            <form action="/" method="GET" class="search-form">
                ${currentCategory ? `<input type="hidden" name="category" value="${escapeHtml(currentCategory)}">` : ''}
                <input type="text" name="q" value="${escapeHtml(searchQuery)}" placeholder="جستجو در محصولات...">
                <button type="submit">🔍</button>
            </form>
            <nav class="header-cat-nav">
                <a href="/#products" class="${(!currentCategory && !discountFilter) ? 'active' : ''}">همه محصولات</a>
                <a href="/?category=آرایشی#products" class="${currentCategory === 'آرایشی' ? 'active' : ''}">آرایشی</a>
                <a href="/?category=بهداشتی#products" class="${currentCategory === 'بهداشتی' ? 'active' : ''}">بهداشتی</a>
                <a href="/?category=مراقبت پوست#products" class="${currentCategory === 'مراقبت پوست' ? 'active' : ''}">مراقبت پوست</a>
                <a href="/?discount=1#products" class="${discountFilter ? 'active' : ''}">تخفیف‌دارها</a>
            </nav>
        </header>
        <div id="toast-box" class="toast-box"></div>
    `;
}

function getFooter() {
    return `
        <footer>
            <div class="footer-container">
                <div class="footer-section">
                    <h3>🌹 Rose Shop</h3>
                    <p>زیبایی شما، تخصص ماست. ارائه‌دهنده بهترین محصولات آرایشی و بهداشتی با ضمانت اصالت کالا و ارسال سریع به سراسر کشور.</p>
                </div>
                <div class="footer-section">
                    <h3>دسترسی سریع</h3>
                    <ul>
                        <li><a href="/">صفحه اصلی</a></li>
                        <li><a href="/?discount=1">تخفیفات روزانه</a></li>
                        <li><a href="/cart">سبد خرید</a></li>
                        <li><a href="/my-orders">سوابق خرید</a></li>
                    </ul>
                </div>
                <div class="footer-section">
                    <h3>خدمات مشتریان</h3>
                    <ul>
                        <li><a href="/contact">تماس با ما</a></li>
                        <li><a href="/about">درباره ما</a></li>
                        <li><a href="/terms">قوانین و مقررات</a></li>
                    </ul>
                </div>
                <div class="footer-section trust-badges">
                    <h3>نشان‌های اعتماد</h3>
                    <div class="badge-container">
                        <div class="badge">اینماد</div>
                        <div class="badge">ساماندهی</div>
                    </div>
                </div>
            </div>
            <div class="footer-bottom">
                <p>&copy; 2026 Rose Shop. تمامی حقوق محفوظ است.</p>
            </div>
        </footer>
    `;
}

function renderStaticPage(req, res, title, content) {
    res.send(`
        <!DOCTYPE html><html lang="fa" dir="rtl"><head>${META_HEAD}<title>${title} - Rose Shop</title><link rel="stylesheet" href="/style.css"></head><body>
            ${getHeader(req)}
            <div class="container" style="max-width:800px; margin-top:50px; margin-bottom:50px; min-height: 50vh;">
                <h2 style="color:#4b1526; margin-bottom: 20px; text-align: center;">${title}</h2>
                <div style="line-height: 1.8; color: #4a5568; font-size: 16px;">
                    ${content}
                </div>
                <div style="text-align:center; margin-top:40px;"><a href="/" class="btn btn-plum" style="display:inline-block; width:auto; padding:10px 30px;">بازگشت به فروشگاه</a></div>
            </div>
            ${getFooter()}
        </body></html>
    `);
}

// ==================== صفحات فوتر ====================
app.get('/about', (req, res) => {
    renderStaticPage(req, res, 'درباره ما', '<p>به Rose Shop خوش آمدید. ما با هدف ارائه بهترین و باکیفیت‌ترین محصولات آرایشی و بهداشتی از برندهای معتبر داخلی و خارجی فعالیت خود را آغاز کرده‌ایم. رضایت شما، بزرگترین افتخار ماست.</p>');
});

app.get('/contact', (req, res) => {
    renderStaticPage(req, res, 'تماس با ما و مشاوره', '<p>برای دریافت مشاوره تخصصی پوست و مو یا پیگیری سفارش، از راه‌های زیر با ما در ارتباط باشید:</p><ul style="margin-top:15px; line-height:2;"><li>تلفن پشتیبانی و مشاوره: ۰۲۱-۱۲۳۴۵۶۷۸</li><li>ایمیل: support@roseshop.com</li><li>آدرس: تهران، خیابان ولیعصر، پلاک ۱۲۳</li><li>ساعات پاسخگویی: شنبه تا پنجشنبه ۹ الی ۱۸</li></ul>');
});

app.get('/terms', (req, res) => {
    renderStaticPage(req, res, 'قوانین و مقررات', '<p>استفاده از خدمات Rose Shop به معنای پذیرش قوانین زیر است:</p><ul style="margin-top:15px; line-height:2;"><li>تمامی محصولات دارای ضمانت اصالت هستند.</li><li>ارسال سفارشات پس از تایید پرداخت انجام می‌شود.</li><li>در صورت وجود مشکل در کالا، تا ۷ روز امکان مرجوعی وجود دارد.</li></ul>');
});

// ==================== بخش کاربران ====================
app.get('/register', (req, res) => {
    res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head>${META_HEAD}<title>ثبت‌نام</title><link rel="stylesheet" href="/style.css"><style>body{display:flex; justify-content:center; align-items:center; height:100vh;}</style></head><body><div class="form-container" style="width: 350px;"><h2 style="text-align:center; margin-bottom:20px;">ثبت‌نام در Rose Shop</h2><form action="/register" method="POST" style="display:flex; flex-direction:column; gap:15px;"><input type="text" name="name" placeholder="نام و نام خانوادگی" required><input type="email" name="email" placeholder="ایمیل" required><input type="password" name="password" placeholder="رمز عبور" required><button type="submit" class="btn btn-plum">ثبت‌نام</button><p style="text-align:center; font-size:14px;">حساب دارید؟ <a href="/login" style="color:#6b1d35;">وارد شوید</a></p></form></div></body></html>`);
});

app.post('/register', (req, res) => {
    const { name, email, password } = req.body;
    bcrypt.hash(password, 10, (err, hash) => {
        if (err) return res.status(500).send('خطا در امنیت رمز');
        db.run(`INSERT INTO users (name, email, password) VALUES (?, ?, ?)`, [name, email, hash], function (err) {
            if (err) return res.send(`<body style="text-align:center; margin-top:50px;"><h1 style="color:red;">این ایمیل قبلا ثبت شده است!</h1><a href="/register">تلاش مجدد</a></body>`);
            res.redirect('/login');
        });
    });
});

app.get('/login', (req, res) => {
    res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head>${META_HEAD}<title>ورود</title><link rel="stylesheet" href="/style.css"><style>body{display:flex; justify-content:center; align-items:center; height:100vh;}</style></head><body><div class="form-container" style="width: 350px;"><h2 style="text-align:center; margin-bottom:20px;">ورود به Rose Shop</h2><form action="/login" method="POST" style="display:flex; flex-direction:column; gap:15px;"><input type="email" name="email" placeholder="ایمیل" required><input type="password" name="password" placeholder="رمز عبور" required><button type="submit" class="btn btn-plum">ورود</button><p style="text-align:center; font-size:14px;">حساب ندارید؟ <a href="/register" style="color:#6b1d35;">ثبت‌نام کنید</a></p></form></div></body></html>`);
});

app.post('/login', (req, res) => {
    const { email, password } = req.body;
    db.get(`SELECT * FROM users WHERE email = ?`, [email], (err, user) => {
        if (err || !user) return res.send(`<body style="text-align:center; margin-top:50px;"><h1 style="color:red;">ایمیل یا رمز عبور اشتباه است!</h1><a href="/login">تلاش مجدد</a></body>`);
        bcrypt.compare(password, user.password, (err, isMatch) => {
            if (isMatch) { req.session.user = user; res.redirect('/'); }
            else { res.send(`<body style="text-align:center; margin-top:50px;"><h1 style="color:red;">ایمیل یا رمز عبور اشتباه است!</h1><a href="/login">تلاش مجدد</a></body>`); }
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
            ordersHTML += `<tr><td>${o.id}</td><td style="font-weight:bold; color:#6b1d35;">${Number(o.total_price).toLocaleString('fa-IR')} تومان</td><td>${o.order_date}</td><td>${escapeHtml(o.status || 'در حال پردازش')}</td></tr>`;
        });
        res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head>${META_HEAD}<title>سوابق خرید</title><link rel="stylesheet" href="/style.css"></head><body>${getHeader(req)}<div class="container" style="max-width:800px; margin-top:30px; margin-bottom:50px;"><h2 style="text-align:center; margin-bottom:20px;">🧾 سوابق خرید شما (${escapeHtml(req.session.user.name)})</h2><table><thead><tr><th>کد سفارش</th><th>مبلغ کل</th><th>تاریخ</th><th>وضعیت</th></tr></thead><tbody>${ordersHTML}</tbody></table><div style="text-align:center; margin-top:20px;"><a href="/" class="btn btn-plum" style="display:inline-block; width:auto; padding:10px 30px;">بازگشت به فروشگاه</a></div></div>${getFooter()}</body></html>`);
    });
});

// ==================== صفحه اصلی ====================
app.get('/', (req, res) => {
    const searchQuery = req.query.q || '';
    const categoryFilter = req.query.category || '';
    const subFilter = req.query.sub || '';
    const discountFilter = req.query.discount === '1';
    const brandFilter = req.query.brand === '1';

    let sql = `SELECT * FROM products WHERE 1=1`;
    let params = [];

    if (searchQuery) {
        sql += ` AND (title LIKE ? OR description LIKE ? OR brand LIKE ?)`;
        params.push(`%${searchQuery}%`, `%${searchQuery}%`, `%${searchQuery}%`);
    }
    if (categoryFilter) {
        sql += ` AND category = ?`;
        params.push(categoryFilter);
    }
    if (discountFilter) {
        sql += ` AND discount > 0`;
    }
    if (brandFilter) {
        sql += ` AND brand IS NOT NULL AND brand != ''`;
    }
    if (subFilter) {
        const parts = subFilter.split('|');
        const conds = parts.map(() => `(title LIKE ? OR description LIKE ? OR brand LIKE ?)`).join(' OR ');
        sql += ` AND (${conds})`;
        parts.forEach(part => {
            params.push(`%${part}%`, `%${part}%`, `%${part}%`);
        });
    }
    sql += ` ORDER BY id DESC`;

    db.all(sql, params, (err, rows) => {
        if (err) return res.status(500).send('Database error');

        const realDiscounted = rows.filter(p => p.discount && parseInt(p.discount) > 0);

        const renderDiscountCard = (p) => {
            const imageUrl = p.image_url ? escapeHtml(p.image_url) : 'https://placehold.co/300x300/f9e8ed/4b1526?text=Rose+Shop';
            const discount = parseInt(p.discount) || 0;
            const oldPrice = discount > 0 && discount < 100 ? Math.round(p.price / (1 - discount / 100)) : Math.round(p.price * 1.15);
            return `
                <div class="discount-card">
                    <div class="discount-badge">${discount}٪</div>
                    <a href="/product/${p.id}">
                        <img src="${imageUrl}" alt="${escapeHtml(p.title)}">
                    </a>
                    <h4>${escapeHtml(p.title)}</h4>
                    <div class="discount-rating">⭐ ${p.rating > 0 ? p.rating.toFixed(1) : '۵.۰'}</div>
                    <div class="discount-prices">
                        <del>${Number(oldPrice).toLocaleString('fa-IR')} تومان</del>
                        <span>${Number(p.price).toLocaleString('fa-IR')} تومان</span>
                    </div>
                    <button onclick="addToCart(${p.id}, this)" class="mini-cart-btn" title="افزودن به سبد خرید">🛒 افزودن</button>
                </div>
            `;
        };

        const discountsHTML = realDiscounted.length > 0
            ? realDiscounted.slice(0, 4).map(renderDiscountCard).join('')
            : `<div style="grid-column: 1/-1; text-align:center; padding:25px; color:#f3cfd8; background:rgba(255,255,255,0.08); border-radius:12px; line-height:1.9;">در حال حاضر تخفیف فعالی ثبت نشده است.<br><small>از پنل ادمین برای محصولات درصد تخفیف تعیین کنید تا اینجا نمایش داده شوند.</small></div>`;

        let productsHTML = '';
        if (rows.length === 0) {
            productsHTML = `<div style="grid-column: 1/-1; text-align:center; padding:40px 20px; color:#4b1526;"><h3 style="margin-bottom:15px;">محصولی با این مشخصات پیدا نشد.</h3><a href="/" class="btn btn-plum" style="display:inline-block; width:auto; padding:10px 25px;">مشاهده همه محصولات</a></div>`;
        } else {
            rows.forEach(p => {
                const imageUrl = p.image_url ? escapeHtml(p.image_url) : 'https://placehold.co/250x250/f9e8ed/4b1526?text=Rose+Shop';
                const discount = p.discount ? parseInt(p.discount) : 0;
                const isNew = (p.is_new === 1 || p.is_new === null || p.is_new === undefined);
                let badgesHTML = '';
                let oldPriceHTML = '';
                if (discount > 0 && discount < 100) {
                    const oldPrice = Math.round(p.price / (1 - discount / 100));
                    badgesHTML += `<span class="badge-discount">${discount}٪ تخفیف</span>`;
                    oldPriceHTML = `<del class="old-price">${Number(oldPrice).toLocaleString('fa-IR')} تومان</del>`;
                }
                if (isNew) badgesHTML += `<span class="badge-new">جدید</span>`;
                const installment = Math.round(p.price / 4);

                productsHTML += `
                    <div class="product-card">
                        <div class="card-badges">${badgesHTML}</div>
                        <a href="/product/${p.id}" class="card-img-link">
                            <img src="${imageUrl}" alt="${escapeHtml(p.title)}">
                        </a>
                        <a href="/product/${p.id}" class="card-title-link">
                            <h3>${escapeHtml(p.title)}</h3>
                        </a>
                        <div class="card-rating">⭐ ${p.rating > 0 ? p.rating.toFixed(1) : '۵.۰'}</div>
                        <div class="price-row">
                            <p class="price">${Number(p.price).toLocaleString('fa-IR')} تومان</p>
                            ${oldPriceHTML}
                        </div>
                        <span class="installment-text">هر قسط ۴ ماهه: ${installment.toLocaleString('fa-IR')} تومان</span>
                        <button onclick="addToCart(${p.id}, this)" class="btn btn-plum btn-add-cart">🛒 افزودن به سبد خرید</button>
                    </div>
                `;
            });
        }

        // ۸ دسته‌بندی با عکس‌های واقعی و لوکس (مسیر محلی + Fallback لینک اصلی)
        const categoryCards = [
            {
                title: 'آرایش صورت',
                link: '/?category=آرایشی&sub=صورت|پودر|رژگونه|برایمر|کانسیلر|بیس',
                local: '/images/cat-1.jpg',
                fallback: 'https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=500&q=80'
            },
            {
                title: 'آرایش چشم و ابرو',
                link: '/?category=آرایشی&sub=چشم|ریمل|ابرو|خط چشم|سایه',
                local: '/images/cat-2.jpg',
                fallback: 'https://images.unsplash.com/photo-1631214524020-7e18db9a8f92?auto=format&fit=crop&w=500&q=80'
            },
            {
                title: 'آرایش لب',
                link: '/?category=آرایشی&sub=لب|رژ|بالم',
                local: '/images/cat-3.jpg',
                fallback: 'https://images.unsplash.com/photo-1586495777744-4413f21062fa?auto=format&fit=crop&w=500&q=80'
            },
            {
                title: 'مراقبت از پوست',
                link: '/?category=مراقبت پوست',
                local: '/images/cat-4.jpg',
                fallback: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?auto=format&fit=crop&w=500&q=80'
            },
            {
                title: 'مراقبت از مو',
                link: '/?category=بهداشتی&sub=مو|شامپو|ماسک|سرم مو',
                local: '/images/cat-5.jpg',
                fallback: 'https://images.unsplash.com/photo-1522338242992-e1a54906a8da?auto=format&fit=crop&w=500&q=80'
            },
            {
                title: 'عطر و ادکلن',
                link: '/?category=بهداشتی&sub=عطر|ادکلن|خوشبو',
                local: '/images/cat-6.jpg',
                fallback: 'https://images.unsplash.com/photo-1541643600914-78b084683601?auto=format&fit=crop&w=500&q=80'
            },
            {
                title: 'ابزار آرایشی',
                link: '/?category=آرایشی&sub=ابزار|براش|قلم|پنبه',
                local: '/images/cat-7.jpg',
                fallback: 'https://images.unsplash.com/photo-1512496015851-a90fb38ba796?auto=format&fit=crop&w=500&q=80'
            },
            {
                title: 'برندها',
                link: '/?brand=1#products',
                local: '/images/cat-8.jpg',
                fallback: 'https://images.unsplash.com/photo-1598440947619-2c35fc9aa908?auto=format&fit=crop&w=500&q=80'
            }
        ];

        const categoriesHTML = categoryCards.map(c => `
            <a href="${c.link}" class="cat-card">
                <div class="cat-img-wrap">
                    <img src="${c.local}" alt="${c.title}" onerror="this.onerror=null;this.src='${c.fallback}';">
                </div>
                <span>${c.title}</span>
            </a>
        `).join('');

        const activeFilters = [];
        if (categoryFilter) activeFilters.push(`دسته: ${escapeHtml(categoryFilter)}`);
        if (subFilter) activeFilters.push(`زیرشاخه: ${escapeHtml(subFilter.split('|')[0])}`);
        if (searchQuery) activeFilters.push(`جستجو: ${escapeHtml(searchQuery)}`);
        if (discountFilter) activeFilters.push(`فقط محصولات تخفیف‌دار`);
        if (brandFilter) activeFilters.push(`فقط محصولات دارای برند`);

        const filterNoticeHTML = activeFilters.length > 0 ? `
            <div class="active-filter-bar">
                <span>🔎 فیلتر فعال: <strong>${activeFilters.join(' | ')}</strong> (${rows.length} محصول)</span>
                <a href="/#products" class="clear-filter-btn">حذف فیلتر ✕</a>
            </div>
        ` : '';

        res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head>${META_HEAD}<title>Rose Shop | فروشگاه آرایشی و بهداشتی</title><link rel="stylesheet" href="/style.css"></head><body>
            ${getHeader(req)}
            <!-- بنر اصلی (Hero) لوکس -->
            <section class="lux-hero">
                <div class="lux-hero-overlay">
                    <h2>دنیایی از کیفیت و زیبایی، به انتخاب شما</h2>
                    <p>مجموعه‌ای از بهترین محصولات آرایشی و بهداشتی، برای تجربه‌ای متفاوت از زیبایی و لطافت.</p>
                    <div class="lux-hero-btns">
                        <a href="#products" class="lux-btn-solid">مشاهده محصولات</a>
                        <a href="/contact" class="lux-btn-outline">دریافت مشاوره</a>
                    </div>
                </div>
            </section>

            <!-- دسته‌بندی‌های ۸ گانه با عکس واقعی -->
            <section id="categories" class="cat-section">
                <div class="cat-grid">
                    ${categoriesHTML}
                </div>
            </section>

            <!-- بخش تخفیفات روزانه -->
            <section id="discounts" class="daily-discount-section">
                <div class="discount-right">
                    <h2>تخفیفات روزانه</h2>
                    <p>خرید بهترین و جدیدترین محصولات آرایشی و مراقبتی با کیفیت ویژه</p>
                    <a href="/?discount=1#products" class="lux-btn-light">مشاهده همه محصولات</a>
                </div>
                <div class="discount-cards-wrap">
                    ${discountsHTML}
                </div>
            </section>

            <!-- بخش پرفروش‌ترین‌ها و محصولات -->
            <section id="products" class="best-sellers-section">
                <div class="section-header-row">
                    <h2>پرفروش‌ترین‌ها و محصولات فروشگاه</h2>
                    <a href="/">مشاهده همه</a>
                </div>
                <div class="filter-pills">
                    <a href="/#products" class="${(!categoryFilter && !subFilter && !discountFilter && !brandFilter && !searchQuery) ? 'active' : ''}">همه</a>
                    <a href="/?category=آرایشی#products" class="${categoryFilter === 'آرایشی' ? 'active' : ''}">آرایشی</a>
                    <a href="/?category=مراقبت پوست#products" class="${categoryFilter === 'مراقبت پوست' ? 'active' : ''}">مراقبت از پوست</a>
                    <a href="/?category=بهداشتی#products" class="${categoryFilter === 'بهداشتی' ? 'active' : ''}">بهداشتی</a>
                    <a href="/?discount=1#products" class="${discountFilter ? 'active' : ''}">تخفیف‌دارها</a>
                    <a href="/?brand=1#products" class="${brandFilter ? 'active' : ''}">برندها</a>
                </div>
                ${filterNoticeHTML}
                <div class="products-grid">${productsHTML}</div>
            </section>

            <!-- دو بنر پایین صفحه با عکس واقعی لوکس -->
            <section class="promo-duo">
                <a href="/?category=مراقبت پوست#products" class="promo-banner" style="background-image:url('/images/promo-skin.jpg'), url('https://images.unsplash.com/photo-1571781926291-c477ebfd024b?auto=format&fit=crop&w=800&q=80');">
                    <div class="promo-text">
                        <h3>کالکشن ویژه مراقبت پوست</h3>
                        <span>تا ۳۰٪ تخفیف ویژه</span>
                    </div>
                </a>
                <a href="/?category=آرایشی#products" class="promo-banner" style="background-image:url('/images/promo-luxury.jpg'), url('https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=800&q=80');">
                    <div class="promo-text">
                        <h3>عطر و آرایش لوکس</h3>
                        <span>ماندگاری و اصالت تضمینی</span>
                    </div>
                </a>
            </section>

            ${getFooter()}
            <script>
            function showToast(msg) {
                const box = document.getElementById('toast-box');
                if (!box) return;
                const item = document.createElement('div');
                item.className = 'toast-item';
                item.innerText = msg;
                box.appendChild(item);
                setTimeout(() => item.classList.add('show'), 10);
                setTimeout(() => {
                    item.classList.remove('show');
                    setTimeout(() => item.remove(), 300);
                }, 2600);
            }

            function addToCart(productId, btnEl) {
                fetch('/api/cart', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ productId: productId })
                })
                .then(response => response.json())
                .then(data => {
                    if(data.success) {
                        const countEl = document.getElementById('cart-count');
                        if (countEl) countEl.innerText = data.cartCount;
                        if (btnEl) {
                            const oldText = btnEl.innerText;
                            btnEl.innerText = '✓ اضافه شد';
                            btnEl.classList.add('added-feedback');
                            setTimeout(() => {
                                btnEl.innerText = oldText;
                                btnEl.classList.remove('added-feedback');
                            }, 1200);
                        }
                        showToast('محصول با موفقیت به سبد خرید اضافه شد 🛒');
                    }
                });
            }
            </script>
        </body></html>`);
    });
});

// ==================== جزئیات محصول ====================
app.get('/product/:id', (req, res) => {
    const productId = req.params.id;
    db.get(`SELECT * FROM products WHERE id = ?`, [productId], (err, product) => {
        if (err || !product) {
            return res.status(404).send(`
                <!DOCTYPE html><html lang="fa" dir="rtl"><head>${META_HEAD}<title>محصول یافت نشد</title><link rel="stylesheet" href="/style.css"></head><body>
                    ${getHeader(req)}
                    <div class="container" style="max-width:600px; text-align:center; margin-top:60px; margin-bottom:60px;">
                        <h2 style="color:#4b1526; margin-bottom:15px;">محصول مورد نظر یافت نشد!</h2>
                        <p style="color:#6e5d63; margin-bottom:25px;">ممکن است این محصول حذف شده باشد یا آدرس اشتباه باشد.</p>
                        <a href="/" class="btn btn-plum" style="display:inline-block; width:auto; padding:10px 30px;">بازگشت به فروشگاه</a>
                    </div>
                    ${getFooter()}
                </body></html>
            `);
        }
        const imageUrl = product.image_url ? escapeHtml(product.image_url) : 'https://placehold.co/400x300/f9e8ed/4b1526?text=Rose+Shop';

        db.all(`SELECT * FROM reviews WHERE product_id = ? ORDER BY id DESC`, [productId], (err, reviews) => {
            if (err) reviews = [];
            let reviewsHTML = reviews.length === 0 ? '<p style="color: gray;">هنوز نظری ثبت نشده است.</p>' : '';
            reviews.forEach(r => {
                let starsStr = '⭐'.repeat(r.rating);
                let formattedComment = escapeHtml(r.comment).replace(/\n/g, '<br>');
                reviewsHTML += `<div style="background: #fdf2f8; padding: 15px; border-radius: 10px; margin-bottom: 15px;"><div style="display: flex; justify-content: space-between; margin-bottom: 10px;"><strong>${escapeHtml(r.user_name)}</strong><span style="color: #f59e0b;">${starsStr}</span></div><p style="color: #4a5568;">${formattedComment}</p><small style="color: gray; display: block; margin-top: 10px;">${r.review_date}</small></div>`;
            });

            let reviewFormHTML = req.session.user ? `
                <div style="margin-top: 30px; background: white; padding: 20px; border-radius: 10px; border: 1px solid #eee;">
                    <h3 style="color: #4b1526; margin-bottom: 15px;">ثبت نظر و امتیاز</h3>
                    <form action="/product/${product.id}/review" method="POST" style="display: flex; flex-direction: column; gap: 15px;">
                        <div><label>امتیاز شما:</label><select name="rating" required style="width: 100%; padding: 10px; border-radius: 5px; border: 1px solid #ccc;"><option value="5">⭐⭐⭐⭐⭐ (عالی)</option><option value="4">⭐⭐⭐⭐ (خوب)</option><option value="3">⭐⭐⭐ (متوسط)</option><option value="2">⭐⭐ (ضعیف)</option><option value="1">⭐ (خیلی ضعیف)</option></select></div>
                        <div><label>نظر شما:</label><textarea name="comment" rows="3" required style="width: 100%; padding: 10px; border-radius: 5px; border: 1px solid #ccc;"></textarea></div>
                        <button type="submit" class="btn btn-plum">ثبت نظر</button>
                    </form>
                </div>` : `<div style="margin-top: 30px; text-align: center; padding: 20px; background: #fdf2f8; border-radius: 10px;"><p>برای ثبت نظر ابتدا <a href="/login" style="color: #6b1d35; font-weight: bold;">وارد شوید</a>.</p></div>`;

            res.send(`
                <!DOCTYPE html><html lang="fa" dir="rtl"><head>${META_HEAD}<title>${escapeHtml(product.title)}</title><link rel="stylesheet" href="/style.css"></head><body>
                    ${getHeader(req)}
                    <div class="product-detail">
                        <div class="product-image"><img src="${imageUrl}" alt="${escapeHtml(product.title)}"></div>
                        <div class="product-info">
                            <h1 style="color:#4b1526; margin-bottom: 10px;">${escapeHtml(product.title)}</h1>
                            <p style="font-size: 20px; color: #f59e0b; margin-bottom: 10px;">${product.rating > 0 ? '⭐ ' + product.rating.toFixed(1) + ' از ۵' : 'بدون امتیاز'}</p>
                            <p style="font-size: 24px; font-weight: bold; color: #4a5568; margin-bottom: 20px;">${Number(product.price).toLocaleString('fa-IR')} تومان</p>

                            <div style="margin-bottom: 20px;">
                                ${product.brand ? `<div class="spec-row"><div class="spec-title">برند:</div><div class="spec-value">${escapeHtml(product.brand)}</div></div>` : ''}
                                ${product.category ? `<div class="spec-row"><div class="spec-title">دسته‌بندی:</div><div class="spec-value">${escapeHtml(product.category)}</div></div>` : ''}
                                ${product.volume ? `<div class="spec-row"><div class="spec-title">حجم:</div><div class="spec-value">${escapeHtml(product.volume)}</div></div>` : ''}
                                ${product.skin_type ? `<div class="spec-row"><div class="spec-title">نوع پوست:</div><div class="spec-value">${escapeHtml(product.skin_type).replace(/\n/g, '<br>')}</div></div>` : ''}
                                ${product.ingredients ? `<div class="spec-row"><div class="spec-title">ترکیبات:</div><div class="spec-value">${escapeHtml(product.ingredients).replace(/\n/g, '<br>')}</div></div>` : ''}
                            </div>

                            <h3 style="color:#4b1526; margin-bottom: 10px;">توضیحات:</h3>
                            <p style="color: gray; line-height: 1.6; margin-bottom: 20px;">${escapeHtml(product.description).replace(/\n/g, '<br>') || 'توضیحاتی ثبت نشده است.'}</p>

                            ${product.benefits ? `<h3 style="color:#4b1526; margin-bottom: 10px;">فواید:</h3><p style="color: gray; line-height: 1.6; margin-bottom: 20px;">${escapeHtml(product.benefits).replace(/\n/g, '<br>')}</p>` : ''}
                            ${product.how_to_use ? `<h3 style="color:#4b1526; margin-bottom: 10px;">نحوه استفاده:</h3><p style="color: gray; line-height: 1.6; margin-bottom: 20px;">${escapeHtml(product.how_to_use).replace(/\n/g, '<br>')}</p>` : ''}
                            <button onclick="addToCart(${product.id}, this)" class="btn btn-plum" style="font-size: 18px; padding: 15px; margin-top: auto;">🛒 افزودن به سبد خرید</button>
                        </div>
                    </div>

                    <div class="container" style="max-width: 1000px; margin-bottom: 50px;">
                        <h2 style="color: #4b1526; margin-bottom: 20px;">💬 نظرات مشتریان</h2>
                        ${reviewsHTML}
                        ${reviewFormHTML}
                    </div>
                    ${getFooter()}
                    <script>
                    function showToast(msg) {
                        const box = document.getElementById('toast-box');
                        if (!box) return;
                        const item = document.createElement('div');
                        item.className = 'toast-item';
                        item.innerText = msg;
                        box.appendChild(item);
                        setTimeout(() => item.classList.add('show'), 10);
                        setTimeout(() => { item.classList.remove('show'); setTimeout(() => item.remove(), 300); }, 2600);
                    }
                    function addToCart(productId, btnEl) {
                        fetch('/api/cart', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ productId: productId })
                        })
                        .then(response => response.json())
                        .then(data => {
                            if(data.success) {
                                const countEl = document.getElementById('cart-count');
                                if (countEl) countEl.innerText = data.cartCount;
                                if (btnEl) {
                                    const oldText = btnEl.innerText;
                                    btnEl.innerText = '✓ اضافه شد';
                                    setTimeout(() => { btnEl.innerText = oldText; }, 1200);
                                }
                                showToast('محصول با موفقیت به سبد خرید اضافه شد 🛒');
                            }
                        });
                    }
                    </script>
                </body></html>
            `);
        });
    });
});

app.post('/product/:id/review', (req, res) => {
    if (!req.session.user) return res.redirect('/login');
    const productId = req.params.id;
    const { rating, comment } = req.body;
    const userId = req.session.user.id;
    const userName = req.session.user.name;
    db.run(`INSERT INTO reviews (product_id, user_id, user_name, rating, comment) VALUES (?, ?, ?, ?, ?)`,
        [productId, userId, userName, parseInt(rating), comment],
        function (err) {
            if (err) return res.status(500).send('خطا در ثبت نظر');
            db.get(`SELECT AVG(rating) as avgRating FROM reviews WHERE product_id = ?`, [productId], (err, row) => {
                if (!err && row.avgRating) { db.run(`UPDATE products SET rating = ? WHERE id = ?`, [row.avgRating, productId]); }
                res.redirect(`/product/${productId}`);
            });
        });
});

// ==================== سبد خرید و پرداخت ====================
app.post('/api/cart', (req, res) => { myCart.push(req.body.productId); res.json({ success: true, cartCount: myCart.length }); });
app.get('/remove-from-cart/:id', (req, res) => { const index = myCart.indexOf(parseInt(req.params.id)); if (index > -1) myCart.splice(index, 1); res.redirect('/cart'); });

app.get('/cart', (req, res) => {
    if (myCart.length === 0) return res.send(`<body>${getHeader(req)}<div style="text-align:center; padding-top:50px; min-height: 60vh;"><h2>سبد خرید شما خالی است! 🛒</h2><a href="/" class="btn btn-plum" style="max-width:200px; display:inline-block; margin-top:15px;">بازگشت به فروشگاه</a></div>${getFooter()}</body>`);
    const placeholders = myCart.map(() => '?').join(',');
    db.all(`SELECT * FROM products WHERE id IN (${placeholders})`, myCart, (err, rows) => {
        if (err) return res.status(500).send('Database error');
        let cartHTML = '', totalPrice = 0;
        rows.forEach(p => { totalPrice += p.price; cartHTML += `<tr><td><a href="/remove-from-cart/${p.id}" class="btn btn-red" style="padding:5px 10px; font-size:14px; width:auto;">حذف</a></td><td>1</td><td><div style="display:flex; align-items:center; gap:15px;"><img src="${p.image_url || 'https://placehold.co/100x100/f9e8ed/4b1526?text=Shop'}" style="width:60px; height:60px; object-fit:cover; border-radius:5px;"><div><strong style="color:#4b1526;">${escapeHtml(p.title)}</strong><br><span style="font-size:14px; color:gray;">${Number(p.price).toLocaleString('fa-IR')} تومان</span></div></div></td></tr>`; });
        res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head>${META_HEAD}<title>سبد خرید</title><link rel="stylesheet" href="/style.css"></head><body>${getHeader(req)}<div class="container" style="margin-bottom: 50px;"><h2 style="text-align:center; margin-bottom:20px;">محصولات سبد خرید شما</h2><table><thead><tr><th>حذف</th><th>تعداد</th><th>مشخصات محصول</th></tr></thead><tbody>${cartHTML}</tbody></table><div style="text-align:left; margin-top:20px; border-top:2px solid #eee; padding-top:20px;"><h3 style="margin-bottom:15px;">مبلغ کل: <span style="color:#6b1d35;">${Number(totalPrice).toLocaleString('fa-IR')} تومان</span></h3><a href="/checkout" class="btn btn-green" style="display:inline-block; width:auto; padding:12px 30px;">ادامه فرآیند خرید</a></div></div>${getFooter()}</body></html>`);
    });
});

app.get('/checkout', (req, res) => {
    if (myCart.length === 0) return res.redirect('/');
    res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head>${META_HEAD}<title>تسویه حساب</title><link rel="stylesheet" href="/style.css"></head><body>${getHeader(req)}<div class="form-container"><h2 style="text-align:center; margin-bottom:20px;">تکمیل اطلاعات خرید</h2><form action="/payment" method="POST"><div class="form-row"><div class="form-col"><label>نام *</label><input type="text" name="first_name" required></div><div class="form-col"><label>نام خانوادگی *</label><input type="text" name="last_name" required></div></div><div class="form-row"><div class="form-col"><label>موبایل *</label><input type="text" name="mobile" placeholder="09..." required></div><div class="form-col"><label>تلفن ثابت (اختیاری)</label><input type="text" name="phone"></div></div><div class="form-row"><div class="form-col"><label>استان *</label><input type="text" name="province" placeholder="مثلا: تهران" required></div><div class="form-col"><label>شهر *</label><input type="text" name="city" required></div></div><div class="form-row"><div class="form-col"><label>آدرس دقیق پستی *</label><textarea name="address" rows="3" required></textarea></div></div><div class="form-row"><div class="form-col"><label>کد پستی *</label><input type="text" name="postal_code" required></div><div class="form-col"><label>پیام شما (اختیاری)</label><textarea name="notes" rows="1"></textarea></div></div><button type="submit" class="btn btn-green" style="margin-top:20px;">انتقال به درگاه پرداخت</button></form></div>${getFooter()}</body></html>`);
});

app.post('/payment', (req, res) => {
    const { first_name, last_name, mobile, phone, province, city, address, postal_code, notes } = req.body;
    const placeholders = myCart.map(() => '?').join(',');
    db.all(`SELECT price FROM products WHERE id IN (${placeholders})`, myCart, (err, rows) => {
        if (err) return res.status(500).send('خطا در محاسبه');
        let totalPrice = rows.reduce((sum, row) => sum + row.price, 0);
        res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head>${META_HEAD}<title>درگاه پرداخت</title><link rel="stylesheet" href="/style.css"><style>.gateway-card { background: white; max-width: 400px; margin: 50px auto; border-radius: 15px; box-shadow: 0 10px 20px rgba(0,0,0,0.1); overflow: hidden; } .gateway-header { background: #4b1526; color: white; padding: 20px; text-align: center; } .gateway-body { padding: 20px; } .gateway-body input { margin-bottom: 15px; text-align: left; direction: ltr; }</style></head><body><div class="gateway-card"><div class="gateway-header"><h2 style="margin:0;">درگاه پرداخت شبیه‌سازی شده</h2><p>مبلغ: ${Number(totalPrice).toLocaleString('fa-IR')} تومان</p></div><div class="gateway-body"><form action="/verify-payment" method="POST"><input type="hidden" name="first_name" value="${first_name}"><input type="hidden" name="last_name" value="${last_name}"><input type="hidden" name="mobile" value="${mobile}"><input type="hidden" name="phone" value="${phone}"><input type="hidden" name="province" value="${province}"><input type="hidden" name="city" value="${city}"><input type="hidden" name="address" value="${address}"><input type="hidden" name="postal_code" value="${postal_code}"><input type="hidden" name="notes" value="${notes}"><input type="hidden" name="total_price" value="${totalPrice}"><label>شماره کارت</label><input type="text" placeholder="0000-0000-0000-0000" required maxlength="19"><label>CVV2</label><input type="text" placeholder="***" required maxlength="4"><label>تاریخ انقضا</label><input type="text" placeholder="MM/YY" required maxlength="5"><button type="submit" class="btn btn-green" style="margin-top:10px;">پرداخت و ثبت نهایی</button></form></div></div>${getFooter()}</body></html>`);
    });
});

app.post('/verify-payment', (req, res) => {
    const { first_name, last_name, mobile, phone, province, city, address, postal_code, notes, total_price } = req.body;
    let cartString = JSON.stringify(myCart);
    const user_id = req.session.user ? req.session.user.id : null;
    db.run(`INSERT INTO orders (first_name, last_name, mobile, phone, province, city, address, postal_code, notes, total_price, cart_items, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [first_name, last_name, mobile, phone, province, city, address, postal_code, notes, total_price, cartString, user_id], function (err) {
        if (err) return res.status(500).send('خطا در ذخیره سفارش');
        myCart = [];
        res.send(`<body>${getHeader(req)}<div style="text-align:center; margin-top:100px; min-height: 60vh;"><h1 style="color:#10b981; margin-bottom:20px;">پرداخت با موفقیت انجام شد و سفارش ثبت گردید! 🎉</h1><p style="margin-bottom:20px;">شماره پیگیری سفارش شما: <strong>${this.lastID}</strong></p><a href="/" class="btn btn-plum" style="display:inline-block; width:auto; padding:12px 30px;">بازگشت به فروشگاه</a><br><a href="/my-orders" class="btn btn-green" style="display:inline-block; width:auto; padding:12px 30px; margin-top:10px;">مشاهده سوابق خرید</a></div>${getFooter()}</body>`);
    });
});

// ==================== پنل ادمین ====================
app.get('/admin', (req, res) => {
    res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head>${META_HEAD}<title>ورود ادمین</title><link rel="stylesheet" href="/style.css"><style>body{display:flex; justify-content:center; align-items:center; height:100vh;}</style></head><body><div class="form-container" style="width: 350px;"><h2 style="text-align:center; margin-bottom:20px;">پنل مدیریت Rose Shop</h2><form action="/admin/login" method="POST" style="display:flex; flex-direction:column; gap:15px;"><input type="text" name="username" placeholder="نام کاربری" required><input type="password" name="password" placeholder="رمز عبور" required><button type="submit" class="btn btn-plum">ورود</button></form></div>${getFooter()}</body></html>`);
});

app.post('/admin/login', (req, res) => {
    const adminUser = process.env.ADMIN_USERNAME || 'admin';
    const adminPass = process.env.ADMIN_PASSWORD || '123456';

    if (req.body.username === adminUser && req.body.password === adminPass) {
        res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head>${META_HEAD}<title>داشبورد مدیریت</title><link rel="stylesheet" href="/style.css"><style>body{display:flex; justify-content:center; align-items:center; height:100vh;} .menu-card{background:white;padding:40px;border-radius:15px;box-shadow:0 5px 15px rgba(0,0,0,0.1);text-align:center; width:350px;} a{display:block; margin-bottom:15px;}</style></head><body><div class="menu-card"><h2 style="margin-bottom:25px;">🌹 خوش آمدید ادمین</h2><a href="/admin/ai-generator" class="btn" style="background: #8b5cf6;">🤖 سیستم زیبا محتوا (AI)</a><a href="/admin/add-product" class="btn btn-plum">➕ افزودن محصول جدید</a><a href="/admin/manage-products" class="btn btn-red">⚙️ مدیریت و ویرایش محصولات</a><a href="/admin/orders" class="btn btn-gray">📦 مشاهده و مدیریت سفارشات</a><a href="/" class="btn btn-green">🛍️ مشاهده سایت (صفحه اصلی)</a></div>${getFooter()}</body></html>`);
    } else {
        res.send(`<body>${getHeader(req)}<h1 style="text-align:center; margin-top:50px; color:red; font-family:tahoma;">نام کاربری یا رمز اشتباه است!</h1>${getFooter()}</body>`);
    }
});

// ==================== سیستم هوش مصنوعی ====================
app.get('/admin/ai-generator', (req, res) => {
    res.send(`
        <!DOCTYPE html><html lang="fa" dir="rtl"><head>${META_HEAD}<title>سیستم زیبا محتوا</title>
        <link rel="stylesheet" href="/style.css">
        <style>body{display:flex; flex-direction:column; min-height:100vh;} .form-container{margin: auto; max-height: 90vh; overflow-y: auto; width: 600px;}</style></head>
        <body>
            ${getHeader(req)}
            <div class="form-container" style="background: #f8f5ff; border: 2px solid #8b5cf6;">
                <h2 style="text-align:center; margin-bottom:10px; color: #6b21a8;">🤖 سیستم زیبا محتوا</h2>
                <p style="text-align:center; color: #6b7280; margin-bottom:20px; font-size:14px;">مشخصات محصول را وارد کنید تا هوش مصنوعی متن تبلیغاتی بسازد.</p>

                <form action="/admin/ai-generator" method="POST" style="display:flex; flex-direction:column; gap:15px;">
                    <div class="form-row"><div class="form-col"><input type="text" name="title" placeholder="نام محصول (مثلاً ضدآفتاب)" required></div><div class="form-col"><input type="text" name="brand" placeholder="برند"></div></div>
                    <div class="form-row"><div class="form-col"><input type="text" name="category" placeholder="دسته بندی"></div><div class="form-col"><input type="text" name="volume" placeholder="حجم"></div></div>
                    <textarea name="skin_type" rows="2" placeholder="نوع پوست / مورد هدف"></textarea>
                    <textarea name="ingredients" rows="3" placeholder="ترکیبات اصلی"></textarea><label>لحن متن:</label>
                    <select name="tone" style="width: 100%; padding: 12px; border: 1px solid #ccc; border-radius: 8px; font-family: inherit;">
                        <option value="صمیمی و دوستانه">صمیمی و دوستانه</option>
                        <option value="تخصصی و علمی">تخصصی و علمی</option>
                        <option value="فروش‌محور و ترغیب‌کننده">فروش‌محور و ترغیب‌کننده</option>
                    </select>

                    <button type="submit" class="btn" style="background: #8b5cf6; font-size: 18px;">🪄 تولید محتوا با هوش مصنوعی</button>
                    <a href="/admin" style="text-align:center; color:gray; font-size:14px; margin-top:10px;">بازگشت به داشبورد</a>
                </form>
            </div>
            ${getFooter()}
        </body></html>
    `);
});

app.post('/admin/ai-generator', async (req, res) => {
    const { title, brand, category, volume, skin_type, ingredients, tone } = req.body;
    try {
        const prompt = `
        تو یک کپی‌رایتر حرفه‌ای و متخصص در حوزه محصولات آرایشی و بهداشتی در بازار ایران هستی.
        اطلاعات محصول به شرح زیر است:
        - نام محصول: ${title}
        - برند: ${brand || 'نامشخص'}
        - دسته‌بندی: ${category || 'نامشخص'}
        - حجم: ${volume || 'نامشخص'}
        - نوع پوست: ${skin_type || 'عمومی'}
        - ترکیبات: ${ingredients || 'نامشخص'}
        - لحن درخواستی: ${tone}
        لطفا با توجه به این اطلاعات، خروجی زیر را دقیقاً با فرمت مشخص شده تولید کن:
        1. توضیحات کامل محصول: (حدود ۱۵۰ کلمه، جذاب و متقاعدکننده)
        2. فواید کلیدی: (به صورت ۳ بولت پوینت کوتاه)
        3. نحوه استفاده: (دستورالعمل کوتاه و کاربردی)
        4. کپشن اینستاگرام: (یک متن جذاب برای پست اینستاگرام همراه با ۵ هشتگ مرتبط)

        خروجی باید کاملاً به زبان فارسی و با لحن ${tone} باشد.
        `;
        const response = await ai.models.generateContent({ model: 'gemini-2.0-flash', contents: prompt });
        const aiText = response.text;
        const formattedText = aiText.replace(/\n/g, '<br>');

        res.send(`
            <!DOCTYPE html><html lang="fa" dir="rtl"><head>${META_HEAD}<title>خروجی هوش مصنوعی</title><link rel="stylesheet" href="/style.css"></head><body>
                ${getHeader(req)}
                <div class="container" style="max-width:800px; margin-top:50px; margin-bottom:50px; background: #f8f5ff; border: 2px solid #8b5cf6;">
                    <h2 style="color: #6b21a8; margin-bottom: 20px; text-align: center;">✨ نتیجه جادوی هوش مصنوعی</h2>
                    <div style="line-height: 2; color: #333; font-size: 16px; background: white; padding: 20px; border-radius: 10px;">
                        ${formattedText}
                    </div>
                    <div style="text-align:center; margin-top:30px;">
                        <a href="/admin/ai-generator" class="btn" style="background: #8b5cf6; display:inline-block; width:auto; padding:10px 30px; margin-right:10px;">تولید محتوای جدید</a>
                        <a href="/admin" class="btn btn-gray" style="display:inline-block; width:auto; padding:10px 30px;">بازگشت به داشبورد</a>
                    </div>
                </div>
                ${getFooter()}
            </body></html>
        `);
    } catch (error) {
        console.error("AI Error:", error);
        res.send(`<body>${getHeader(req)}<div style="text-align:center; margin-top:100px; min-height: 60vh;"><h1 style="color:red;">خطا در ارتباط با هوش مصنوعی!</h1><a href="/admin/ai-generator" class="btn btn-plum" style="display:inline-block; width:auto; padding:10px 30px; margin-top:20px;">تلاش مجدد</a></div>${getFooter()}</body>`);
    }
});

// ==================== API تولید محتوا ====================
app.post('/admin/api/generate-ai-content', async (req, res) => {
    const { title, brand, category, volume, skin_type, ingredients, tone } = req.body;
    try {
        const prompt = `
        تو یک کپی‌رایتر حرفه‌ای و متخصص در حوزه محصولات آرایشی و بهداشتی در بازار ایران هستی.
        اطلاعات محصول به شرح زیر است:
        - نام محصول: ${title}
        - برند: ${brand || 'نامشخص'}
        - دسته‌بندی: ${category || 'نامشخص'}
        - حجم: ${volume || 'نامشخص'}
        - نوع پوست: ${skin_type || 'عمومی'}
        - ترکیبات: ${ingredients || 'نامشخص'}
        - لحن درخواستی: ${tone}

        لطفا با توجه به این اطلاعات، خروجی زیر را دقیقاً با فرمت مشخص شده تولید کن (بدون هیچ متن اضافی دیگر):
        DESCRIPTION:
        (توضیحات کامل محصول حدود ۱۵۰ کلمه، جذاب و متقاعدکننده)
        BENEFITS:
        (فواید کلیدی به صورت ۳ بولت پوینت کوتاه)
        HOW_TO_USE:
        (دستورالعمل کوتاه و کاربردی)
        INSTAGRAM:
        (کپشن اینستاگرام با ۵ هشتگ)

        خروجی باید کاملاً به زبان فارسی و با لحن ${tone} باشد.
        `;

        const response = await ai.models.generateContent({
            model: 'gemini-2.0-flash',
            contents: prompt,
        });

        const aiText = response.text;

        const descriptionMatch = aiText.match(/DESCRIPTION:([\s\S]*?)BENEFITS:/);
        const benefitsMatch = aiText.match(/BENEFITS:([\s\S]*?)HOW_TO_USE:/);
        const howToUseMatch = aiText.match(/HOW_TO_USE:([\s\S]*?)INSTAGRAM:/);
        const instagramMatch = aiText.match(/INSTAGRAM:([\s\S]*)/);
        res.json({
            description: descriptionMatch ? descriptionMatch[1].trim() : '',
            benefits: benefitsMatch ? benefitsMatch[1].trim() : '',
            how_to_use: howToUseMatch ? howToUseMatch[1].trim() : '',
            instagram: instagramMatch ? instagramMatch[1].trim() : ''
        });

    } catch (error) {
        console.error("AI Error:", error);
        res.status(500).json({ error: "خطا در ارتباط با هوش مصنوعی" });
    }
});

// ==================== مدیریت محصولات ====================
app.get('/admin/add-product', (req, res) => {
    res.send(`
        <!DOCTYPE html><html lang="fa" dir="rtl"><head>${META_HEAD}<title>افزودن محصول</title>
        <link rel="stylesheet" href="/style.css">
        <style>body{display:flex; flex-direction:column; min-height:100vh;} .form-container{margin: auto; max-height: 90vh; overflow-y: auto; width: 500px;}</style></head>
        <body>
            ${getHeader(req)}
            <div class="form-container">
                <h2 style="text-align:center; margin-bottom:20px;">افزودن محصول جدید</h2>
                <form action="/admin/add-product" method="POST" enctype="multipart/form-data" style="display:flex; flex-direction:column; gap:15px;">
                    <div class="form-row"><div class="form-col"><input type="text" name="title" placeholder="نام محصول" required></div><div class="form-col"><input type="number" name="price" placeholder="قیمت" required></div></div>
                    <div class="form-row"><div class="form-col"><input type="text" name="brand" placeholder="برند"></div><div class="form-col"><select name="category" style="width: 100%; padding: 12px; border: 1px solid #ccc; border-radius: 8px; font-family: inherit;"><option value="">دسته‌بندی...</option><option value="آرایشی">آرایشی</option><option value="بهداشتی">بهداشتی</option><option value="مراقبت پوست">مراقبت پوست</option></select></div></div>
                    <div class="form-row"><div class="form-col"><input type="number" name="stock" placeholder="موجودی"></div><div class="form-col"><input type="text" name="volume" placeholder="حجم"></div></div>

                    <div class="form-row">
                        <div class="form-col"><label>درصد تخفیف (۰ تا ۹۹)</label><input type="number" name="discount" placeholder="مثلاً 10" min="0" max="99" value="0"></div>
                        <div class="form-col"><label>برچسب جدید؟</label><select name="is_new" style="width:100%; padding:12px; border:1px solid #ccc; border-radius:8px; font-family:inherit;"><option value="1">بله (جدید)</option><option value="0">خیر</option></select></div>
                    </div>
                    <textarea name="skin_type" rows="2" placeholder="نوع پوست / مورد هدف"></textarea>
                    <textarea name="ingredients" rows="3" placeholder="ترکیبات اصلی"></textarea>
                    <textarea name="benefits" rows="4" placeholder="فواید کلیدی"></textarea>
                    <textarea name="how_to_use" rows="4" placeholder="نحوه استفاده"></textarea>

                    <input type="file" name="product_image" accept="image/*" style="padding:10px; border:1px solid #ccc; border-radius:8px;">
                    <textarea name="description" placeholder="توضیحات" rows="4"></textarea>
                    <button type="submit" class="btn btn-plum">ثبت محصول</button>
                    <a href="/admin" style="text-align:center; color:gray; font-size:14px; margin-top:10px;">بازگشت</a>
                </form>
            </div>
            ${getFooter()}
        </body></html>
    `);
});

app.post('/admin/add-product', upload.single('product_image'), (req, res) => {
    const { title, price, description, brand, category, stock, volume, skin_type, ingredients, benefits, how_to_use, discount, is_new } = req.body;
    let image_url = req.file ? '/uploads/' + req.file.filename : 'https://placehold.co/250x200/f9e8ed/4b1526?text=Rose+Shop';
    const productStock = stock ? parseInt(stock) : 0;
    const productDiscount = discount ? parseInt(discount) : 0;
    const productIsNew = is_new ? parseInt(is_new) : 1;
    db.run(`INSERT INTO products (title, price, description, image_url, brand, category, stock, volume, skin_type, ingredients, benefits, how_to_use, discount, is_new) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [title, price, description, image_url, brand, category, productStock, volume, skin_type, ingredients, benefits, how_to_use, productDiscount, productIsNew], function (err) {
        if (err) return res.status(500).send('خطا');
        res.send(`<body>${getHeader(req)}<div style="text-align:center; margin-top:50px; min-height:60vh;"><h1 style="color:#10b981; margin-bottom:20px;">محصول ذخیره شد!</h1><a href="/admin" class="btn btn-plum" style="display:inline-block; width:auto; padding:10px 30px;">بازگشت</a></div>${getFooter()}</body>`);
    });
});

app.get('/admin/manage-products', (req, res) => {
    db.all(`SELECT * FROM products ORDER BY id DESC`, [], (err, rows) => {
        if (err) return res.status(500).send('خطا');
        let productsHTML = rows.length === 0 ? '<tr><td colspan="4" style="text-align:center; padding:20px;">هیچ محصولی وجود ندارد.</td></tr>' : '';
        rows.forEach(p => { productsHTML += `<tr><td>${p.id}</td><td><strong>${escapeHtml(p.title)}</strong></td><td>${Number(p.price).toLocaleString('fa-IR')} تومان</td><td style="display:flex; gap:5px;"><a href="/admin/edit-product/${p.id}" class="btn" style="padding:5px 10px; font-size:13px; width:auto; background:#3b82f6;">✏️ ویرایش</a><a href="/admin/delete-product/${p.id}" class="btn btn-red" style="padding:5px 10px; font-size:13px; width:auto;">🗑️ حذف</a></td></tr>`; });
        res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head>${META_HEAD}<title>مدیریت محصولات</title><link rel="stylesheet" href="/style.css"></head><body>${getHeader(req)}<div class="container" style="max-width:900px; margin-bottom: 50px;"><h2 style="text-align:center; margin-bottom:20px;">⚙️ مدیریت محصولات</h2><table><thead><tr><th>آیدی</th><th>نام</th><th>قیمت</th><th>عملیات</th></tr></thead><tbody>${productsHTML}</tbody></table><div style="text-align:center; margin-top:20px;"><a href="/admin" class="btn btn-plum" style="display:inline-block; width:auto; padding:10px 30px;">بازگشت</a></div></div>${getFooter()}</body></html>`);
    });
});

app.get('/admin/edit-product/:id', (req, res) => {
    db.get(`SELECT * FROM products WHERE id = ?`, [req.params.id], (err, product) => {
        if (err || !product) return res.status(404).send('پیدا نشد');
        const categories = ['آرایشی', 'بهداشتی', 'مراقبت پوست'];
        let optionsHTML = '<option value="">دسته‌بندی...</option>';
        categories.forEach(cat => { optionsHTML += `<option value="${cat}" ${product.category === cat ? 'selected' : ''}>${cat}</option>`; });

        res.send(`
            <!DOCTYPE html><html lang="fa" dir="rtl"><head>${META_HEAD}<title>ویرایش</title>
            <link rel="stylesheet" href="/style.css">
            <style>
                body{display:flex; flex-direction:column; min-height:100vh;}
                .form-container{margin: auto; max-height: 90vh; overflow-y: auto; width: 600px;}
                .ai-box { background: #f8f5ff; border: 2px dashed #8b5cf6; padding: 15px; border-radius: 10px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center; }
            </style>
            </head>
            <body>
                ${getHeader(req)}
                <div class="form-container">
                    <h2 style="text-align:center; margin-bottom:20px;">ویرایش: ${escapeHtml(product.title)}</h2>
                    <div class="ai-box">
                        <div>
                            <strong style="color: #6b21a8;">🪄 تولید محتوا با هوش مصنوعی</strong><br>
                            <small style="color: gray;">فیلدهای پایین به صورت خودکار پر می‌شوند.</small>
                        </div>
                        <div style="display:flex; gap:10px;">
                            <select id="ai-tone" style="padding:8px; border-radius:5px; border:1px solid #ccc; font-family:inherit;">
                                <option value="صمیمی و دوستانه">صمیمی و دوستانه</option>
                                <option value="تخصصی و علمی">تخصصی و علمی</option>
                                <option value="فروش‌محور و ترغیب‌کننده">فروش‌محور و ترغیب‌کننده</option>
                            </select>
                            <button type="button" id="generate-btn" class="btn" style="background: #8b5cf6; padding:8px 15px; width:auto;">تولید</button>
                        </div>
                    </div>

                    <form action="/admin/edit-product/${product.id}" method="POST" enctype="multipart/form-data" style="display:flex; flex-direction:column; gap:15px;">
                        <input type="hidden" name="existing_image" value="${product.image_url}">

                        <div class="form-row">
                            <div class="form-col"><label>نام محصول</label><input type="text" id="ai-title" name="title" value="${escapeHtml(product.title)}" required></div>
                            <div class="form-col"><label>قیمت</label><input type="number" name="price" value="${product.price}" required></div>
                        </div>
                        <div class="form-row">
                            <div class="form-col"><label>برند</label><input type="text" id="ai-brand" name="brand" value="${escapeHtml(product.brand || '')}"></div>
                            <div class="form-col"><label>دسته‌بندی</label><select name="category" style="width: 100%; padding: 12px; border: 1px solid #ccc; border-radius: 8px; font-family: inherit;">${optionsHTML}</select></div>
                        </div>
                        <div class="form-row">
                            <div class="form-col"><label>موجودی</label><input type="number" name="stock" value="${product.stock || 0}"></div>
                            <div class="form-col"><label>حجم</label><input type="text" id="ai-volume" name="volume" value="${escapeHtml(product.volume || '')}"></div>
                        </div>

                        <div class="form-row">
                            <div class="form-col"><label>درصد تخفیف (۰ تا ۹۹)</label><input type="number" name="discount" min="0" max="99" value="${product.discount || 0}"></div>
                            <div class="form-col"><label>برچسب جدید؟</label><select name="is_new" style="width:100%; padding:12px; border:1px solid #ccc; border-radius:8px; font-family:inherit;"><option value="1" ${product.is_new == 1 ? 'selected' : ''}>بله (جدید)</option><option value="0" ${product.is_new == 0 ? 'selected' : ''}>خیر</option></select></div>
                        </div>

                        <label>نوع پوست / مورد هدف</label>
                        <textarea id="ai-skin" name="skin_type" rows="2">${escapeHtml(product.skin_type || '')}</textarea>

                        <label>ترکیبات اصلی</label>
                        <textarea id="ai-ingredients" name="ingredients" rows="3">${escapeHtml(product.ingredients || '')}</textarea>

                        <label>فواید کلیدی (توسط AI پر می‌شود)</label>
                        <textarea id="ai-benefits" name="benefits" rows="4">${escapeHtml(product.benefits || '')}</textarea>

                        <label>نحوه استفاده (توسط AI پر می‌شود)</label>
                        <textarea id="ai-how" name="how_to_use" rows="4">${escapeHtml(product.how_to_use || '')}</textarea>
                        <div>
                            <label style="font-size:13px; color:gray;">عکس فعلی:</label><br>
                            <img src="${product.image_url}" style="width:80px; border-radius:5px; margin-bottom:10px;"><br>
                            <input type="file" name="product_image" accept="image/*" style="padding:10px; border:1px solid #ccc; border-radius:8px;">
                        </div>

                        <label>توضیحات (توسط AI پر می‌شود)</label>
                        <textarea id="ai-desc" name="description" rows="4">${escapeHtml(product.description || '')}</textarea>

                        <button type="submit" class="btn btn-green">ذخیره تغییرات</button>
                        <a href="/admin/manage-products" style="text-align:center; color:gray; font-size:14px; margin-top:10px;">انصراف</a>
                    </form>
                </div>
                ${getFooter()}

                <script>
                    document.getElementById('generate-btn').addEventListener('click', async function() {
                        const btn = this;
                        const title = document.getElementById('ai-title').value;
                        const brand = document.getElementById('ai-brand').value;
                        const volume = document.getElementById('ai-volume').value;
                        const skin_type = document.getElementById('ai-skin').value;
                        const ingredients = document.getElementById('ai-ingredients').value;
                        const tone = document.getElementById('ai-tone').value;

                        if(!title) {
                            alert('لطفا ابتدا نام محصول را وارد کنید.');
                            return;
                        }

                        const originalText = btn.innerText;
                        btn.innerText = 'در حال تولید...';
                        btn.disabled = true;
                        btn.style.opacity = '0.7';

                        try {
                            const response = await fetch('/admin/api/generate-ai-content', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ title, brand, volume, skin_type, ingredients, tone })
                            });

                            const data = await response.json();

                            if(response.ok) {
                                document.getElementById('ai-desc').value = data.description;
                                document.getElementById('ai-benefits').value = data.benefits;
                                document.getElementById('ai-how').value = data.how_to_use;
                            } else {
                                alert('خطا: ' + (data.error || 'ارتباط با هوش مصنوعی برقرار نشد.'));
                            }
                        } catch (error) {
                            alert('خطا در ارتباط با سرور.');
                        } finally {
                            btn.innerText = originalText;
                            btn.disabled = false;
                            btn.style.opacity = '1';
                        }
                    });
                </script>
            </body></html>
        `);
    });
});

app.post('/admin/edit-product/:id', upload.single('product_image'), (req, res) => {
    const { title, price, description, brand, category, stock, volume, skin_type, ingredients, benefits, how_to_use, existing_image, discount, is_new } = req.body;
    const productId = req.params.id;
    let image_url = req.file ? '/uploads/' + req.file.filename : existing_image;
    const productStock = stock ? parseInt(stock) : 0;
    const productDiscount = discount ? parseInt(discount) : 0;
    const productIsNew = is_new ? parseInt(is_new) : 0;
    db.run(`UPDATE products SET title=?, price=?, description=?, image_url=?, brand=?, category=?, stock=?, volume=?, skin_type=?, ingredients=?, benefits=?, how_to_use=?, discount=?, is_new=? WHERE id=?`, [title, price, description, image_url, brand, category, productStock, volume, skin_type, ingredients, benefits, how_to_use, productDiscount, productIsNew, productId], function (err) {
        if (err) return res.status(500).send('خطا');
        res.redirect('/admin/manage-products');
    });
});

app.get('/admin/delete-product/:id', (req, res) => { db.run(`DELETE FROM products WHERE id = ?`, req.params.id, function (err) { if (err) return res.status(500).send('خطا'); res.redirect('/admin/manage-products'); }); });

app.get('/admin/orders', (req, res) => {
    db.all(`SELECT orders.*, users.name as user_name FROM orders LEFT JOIN users ON orders.user_id = users.id ORDER BY orders.id DESC`, [], (err, rows) => {
        if (err) return res.status(500).send('خطا');
        let ordersHTML = rows.length === 0 ? '<tr><td colspan="7" style="text-align:center; padding:20px;">هنوز سفارشی ثبت نشده است.</td></tr>' : '';
        rows.forEach(o => {
            const customerName = o.user_name ? o.user_name : 'مهمان';
            const currentStatus = o.status || 'در حال پردازش';
            ordersHTML += `<tr><td>${o.id}</td><td>${customerName}<br><small style="color:gray;">${escapeHtml(o.mobile)}</small></td><td>${escapeHtml(o.first_name)} ${escapeHtml(o.last_name)}</td><td style="font-size:14px;">${escapeHtml(o.province)} - ${escapeHtml(o.city)}<br><small style="color:gray;">${escapeHtml(o.address)}</small></td><td style="font-weight:bold; color:#6b1d35;">${escapeHtml(o.total_price)} تومان</td><td style="font-size:12px; color:gray;">${o.order_date}</td><td><form action="/admin/update-order-status/${o.id}" method="POST" style="display:flex; gap:5px;"><select name="status" style="padding:5px; border-radius:5px; border:1px solid #ccc; font-family:inherit;"><option value="در حال پردازش" ${currentStatus === 'در حال پردازش' ? 'selected' : ''}>در حال پردازش</option><option value="ارسال شده" ${currentStatus === 'ارسال شده' ? 'selected' : ''}>ارسال شده</option><option value="تحویل داده شده" ${currentStatus === 'تحویل داده شده' ? 'selected' : ''}>تحویل داده شده</option><option value="لغو شده" ${currentStatus === 'لغو شده' ? 'selected' : ''}>لغو شده</option></select><button type="submit" class="btn" style="padding:5px 10px; width:auto; background:#3b82f6; font-size:12px;">ذخیره</button></form></td></tr>`;
        });
        res.send(`<!DOCTYPE html><html lang="fa" dir="rtl"><head>${META_HEAD}<title>سفارشات</title><link rel="stylesheet" href="/style.css"></head><body>${getHeader(req)}<div class="container" style="max-width:1200px; overflow-x:auto; margin-bottom: 50px;"><h2 style="text-align:center; margin-bottom:20px;">📦 مدیریت سفارشات</h2><table><thead><tr><th>کد</th><th>اکانت</th><th>گیرنده</th><th>آدرس</th><th>مبلغ</th><th>تاریخ</th><th>وضعیت</th></tr></thead><tbody>${ordersHTML}</tbody></table><div style="text-align:center; margin-top:20px;"><a href="/admin" class="btn btn-plum" style="display:inline-block; width:auto; padding:10px 30px;">بازگشت</a></div></div>${getFooter()}</body></html>`);
    });
});

app.post('/admin/update-order-status/:id', (req, res) => {
    db.run(`UPDATE orders SET status = ? WHERE id = ?`, [req.body.status, req.params.id], function (err) {
        if (err) return res.status(500).send('خطا');
        res.redirect('/admin/orders');
    });
});

app.listen(port, "0.0.0.0", () => { console.log(`Server is running at http://localhost:${port}`); });
