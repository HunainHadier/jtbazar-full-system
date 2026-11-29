# SMTP setup (local development)

SMTP credentials **sirf** is file me dalen:

`E:\Personal doc\jt-bazar-dev\jtbazar-central-backend\.env`

`.env.example` me placeholders hain; `.env` kabhi commit na karein.

## Values to add/update

```dotenv
EMAIL_DELIVERY_ENABLED=true
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-smtp-username
SMTP_PASSWORD=your-smtp-password-or-app-password
SMTP_FROM="JTBazar <no-reply@your-domain.local>"
OUTBOX_POLL_INTERVAL_MS=15000
OUTBOX_BATCH_SIZE=20
```

Gmail ke liye typical values:

```dotenv
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-account@gmail.com
SMTP_PASSWORD=your-16-character-app-password
```

`SMTP_SECURE=true` sirf tab jab provider port 465 SSL use kare. 587 ke liye usually `false` (STARTTLS) hota hai.

## Start the outbox worker

Backend ke saath alag terminal se:

```bash
npm run outbox:worker
```

Worker `NotificationOutbox` ki PENDING EMAIL rows utha kar SMTP se bhejta hai. OTP DB me encrypted rehta hai aur worker delivery ke time decrypt karke email body me dalta hai. Code API response ya logs me nahi jata.

- Successful delivery → row `SENT`
- Temporary failure → row `PENDING` with exponential backoff (`lastError` recorded)
- 5 failed attempts → row `DEAD_LETTER`

## Security notes

- `EMAIL_DELIVERY_ENABLED=false` default hai; bina explicit enable kiye koi email nahi jayegi.
- SMTP credentials kabhi API response, frontend bundle, Swagger ya logs me nahi jate.
- Real delivery tabhi claim karein jab aapne in values ke saath worker chalakar real email receive kiya ho.
- Local `.env` me credentials aur `EMAIL_DELIVERY_ENABLED=true` configured hain, isliye delivery configuration-ready hai.
- Worker chalakar apne inbox me email receive kiye bina actual delivery **verified nahi** hai. Template variables aur layout ke liye `docs/EMAIL_TEMPLATES.md` dekhein.
