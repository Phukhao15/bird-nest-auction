import { PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding database...');

  const hash = (pwd: string) => bcrypt.hashSync(pwd, 10);

  // ── Admin ──
  const admin = await prisma.user.upsert({
    where: { email: 'admin@birdnest.th' },
    update: {},
    create: {
      email: 'admin@birdnest.th',
      phone: '0800000001',
      passwordHash: hash('Admin@1234'),
      firstName: 'สมชาย',
      lastName: 'แอดมิน',
      role: Role.ADMIN,
      adminProfile: { create: { level: 3 } },
    },
  });

  // ── Expert ──
  const expert = await prisma.user.upsert({
    where: { email: 'expert@birdnest.th' },
    update: {},
    create: {
      email: 'expert@birdnest.th',
      phone: '0800000002',
      passwordHash: hash('Expert@1234'),
      firstName: 'วิชัย',
      lastName: 'ผู้เชี่ยวชาญ',
      role: Role.EXPERT,
      expertProfile: { create: { specialization: 'คุณภาพรังนก', certNumber: 'EXP-001' } },
    },
  });

  // ── Cluster ──
  const cluster = await prisma.cluster.upsert({
    where: { id: 'cluster-001' },
    update: {},
    create: {
      id: 'cluster-001',
      name: 'คลัสเตอร์รังนกภาคใต้',
      description: 'กลุ่มเกษตรกรผู้เลี้ยงนกนางแอ่นภาคใต้',
    },
  });

  // ── Sellers ──
  const seller1 = await prisma.user.upsert({
    where: { email: 'seller1@birdnest.th' },
    update: {},
    create: {
      email: 'seller1@birdnest.th',
      phone: '0811111111',
      passwordHash: hash('Seller@1234'),
      firstName: 'มานะ',
      lastName: 'ใจดี',
      role: Role.SELLER,
      sellerProfile: {
        create: {
          bankAccount: '123-4-56789-0',
          bankName: 'ธนาคารกสิกรไทย',
          clusterId: cluster.id,
        },
      },
    },
  });

  const seller2 = await prisma.user.upsert({
    where: { email: 'seller2@birdnest.th' },
    update: {},
    create: {
      email: 'seller2@birdnest.th',
      phone: '0811111112',
      passwordHash: hash('Seller@1234'),
      firstName: 'สมหญิง',
      lastName: 'รักษ์นก',
      role: Role.SELLER,
      sellerProfile: {
        create: {
          bankAccount: '987-6-54321-0',
          bankName: 'ธนาคารไทยพาณิชย์',
          clusterId: cluster.id,
        },
      },
    },
  });

  // ── Buyers ──
  const buyer1 = await prisma.user.upsert({
    where: { email: 'buyer1@birdnest.th' },
    update: {},
    create: {
      email: 'buyer1@birdnest.th',
      phone: '0822222221',
      passwordHash: hash('Buyer@1234'),
      firstName: 'อนันต์',
      lastName: 'ผู้ซื้อ',
      role: Role.BUYER,
      buyerProfile: { create: { depositAmount: 50000 } },
    },
  });

  const buyer2 = await prisma.user.upsert({
    where: { email: 'buyer2@birdnest.th' },
    update: {},
    create: {
      email: 'buyer2@birdnest.th',
      phone: '0822222222',
      passwordHash: hash('Buyer@1234'),
      firstName: 'สุรีย์',
      lastName: 'นักประมูล',
      role: Role.BUYER,
      buyerProfile: { create: { depositAmount: 100000 } },
    },
  });

  // ── Auction Session ──
  const session = await prisma.auctionSession.upsert({
    where: { id: 'session-demo-001' },
    update: {},
    create: {
      id: 'session-demo-001',
      name: 'รอบเช้า — สาธิตระบบ',
      sessionDate: new Date('2026-04-24T09:00:00+07:00'),
      status: 'UPCOMING',
    },
  });

  // ── Tables ──
  const table1 = await prisma.auctionTable.upsert({
    where: { sessionId_tableNumber: { sessionId: session.id, tableNumber: 1 } },
    update: {},
    create: {
      sessionId: session.id,
      tableNumber: 1,
      closeAt: new Date('2026-04-24T10:00:00+07:00'),
    },
  });

  const table2 = await prisma.auctionTable.upsert({
    where: { sessionId_tableNumber: { sessionId: session.id, tableNumber: 2 } },
    update: {},
    create: {
      sessionId: session.id,
      tableNumber: 2,
      closeAt: new Date('2026-04-24T10:30:00+07:00'),
    },
  });

  // ── Products / Bags ──
  const products = [
    { bagNumber: 'BAG-001', sellerId: seller1.id, tableId: table1.id, weightGrams: 500, grade: 'A', memoPrice: 15000 },
    { bagNumber: 'BAG-002', sellerId: seller1.id, tableId: table1.id, weightGrams: 320, grade: 'B', memoPrice: 9000 },
    { bagNumber: 'BAG-003', sellerId: seller2.id, tableId: table1.id, weightGrams: 450, grade: 'A', memoPrice: 14000 },
    { bagNumber: 'BAG-004', sellerId: seller2.id, tableId: table2.id, weightGrams: 280, grade: 'C', memoPrice: 6000 },
    { bagNumber: 'BAG-005', sellerId: seller1.id, tableId: table2.id, weightGrams: 600, grade: 'A', memoPrice: 18000 },
  ];

  for (const p of products) {
    await prisma.product.upsert({
      where: { id: `product-${p.bagNumber}` },
      update: {},
      create: {
        id: `product-${p.bagNumber}`,
        ...p,
        clusterId: cluster.id,
        memoPrice: p.memoPrice,
        status: 'PENDING',
      },
    });
  }

  console.log('✅ Seed complete!');
  console.log('\nDemo accounts:');
  console.log('  Admin:  admin@birdnest.th  / Admin@1234');
  console.log('  Expert: expert@birdnest.th / Expert@1234');
  console.log('  Seller: seller1@birdnest.th / Seller@1234');
  console.log('  Seller: seller2@birdnest.th / Seller@1234');
  console.log('  Buyer:  buyer1@birdnest.th / Buyer@1234');
  console.log('  Buyer:  buyer2@birdnest.th / Buyer@1234');
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
