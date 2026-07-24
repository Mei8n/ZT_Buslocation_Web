import "dotenv/config";
import * as argon2 from "argon2";
import { PrismaClient, Role } from "@prisma/client";

const prisma = new PrismaClient();

function requireEnvironmentVariable(name: string): string {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`Environment variable ${name} is required.`);
  }

  return value;
}

async function main(): Promise<void> {
  const loginId = requireEnvironmentVariable("INITIAL_ADMIN_LOGIN_ID");
  const displayName = requireEnvironmentVariable(
    "INITIAL_ADMIN_DISPLAY_NAME",
  );
  const password = requireEnvironmentVariable("INITIAL_ADMIN_PASSWORD");

  if (password.length < 12) {
    throw new Error(
      "INITIAL_ADMIN_PASSWORD must contain at least 12 characters.",
    );
  }

  const existingUser = await prisma.user.findUnique({
    where: {
      loginId,
    },
  });

  if (existingUser) {
    throw new Error(
      `A user with login ID "${loginId}" already exists.`,
    );
  }

  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  });

  const administrator = await prisma.$transaction(async (transaction) => {
    const user = await transaction.user.create({
      data: {
        loginId,
        displayName,
        passwordHash,
        role: Role.ADMIN,
        isActive: true,
        mustChangePassword: true,
      },
    });

    await transaction.auditLog.create({
      data: {
        userId: user.id,
        action: "INITIAL_ADMIN_CREATED",
        entityType: "User",
        entityId: user.id,
        afterData: {
          loginId: user.loginId,
          displayName: user.displayName,
          role: user.role,
          isActive: user.isActive,
          mustChangePassword: user.mustChangePassword,
        },
      },
    });

    return user;
  });

  console.log("Initial administrator created successfully.");
  console.log(`Login ID: ${administrator.loginId}`);
  console.log(`Display name: ${administrator.displayName}`);
  console.log(`Role: ${administrator.role}`);
}

main()
  .catch((error: unknown) => {
    console.error("Failed to create the initial administrator.");

    if (error instanceof Error) {
      console.error(error.message);
    } else {
      console.error(error);
    }

    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });