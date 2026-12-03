const { prisma } = require('./dist/config/database');

async function assignAdminRole() {
  try {
    // First, find the user by email
    const user = await prisma.user.findFirst({
      where: { email: 'hunainhaider811@gmail.com' },
      include: { userRoles: true }
    });
    
    if (!user) {
      console.log('User not found with email: hunainhaider811@gmail.com');
      return;
    }
    
    console.log('Found user:', user.id, user.email);
    console.log('Current roles:', user.userRoles.map(r => r.role));
    
    // Check if already has ADMIN role
    const hasAdmin = user.userRoles.some(r => r.role === 'ADMIN');
    if (hasAdmin) {
      console.log('User already has ADMIN role');
      return;
    }
    
    // Assign ADMIN role
    await prisma.userRole.create({
      data: {
        userId: user.id,
        role: 'ADMIN'
      }
    });
    
    console.log('Successfully assigned ADMIN role to user', user.id);
    
    // Verify
    const updatedUser = await prisma.user.findFirst({
      where: { id: user.id },
      include: { userRoles: true }
    });
    console.log('Updated roles:', updatedUser.userRoles.map(r => r.role));
    
  } catch (error) {
    console.error('Error assigning admin role:', error);
  } finally {
    await prisma.$disconnect();
  }
}

assignAdminRole();