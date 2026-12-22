import { randomUUID } from "node:crypto";
import { prisma } from "../config";

export async function createTemporaryApp(name: string, teamId: string | null) {
  return prisma.app.create({
    data: {
      bundleId: `com.marteso.temp.${randomUUID()}`,
      name,
      isOwnApp: true,
      isTemporary: true,
      country: "us",
      teamId,
    },
  });
}
