const fs = require('fs');
const path = require('path');

const imagesDir = path.join(__dirname, 'public', 'images');
if (!fs.existsSync(imagesDir)) fs.mkdirSync(imagesDir, { recursive: true });

const images = [
    { file: 'hero.jpg', url: 'https://images.unsplash.com/photo-1598440947619-2c35fc9aa908?auto=format&fit=crop&w=1600&q=80' },
    { file: 'cat-1.jpg', url: 'https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=500&q=80' },
    { file: 'cat-2.jpg', url: 'https://images.unsplash.com/photo-1631214524020-7e18db9a8f92?auto=format&fit=crop&w=500&q=80' },
    { file: 'cat-3.jpg', url: 'https://images.unsplash.com/photo-1586495777744-4413f21062fa?auto=format&fit=crop&w=500&q=80' },
    { file: 'cat-4.jpg', url: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?auto=format&fit=crop&w=500&q=80' },
    { file: 'cat-5.jpg', url: 'https://images.unsplash.com/photo-1522338242992-e1a54906a8da?auto=format&fit=crop&w=500&q=80' },
    { file: 'cat-6.jpg', url: 'https://images.unsplash.com/photo-1541643600914-78b084683601?auto=format&fit=crop&w=500&q=80' },
    { file: 'cat-7.jpg', url: 'https://images.unsplash.com/photo-1512496015851-a90fb38ba796?auto=format&fit=crop&w=500&q=80' },
    { file: 'cat-8.jpg', url: 'https://images.unsplash.com/photo-1598440947619-2c35fc9aa908?auto=format&fit=crop&w=500&q=80' },
    { file: 'promo-skin.jpg', url: 'https://images.unsplash.com/photo-1571781926291-c477ebfd024b?auto=format&fit=crop&w=800&q=80' },
    { file: 'promo-luxury.jpg', url: 'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=800&q=80' }
];

async function downloadOne(item) {
    const target = path.join(imagesDir, item.file);
    const rawUrl = item.url.replace('https://', '');
    // تلاش اول از طریق CDN پروکسی (معمولاً در ایران بدون اختلال باز می‌شود)، سپس لینک مستقیم
    const candidates = [
        `https://wsrv.nl/?url=${encodeURIComponent(rawUrl)}&w=1200&output=jpg&q=82`,
        `https://images.weserv.nl/?url=${encodeURIComponent(rawUrl)}&w=1200&output=jpg&q=82`,
        item.url
    ];
    for (const url of candidates) {
        try {
            const res = await fetch(url);
            if (!res.ok) continue;
            const buf = Buffer.from(await res.arrayBuffer());
            if (buf.length > 2000) {
                fs.writeFileSync(target, buf);
                console.log(`✅ ${item.file} ذخیره شد (${Math.round(buf.length / 1024)} KB)`);
                return;
            }
        } catch (e) {
            // تلاش با آدرس بعدی
        }
    }
    console.log(`❌ ${item.file} دانلود نشد`);
}

(async () => {
    console.log('در حال دانلود عکس‌های لوکس به پوشه public/images ...');
    for (const img of images) {
        await downloadOne(img);
    }
    console.log('تمام شد!');
})();
