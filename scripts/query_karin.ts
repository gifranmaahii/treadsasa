import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log('=== QUERYING KARIN PERSONA ===');
  
  const personas = await prisma.aiPersona.findMany({
    where: { displayName: { contains: 'Karin', mode: 'insensitive' } },
    include: {
      automations: {
        include: {
          posts: { select: { id: true, status: true } },
          skips: true
        }
      }
    }
  });
  
  console.log(JSON.stringify(personas, null, 2));
  
  for (const persona of personas) {
    console.log(`\n=== AUTOMATION DETAILS FOR ${persona.displayName} ===`);
    for (const a of persona.automations) {
      console.log(`Automation ID: ${a.id}`);
      console.log(`  enabled: ${a.enabled}`);
      console.log(`  postsPerDay: ${a.postsPerDay}`);
      console.log(`  posts count: ${a.posts.length}`);
      console.log(`  skips count: ${a.skips.length}`);
      
      if (a.posts.length > 0) {
        console.log('  Post statuses:');
        const statuses: Record<string, number> = {};
        a.posts.forEach(p => {
          statuses[p.status] = (statuses[p.status] || 0) + 1;
        });
        console.log(statuses);
      }
      
      if (a.skips.length > 0) {
        console.log('  Skip slots:');
        a.skips.forEach(s => {
          console.log(`    - ${s.slotTime}`);
        });
      }
    }
  }
  
  await prisma.$disconnect();
}

main().catch(console.error).finally(() => process.exit(0));
