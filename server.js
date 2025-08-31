const express = require('express');
const puppeteer = require('puppeteer');
const cors = require('cors');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json());

const cache = new Map();

// دالة جلب بيانات TikTok مع معالجة أخطاء محسنة
async function getTikTokData(username) {
    let browser;
    
    try {
        console.log(`🔍 البحث عن: ${username}`);
        
        // إعدادات متقدمة للمتصفح
        browser = await puppeteer.launch({
            headless: true,
            args: [
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-dev-shm-usage',
                '--disable-accelerated-2d-canvas',
                '--no-first-run',
                '--no-zygote',
                '--disable-gpu'
            ],
            timeout: 60000
        });

        const page = await browser.newPage();
        
        // تعيين User Agent
        await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
        
        // تعيين viewport
        await page.setViewport({ width: 1366, height: 768 });
        
        console.log(`📡 الاتصال بـ TikTok...`);
        
        // محاولة الوصول للصفحة مع timeout أطول
        await page.goto(`https://www.tiktok.com/@${username}`, {
            waitUntil: 'domcontentloaded',
            timeout: 45000
        });

        console.log(`⏳ انتظار تحميل المحتوى...`);
        
        // انتظار تحميل البيانات مع محاولات متعددة
        let attempts = 0;
        let dataFound = false;
        
        while (attempts < 5 && !dataFound) {
            try {
                await page.waitForSelector('h1, h2, [data-e2e="user-title"]', { timeout: 8000 });
                dataFound = true;
            } catch (e) {
                attempts++;
                console.log(`محاولة ${attempts}/5...`);
                await page.waitForTimeout(2000);
            }
        }

        console.log(`📊 استخراج البيانات...`);
        
        const data = await page.evaluate(() => {
            // دوال مساعدة
            function getText(selectors) {
                for (const selector of selectors) {
                    try {
                        const element = document.querySelector(selector);
                        if (element && element.textContent) {
                            return element.textContent.trim();
                        }
                    } catch (e) {
                        continue;
                    }
                }
                return null;
            }

            function getImage(selectors) {
                for (const selector of selectors) {
                    try {
                        const element = document.querySelector(selector);
                        if (element && element.src) {
                            return element.src;
                        }
                    } catch (e) {
                        continue;
                    }
                }
                return null;
            }

            // استخراج البيانات
            const displayName = getText([
                'h1[data-e2e="user-title"]',
                'h2[data-e2e="user-title"]',
                '[data-e2e="user-title"]',
                'h1',
                'h2',
                '.tiktok-1d3w5wq-H1ShareTitle'
            ]) || 'غير محدد';

            const username = getText([
                '[data-e2e="user-subtitle"]',
                '.tiktok-1w9easu-SpanUniqueId'
            ]) || window.location.pathname.replace('/@', '');

            const bio = getText([
                '[data-e2e="user-bio"]',
                '.tiktok-1w9easu-SpanText'
            ]) || 'لا يوجد وصف';

            const avatar = getImage([
                'img[data-e2e="user-avatar"]',
                '.tiktok-1zpj2q-ImgAvatar',
                'img[alt*="avatar"]',
                'span[data-e2e="user-avatar"] img',
                'img[src*="tiktokcdn"]'
            ]);

            const followers = getText([
                '[data-e2e="followers-count"]',
                'strong[data-e2e="followers-count"]'
            ]) || '0';

            const following = getText([
                '[data-e2e="following-count"]',
                'strong[data-e2e="following-count"]'
            ]) || '0';

            const likes = getText([
                '[data-e2e="likes-count"]',
                'strong[data-e2e="likes-count"]'
            ]) || '0';

            // التحقق من وجود البيانات
            const hasValidData = displayName !== 'غير محدد' || followers !== '0' || avatar !== null;

            return {
                displayName,
                username: username.replace('@', ''),
                bio,
                avatar,
                followers,
                following,
                likes,
                scrapedAt: new Date().toISOString(),
                success: hasValidData,
                pageTitle: document.title,
                url: window.location.href
            };
        });

        console.log(`✅ تم استخراج البيانات:`, data);
        
        if (!data.success) {
            throw new Error('لم يتم العثور على بيانات صالحة في الصفحة');
        }
        
        return data;

    } catch (error) {
        console.error(`❌ خطأ في جلب بيانات ${username}:`, error.message);
        
        // إرجاع بيانات افتراضية في حالة الفشل
        return {
            displayName: username.charAt(0).toUpperCase() + username.slice(1),
            username: username,
            bio: `حساب ${username} على TikTok`,
            avatar: `https://ui-avatars.com/api/?name=${username}&size=200&background=random`,
            followers: 'غير متاح',
            following: 'غير متاح',
            likes: 'غير متاح',
            scrapedAt: new Date().toISOString(),
            success: false,
            error: error.message,
            fallback: true
        };
    } finally {
        if (browser) {
            try {
                await browser.close();
            } catch (e) {
                console.log('خطأ في إغلاق المتصفح:', e.message);
            }
        }
    }
}

// دالة لإنشاء صفحة HTML لعرض بيانات المستخدم
function renderUserPage(data, cached) {
    return `
        <html>
        <head>
            <title>بيانات مستخدم TikTok</title>
            <meta charset="UTF-8">
            <style>
                body { font-family: Arial, sans-serif; text-align: center; padding: 20px; }
                img { max-width: 200px; border-radius: 50%; }
                a { color: #007bff; text-decoration: none; }
                a:hover { text-decoration: underline; }
            </style>
        </head>
        <body>
            <h1>🚀 بيانات مستخدم TikTok</h1>
            <p><strong>اسم العرض:</strong> ${data.displayName}</p>
            <p><strong>اسم المستخدم:</strong> @${data.username}</p>
            <p><strong>الوصف:</strong> ${data.bio}</p>
            <p><strong>المتابعون:</strong> ${data.followers}</p>
            <p><strong>يتابع:</strong> ${data.following}</p>
            <p><strong>الإعجابات:</strong> ${data.likes}</p>
            <img src="${data.avatar}" alt="صورة الملف الشخصي">
            <p><strong>تم الجلب في:</strong> ${data.scrapedAt}</p>
            <p><strong>من الـ Cache:</strong> ${cached ? 'نعم' : 'لا'}</p>
            <a href="/">البحث عن مستخدم آخر</a>
        </body>
        </html>
    `;
}

// API endpoint محسن
app.get('/api/user/:username', async (req, res) => {
    const { username } = req.params;
    
    console.log(`📥 طلب جديد للمستخدم: ${username}`);
    
    if (!username || username.length < 1) {
        return res.status(400).send(`
            <html>
            <head>
                <meta charset="UTF-8">
                <style>
                    body { font-family: Arial, sans-serif; text-align: center; padding: 20px; }
                    a { color: #007bff; text-decoration: none; }
                    a:hover { text-decoration: underline; }
                </style>
            </head>
            <body>
                <h1>❌ خطأ</h1>
                <p>اسم المستخدم مطلوب</p>
                <a href="/">العودة</a>
            </body>
            </html>
        `);
    }

    const cleanUsername = username.replace('@', '').toLowerCase();
    const cacheKey = `user_${cleanUsername}`;
    
    // فحص الـ cache
    if (cache.has(cacheKey)) {
        const cached = cache.get(cacheKey);
        if (Date.now() - cached.timestamp < 300000) { // 5 دقائق
            console.log(`📦 إرجاع بيانات محفوظة لـ ${cleanUsername}`);
            if (req.headers.accept.includes('text/html')) {
                return res.send(renderUserPage(cached.data, true));
            }
            return res.json({
                success: true,
                data: cached.data,
                cached: true
            });
        }
    }

    try {
        const userData = await getTikTokData(cleanUsername);
        
        // حفظ في الـ cache
        cache.set(cacheKey, {
            data: userData,
            timestamp: Date.now()
        });

        // إرجاع صفحة HTML إذا كان الطلب من متصفح
        if (req.headers.accept.includes('text/html')) {
            return res.send(renderUserPage(userData, false));
        }

        // إرجاع JSON إذا كان الطلب من API
        res.json({
            success: true,
            data: userData,
            cached: false
        });

    } catch (error) {
        console.error(`❌ خطأ في API لـ ${cleanUsername}:`, error.message);
        
        if (req.headers.accept.includes('text/html')) {
            return res.status(500).send(`
                <html>
                <head>
                    <meta charset="UTF-8">
                    <style>
                        body { font-family: Arial, sans-serif; text-align: center; padding: 20px; }
                        a { color: #007bff; text-decoration: none; }
                        a:hover { text-decoration: underline; }
                    </style>
                </head>
                <body>
                    <h1>❌ خطأ</h1>
                    <p>فشل في جلب بيانات ${cleanUsername}: ${error.message}</p>
                    <a href="/">العودة</a>
                </body>
                </html>
            `);
        }

        res.status(500).json({
            success: false,
            error: `فشل في جلب بيانات ${cleanUsername}: ${error.message}`,
            username: cleanUsername,
            timestamp: new Date().toISOString()
        });
    }
});

