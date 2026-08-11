import { PrismaClient, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { SEED_CATEGORIES, SEED_PRODUCTS } from './products.data.js';

const prisma = new PrismaClient();

export async function seedProductsAndCategories() {
  console.log('Seeding categories and 100 products...');

  // 1. Seed Categories
  const categoryMap = new Map<string, string>();
  for (const cat of SEED_CATEGORIES) {
    const record = await prisma.category.upsert({
      where: { slug: cat.slug },
      update: { name: cat.name },
      create: {
        name: cat.name,
        slug: cat.slug,
      },
    });
    categoryMap.set(cat.slug, record.id);
  }
  console.log(`✅ Seeded ${categoryMap.size} product categories.`);

  // 2. Seed 100 Products
  let count = 0;
  for (const prod of SEED_PRODUCTS) {
    const categoryId = categoryMap.get(prod.categorySlug);
    await prisma.product.upsert({
      where: { slug: prod.slug },
      update: {
        name: prod.name,
        description: prod.description,
        price: prod.price,
        stockQuantity: prod.stockQuantity,
        brand: prod.brand,
        categoryId,
        images: JSON.stringify(prod.images),
        isActive: true,
      },
      create: {
        name: prod.name,
        slug: prod.slug,
        description: prod.description,
        price: prod.price,
        stockQuantity: prod.stockQuantity,
        brand: prod.brand,
        categoryId,
        images: JSON.stringify(prod.images),
        isActive: true,
      },
    });
    count++;
  }
  console.log(`✅ Seeded ${count} products into database.`);
  return { categories: categoryMap.size, products: count };
}

async function main() {
  console.log('Seeding Zopify database...');

  // Seed Admin Users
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

  console.log(`Seeded users: Admin (${adminUser.email}), Catalog (${catalogManager.email}), Customer (${demoCustomer.email})`);

  // Seed Categories & 100 Products
  await seedProductsAndCategories();

  // Create Sample Banner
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

  console.log('🎉 Seeding completed successfully!');
}

if (process.argv[1] && process.argv[1].endsWith('seed.ts')) {
  main()
    .catch((e) => {
      console.error('Seeding failed:', e);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
