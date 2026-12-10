const express = require('express');
const multer = require('multer');
const QRCode = require('qrcode');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3005;
const IS_VERCEL = Boolean(process.env.VERCEL);
const UPLOAD_DIR = IS_VERCEL
  ? path.join('/tmp', 'uploads')
  : path.join(__dirname, 'uploads');

try {
  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  }
} catch (err) {
  console.warn('Không thể tạo thư mục uploads:', err.message);
}

app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(UPLOAD_DIR));

const ALLOWED_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const id = crypto.randomBytes(5).toString('hex');
    cb(null, `${id}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!file.mimetype.startsWith('image/') || !ALLOWED_EXTS.has(ext)) {
      return cb(new Error('Chỉ hỗ trợ file ảnh (PNG, JPG, WEBP, GIF).'));
    }
    cb(null, true);
  }
});

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!file.mimetype.startsWith('image/') || !ALLOWED_EXTS.has(ext)) {
      return cb(new Error('Chỉ hỗ trợ file ảnh (PNG, JPG, WEBP, GIF).'));
    }
    cb(null, true);
  }
});

function getLanAddresses() {
  const interfaces = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(interfaces)) {
    for (const net of interfaces[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push({ name, address: net.address });
      }
    }
  }
  // Ưu tiên IP mạng LAN nội bộ (192.168.x.x, 10.x.x.x) lên trước VPN/Tailscale
  ips.sort((a, b) => {
    const score = (item) => {
      if (item.address.startsWith('192.168.')) return 0;
      if (item.address.startsWith('10.')) return 1;
      if (item.name.toLowerCase().includes('tailscale')) return 3;
      return 2;
    };
    return score(a) - score(b);
  });
  return ips;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

app.get('/api/info', (_req, res) => {
  res.json({
    port: PORT,
    isServerless: IS_VERCEL,
    lanAddresses: IS_VERCEL ? [] : getLanAddresses()
  });
});

app.post('/api/upload', (req, res) => {
  upload.single('image')(req, res, (err) => {
    if (err) {
      return res.status(400).json({ error: err.message || 'Lỗi tải ảnh lên.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Vui lòng chọn một file ảnh.' });
    }

    const filename = req.file.filename;
    const id = path.parse(filename).name;
    res.json({
      id,
      filename,
      originalName: req.file.originalname,
      size: req.file.size,
      mimeType: req.file.mimetype,
      rawUrlPath: `/uploads/${filename}`,
      viewPath: `/view/${filename}`
    });
  });
});

app.post('/api/upload-public', (req, res) => {
  memoryUpload.single('image')(req, res, async (err) => {
    if (err) {
      return res.status(400).json({ error: err.message || 'Lỗi tải ảnh lên.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Vui lòng chọn một file ảnh.' });
    }

    try {
      const ttl = req.body && req.body.ttl === '24h' ? '24h' : 'permanent';
      const form = new FormData();
      form.append('reqtype', 'fileupload');
      if (ttl === '24h') {
        form.append('time', '24h');
      }
      const blob = new Blob([req.file.buffer], { type: req.file.mimetype });
      form.append('fileToUpload', blob, req.file.originalname || 'image.png');

      const endpoint = ttl === '24h'
        ? 'https://litterbox.catbox.moe/resources/internals/api.php'
        : 'https://catbox.moe/user/api.php';

      const upstream = await fetch(endpoint, { method: 'POST', body: form });
      const text = (await upstream.text()).trim();

      if (!upstream.ok || !text.startsWith('http')) {
        return res.status(502).json({ error: `Không thể upload lên máy chủ công khai: ${text || upstream.status}` });
      }

      return res.json({ url: text, ttl });
    } catch (uploadErr) {
      return res.status(502).json({ error: `Lỗi kết nối máy chủ công khai: ${uploadErr.message}` });
    }
  });
});

app.get('/view/:filename', (req, res) => {
  const filename = path.basename(req.params.filename);
  const filePath = path.join(UPLOAD_DIR, filename);
  if (!fs.existsSync(filePath)) {
    return res.status(404).send('<h1>Không tìm thấy ảnh</h1>');
  }
  const safeName = escapeHtml(filename);
  res.send(`<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Xem ảnh - ${safeName}</title>
  <style>
    body { margin: 0; min-height: 100vh; background: #0f172a; color: #f8fafc; font-family: system-ui, -apple-system, sans-serif; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 20px; box-sizing: border-box; }
    .card { max-width: 900px; width: 100%; background: #1e293b; border-radius: 16px; padding: 20px; box-shadow: 0 20px 40px rgba(0,0,0,0.4); text-align: center; }
    img { max-width: 100%; max-height: 75vh; border-radius: 10px; object-fit: contain; background: #0b1120; }
    .actions { margin-top: 16px; display: flex; gap: 12px; justify-content: center; flex-wrap: wrap; }
    a.btn { background: #6366f1; color: #fff; text-decoration: none; padding: 10px 20px; border-radius: 10px; font-weight: 600; }
    a.btn.secondary { background: #334155; }
  </style>
</head>
<body>
  <div class="card">
    <img src="/uploads/${safeName}" alt="Shared Image" />
    <div class="actions">
      <a class="btn" href="/uploads/${safeName}" download="${safeName}">Tải ảnh về</a>
      <a class="btn secondary" href="/uploads/${safeName}" target="_blank">Mở ảnh gốc</a>
    </div>
  </div>
</body>
</html>`);
});

app.post('/api/qr', async (req, res) => {
  try {
    const {
      text,
      darkColor = '#0f172a',
      lightColor = '#ffffff',
      errorCorrectionLevel = 'M',
      width = 512,
      margin = 2,
      format = 'png'
    } = req.body || {};

    if (!text || typeof text !== 'string') {
      return res.status(400).json({ error: 'Thiếu dữ liệu để tạo mã QR.' });
    }

    const options = {
      errorCorrectionLevel: ['L', 'M', 'Q', 'H'].includes(errorCorrectionLevel) ? errorCorrectionLevel : 'M',
      width: Math.min(Math.max(Number(width) || 512, 128), 1024),
      margin: Math.min(Math.max(Number(margin) || 2, 0), 8),
      color: {
        dark: darkColor,
        light: lightColor
      }
    };

    if (format === 'svg') {
      const svg = await QRCode.toString(text, { ...options, type: 'svg' });
      return res.json({ svg });
    }

    const dataUrl = await QRCode.toDataURL(text, options);
    return res.json({ dataUrl });
  } catch (err) {
    return res.status(400).json({
      error: err.message && err.message.includes('too big')
        ? 'Dữ liệu ảnh quá lớn so với dung lượng tối đa của mã QR (~2.9 KB). Hãy giảm độ phân giải/chất lượng hoặc dùng chế độ Chia sẻ link ảnh gốc.'
        : (err.message || 'Không thể tạo mã QR.')
    });
  }
});

if (require.main === module) {
  app.listen(PORT, '0.0.0.0', () => {
    const lans = getLanAddresses();
    console.log(`Image-to-QR App đang chạy tại: http://localhost:${PORT}`);
    if (lans.length > 0) {
      console.log(`Truy cập trên cùng Wi-Fi (LAN): http://${lans[0].address}:${PORT}`);
    }
  });
}

module.exports = app;