// نقطة نهاية لجلب الصورة فقط
app.get('/api/user/:username/avatar', async (req, res) => {
    const { username } = req.params;

    if (!username || username.length < 1) {
        return res.status(400).json({
            success: false,
            error: 'اسم المستخدم مطلوب'
        });
    }

    const cleanUsername = username.replace('@', '').toLowerCase();
    const cacheKey = `user_${cleanUsername}`;

    if (cache.has(cacheKey)) {
        const cached = cache.get(cacheKey);
        if (Date.now() - cached.timestamp < 300000) {
            return res.json({
                success: true,
                avatar: cached.data.avatar,
                cached: true
            });
        }
    }

    try {
        const userData = await getTikTokData(cleanUsername);
        cache.set(cacheKey, {
            data: userData,
            timestamp: Date.now()
        });

        res.json({
            success: true,
            avatar: userData.avatar,
            cached: false
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: `فشل في جلب صورة ${cleanUsername}: ${error.message}`
        });
    }
});

// حالة الخادم
app.get('/api/status', (req, res) => {
    res.json({
        status: 'running',
        uptime: Math.floor(process.uptime()),
        cacheSize: cache.size,
        timestamp: new Date().toISOString()
    });
});

// الصفحة الرئيسية
app.get('/', (req, res) => {
    res.send(`
        <html>
        <head>
            <title>TikTok Scraper Server</title>
            <meta charset="UTF-8">
            <style>
                body { font-family: Arial, sans-serif; text-align: center; padding: 20px; }
                input { padding: 8px; margin: 10px; }
                button { padding: 8px 16px; background-color: #007bff; color: white; border: none; cursor: pointer; }
                button:hover { background-color: #0056b3; }
                a { color: #007bff; text-decoration: none; }
                a:hover { text-decoration: underline; }
            </style>
        </head>
        <body>
            <h1>🚀 TikTok Scraper Server</h1>
            <p>✅ الخادم يعمل بنجاح!</p>
            <p>وقت التشغيل: ${Math.floor(process.uptime())} ثانية</p>
            <h3>🔍 ابحث عن مستخدم TikTok</h3>
            <form action="/api/user/" method="GET">
                <label for="username">اسم المستخدم:</label>
                <input type="text" id="username" name="username" placeholder="مثال: charlidamelio" required>
                <button type="submit">ابحث</button>
            </form>
            <p><a href="/api/status">حالة الخادم</a></p>
        </body>
        </html>
    `);
});

app.listen(PORT, () => {
    console.log(`🚀 الخادم يعمل على البورت ${PORT}`);
    console.log(`🌐 http://0.0.0.0:${PORT}`);
    console.log(`✅ جاهز لاستقبال الطلبات!`);
});