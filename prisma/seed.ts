import { hash, argon2id } from "argon2";

import { db } from "../src/lib/db";

function requireEnvironmentVariable(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      "INITIAL_ADMIN_ID and INITIAL_ADMIN_PASSWORD must be set to run the database seed.",
    );
  }
  return value;
}

const initialAdminId = requireEnvironmentVariable("INITIAL_ADMIN_ID");
const initialAdminPassword = requireEnvironmentVariable(
  "INITIAL_ADMIN_PASSWORD",
);

async function main() {
  const existingAdmin = await db.user.findUnique({
    where: { loginId: initialAdminId },
    select: { id: true },
  });

  if (existingAdmin) {
    console.log("Initial administrator already exists; no changes were made.");
    return;
  }

  const passwordHash = await hash(initialAdminPassword, { type: argon2id });

  await db.user.create({
    data: {
      loginId: initialAdminId,
      displayName: initialAdminId,
      passwordHash,
      role: "ADMIN",
      mustChangePassword: true,
    },
  });

  console.log("Initial administrator was created.");
}

main()
  .catch(() => {
    console.error("Database seed failed.");
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
