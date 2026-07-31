import { PrismaClient, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding Zopify database...');

  // 1. Create Default Seed Users (Admins, Staff & Customers)
  const defaultPasswordHash = await bcrypt.hash('password123', 10);

  const adminUser = await prisma.user.upsert({
    where: { email: 'admin@zopify.com' },
    update: {
      passwordHash: defaultPasswordHash,
      role: 'super_admin' as UserRole,
      isActive: true,
    },
    create: {
      email: 'admin@zopify.com',
      fullName: 'System Super Admin',
      passwordHash: defaultPasswordHash,
      role: 'super_admin' as UserRole,
      isActive: true,
    },
  });

  const catalogManager = await prisma.user.upsert({
    where: { email: 'catalog@zopify.com' },
    update: {
      passwordHash: defaultPasswordHash,
      role: 'catalog_manager' as UserRole,
      isActive: true,
    },
    create: {
      email: 'catalog@zopify.com',
      fullName: 'Catalog Manager',
      passwordHash: defaultPasswordHash,
      role: 'catalog_manager' as UserRole,
      isActive: true,
    },
  });

  const supportAgent = await prisma.user.upsert({
    where: { email: 'support@zopify.com' },
    update: {
      passwordHash: defaultPasswordHash,
      role: 'support_agent' as UserRole,
      isActive: true,
    },
    create: {
      email: 'support@zopify.com',
      fullName: 'Support Agent',
      passwordHash: defaultPasswordHash,
      role: 'support_agent' as UserRole,
      isActive: true,
    },
  });

  const demoCustomer = await prisma.user.upsert({
    where: { email: 'customer@zopify.com' },
    update: {
      passwordHash: defaultPasswordHash,
      role: 'customer' as UserRole,
      isActive: true,
    },
    create: {
      email: 'customer@zopify.com',
      fullName: 'John Doe',
      passwordHash: defaultPasswordHash,
      role: 'customer' as UserRole,
      isActive: true,
    },
  });

  console.log(`Seeded users: Admin (${adminUser.email}), Catalog (${catalogManager.email}), Support (${supportAgent.email}), Customer (${demoCustomer.email})`);

  // 2. Create Default Categories
  const categoryCables = await prisma.category.upsert({
    where: { slug: 'cables' },
    update: {},
    create: {
      name: 'High-Speed Cables',
      slug: 'cables',
    },
  });

  const categoryPeripherals = await prisma.category.upsert({
    where: { slug: 'peripherals' },
    update: {},
    create: {
      name: 'Keyboards & Peripherals',
      slug: 'peripherals',
    },
  });

  const categoryErgonomics = await prisma.category.upsert({
    where: { slug: 'ergonomics' },
    update: {},
    create: {
      name: 'Desk Ergonomics',
      slug: 'ergonomics',
    },
  });

  // 3. Create Sample Products
  const prod1 = await prisma.product.upsert({
    where: { slug: 'mechanical-keyboard-pro' },
    update: { price: 45000.00 },
    create: {
      name: 'Zopify Mechanical Pro Keyboard',
      slug: 'mechanical-keyboard-pro',
      description: 'Ultra-responsive hot-swappable wireless mechanical keyboard with custom RGB backlighting and PBT keycaps.',
      price: 45000.00,
      stockQuantity: 45,
      brand: 'Zopify',
      isActive: true,
      categoryId: categoryPeripherals.id,
      images: JSON.stringify(['https://images.unsplash.com/photo-1587829741301-dc798b83add3?w=600&auto=format&fit=crop&q=80']),
    },
  });

  const prod2 = await prisma.product.upsert({
    where: { slug: 'thunderbolt-4-cable' },
    update: { price: 12000.00 },
    create: {
      name: 'Braided Thunderbolt 4 High-Speed Cable (2m)',
      slug: 'thunderbolt-4-cable',
      description: '40Gbps data transfer, 100W PD charging, 8K video output. Heavy-duty nylon braided sleeve.',
      price: 12000.00,
      stockQuantity: 120,
      brand: 'Zopify',
      isActive: true,
      categoryId: categoryCables.id,
      images: JSON.stringify(['https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600&auto=format&fit=crop&q=80']),
    },
  });

  const prod3 = await prisma.product.upsert({
    where: { slug: 'ergonomic-laptop-stand' },
    update: { price: 18000.00 },
    create: {
      name: 'Aluminum Ergonomic Desk Laptop Riser',
      slug: 'ergonomic-laptop-stand',
      description: 'Adjustable height aircraft-grade aluminum stand designed for optimal ventilation and posture.',
      price: 18000.00,
      stockQuantity: 80,
      brand: 'Zopify',
      isActive: true,
      categoryId: categoryErgonomics.id,
      images: JSON.stringify(['https://images.unsplash.com/photo-1527864550417-7fd91fc51a46?w=600&auto=format&fit=crop&q=80']),
    },
  });

  // 4. Create Sample Banner
  await prisma.banner.create({
    data: {
      title: 'Upgrade Your Developer Workstation with 20% Off',
      imageUrl: 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=1200&auto=format&fit=crop&q=80',
      linkUrl: '/shop',
      placement: 'home',
      sortOrder: 1,
      isActive: true,
    },
  });

  // 5. Create Sample Package / Bundle
  await prisma.package.upsert({
    where: { slug: 'ultimate-developer-desk-bundle' },
    update: { price: 65000.00 },
    create: {
      name: 'Ultimate Developer Desk Bundle',
      slug: 'ultimate-developer-desk-bundle',
      description: 'Includes the Mechanical Pro Keyboard, Thunderbolt 4 Cable, and Aluminum Laptop Riser.',
      price: 65000.00,
      images: JSON.stringify(['https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=600&auto=format&fit=crop&q=80']),
      isActive: true,
      products: {
        create: [
          { productId: prod1.id, quantity: 1 },
          { productId: prod2.id, quantity: 1 },
          { productId: prod3.id, quantity: 1 },
        ],
      },
    },
  });

  console.log('Seeding completed successfully!');
}

main()
  .catch((e) => {
    console.error('Seeding failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
