import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const hashedPassword = await bcrypt.hash('Mahendra@19', 10);

  const adminEmail = 'mahendra@nighwantech.com';

  // Check if admin exists
  const existingAdmin = await prisma.users.findUnique({
    where: { email: adminEmail }
  });

  if (existingAdmin) {
    console.log('Admin user already exists:', adminEmail);
    return;
  }

  // Create admin user
  const admin = await prisma.users.create({
    data: {
      id: 'admin-ng-lms-001',
      fullName: 'Mahendra Admin',
      email: adminEmail,
      passwordHash: hashedPassword,
      role: 'admin',
      isActive: true,
      isEmailVerified: true
    }
  });

  console.log('Admin user created successfully:');
  console.log('Email:', admin.email);
  console.log('Password: Mahendra@19');
  console.log('Role:', admin.role);
}

main()
  .catch((e) => {
    console.error('Error seeding admin:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });