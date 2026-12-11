# Ghi chú Push GitHub (`main`)

Token GitHub được lưu trong file `.env` (biến `GITHUB_TOKEN`, đã được ignore trong `.gitignore`).

Khi cần push lên nhánh `main` bằng PowerShell, đọc `GITHUB_TOKEN` từ `.env` và push qua HTTPS:

```powershell
$token = (Get-Content .env | Where-Object { $_ -match '^GITHUB_TOKEN=' }) -replace '^GITHUB_TOKEN=', ''
git push -u "https://x-access-token:$token@github.com/th982982982-crypto/QR-Code.git" main
```

> Lưu ý: Không ghi trực tiếp token vào các file được commit lên Git.
