"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const client_1 = require("@prisma/client");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const prisma = new client_1.PrismaClient();
async function main() {
    const hashedPassword = await bcryptjs_1.default.hash('Mahendra@19', 10);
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
            state: 'Bihar',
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
