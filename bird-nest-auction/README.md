# 🪺 ระบบประมูลรังนกออนไลน์ (Bird's Nest Auction Platform)

ระบบประมูลรังนกออนไลน์และการบริหารจัดการตลาดกลางแบบครบวงจร

---

## Tech Stack

| Layer | Technology | เหตุผล |
|-------|-----------|--------|
| **Frontend** | Next.js 14 (App Router) + TypeScript | SSR-ready, routing ง่าย, รองรับ Thai font |
| **Styling** | Tailwind CSS | Rapid UI, responsive-first |
| **Real-time (Client)** | Socket.io-client | รับ bid updates, timer, anomaly alerts |
| **State** | Zustand | Lightweight, ไม่ต้อง boilerplate |
| **Backend** | Node.js + Express + TypeScript | Fast, JSON-native |
| **Real-time (Server)** | Socket.io | WebSocket + polling fallback |
| **Database** | PostgreSQL 15 | ACID transactions สำคัญมากสำหรับการเงิน |
| **ORM** | Prisma | Type-safe, schema-as-code |
| **Cache** | Redis 7 | Session state, auction room state |
| **Auth** | JWT (jsonwebtoken) + bcryptjs | Stateless, เหมาะกับ mobile+web |
| **PDF** | pdf-lib | สร้างใบชั่งน้ำหนัก, ใบเสร็จ |
| **QR Code** | qrcode | PromptPay QR |
| **Container** | Docker + Docker Compose | One-command setup |

---

## โครงสร้างโปรเจค

```
bird-nest-auction/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma          # Database schema (10 models)
│   │   └── seed.ts                # Demo data
│   ├── src/
│   │   ├── server.ts              # Entry point
│   │   ├── app.ts                 # Express app
│   │   ├── socket/                # Socket.io real-time engine
│   │   ├── services/
│   │   │   └── auction.service.ts # Core business logic
│   │   ├── routes/
│   │   │   ├── auth.routes.ts
│   │   │   ├── product.routes.ts
│   │   │   ├── bid.routes.ts
│   │   │   ├── auction.routes.ts
│   │   │   ├── admin.routes.ts
│   │   │   ├── expert.routes.ts
│   │   │   ├── payment.routes.ts
│   │   │   └── document.routes.ts
│   │   ├── middleware/
│   │   │   ├── auth.middleware.ts  # JWT + Role guards
│   │   │   └── error.middleware.ts
│   │   └── utils/
│   │       ├── prisma.ts
│   │       └── logger.ts
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   ├── page.tsx           # Root redirect
│   │   │   ├── auth/login/        # Login + Quick-demo buttons
│   │   │   ├── auth/register/     # Self-registration
│   │   │   ├── seller/            # Seller dashboard
│   │   │   ├── buyer/             # Buyer auction room (Blind Bid)
│   │   │   ├── expert/            # Expert scoring panel
│   │   │   └── admin/             # Admin control center
│   │   ├── components/shared/NavBar.tsx
│   │   └── lib/
│   │       ├── api.ts             # Axios instance (auto JWT)
│   │       ├── socket.ts          # Socket.io singleton
│   │       └── store.ts           # Zustand global state
│   └── Dockerfile
└── docker-compose.yml
```

---

## กฎธุรกิจที่ implement แล้ว

| กฎ | รายละเอียด | ไฟล์ |
|----|-----------|------|
| **Blind Bid** | ผู้ซื้อไม่เห็นราคาคู่แข่ง | `auction.service.ts` |
| **จำกัดครั้งเสนอราคา** | สูงสุด 2 ครั้ง/ถุง; ถ้าถูกทับได้ +1 ครั้ง | `placeBid()` |
| **Bulk Fight-back** | ผู้ซื้อสู้ราคาทุกถุงพร้อมกัน | `bulkFightBack()` |
| **ราคาปิดด่วน** | ถ้าราคา ≥ quickClosePrice ปิดทันที | `placeBid()` |
| **ราคาประกัน** | ถ้าราคาชนะ < reservePrice ถุงถูกดึงกลับ | `closeProductAuction()` |
| **Anomaly Detection** | เบี่ยงเบน > 200% จากค่าเฉลี่ย → แจ้ง Admin | `placeBid()` |
| **Timer ต่อโต๊ะ** | Countdown + Auto-close | `auction.routes.ts` |
| **ยกเลิกหลังประมูล** | ≤ 2 ถุง; ส่วนต่าง > 20% เท่านั้น | `sellerCancelBag()` |
| **ค่าบริการ 1%** | หักอัตโนมัติ ผู้ขายรับสุทธิ 99% | `closeProductAuction()` |
| **Blue/Red Coin** | ผู้ซื้อเห็นสถานะ 1st (🔵) หรือถูกทับ (🔴) | Socket `bid:status` |
| **1st & 2nd Price** | ผู้ขายเห็นราคาลำดับ 1, 2 + % ส่วนต่าง | `getBidSummary()` |
| **ใบชั่งน้ำหนัก PDF** | สร้าง PDF ใบชั่งน้ำหนักทันที | `document.routes.ts` |
| **ใบเสร็จ PDF** | ผู้ซื้อ/ผู้ขายดาวน์โหลดใบเสร็จได้ | `document.routes.ts` |
| **PromptPay QR** | สร้าง QR Code PromptPay | `payment.routes.ts` |

---

## วิธีรัน (Quick Start)

### ต้องการ
- Docker + Docker Compose
- Node.js 20+ (สำหรับ local dev)

### Option A: Docker (แนะนำ)

```bash
cd bird-nest-auction
cp backend/.env.example backend/.env

docker-compose up -d
# รอ ~30 วินาที ให้ DB พร้อม

# Seed ข้อมูลทดสอบ
docker exec birdnest_backend npm run db:seed

# เปิดเว็บ
open http://localhost:3000
```

### Option B: Local Development

```bash
# Terminal 1: Start PostgreSQL + Redis (ยังต้องการ Docker)
docker-compose up postgres redis -d

# Terminal 2: Backend
cd backend
npm install
cp .env.example .env
npx prisma migrate dev --name init
npm run db:seed
npm run dev   # port 4000

# Terminal 3: Frontend
cd frontend
npm install
npm run dev   # port 3000
```

---

## Demo Accounts

| Role | Email | Password |
|------|-------|----------|
| 🏪 Admin | admin@birdnest.th | Admin@1234 |
| 🔬 Expert | expert@birdnest.th | Expert@1234 |
| 🌾 Seller | seller1@birdnest.th | Seller@1234 |
| 🌾 Seller | seller2@birdnest.th | Seller@1234 |
| 🛒 Buyer | buyer1@birdnest.th | Buyer@1234 |
| 🛒 Buyer | buyer2@birdnest.th | Buyer@1234 |

> หน้า Login มีปุ่ม Quick Login สำหรับสาธิต

---

## API Endpoints สำคัญ

```
POST   /api/auth/login
POST   /api/auth/register
GET    /api/auth/me

GET    /api/products              # สินค้า (กรองตาม role)
POST   /api/products              # Admin: เพิ่มถุง
PATCH  /api/products/:id          # Seller: ตั้งราคา
POST   /api/products/:id/cancel   # Seller: ยกเลิกหลังประมูล

POST   /api/bids                  # ส่งราคา
POST   /api/bids/bulk             # Bulk fight-back
GET    /api/bids/my               # ประวัติการประมูลของผู้ซื้อ

GET    /api/auctions/sessions     # รายการรอบ
POST   /api/auctions/sessions     # Admin: สร้างรอบ
POST   /api/auctions/tables/:id/open   # Admin: เปิดโต๊ะ
POST   /api/auctions/tables/:id/close  # Admin: ปิดโต๊ะ

POST   /api/expert/score          # Expert: ให้คะแนน

POST   /api/payments/generate-qr  # สร้าง PromptPay QR
GET    /api/payments/seller/summary  # สรุปรายได้ผู้ขาย

GET    /api/documents/weight-slip/:productId  # PDF ใบชั่งน้ำหนัก
GET    /api/documents/receipt/:transactionId  # PDF ใบเสร็จ
GET    /api/documents/winner-list/:sessionId  # PDF รายชื่อผู้ชนะ

GET    /api/admin/dashboard       # สถิติรวม
GET    /api/admin/anomalies       # รายการ anomaly
GET    /api/admin/transactions    # รายการชำระเงิน
```

---

## Socket.io Events

| Event | Direction | ผู้รับ |
|-------|-----------|-------|
| `bid:place` | client→server | Buyer |
| `bid:bulk` | client→server | Buyer |
| `bid:placed` | server→client | Buyer (ผู้ส่ง) |
| `bid:status` | server→client | Buyer (blue/red) |
| `bid:update` | server→client | Seller + Product room |
| `bid:error` | server→client | Buyer |
| `timer:tick` | server→client | Table room |
| `table:status` | server→client | Table room |
| `product:status` | server→client | Product room |
| `anomaly:alert` | server→client | Admin room |
| `notification` | server→client | User private |

---

## การขยายระบบในอนาคต

- **Mobile App** — React Native ใช้ Socket.io เดิมได้เลย
- **Payment Gateway** — เปลี่ยน stub ด้วย Omise/2C2P API
- **Logistics** — ต่อกับ Flash/Kerry API
- **Barcode Scanner** — ใช้ HID input จาก USB scanner ผ่าน web browser API
- **Leasing** — เพิ่ม credit line module ใน BuyerProfile
- **C/O, H/C Docs** — ต่อกับ กรมปศุสัตว์ API
- **CDN** — ย้าย uploads ไป AWS S3 / CloudFront
- **Horizontal Scale** — เพิ่ม Redis adapter สำหรับ Socket.io multi-instance
