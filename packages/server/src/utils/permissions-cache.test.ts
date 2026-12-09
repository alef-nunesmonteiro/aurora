import { beforeEach, describe, expect, it, vi } from "vitest";

import type { dbClient } from "@kan/db/client";
import * as permissionRepo from "@kan/db/repository/permission.repo";
import { requestCacheLogger, runWithRequestCache } from "@kan/db/requestCache";

import { hasPermission } from "./permissions";

vi.mock("@kan/db/repository/boardMember.repo", () => ({}));
vi.mock("@kan/db/repository/member.repo", () => ({}));
vi.mock("@kan/db/repository/permission.repo", () => ({
  getMemberWithRole: vi.fn(),
  getPermissionsByRoleId: vi.fn(),
  getMemberPermissionOverrides: vi.fn(),
}));

const db = {} as dbClient;

describe("access lookups within a request", () => {
  beforeEach(() => {
    vi.mocked(permissionRepo.getMemberWithRole).mockReset().mockResolvedValue({
      id: 1,
      publicId: "m1",
      role: "member",
      roleId: 7,
    });
    vi.mocked(permissionRepo.getPermissionsByRoleId)
      .mockReset()
      .mockResolvedValue(["card:edit"]);
    vi.mocked(permissionRepo.getMemberPermissionOverrides)
      .mockReset()
      .mockResolvedValue([]);
  });

  it("reads the member once however many checks run", async () => {
    await runWithRequestCache(async () => {
      expect(await hasPermission(db, "u1", 1, "card:edit")).toBe(true);
      expect(await hasPermission(db, "u1", 1, "card:delete")).toBe(false);
    });

    expect(permissionRepo.getMemberWithRole).toHaveBeenCalledTimes(1);
    expect(permissionRepo.getPermissionsByRoleId).toHaveBeenCalledTimes(1);
    expect(permissionRepo.getMemberPermissionOverrides).toHaveBeenCalledTimes(
      1,
    );
  });

  it("reads again after the request writes", async () => {
    await runWithRequestCache(async () => {
      await hasPermission(db, "u1", 1, "card:edit");
      requestCacheLogger.logQuery('update "workspace_members" set "role" = $1');
      await hasPermission(db, "u1", 1, "card:edit");
    });

    expect(permissionRepo.getMemberWithRole).toHaveBeenCalledTimes(2);
  });

  it("keeps nothing between requests", async () => {
    await runWithRequestCache(() => hasPermission(db, "u1", 1, "card:edit"));
    await runWithRequestCache(() => hasPermission(db, "u1", 1, "card:edit"));

    expect(permissionRepo.getMemberWithRole).toHaveBeenCalledTimes(2);
  });

  it("applies a member's override over the role", async () => {
    vi.mocked(permissionRepo.getMemberPermissionOverrides).mockResolvedValue([
      {
        id: 1,
        workspaceMemberId: 1,
        permission: "card:edit",
        granted: false,
        createdAt: new Date(),
        updatedAt: null,
      },
    ] as never);

    expect(await hasPermission(db, "u1", 1, "card:edit")).toBe(false);
  });
});
