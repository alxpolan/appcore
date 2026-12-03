import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerAscWriteTools } from "../src/web/mcp/tools/asc-tools-write";

function captureTools() {
  const tools = new Map<string, { config: any; handler: (args: any) => Promise<any> }>();
  const server = {
    registerTool: (name: string, config: any, handler: any) => tools.set(name, { config, handler }),
  } as unknown as McpServer;

  registerAscWriteTools(server, "user1");

  return tools;
}

describe("asc write tools", () => {
  it("registers create_app_version alongside the version tools", () => {
    const tools = captureTools();

    for (const name of ["create_app_version", "update_version_metadata", "bulk_translate_locales", "add_version_locale"]) {
      assert.ok(tools.has(name), `${name} tool is registered`);
    }
  });

  it("accepts a version create payload", () => {
    const tools = captureTools();
    const create = tools.get("create_app_version")!;
    const parsed = z.object(create.config.inputSchema).parse({
      bundleId: "com.example.myapp",
      versionString: "2.4",
      releaseType: "AFTER_APPROVAL",
    }) as any;

    assert.equal(parsed.versionString, "2.4");
    assert.equal(parsed.releaseType, "AFTER_APPROVAL");
  });

  it("accepts an omitted version string for auto-bump", () => {
    const tools = captureTools();
    const create = tools.get("create_app_version")!;
    const parsed = z.object(create.config.inputSchema).parse({}) as any;

    assert.equal(parsed.versionString, undefined);
  });

  it("rejects unknown release types", () => {
    const tools = captureTools();
    const create = tools.get("create_app_version")!;
    const schema = z.object(create.config.inputSchema);

    assert.throws(() => schema.parse({ versionString: "2.4", releaseType: "SOMEDAY" }));
  });
});
