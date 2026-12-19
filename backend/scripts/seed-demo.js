// Creates the public demo account if it does not exist yet. Safe to run on every start.
// Used by the hosted demo, whose SQLite file lives on ephemeral disk and is empty after a redeploy.
import bcrypt from "bcrypt";
import { PrismaClient } from "@prisma/client";

const DEMO = { name: "Demo Reviewer", email: "demo@restvault.dev", password: "Demo@1234" };
const prisma = new PrismaClient();

try {
  const found = await prisma.user.findUnique({ where: { email: DEMO.email } });
  if (found) {
    console.log(`demo account ${DEMO.email} already exists`);
  } else {
    await prisma.user.create({
      data: { name: DEMO.name, email: DEMO.email, password: await bcrypt.hash(DEMO.password, 10) },
    });
    console.log(`seeded demo account ${DEMO.email}`);
  }
} finally {
  await prisma.$disconnect();
}
